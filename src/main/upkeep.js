'use strict';

// Mantenimiento y cuidado del PC desde el chat de Capri (system.js):
// - Procesos más pesados ahora mismo (heavy) cruzados con ventanas de Niri
// - Espacio liberable: temporales antiguos, papelera XDG (~/.local/share/Trash) y descargas grandes (space, clean, trash)
// - Aplicaciones al inicio: ~/.config/autostart/*.desktop y spawn-at-startup en Niri (startup, setStartup)
// - Actualizaciones de paquetes en CachyOS: checkupdates, paru/yay (AUR) y flatpak (updates, updateAll)
// - Archivos duplicados en Imágenes/Videos/Descargas/Documentos/Escritorio (duplicates, trashDuplicates)
// - Diagnóstico paso a paso de conexión a Internet (internet)

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const dns = require('node:dns').promises;
const crypto = require('node:crypto');
const { execFile, exec, spawn } = require('node:child_process');
const { app, shell } = require('electron');

const OLD = 7 * 24 * 60 * 60 * 1000; // archivos temporales sin tocar en 7 días
const GB = 1024 ** 3;

// Procesos del sistema en Linux/CachyOS y Niri que nunca se ofrecen para cerrar
const SYSTEM = new Set([
  'systemd', 'init', 'kthreadd', 'kworker', 'ksoftirqd', 'migration', 'rcu_preempt', 'rcu_sched',
  'niri', 'waybar', 'xwayland', 'pipewire', 'pipewire-pulse', 'wireplumber', 'dbus-daemon', 'dbus-broker',
  'polkitd', 'rtkit-daemon', 'udisksd', 'upowerd', 'networkmanager', 'wpa_supplicant', 'bluetoothd',
  'sddm', 'gdm', 'seatd', 'logind', 'systemd-journald', 'systemd-udevd', 'systemd-logind', 'systemd-resolved',
  'xdg-desktop-portal', 'xdg-desktop-portal-gnome', 'xdg-desktop-portal-gtk', 'xdg-desktop-portal-wlr',
  ' mako', 'dunst', 'swaync', 'swww-daemon', 'hyprpaper', 'swaybg', 'wl-paste', 'wl-copy', 'grim',
  'capri', 'capri-desktop', 'electron', 'ps', 'sh', 'bash', 'zsh', 'fish',
]);

// Procesos de IA / IDE de Capri: se muestran si consumen, pero no se ofrece cerrarlos por accidente
const MINE = new Set(['ollama', 'ollama_llama_server', 'claude', 'codex', 'sherpa-onnx', 'antigravity-ide', 'antigravity']);

