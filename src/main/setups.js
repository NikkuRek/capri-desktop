'use strict';

// Gestión de ventanas en Niri, Setups (espacios de trabajo guardados) y Modo Juego en CachyOS (system.js):
// - rescue: centra la columna activa en Niri y recupera ventanas flotantes
// - toScreen: mueve la columna de una aplicación a otro monitor con `niri msg action move-column-to-monitor`
// - remember / launchSetup / setupNames: guarda las aplicaciones abiertas, su workspace, índice de columna,
//   ancho de columna y nivel de volumen, y las relanza y organiza automáticamente en Niri
// - gameMode / setGameClose: activa el perfil de energía `performance` con `powerprofilesctl`, cierra las
//   aplicaciones en segundo plano indicadas y restaura todo al salir del modo juego

const fs = require('node:fs');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const apps = require('./apps');
const config = require('./config');
const launcher = require('./launcher');

const NOT_MINE = /^(capri|capri-desktop|electron)$/i;

const execBin = (file, args, timeout = 5000) => new Promise((resolve) => {
  execFile(file, args, { timeout, maxBuffer: 2 * 1024 * 1024 }, (err, stdout) => {
    resolve(err ? null : String(stdout || ''));
  });
});

async function niriAction(args) {
  const out = await execBin('niri', ['msg', 'action', ...args], 4000);
  return out !== null;
}

function resolveExe(pid) {
  if (!pid) return '';
  try {
    const exe = fs.readlinkSync(`/proc/${pid}/exe`);
    if (/\/electron(\d+)?$/i.test(exe) || /\/bash$|\/sh$|\/python/i.test(exe)) return '';
    return exe;
  } catch {
    return '';
  }
}

function prettyApp(appId) {
  const raw = String(appId || '').trim();
  if (!raw) return '';
  const parts = raw.replace(/\.desktop$/i, '').split('.');
  const last = parts[parts.length - 1] || raw;
  return last.charAt(0).toUpperCase() + last.slice(1);
}

async function getNiriOutputs() {
  const raw = await execBin('niri', ['msg', '--json', 'outputs'], 3000);
  if (!raw) return [];
  try {
    const map = JSON.parse(raw);
    return Object.values(map).sort(
      (a, b) => (a.logical?.x ?? 0) - (b.logical?.x ?? 0) || (a.logical?.y ?? 0) - (b.logical?.y ?? 0)
    );
  } catch {
    return [];
  }
}

