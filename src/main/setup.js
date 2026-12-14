'use strict';

// Configuración guiada sin terminal: detección/arranque/descarga de Ollama,
// almacenamiento cifrado de API keys (safeStorage) y páginas para obtener claves.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');
const { safeStorage } = require('electron');
const ollama = require('./ai/ollama');

const WIN = process.platform === 'win32';

// Modelos locales recomendados para Ollama
const MODELS = [
  { name: 'gemma3:4b', bytes: 3.3e9 },
  { name: 'llama3.2:1b', bytes: 1.3e9 },
  { name: 'llama3.2', bytes: 2.0e9 },
];

// Páginas oficiales para obtener API keys por proveedor soportado
const KEY_PAGES = {
  gemini: 'https://aistudio.google.com/apikey',
  openrouter: 'https://openrouter.ai/keys',
};

function which(cmd) {
  return new Promise((resolve) => {
    execFile(WIN ? 'where.exe' : 'which', [cmd], { windowsHide: true, timeout: 5000 }, (err, out) => (
      resolve(err ? null : String(out).split(/\r?\n/)[0].trim() || null)));
  });
}

function ollamaFiles() {
  const dir = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs', 'Ollama');
  return { app: path.join(dir, 'ollama app.exe'), cli: path.join(dir, 'ollama.exe') };
}

async function ollamaState() {
  const models = await ollama.models().catch(() => null);
  if (models) return { running: true, installed: true, models, winget: false };
  const [onPath, winget] = await Promise.all([which('ollama'), WIN ? which('winget') : null]);
  return {
    running: false,
    installed: (WIN && fs.existsSync(ollamaFiles().cli)) || Boolean(onPath),
    models: null,
    winget: Boolean(winget),
  };
}

function installOllama(onLine) {
  if (!WIN) return Promise.resolve({ ok: false, error: 'En Linux instala Ollama desde https://ollama.com/download' });
  return new Promise((resolve) => {
    const child = spawn('winget', [
      'install', '--id', 'Ollama.Ollama', '--exact', '--silent',
      '--accept-source-agreements', '--accept-package-agreements', '--disable-interactivity',
    ], { windowsHide: true });
    const read = (chunk) => String(chunk).split(/[\r\n]+/).map((l) => l.trim()).filter((l) => /[a-z]{3}/i.test(l)).forEach((l) => onLine?.(l));
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('error', (err) => resolve({ ok: false, error: err.message }));
    child.on('close', (code) => resolve({ ok: code === 0, code }));
  });
}

async function startOllama() {
  const { app, cli } = ollamaFiles();
  const run = (file, args) => spawn(file, args, { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
  if (WIN && fs.existsSync(app)) run(app, []);
  else run(WIN && fs.existsSync(cli) ? cli : 'ollama', ['serve']);
  for (let i = 0; i < 40; i++) {
    if (await ollama.models().catch(() => null)) return { ok: true };
    await new Promise((r) => setTimeout(r, 750));
  }
  return { ok: false, error: 'Ollama no respondió' };
}

async function pullModel(name, onProgress, signal) {
  const res = await fetch(`${ollama.base()}/api/pull`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: name, stream: true }),
    signal,
  });
  if (!res.ok) throw new Error(`Ollama respondió ${res.status}`);
  const pieces = new Map();
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of res.body) {
    buffer += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.error) throw new Error(msg.error);
      if (msg.digest && msg.total) pieces.set(msg.digest, { completed: msg.completed || 0, total: msg.total });
      let completed = 0;
      let total = 0;
      for (const p of pieces.values()) {
        completed += p.completed;
        total += p.total;
      }
      onProgress?.({ completed, total, status: msg.status });
      if (msg.status === 'success') return;
    }
  }
}

function launchThroughOllama(integration) {
  if (!WIN || !['claude', 'codex'].includes(integration)) return { ok: false };
  const { cli } = ollamaFiles();
  const command = `""${fs.existsSync(cli) ? cli : 'ollama'}" launch ${integration}"`;
  spawn('cmd.exe', ['/d', '/c', 'start', '"Capri"', 'cmd.exe', '/k', command], {
    detached: true, stdio: 'ignore', windowsVerbatimArguments: true,
  }).on('error', () => {}).unref();
  return { ok: true };
}

// Las API keys se cifran con safeStorage del sistema si está disponible; si no, texto plano local en config.json
function sealKey(key) {
  const clean = String(key || '').trim();
  if (!clean) return '';
  try {
    return safeStorage.isEncryptionAvailable()
      ? `enc:${safeStorage.encryptString(clean).toString('base64')}`
      : clean;
  } catch {
    return clean;
  }
}

function openKey(stored) {
  if (typeof stored !== 'string' || !stored) return '';
  if (!stored.startsWith('enc:')) return stored.trim();
  try {
    return safeStorage.decryptString(Buffer.from(stored.slice(4), 'base64')).trim();
  } catch {
    return '';
  }
}

const openKeys = (apiKeys = {}) => Object.fromEntries(
  Object.entries(apiKeys || {}).map(([id, v]) => [id, openKey(v)])
);

module.exports = {
  MODELS,
  KEY_PAGES,
  ollamaState,
  installOllama,
  startOllama,
  pullModel,
  launchThroughOllama,
  sealKey,
  openKey,
  openKeys,
};
