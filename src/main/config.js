'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');

const DEFAULTS = {
  mode: 'full',      // 'only-view' vs 'full' (con IA, shell e IDE)
  aiProvider: 'gemini', // 'gemini' | 'openrouter' | 'ollama'
  scale: 0.6,        // sprite scale, 0.6 ≈ 250px tall
  muted: false,
  volume: 0.7,
  lang: 'es',        // 100% español
  displayId: null,   // null = primary display
  wander: true,      // random teleports when idle
  possess: true,     // now and then she dives into the window she sits on and takes it over
  visible: true,
  compact: true,     // small widget box vs fullscreen
  layout: 'compact', // 'compact' | 'overlay' | 'full-experience'
  theme: 'nightcity', // 'nightcity' | 'classic'
  breaks: true,      // pausas de salud tras dos horas sin descanso (breaks.js)
  setups: {},        // setups guardados por nombre (setups.js)
  gameClose: [],     // apps a cerrar al activar el modo juego
  gameMode: null,    // estado activo del modo juego: { plan, closed, since }
};

let cache = null;

function file() {
  return path.join(app.getPath('userData'), 'config.json');
}

function load() {
  if (cache) return cache;
  try {
    cache = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(file(), 'utf8')) };
  } catch {
    cache = { ...DEFAULTS };
  }
  return cache;
}

function save(patch) {
  cache = { ...load(), ...patch };
  try {
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    fs.writeFileSync(file(), JSON.stringify(cache, null, 2));
  } catch (err) {
    console.error('[capri] could not save config:', err.message);
  }
  return cache;
}

module.exports = { load, save, DEFAULTS };