const execCmd = (cmd, timeout = 15000) => new Promise((resolve) => {
  exec(cmd, { timeout, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => resolve(err ? '' : String(stdout || '')));
});

const execBin = (file, args, timeout = 20000) => new Promise((resolve) => {
  execFile(file, args, { timeout, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => resolve(err ? null : String(stdout || '')));
});

// --- Qué está ralentizando el PC (heavy) --------------------------------------------------------

async function getNiriWindowMap() {
  const out = await execBin('niri', ['msg', '--json', 'windows'], 2500);
  if (!out) return new Map();
  try {
    const wins = JSON.parse(out);
    const byPid = new Map();
    for (const w of wins) {
      if (w.pid && w.pid !== process.pid) {
        byPid.set(Number(w.pid), {
          id: w.id,
          appId: String(w.app_id || '').trim(),
          title: String(w.title || '').trim(),
        });
      }
    }
    return byPid;
  } catch {
    return new Map();
  }
}

async function heavy() {
  const [psOut, niriByPid] = await Promise.all([
    execCmd('LC_ALL=C ps -eo pid,%cpu,rss,comm --no-headers'),
    getNiriWindowMap(),
  ]);

  const cores = Math.max(1, os.cpus().length);
  const grouped = new Map();

  for (const rawLine of psOut.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const m = /^(\d+)\s+([\d.]+)\s+(\d+)\s+(.+)$/.exec(line);
    if (!m) continue;
    const pid = Number(m[1]);
    if (!pid || pid === process.pid) continue;
    const rawCpu = parseFloat(m[2]) || 0;
    const rssBytes = (parseInt(m[3], 10) || 0) * 1024;
    const comm = m[4].trim();
    const commLower = comm.toLowerCase();

    if (
      SYSTEM.has(commLower) ||
      commLower.startsWith('kworker/') ||
      commLower.startsWith('systemd-') ||
      commLower.startsWith('xdg-')
    ) {
      continue;
    }

    const winInfo = niriByPid.get(pid);
    const key = (winInfo?.appId || comm).toLowerCase();
    const prev = grouped.get(key) || {
      name: winInfo?.appId || comm,
      label: winInfo?.appId || comm,
      cpu: 0,
      memory: 0,
      window: false,
    };

    prev.cpu += rawCpu / cores;
    prev.memory += rssBytes;
    if (winInfo) {
      prev.window = true;
      prev.name = winInfo.appId || prev.name;
      prev.label = winInfo.appId || winInfo.title || prev.label;
    }
    grouped.set(key, prev);
  }

  const rows = [...grouped.values()].filter((r) => r.cpu > 0.5 || r.memory > 150 * 1024 ** 2);
  const totalCpu = Math.min(100, Math.round(rows.reduce((sum, r) => sum + r.cpu, 0)));

  const busy = rows.filter((r) => r.cpu >= 5).sort((a, b) => b.cpu - a.cpu);
  const big = rows.filter((r) => !busy.includes(r)).sort((a, b) => b.memory - a.memory);

  const list = [...busy, ...big].slice(0, 3).map((r) => {
    const cleanLabel = String(r.label || r.name)
      .replace(/^org\.|^com\.|^net\.|^io\./i, '')
      .replace(/\.(desktop|exe|bin)$/i, '');
    const niceLabel = cleanLabel.charAt(0).toUpperCase() + cleanLabel.slice(1);
    return {
      name: r.name,
      label: niceLabel,
      cpu: Math.min(100, Math.round(r.cpu * 10) / 10),
      memory: r.memory,
      window: (r.window || !SYSTEM.has(r.name.toLowerCase())) && !MINE.has(r.name.toLowerCase()),
    };
  });

  return {
    apps: list,
    cpu: totalCpu,
    used: os.totalmem() - os.freemem(),
    total: os.totalmem(),
  };
}

// --- Liberar espacio (space, clean, trash) ------------------------------------------------------

const SAFE_CACHE_IGNORE = /^(mesa_shader_cache|nvidia|fontconfig|radv_builtin_shaders|vulkan|paru|yay|pip|pnpm|npm|cargo)/i;

function tempDirs() {
  const dirs = [os.tmpdir()];
  const userCache = path.join(os.homedir(), '.cache');
  if (fs.existsSync(userCache)) {
    try {
      for (const e of fs.readdirSync(userCache, { withFileTypes: true })) {
        if (e.isDirectory() && !SAFE_CACHE_IGNORE.test(e.name)) {
          dirs.push(path.join(userCache, e.name));
        }
      }
    } catch {
      // ignore
    }
  }
  return dirs;
}

async function walk(dir, keep, { depth = 8, max = 150000, ms = 25000 } = {}) {
  const found = [];
  const until = Date.now() + ms;
  let seen = 0;
  const uid = typeof process.getuid === 'function' ? process.getuid() : null;

  async function into(d, level) {
    if (level > depth || seen > max || Date.now() > until) return;
    let entries;
    try {
      entries = await fsp.readdir(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      seen++;
      if (e.isSymbolicLink()) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) {
        await into(p, level + 1);
      } else if (e.isFile()) {
        const s = await fsp.stat(p).catch(() => null);
        if (!s) continue;
        if (uid !== null && s.uid !== uid) continue;
        if (keep(p, s)) found.push({ path: p, name: e.name, size: s.size, mtime: s.mtimeMs });
      }
    }
  }
  await into(dir, 0);
  return found;
}

const oldTemp = async () => (
  await Promise.all(tempDirs().map((d) => walk(d, (_p, s) => Date.now() - s.mtimeMs > OLD, { depth: 5 })))
).flat();

function binDirs() {
  const xdgData = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  const trashFiles = path.join(xdgData, 'Trash', 'files');
  const dirs = [];
  if (fs.existsSync(trashFiles)) dirs.push(trashFiles);
  return dirs;
}

const binSize = async () => (
  await Promise.all(binDirs().map((d) => walk(d, () => true)))
).flat().reduce((sum, f) => sum + f.size, 0);

async function space() {
  const downloads = app.getPath('downloads');
  const [temp, bin, big] = await Promise.all([
    oldTemp(),
    binSize(),
    walk(downloads, (_p, s) => s.size >= 100 * 1024 ** 2, { depth: 2 }),
  ]);

  const by = new Map();
  const userCache = path.join(os.homedir(), '.cache');
  for (const f of temp) {
    const base = f.path.startsWith(userCache) ? userCache : os.tmpdir();
    const top = path.relative(base, f.path).split(path.sep)[0];
    if (top && !top.startsWith('..') && top !== path.basename(f.path)) {
      by.set(top, (by.get(top) || 0) + f.size);
    }
  }
  const sources = [...by]
    .filter(([, size]) => size >= 128 * 1024 ** 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([name, size]) => ({ name, size }));

  return {
    temp: temp.reduce((sum, f) => sum + f.size, 0),
    sources,
    bin,
    big: big.sort((a, b) => b.size - a.size).slice(0, 3).map(({ path: p, name, size }) => ({ path: p, name, size })),
  };
}

async function clean() {
  let freed = 0;
  for (const f of await oldTemp()) {
    if (await fsp.rm(f.path, { force: true }).then(() => true, () => false)) {
      freed += f.size;
    }
  }
  const binBefore = await binSize();
  if (binBefore > 0) {
    await execBin('gio', ['trash', '--empty'], 15000);
    const xdgData = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
    for (const sub of ['files', 'info']) {
      const dir = path.join(xdgData, 'Trash', sub);
      if (fs.existsSync(dir)) {
        const items = await fsp.readdir(dir).catch(() => []);
        for (const item of items) {
          await fsp.rm(path.join(dir, item), { recursive: true, force: true }).catch(() => {});
        }
      }
    }
    const binAfter = await binSize();
    freed += Math.max(0, binBefore - binAfter);
  }
  return { freed };
}

async function trash(file) {
  const downloads = path.resolve(app.getPath('downloads'));
  const p = path.resolve(String(file || ''));
  if (!p.startsWith(downloads + path.sep) || !fs.existsSync(p)) return { ok: false };
  const size = (await fsp.stat(p)).size;
  return shell.trashItem(p).then(() => ({ ok: true, size }), () => ({ ok: false }));
}

// --- Aplicaciones al inicio en CachyOS / Niri (startup, setStartup) -----------------------------

const NOT_LISTED = /^(capri|nm-applet|polkit|xdg-user-dirs|at-spi|gnome-keyring|ibus|fcitx|org\.kde\.polkit)/i;

async function startup() {
  const items = [];
  const autostartDir = path.join(os.homedir(), '.config', 'autostart');
  if (fs.existsSync(autostartDir)) {
    const files = await fsp.readdir(autostartDir).catch(() => []);
    for (const f of files) {
      if (!f.endsWith('.desktop')) continue;
      const full = path.join(autostartDir, f);
      const content = await fsp.readFile(full, 'utf8').catch(() => '');
      if (!content) continue;
      const nameMatch = /^Name=(.+)$/m.exec(content);
      const name = (nameMatch ? nameMatch[1].trim() : f.slice(0, -8));
      if (NOT_LISTED.test(name) || NOT_LISTED.test(f)) continue;
      const hidden = /^Hidden\s*=\s*true$/im.test(content) || /^X-GNOME-Autostart-enabled\s*=\s*false$/im.test(content);
      items.push({ name, file: full, where: 'user', on: !hidden });
    }
  }

  // También inspeccionamos spawn-at-startup en ~/.config/niri/config.kdl
  const niriCfg = path.join(os.homedir(), '.config', 'niri', 'config.kdl');
  if (fs.existsSync(niriCfg)) {
    const content = await fsp.readFile(niriCfg, 'utf8').catch(() => '');
    for (const rawLine of content.split(/\r?\n/)) {
      const m = /^\s*(\/\/)?\s*spawn-at-startup\s+"([^"]+)"/.exec(rawLine);
      if (!m) continue;
      const commented = Boolean(m[1]);
      const cmd = path.basename(m[2].trim());
      if (!cmd || NOT_LISTED.test(cmd) || items.some((i) => i.name.toLowerCase() === cmd.toLowerCase())) continue;
      items.push({ name: cmd, rawCmd: m[2], where: 'folder', on: !commented });
    }
  }

  return items;
}

