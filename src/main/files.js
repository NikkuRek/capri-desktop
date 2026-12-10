'use strict';

// Búsqueda rápida de archivos para Capri ("encuentra mi CV", "busca mis PDFs") y capturas de pantalla.
// En Linux (CachyOS / Niri) utiliza `fd` para búsqueda ultrarrápida y `grim` para capturas nativas en Wayland,
// con recorrido en Node.js (`walked`) y `desktopCapturer` como respaldo multiplataforma.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { app, shell, desktopCapturer, screen } = require('electron');
const { powershell } = require('./apps');

const LIMIT = 8;
const found = new Set(); // archivos encontrados o capturados en esta sesión

const words = (query) => String(query || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .split(/[^\p{L}\p{N}.]+/u).filter((w) => w.length >= 2).slice(0, 5);

// Rutas excluidas de los resultados: dependencias de código, cachés, internos de git y papelera
const JUNK = [
  'node_modules',
  '/AppData/',
  '\\AppData\\',
  '/.git/',
  '\\.git\\',
  '/.cache/',
  '/.local/share/Trash/',
  '/site-packages/',
  '\\site-packages\\',
  '\\$Recycle.Bin\\',
];
const junk = (p) => JUNK.some((j) => p.includes(j));

const CODE = ['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'json', 'map', 'lock', 'yml', 'yaml', 'py', 'css', 'html', 'md', 'txt', 'xml', 'log'];

function userRoots() {
  const keys = ['desktop', 'documents', 'downloads', 'pictures', 'music', 'videos'];
  const dirs = [];
  for (const k of keys) {
    try {
      const p = app.getPath(k);
      if (p && fs.existsSync(p)) dirs.push(p);
    } catch {
      // ignore missing XDG path
    }
  }
  const home = os.homedir();
  if (home && fs.existsSync(home) && !dirs.includes(home)) dirs.push(home);
  return [...new Set(dirs)];
}

// Búsqueda rápida en Linux usando `fd` (instalado en CachyOS)
function indexedLinux(terms, exts) {
  return new Promise((resolve) => {
    const safe = terms.map((t) => t.replace(/[^\p{L}\p{N}._-]/gu, '')).filter(Boolean);
    const types = exts.map((e) => e.replace(/[^a-z0-9]/gi, '').toLowerCase()).filter(Boolean);
    if (!safe.length && !types.length) return resolve([]);

    const args = [
      '--type', 'f',
      '--ignore-case',
      '--max-depth', '6',
      '--max-results', String(LIMIT * 6),
      '--exclude', 'node_modules',
      '--exclude', '.git',
      '--exclude', '.cache',
      '--exclude', '.local',
      '--exclude', '.cargo',
      '--exclude', '.npm',
      '--exclude', 'dist',
      '--exclude', 'build',
    ];

    for (const ext of types) {
      args.push('--extension', ext);
    }

    // Usamos el primer término como patrón para `fd` y filtramos el resto en memoria
    const pattern = safe[0] || '.';
    args.push(pattern, ...userRoots());

    execFile('fd', args, { timeout: 6000, maxBuffer: 2 * 1024 * 1024 }, (err, stdout) => {
      if (err && !stdout) return resolve(null);
      const rawPaths = String(stdout || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      const filtered = [];
      const seen = new Set();
      for (const full of rawPaths) {
        if (seen.has(full) || junk(full)) continue;
        seen.add(full);
        const normName = words(path.basename(full)).join(' ');
        const ext = path.extname(full).slice(1).toLowerCase();
        if (terms.every((t) => normName.includes(t)) && (!types.length || types.includes(ext))) {
          filtered.push(full);
        }
      }
      resolve(filtered);
    });
  });
}

// Windows Search: índice del sistema cuando corre en Windows
async function indexedWin(terms, exts) {
  const safe = terms.map((t) => t.replace(/[^\p{L}\p{N}.]/gu, '')).filter(Boolean);
  const types = exts.map((e) => e.replace(/[^a-z0-9]/gi, '')).filter(Boolean);
  if (!safe.length && !types.length) return [];
  const scope = `file:${app.getPath('home')}`;
  const notJunk = "NOT System.ItemUrl LIKE '%node_modules%' AND NOT System.ItemUrl LIKE '%/AppData/%' AND NOT System.ItemUrl LIKE '%/.git/%'";
  const ofType = types.length ? `(${types.map((e) => `System.FileExtension = '.${e}'`).join(' OR ')})` : '';
  const byName = [...safe.map((t) => `System.FileName LIKE '%${t}%'`), ofType].filter(Boolean).join(' AND ');
  const byText = safe.length && !types.length
    ? `CONTAINS(*, '${safe.map((t) => `"${t}"`).join(' AND ')}') AND ${CODE.map((e) => `System.FileExtension <> '.${e}'`).join(' AND ')}`
    : '';
  const query = (where) => `SELECT TOP ${LIMIT} System.ItemUrl FROM SYSTEMINDEX WHERE SCOPE='${scope}' AND ${notJunk} AND ${where} ORDER BY System.DateModified DESC`;
  const script = [
    '$c = New-Object -ComObject ADODB.Connection',
    "$c.Open(\"Provider=Search.CollatorDSO;Extended Properties='Application=Windows';\")",
    ...[byName, byText].filter(Boolean).map((w) => `$r = New-Object -ComObject ADODB.Recordset; $r.Open('${query(w).replace(/'/g, "''")}', $c); while (-not $r.EOF) { $r.Fields.Item('System.ItemUrl').Value; $r.MoveNext() }; $r.Close()`),
  ].join('; ');
  const out = await powershell(script, 10000).catch(() => null);
  if (out == null) return null;
  const paths = out.split(/\r?\n/).map((l) => l.trim()).filter((l) => /^file:/i.test(l));
  return [...new Set(paths.map((l) => decodeURIComponent(l.slice(5)).replace(/\//g, '\\')))];
}

async function indexed(terms, exts) {
  if (process.platform === 'linux') return indexedLinux(terms, exts);
  if (process.platform === 'win32') return indexedWin(terms, exts);
  return null;
}

// Recorrido directo en Node.js como respaldo cuando no hay indexador externo
function walked(terms, exts) {
  const roots = ['desktop', 'documents', 'downloads', 'pictures', 'music', 'videos']
    .map((k) => {
      try { return app.getPath(k); } catch { return null; }
    })
    .filter((d) => d && fs.existsSync(d));
  const onedrive = process.env.OneDrive;
  if (onedrive && fs.existsSync(onedrive)) roots.push(onedrive);

  const hits = [];
  const queue = roots.map((dir) => [dir, 0]);
  let seen = 0;
  while (queue.length && hits.length < LIMIT * 3 && seen < 40000) {
    const [dir, depth] = queue.shift();
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      seen++;
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const full = path.join(dir, e.name);
      const name = words(e.name).join(' ');
      const ext = path.extname(e.name).slice(1).toLowerCase();
      if (terms.every((t) => name.includes(t)) && (!exts.length || exts.includes(ext))) hits.push(full);
      if (e.isDirectory() && depth < 5) queue.push([full, depth + 1]);
    }
  }
  return hits;
}

function listed(paths) {
  const items = [];
  for (const p of paths) {
    if (junk(p)) continue;
    try {
      const st = fs.statSync(p);
      if (!st.isFile()) continue;
      items.push({
        path: p,
        name: path.basename(p),
        folder: path.basename(path.dirname(p)),
        time: st.mtimeMs,
      });
    } catch {
      // archivo eliminado o inaccesible
    }
  }
  items.sort((a, b) => b.time - a.time);
  const results = items.slice(0, LIMIT);
  for (const r of results) found.add(r.path);
  return results;
}

async function search(req = {}) {
  const payload = typeof req === 'string' ? { query: req, exts: [] } : (req || {});
  const terms = words(payload.query || '');
  const exts = Array.isArray(payload.exts) ? payload.exts.map((e) => String(e).toLowerCase()) : [];
  if (!terms.length && !exts.length) return [];
  const paths = await indexed(terms, exts);
  const results = listed(paths?.length ? paths : walked(terms, exts));
  return results.length || !paths?.length ? results : listed(walked(terms, exts));
}

async function open(file, { reveal = false } = {}) {
  const resolved = path.resolve(String(file || ''));
  const home = os.homedir();
  const isSafeUserPath = resolved.startsWith(home + path.sep) || resolved.startsWith('/run/media/');
  if (!found.has(file) && !found.has(resolved) && !isSafeUserPath) {
    throw new Error('Archivo no autorizado para abrir.');
  }
  if (reveal) {
    shell.showItemInFolder(resolved);
    return true;
  }
  const err = await shell.openPath(resolved);
  if (err) throw new Error(err);
  return true;
}

function grimCapture(file) {
  return new Promise((resolve) => {
    execFile('grim', [file], { timeout: 6000 }, (err) => {
      resolve(!err && fs.existsSync(file));
    });
  });
}

// Captura de pantalla guardada en Pictures/Screenshots (usando `grim` en Wayland/Niri o `desktopCapturer` como fallback)
async function screenshot(display) {
  let picturesDir;
  try {
    picturesDir = app.getPath('pictures');
  } catch {
    picturesDir = path.join(os.homedir(), 'Pictures');
  }
  const dir = path.join(picturesDir, 'Screenshots');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
  const file = path.join(dir, `Capri ${stamp}.png`);

  if (process.platform === 'linux') {
    const ok = await grimCapture(file);
    if (ok) {
      found.add(file);
      return { path: file, name: path.basename(file) };
    }
  }

  const d = display || screen.getPrimaryDisplay();
  const k = d.scaleFactor || 1;
  const size = { width: Math.round(d.bounds.width * k), height: Math.round(d.bounds.height * k) };
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
  const src = sources.find((s) => s.display_id === String(d.id)) || sources[0];
  if (!src || src.thumbnail.isEmpty()) throw new Error('No se pudo capturar la pantalla');
  fs.writeFileSync(file, src.thumbnail.toPNG());
  found.add(file);
  return { path: file, name: path.basename(file) };
}

module.exports = { search, open, screenshot };