async function getNiriWorkspaces() {
  const raw = await execBin('niri', ['msg', '--json', 'workspaces'], 3000);
  if (!raw) return [];
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function windows() {
  const [winRaw, workspaces] = await Promise.all([
    execBin('niri', ['msg', '--json', 'windows'], 3000),
    getNiriWorkspaces(),
  ]);
  if (!winRaw) return [];
  const wsMap = new Map(workspaces.map((ws) => [ws.id, ws]));

  try {
    const list = JSON.parse(winRaw);
    return list
      .filter((w) => w.pid !== process.pid && !NOT_MINE.test(String(w.app_id || '')))
      .map((w) => {
        const ws = wsMap.get(w.workspace_id);
        const proc = String(w.app_id || w.title || '').trim();
        return {
          id: w.id,
          pid: Number(w.pid) || 0,
          title: String(w.title || '').trim(),
          process: proc,
          label: prettyApp(proc) || String(w.title || '').trim(),
          path: resolveExe(w.pid),
          workspaceId: w.workspace_id,
          workspaceIdx: ws?.idx || 1,
          output: ws?.output || null,
          col: w.layout?.pos_in_scrolling_layout?.[0] || 1,
          width: Math.round(w.layout?.window_size?.[0] || 0),
          height: Math.round(w.layout?.window_size?.[1] || 0),
          floating: Boolean(w.is_floating),
          focused: Boolean(w.is_focused),
        };
      });
  } catch {
    return [];
  }
}

async function openApp(app) {
  // 1. Intentar con el lanzador inteligente de Capri (soporta .desktop, flatpak, binarios)
  const searchName = app.label || app.process;
  const item = await launcher.find(searchName).catch(() => null);
  if (item) {
    const res = await launcher.launch(item).catch(() => ({ ok: false }));
    if (res?.ok) return true;
  }
  // 2. Intentar por ruta ejecutable directa de /proc/<pid>/exe
  if (app.path && fs.existsSync(app.path)) {
    try {
      spawn(app.path, [], { cwd: path.dirname(app.path), detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
      return true;
    } catch {
      // ignore
    }
  }
  // 3. Fallback con niri msg action spawn
  if (app.process) {
    return niriAction(['spawn', '--', app.process.toLowerCase()]);
  }
  return false;
}

// --- Recuperar / centrar ventanas y mover entre monitores en Niri -------------------------------

async function rescue() {
  const all = await windows();
  if (!all.length) return { moved: [] };

  await niriAction(['close-overview']);
  const floating = all.filter((w) => w.floating);
  const moved = [];

  for (const w of floating) {
    await niriAction(['focus-window', '--id', String(w.id)]);
    await niriAction(['move-window-to-tiling']);
    moved.push(w.label || w.process);
  }

  const target = all.find((w) => w.focused) || all[0];
  if (target) {
    await niriAction(['focus-window', '--id', String(target.id)]);
    await niriAction(['center-column']);
    if (!moved.includes(target.label || target.process)) {
      moved.push(target.label || target.process);
    }
  }

  return { moved };
}

async function toScreen(name, index = null) {
  const outputs = await getNiriOutputs();
  if (outputs.length < 2) return { screens: outputs.length || 1 };

  const app = await apps.find(name).catch(() => null);
  if (!app) return { found: false, screens: outputs.length };

  const allWins = await windows();
  const win = allWins.find((w) => w.id === app.id || w.pid === app.pid || w.process.toLowerCase() === app.name.toLowerCase());
  if (!win) return { found: false, screens: outputs.length };

  const fromIdx = Math.max(0, outputs.findIndex((o) => o.name === win.output));
  const toIdx = Number.isInteger(index) && index >= 1 && index <= outputs.length
    ? index - 1
    : (fromIdx + 1) % outputs.length;
  const targetOutput = outputs[toIdx];

  await niriAction(['focus-window', '--id', String(win.id)]);
  const ok = await niriAction(['move-column-to-monitor', targetOutput.name]);
  return {
    name: win.label || app.name,
    found: ok,
    screens: outputs.length,
    screen: toIdx + 1,
  };
}

// --- Setups (espacios de trabajo guardados en Niri) ---------------------------------------------

const nameOf = (name) => String(name || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 30) || 'setup';

async function remember(name, volume) {
  const all = await windows();
  const kept = [];
  for (const w of all) {
    if (!w.process || kept.some((k) => k.process.toLowerCase() === w.process.toLowerCase())) continue;
    kept.push({
      process: w.process,
      label: w.label || w.process,
      path: w.path,
      workspaceIdx: w.workspaceIdx,
      output: w.output,
      col: w.col,
      width: w.width,
    });
  }
  const key = nameOf(name);
  config.save({
    setups: {
      ...(config.load().setups || {}),
      [key]: { apps: kept, volume, saved: Date.now() },
    },
  });
  return { name: key, apps: kept.map((k) => k.label || k.process) };
}

const setupOf = (name) => (config.load().setups || {})[nameOf(name)] || null;
const setupNames = () => Object.keys(config.load().setups || {});

async function launchSetup(name) {
  const setup = setupOf(name);
  if (!setup) return { missing: true, names: setupNames() };

  const current = await windows();
  const running = new Set(current.map((w) => w.process.toLowerCase()));

  for (const app of setup.apps) {
    if (!running.has(app.process.toLowerCase())) {
      await openApp(app);
    }
  }

  const placed = [];
  const until = Date.now() + 20000;
  let left = [...setup.apps];

  while (left.length && Date.now() < until) {
    const openWins = await windows();
    for (const app of [...left]) {
      const win = openWins.find((w) => w.process.toLowerCase() === app.process.toLowerCase());
      if (!win) continue;

      await niriAction(['focus-window', '--id', String(win.id)]);
      if (app.output) {
        await niriAction(['move-column-to-monitor', String(app.output)]);
      }
      if (Number.isInteger(app.workspaceIdx) && app.workspaceIdx >= 1) {
        await niriAction(['move-column-to-workspace', String(app.workspaceIdx)]);
      }
      if (Number.isInteger(app.col) && app.col >= 1) {
        await niriAction(['move-column-to-index', String(app.col)]);
      }
      if (Number.isFinite(app.width) && app.width >= 200) {
        await niriAction(['set-column-width', String(Math.round(app.width))]);
      }
      placed.push(app.label || app.process);
      left = left.filter((a) => a !== app);
    }
    if (left.length) await new Promise((r) => setTimeout(r, 1200));
  }

  return {
    name: nameOf(name),
    placed,
    failed: left.map((a) => a.label || a.process),
    volume: setup.volume,
  };
}

// --- Modo Juego en CachyOS (`powerprofilesctl` + cierre/reapertura de apps) ---------------------

async function getPowerProfile() {
  const out = await execBin('powerprofilesctl', ['get'], 3000);
  return out ? out.trim() : null;
}

async function setPowerProfile(profile) {
  if (!profile) return false;
  const out = await execBin('powerprofilesctl', ['set', String(profile)], 4000);
  return out !== null;
}

async function gameMode(on) {
  const state = config.load().gameMode;
  if (on) {
    if (state) return { ok: true, already: true };
    const before = await getPowerProfile();
    const plan = await setPowerProfile('performance');
    const closed = [];
    const openWins = await windows();

    for (const rawName of config.load().gameClose || []) {
      const app = await apps.find(rawName).catch(() => null);
      if (!app) continue;
      const win = openWins.find((w) => w.id === app.id || w.pid === app.pid);
      const res = await apps.close(app.name).catch(() => ({ running: true }));
      if (!res.running) {
        closed.push({
          name: win?.label || app.name,
          process: win?.process || app.name,
          path: win?.path || '',
        });
      }
    }

    config.save({ gameMode: { plan: before, closed, since: Date.now() } });
    return { ok: true, plan, closed: closed.map((c) => c.name) };
  }

  if (!state) return { ok: false, notOn: true };
  if (state.plan) await setPowerProfile(state.plan);

  const reopened = [];
  for (const c of state.closed || []) {
    if (await openApp({ process: c.process || c.name, label: c.name, path: c.path })) {
      reopened.push(c.name);
    }
  }
  config.save({ gameMode: null });
  return { ok: true, reopened };
}

function setGameClose(names) {
  const list = [...new Set(names.map((n) => String(n).trim().slice(0, 40)).filter((n) => n.length >= 2))].slice(0, 8);
  config.save({ gameClose: list });
  return { apps: list };
}

module.exports = {
  rescue,
  toScreen,
  remember,
  launchSetup,
  setupNames,
  gameMode,
  setGameClose,
};