async function setStartup(name, on) {
  const all = await startup();
  const item = all.find((s) => s.name === name);
  if (!item) return { ok: false };

  // Entrada en ~/.config/autostart/*.desktop
  if (item.file && fs.existsSync(item.file)) {
    let text = await fsp.readFile(item.file, 'utf8').catch(() => '');
    if (!text) return { ok: false };
    const hiddenVal = on ? 'false' : 'true';
    const enabledVal = on ? 'true' : 'false';
    if (/^Hidden\s*=/im.test(text)) {
      text = text.replace(/^Hidden\s*=.*$/im, `Hidden=${hiddenVal}`);
    } else {
      text = `${text.trimEnd()}\nHidden=${hiddenVal}\n`;
    }
    if (/^X-GNOME-Autostart-enabled\s*=/im.test(text)) {
      text = text.replace(/^X-GNOME-Autostart-enabled\s*=.*$/im, `X-GNOME-Autostart-enabled=${enabledVal}`);
    }
    await fsp.writeFile(item.file, text, 'utf8');
    return { ok: true };
  }

  // Entrada spawn-at-startup en ~/.config/niri/config.kdl
  const niriCfg = path.join(os.homedir(), '.config', 'niri', 'config.kdl');
  if (item.rawCmd && fs.existsSync(niriCfg)) {
    const content = await fsp.readFile(niriCfg, 'utf8').catch(() => '');
    const escaped = item.rawCmd.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`^(\\s*)(?:\\/\\/\\s*)?(spawn-at-startup\\s+"${escaped}".*)$`, 'm');
    if (re.test(content)) {
      const updated = content.replace(re, (_full, indent, rest) => `${indent}${on ? '' : '// '}${rest}`);
      await fsp.writeFile(niriCfg, updated, 'utf8');
      return { ok: true };
    }
  }

  return { ok: false };
}

