'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');

const DEFAULTS = {
  mode: 'full',          // 'only-view' vs 'full' (con IA, shell e IDE)
  aiProvider: 'gemini',  // 'gemini' | 'openrouter' | 'ollama'
  ollamaModel: null,     // modelo de Ollama preferido
  openrouterModel: null, // modelo de OpenRouter preferido
  apiKeys: {},           // { gemini: 'enc:...', openrouter: 'enc:...' }
  customUrl: '',         // URL personalizada OpenAI-compatible si se usa
  scale: 0.6,            // sprite scale, 0.6 ≈ 250px tall
  muted: false,
  volume: 0.7,
  lang: 'es',            // 100% español por defecto
  displayId: null,       // null = primary display
  follow: true,          // con varias pantallas, seguir el cursor
  wander: true,          // pasear cuando no pasa nada
  possess: true,         // poseer ventanas aleatoriamente
  jealous: true,         // celosa de otras IA (bond.js)
  closePages: true,      // cerrar las páginas de otras IA
  pcReact: true,         // reaccionar al estado del PC (pc.js)
  watchScreen: false,    // mirar la pantalla de vez en cuando (look.js)
  lookAsked: false,      // ya preguntó antes de activar watchScreen
  rest: 'corner',        // 'corner' | 'taskbar'
  claude: true,          // vigilar asistente de código (off = solo compañía)
  assistant: 'antigravity', // 'antigravity' | 'claude' | 'codex'
  welcomed: true,        // ya mostró bienvenida
  linked: false,         // recibió al menos un evento del asistente
  userName: '',          // cómo te llama Capri (Personalizarla…)
  persona: '',           // personalidad personalizada (Personalizarla…)
  myLines: [],           // frases tuyas que repite de vez en cuando
  memories: [],          // cosas que le pediste recordar
  reminders: [],         // recordatorios: [{ id, at, text, made }]
  bond: null,            // vínculo contigo: { xp, first, last, days, streak, caps }
  visible: true,
  compact: true,         // small widget box vs fullscreen
  layout: 'compact',     // 'compact' | 'overlay' | 'full-experience'
  theme: 'nightcity',    // 'nightcity' | 'classic'
  motion: 'auto',        // 'auto' | 'full' | 'reduced'
  motionAsked: false,
  render: 'auto',        // 'auto' | 'gl' | 'software'
  breaks: true,          // pausas de salud tras dos horas sin descanso (breaks.js)
  setups: {},            // setups guardados por nombre (setups.js)
  gameClose: [],         // apps a cerrar al activar el modo juego
  gameMode: null,        // estado activo del modo juego: { plan, closed, since }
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
