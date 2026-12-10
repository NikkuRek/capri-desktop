'use strict';

// Gestión de ventanas y aplicaciones para Linux (Niri Wayland).
// Permite listar ventanas activas, buscar por nombre y cerrarlas a petición del usuario.

const { execSync, spawnSync } = require('node:child_process');
const bilingual = require('./bilingual');

const KEEP = new Set([
  'capri', 'electron', 'systemd', 'waybar', 'niri', 'noctalia', 'pipewire', 'wireplumber',
]);

function getNiriWindows() {
  try {
    const raw = execSync('niri msg --json windows', { encoding: 'utf8', timeout: 2000 });
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function list() {
  const windows = getNiriWindows();
  const apps = new Map();

  for (const win of windows) {
    const appId = String(win.app_id || win.title || '').trim();
    const nameLower = appId.toLowerCase();

    if (!appId || win.pid === process.pid || KEEP.has(nameLower)) continue;

    if (!apps.has(nameLower)) {
      apps.set(nameLower, {
        id: win.id,
        pid: win.pid,
        name: appId,
        process: appId,
        label: win.title || appId,
      });
    }
  }

  return [...apps.values()];
}

const simple = (text) => String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

async function find(wanted) {
  const normalizedWanted = bilingual.normalizeBilingualText(wanted);
  const key = simple(normalizedWanted);
  if (key.length < 2) return null;

  const apps = await list();
  const score = (app) => {
    const rawNames = [app.name, app.label].filter(Boolean);
    const names = rawNames.map(simple).filter(Boolean);
    const tokens = rawNames.flatMap((n) => String(n).toLowerCase().split(/[.\-_\s]+/)).map(simple).filter((t) => t.length >= 2);
    if (names.includes(key) || tokens.includes(key)) return 4;
    if (names.some((n) => n.startsWith(key) || key.startsWith(n))) return 3;
    if (key.length >= 3 && names.some((n) => n.includes(key) || key.includes(n))) return 2;
    const phonetic = Math.max(
      ...rawNames.map((n) => bilingual.bilingualMatchScore(normalizedWanted, n)),
      ...tokens.map((t) => bilingual.bilingualMatchScore(normalizedWanted, t))
    );
    if (phonetic >= 0.82) return 1 + phonetic;
    return 0;
  };

  const best = apps.map((app) => [score(app), app]).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0])[0];
  return best ? best[1] : null;
}

async function close(name, { force = false } = {}) {
  const app = await find(name);
  if (!app) {
    // Fallback por nombre de proceso si fue detectado por `ps` (upkeep.heavy)
    const rawName = String(name || '').trim();
    if (!rawName || KEEP.has(rawName.toLowerCase())) return { running: false };
    try {
      spawnSync('pkill', [force ? '-9' : '-15', '-i', rawName], { timeout: 1500 });
      const check = spawnSync('pgrep', ['-i', rawName], { timeout: 1000 });
      return { running: check.status === 0 };
    } catch {
      return { running: false };
    }
  }

  try {
    if (force && app.pid) {
      spawnSync('kill', ['-9', String(app.pid)], { timeout: 1000 });
    } else {
      // Intentar primero vía niri close-window
      if (app.id) {
        spawnSync('niri', ['msg', 'action', 'close-window', '--id', String(app.id)], { timeout: 1000 });
      } else if (app.pid) {
        spawnSync('kill', ['-15', String(app.pid)], { timeout: 1000 });
      }
    }

    // Esperar brevemente a que Niri procese el cierre
    await new Promise((r) => setTimeout(r, 250));
    const still = (await list()).some((a) => a.id === app.id);
    return { running: still };
  } catch (err) {
    console.error('[capri:apps] Error al cerrar app:', err.message);
    return { running: true, error: err.message };
  }
}

module.exports = { list, find, close };