// --- Actualizaciones de paquetes en CachyOS (checkupdates + paru + flatpak) ---------------------

async function updates() {
  const [repoOut, aurOut, flatpakOut] = await Promise.all([
    execBin('checkupdates', [], 45000),
    execBin('paru', ['-Qua'], 30000),
    execBin('flatpak', ['remote-ls', '--updates', '--columns=name,application,version'], 25000),
  ]);

  if (repoOut === null && aurOut === null && flatpakOut === null) return null;

  const list = [];
  const seen = new Set();

  for (const src of [repoOut || '', aurOut || '']) {
    for (const line of src.split(/\r?\n/)) {
      // Formato: "paquete 1.0-1 -> 1.1-1"
      const m = /^(\S+)\s+(\S+)\s+->\s+(\S+)/.exec(line.trim());
      if (m && !seen.has(m[1])) {
        seen.add(m[1]);
        list.push({ name: m[1], id: m[1], version: m[2], available: m[3] });
      }
    }
  }

  for (const line of (flatpakOut || '').split(/\r?\n/)) {
    const parts = line.trim().split(/\t+/);
    if (parts.length >= 2 && parts[0] && !seen.has(parts[0])) {
      seen.add(parts[0]);
      list.push({ name: parts[0], id: parts[1], version: '', available: parts[2] || 'nueva' });
    }
  }

  return list;
}

async function updateAll(onStep = () => {}) {
  onStep({ at: 1, of: 2, id: 'flatpak' });
  await execBin('flatpak', ['update', '-y', '--noninteractive'], 10 * 60 * 1000);

  // Para paquetes del sistema/AUR en CachyOS, abrimos una terminal interactiva con paru -Syu
  onStep({ at: 2, of: 2, id: 'paru -Syu' });
  const terms = [
    ['alacritty', ['-e', 'paru', '-Syu']],
    ['kitty', ['paru', '-Syu']],
    ['foot', ['paru', '-Syu']],
    ['konsole', ['-e', 'paru', '-Syu']],
  ];
  for (const [bin, args] of terms) {
    const exists = await execBin('which', [bin], 2000);
    if (exists) {
      await new Promise((resolve) => {
        const child = spawn(bin, args, { stdio: 'ignore' });
        child.on('close', () => resolve());
        child.on('error', () => resolve());
      });
      break;
    }
  }

  const left = await updates();
  return { left: (left || []).slice(0, 6).map((u) => u.name) };
}

// --- Archivos duplicados (duplicates, trashDuplicates) ------------------------------------------

const MEDIA = /\.(jpe?g|png|gif|webp|heic|heif|bmp|tiff?|dng|cr2|nef|arw|raw|mp4|mov|avi|mkv|m4v|3gp|webm)$/i;

function folderOf(where) {
  const base = {
    pictures: [app.getPath('pictures')],
    videos: [app.getPath('videos')],
    downloads: [app.getPath('downloads')],
    documents: [app.getPath('documents')],
    desktop: [app.getPath('desktop')],
  }[where] || [];
  return [...new Set(base.map((d) => path.resolve(d)))].filter((d) => fs.existsSync(d));
}

const hashOf = (file, bytes) => new Promise((resolve) => {
  const hash = crypto.createHash('sha1');
  fs.createReadStream(file, bytes ? { end: bytes - 1 } : {})
    .on('data', (c) => hash.update(c))
    .on('end', () => resolve(hash.digest('hex')))
    .on('error', () => resolve(null));
});

function groups(list, key) {
  const map = new Map();
  for (const item of list) {
    const k = key(item);
    if (k == null) continue;
    map.set(k, [...(map.get(k) || []), item]);
  }
  return [...map.values()].filter((g) => g.length > 1);
}

const withKey = async (list, key) => Promise.all(list.map(async (f) => ({ ...f, key: await key(f) })));

let lastLook = null;
const FRESH = 10 * 60 * 1000;

async function duplicates(where = 'pictures', onStep = () => {}) {
  const media = where === 'pictures' || where === 'videos';
  const files = (
    await Promise.all(
      folderOf(where).map((d) => walk(d, (p, s) => s.size >= 10 * 1024 && (!media || MEDIA.test(p)), { ms: 60000 }))
    )
  ).flat();
  const bySize = groups(files, (f) => f.size);
  const groupsFound = [];
  let done = 0;
  for (const same of bySize) {
    for (const start of groups(await withKey(same, (f) => hashOf(f.path, 64 * 1024)), (f) => f.key)) {
      for (const whole of groups(await withKey(start, (f) => hashOf(f.path)), (f) => f.key)) {
        groupsFound.push({
          size: whole[0].size,
          files: whole.sort((a, b) => a.mtime - b.mtime).map((f) => f.path),
        });
      }
    }
    onStep({ at: ++done, of: bySize.length });
  }
  lastLook = { where, at: Date.now(), groups: groupsFound };
  return groupsFound;
}

async function trashDuplicates(where) {
  const look = lastLook?.where === where && Date.now() - lastLook.at < FRESH
    ? lastLook.groups
    : await duplicates(where);
  let count = 0;
  let freed = 0;
  for (const group of look) {
    if (!group.files.every((f) => fs.statSync(f, { throwIfNoEntry: false })?.size === group.size)) continue;
    for (const copy of group.files.slice(1)) {
      if (await shell.trashItem(copy).then(() => true, () => false)) {
        count++;
        freed += group.size;
      }
    }
  }
  return { count, freed };
}

// --- Diagnóstico de Internet en Linux/CachyOS (internet) ----------------------------------------

const tcp = (host, port, ms = 2500) => new Promise((resolve) => {
  const socket = net.connect({ host, port });
  const end = (ok) => {
    socket.destroy();
    resolve(ok);
  };
  socket.setTimeout(ms, () => end(false));
  socket.on('connect', () => end(true)).on('error', () => end(false));
});

const pings = (host) => new Promise((resolve) => {
  execFile('ping', ['-c', '1', '-W', '2', host], { timeout: 4000 }, (err, out) => {
    resolve(!err || /ttl=/i.test(String(out)));
  });
});

function localIp() {
  return Object.entries(os.networkInterfaces())
    .filter(([name]) => !/virtual|vethernet|vmware|loopback|vbox|wsl|hyper-v|docker|br-|veth|virbr|tun|tap/i.test(name))
    .flatMap(([, list]) => list || [])
    .find((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))?.address || null;
}

async function defaultGateway() {
  const out = await execBin('ip', ['-j', 'route', 'show', 'default'], 3000);
  if (!out) return '';
  try {
    const routes = JSON.parse(out);
    return routes[0]?.gateway || '';
  } catch {
    return '';
  }
}

async function internet() {
  if (!localIp()) return { problem: 'offline' };
  const gateway = await defaultGateway();
  const out = (await tcp('1.1.1.1', 443)) || (await tcp('8.8.8.8', 443));
  if (!out) return { problem: gateway && !(await pings(gateway)) ? 'box' : 'isp' };

  const named = () => dns.lookup('nmcheck.gnome.org').then(() => true, () => false);
  if (!(await named())) {
    await execBin('resolvectl', ['flush-caches'], 3000);
    return { problem: 'dns', fixed: await named() };
  }

  const page = await fetch('http://nmcheck.gnome.org/check_network_status.txt', {
    redirect: 'manual',
    signal: AbortSignal.timeout(5000),
  }).then((r) => r.text(), () => null);
  return { problem: page == null || page.trim() === 'NetworkManager is online' ? null : 'portal' };
}

module.exports = {
  heavy,
  space,
  clean,
  trash,
  startup,
  setStartup,
  updates,
  updateAll,
  duplicates,
  trashDuplicates,
  internet,
  GB,
};
