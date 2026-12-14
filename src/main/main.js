'use strict';

const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const {
  app, BrowserWindow, Tray, Menu, ipcMain, screen, protocol, net, shell, globalShortcut, nativeImage, session, clipboard, powerMonitor,
} = require('electron');

app.commandLine.appendSwitch('remote-debugging-port', '9222');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const config = require('./config');

function applyRender() {
  const { render } = config.load();
  if (render === 'gl') app.commandLine.appendSwitch('use-angle', 'gl');
  if (render === 'software') {
    app.disableHardwareAcceleration();
    app.commandLine.appendSwitch('enable-unsafe-swiftshader');
  }
}
applyRender();
const { TRAY, LANGS } = require('./labels');
const { startWindowWatch } = require('./windows');
const commands = require('./commands');
const launcher = require('./launcher');
const { loadEnv } = require('./env');
const ai = require('./ai');
const apps = require('./apps');
const files = require('./files');
const system = require('./system');
const tasks = require('./tasks');
const setup = require('./setup');
const demoSteps = require('../../scripts/demo-sequence');
const { createBridge, DEFAULT_PORT } = require('./bridge');

const ROOT = path.resolve(__dirname, '..', '..');
const PORT = Number(process.env.CAPRI_BRIDGE_PORT) || DEFAULT_PORT;
const OLLAMA_SITE = 'https://ollama.com/download';
loadEnv(ROOT);
const DEV = process.argv.includes('--dev');
const SOUND_EXT = /\.(mp3|wav|ogg|m4a)$/i;
const WATCH_ASSISTANTS = {
  antigravity: 'Antigravity IDE',
  claude: 'Claude Code',
  codex: 'Codex',
};

protocol.registerSchemesAsPrivileged([
  { scheme: 'capri', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

let overlay = null;
let tray = null;
let trayMenu = null;
let windowWatch = null;
let lastWindows = null;
let bridgeServer = null;
let demoTimer = null;
let demoWin = null;
let ollamaModels = null;
let ollamaCloud = { free: [], account: null };

const userSoundsDir = () => path.join(app.getPath('userData'), 'sounds');
const memoryFile = () => path.join(app.getPath('userData'), 'memory.json');
function readMemory() {
  try {
    return JSON.parse(fs.readFileSync(memoryFile(), 'utf8'));
  } catch {
    return {};
  }
}
function saveMemory(patch) {
  try {
    fs.writeFileSync(memoryFile(), JSON.stringify({ ...readMemory(), ...patch }, null, 2));
  } catch (err) {
    console.error('[capri] no se pudo guardar memoria:', err.message);
  }
}

const snaps = new Map();
async function snapScreen() {
  try {
    const { execSync } = require('child_process');
    const b64 = execSync('grim -t jpeg - | base64', { timeout: 3500, maxBuffer: 12 * 1024 * 1024 })
      .toString('utf8').replace(/\s+/g, '');
    if (b64) return b64;
  } catch { }
  const { desktopCapturer } = require('electron');
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1280, height: 720 } });
  const src = sources[0];
  if (!src || src.thumbnail.isEmpty()) throw new Error('No se pudo capturar la pantalla');
  return src.thumbnail.toJPEG(75).toString('base64');
}

async function sayAboutSnap({ id, persona, prompt }) {
  const image = snaps.get(id);
  snaps.delete(id);
  if (!image) return { ok: false, error: 'La captura de pantalla expiró' };
  const cfg = config.load();
  const provider = ai.resolveProvider(cfg);
  if (provider === 'gemini') {
    const apiKey = ai.gemini.getApiKey();
    if (!apiKey) return { ok: false, code: 'noai', error: 'Falta GEMINI_API_KEY en .env' };
    const model = ai.gemini.getModel();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    const payload = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: `${persona || ''}\n\n${prompt || ''}` },
            { inlineData: { mimeType: 'image/jpeg', data: image } }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 1024,
        thinkingConfig: ai.gemini.buildThinkingConfig(model)
      }
    };
    try {
      let res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.status === 400) {
        const errorBody = await res.clone().text().catch(() => '');
        if (errorBody.includes('thinkingConfig') || errorBody.includes('thinkingBudget') || errorBody.includes('thinkingLevel')) {
          delete payload.generationConfig.thinkingConfig;
          res = await fetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload)
          });
        }
      }
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        return { ok: false, error: err.error?.message || `HTTP ${res.status}`, model };
      }
      const data = await res.json();
      const text = ai.gemini.extractResponseText(data);
      return { ok: true, text, model };
    } catch (err) {
      return { ok: false, error: err.message, model };
    }
  } else if (provider === 'openrouter') {
    return ai.openrouter.vision({ persona, prompt, imageBase64: image, model: cfg.openrouterModel });
  } else {
    return { ok: false, code: 'novision', model: 'Ollama Llama 3' };
  }
}

// capri://app/...        -> files of this repo
// capri://usersounds/... -> the user's own sound overrides
function serveProtocol() {
  protocol.handle('capri', (request) => {
    const url = new URL(request.url);
    const base = url.host === 'usersounds' ? userSoundsDir() : ROOT;
    const target = path.resolve(base, '.' + decodeURIComponent(url.pathname));
    if (target !== base && !target.startsWith(base + path.sep)) {
      return new Response('forbidden', { status: 403 });
    }
    return net.fetch(pathToFileURL(target).toString());
  });
}

function displays() {
  const real = screen.getAllDisplays();
  if (!DEV || process.env.CAPRI_SCREENS !== '2' || real.length > 1) return real;
  const d = screen.getPrimaryDisplay();
  const half = (r, i) => ({ x: r.x + Math.floor(r.width / 2) * i, y: r.y, width: Math.floor(r.width / 2), height: r.height });
  return [0, 1].map((i) => ({ ...d, id: d.id * 10 + i + 1, bounds: half(d.bounds, i), workArea: half(d.workArea, i), size: { width: Math.floor(d.size.width / 2), height: d.size.height } }));
}

function displayAt(p) {
  const all = displays();
  const inside = all.find(({ bounds: b }) => p.x >= b.x && p.y >= b.y && p.x < b.x + b.width && p.y < b.y + b.height);
  if (inside) return inside;
  const near = screen.getDisplayNearestPoint(p);
  return all.find((d) => d.id === near.id) || all[0];
}

function targetDisplay() {
  const { displayId } = config.load();
  const all = displays();
  return all.find((d) => d.id === displayId) || all.find((d) => d.id === screen.getPrimaryDisplay().id) || all[0];
}

let isOverlayExpanded = false;

function compactDimensions(scale = 0.6, expanded = false) {
  const s = typeof scale === 'number' && scale > 0 ? scale : 0.6;
  if (expanded) {
    const w = Math.round(Math.max(480, 360 + 160 * s));
    const h = Math.round(Math.max(440, 340 + 180 * s));
    return { width: w, height: h };
  }
  // Dimensiones que cubren la silueta completa de Capri (352x532 con padding) sin recortar
  const w = Math.round(352 * s + 24);
  const h = Math.round(532 * s + 24);
  return { width: w, height: h };
}

function resolveLayout(cfg = config.load()) {
  if (cfg.layout === 'compact' || cfg.layout === 'overlay' || cfg.layout === 'full-experience') {
    return cfg.layout;
  }
  return cfg.compact ? 'compact' : 'overlay';
}

function targetBounds() {
  const td = targetDisplay();
  const { workArea, bounds } = td;
  const cfg = config.load();
  const layout = resolveLayout(cfg);

  if (!cfg.visible) {
    // Modo chip ultra-compacto: apenas un pequeño icono en la esquina inferior izquierda
    const w = 76;
    const h = 96;
    return {
      x: workArea.x + 16,
      y: workArea.y + workArea.height - h - 16,
      width: w,
      height: h,
      gap: 0,
    };
  }

  if (layout === 'full-experience') {
    return {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      gap: 0,
    };
  }

  if (layout === 'compact') {
    const dims = compactDimensions(cfg.scale, isOverlayExpanded);
    const w = Math.min(dims.width, workArea.width);
    const h = Math.min(dims.height, workArea.height);
    return {
      x: workArea.x + 16,
      y: workArea.y + workArea.height - h - 16,
      width: w,
      height: h,
      gap: 0,
    };
  }

  const area = cfg.rest === 'taskbar' ? { ...bounds, y: bounds.y + 1, height: bounds.height - 1 } : workArea;
  const gap = area.y + area.height - (workArea.y + workArea.height);
  return { ...area, gap };
}

function overlayArea() {
  const b = targetBounds();
  return { area: { x: b.x, y: b.y, width: b.width, height: b.height }, gap: b.gap || 0 };
}

function findNiriOutputForDisplay(display, outputs) {
  if (!display || !outputs) return null;
  const match = Object.entries(outputs).find(([_, out]) =>
    Math.abs(out.logical.x - display.bounds.x) < 5 && Math.abs(out.logical.y - display.bounds.y) < 5
  );
  return match ? match[0] : null;
}

function syncNiriWindowPosition(targetX, targetY, targetDisplay) {
  if (process.platform !== 'linux') return;
  try {
    const { spawnSync } = require('node:child_process');
    const rawWins = spawnSync('niri', ['msg', '--json', 'windows'], { encoding: 'utf8', timeout: 1000 }).stdout;
    if (!rawWins) return;
    const wins = JSON.parse(rawWins);
    const capriWin = wins.find((w) => w.title === 'Capri');
    if (!capriWin) return;

    if (targetDisplay) {
      const rawOutputs = spawnSync('niri', ['msg', '--json', 'outputs'], { encoding: 'utf8', timeout: 1000 }).stdout;
      const outputs = rawOutputs ? JSON.parse(rawOutputs) : {};
      const targetOutput = findNiriOutputForDisplay(targetDisplay, outputs);
      if (targetOutput) {
        const rawWs = spawnSync('niri', ['msg', '--json', 'workspaces'], { encoding: 'utf8', timeout: 1000 }).stdout;
        const workspaces = rawWs ? JSON.parse(rawWs) : [];
        const currentWs = workspaces.find((w) => w.id === capriWin.workspace_id);
        if (currentWs && currentWs.output !== targetOutput) {
          spawnSync('niri', ['msg', 'action', 'move-window-to-monitor', '--id', String(capriWin.id), targetOutput], { timeout: 1000 });
        }
      }
    }

    const localTargetX = targetDisplay ? Math.round(targetX - targetDisplay.bounds.x) : Math.round(targetX);
    const localTargetY = targetDisplay ? Math.round(targetY - targetDisplay.bounds.y) : Math.round(targetY);

    const rawAfter = spawnSync('niri', ['msg', '--json', 'windows'], { encoding: 'utf8', timeout: 1000 }).stdout;
    const updatedWin = (rawAfter ? JSON.parse(rawAfter) : []).find((w) => w.id === capriWin.id) || capriWin;

    if (!updatedWin.layout?.tile_pos_in_workspace_view) return;
    const [currentX, currentY] = updatedWin.layout.tile_pos_in_workspace_view;
    const dx = Math.round(localTargetX - currentX);
    const dy = Math.round(localTargetY - currentY);
    if (dx !== 0 || dy !== 0) {
      const signX = dx >= 0 ? `+${dx}` : `${dx}`;
      const signY = dy >= 0 ? `+${dy}` : `${dy}`;
      spawnSync('niri', ['msg', 'action', 'move-floating-window', '--id', String(updatedWin.id), '-x', signX, '-y', signY], { timeout: 1000 });
    }
  } catch {
    // Omitir si no es Niri
  }
}

function fitOverlay() {
  if (!overlay) return;
  const { area, gap } = overlayArea();
  overlay.setBounds(area);
  if (process.platform === 'linux' && typeof overlay.setShape === 'function' && resolveLayout() === 'full-experience') {
    try {
      overlay.setShape([{ x: 0, y: 0, width: area.width, height: area.height }]);
    } catch {}
  }
  overlay.webContents.send('overlay:resize', { width: area.width, height: area.height, gap });
  if (process.platform === 'linux') {
    syncNiriWindowPosition(area.x, area.y, targetDisplay());
  }
}

function moveOverlay(id) {
  if (!displays().some((d) => d.id === id)) return null;
  config.save({ displayId: id });
  fitOverlay();
  const { area } = overlayArea();
  overlay.setBounds(area);
  if (process.platform === 'linux') {
    syncNiriWindowPosition(area.x, area.y, targetDisplay());
  }
  windowWatch?.refresh();
  rebuildTray();
  sendCommand('screens');
  return area;
}

function rearmOverlay() {
  if (!overlay || overlay.isDestroyed()) return;
  const isFullExp = resolveLayout() === 'full-experience';
  if (process.platform !== 'linux') {
    overlay.setIgnoreMouseEvents(false);
    if (!isFullExp) overlay.setIgnoreMouseEvents(true, { forward: true });
  }
  overlay.setAlwaysOnTop(true, 'screen-saver');
  fitOverlay();
  windowWatch?.refresh();
  sendCommand('rearmed');
}

function createOverlay() {
  const { area } = overlayArea();
  overlay = new BrowserWindow({
    title: 'Capri',
    ...area,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    resizable: true,
    minWidth: 48,
    minHeight: 48,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    alwaysOnTop: true,
    type: process.platform === 'win32' ? 'toolbar' : undefined,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });

  overlay.setAlwaysOnTop(true, 'screen-saver');
  if (process.platform !== 'linux' && resolveLayout() !== 'full-experience') {
    overlay.setIgnoreMouseEvents(true, { forward: true });
  }

  overlay.loadURL('capri://app/src/renderer/index.html');
  overlay.once('ready-to-show', () => {
    fitOverlay();
    overlay.showInactive();
  });
  overlay.webContents.on('render-process-gone', (_e, details) => {
    console.error('[capri] renderer gone:', details.reason);
  });
  overlay.webContents.on('did-fail-load', (_e, errorCode, errorDescription, validatedURL) => {
    console.error(`[capri] failed to load ${validatedURL}: ${errorDescription} (${errorCode})`);
  });
  overlay.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    const src = sourceId ? String(sourceId).split('/').pop() : 'renderer';
    if (DEV || level >= 2) {
      console.log(`[renderer:${level}] ${message} (${src}:${line})`);
    }
  });

  if (DEV && process.env.CAPRI_DEVTOOLS) {
    overlay.webContents.openDevTools({ mode: 'detach' });
  }
}

function sendCommand(name, payload = {}) {
  overlay?.webContents.send('capri:command', { name, ...payload });
}

// Ctrl+Alt+C: she folds herself away into her biochip in the corner, or comes back out
function toggleVisible(force) {
  const visible = typeof force === 'boolean' ? force : !config.load().visible;
  config.save({ visible });
  fitOverlay();
  overlay?.showInactive();
  sendCommand('stow', { on: !visible });
  overlay?.webContents.send('capri:config', rendererConfig());
  rebuildTray();
}

function setLayout(nextLayout) {
  const valid = ['compact', 'overlay', 'full-experience'];
  const layout = valid.includes(nextLayout) ? nextLayout : 'compact';
  const patch = { layout, compact: layout === 'compact' };
  if (layout === 'full-experience') {
    patch.visible = true;
  }
  config.save(patch);
  fitOverlay();
  if (process.platform !== 'linux' && overlay && !overlay.isDestroyed()) {
    if (layout === 'full-experience') overlay.setIgnoreMouseEvents(false);
    else overlay.setIgnoreMouseEvents(true, { forward: true });
  }
  overlay?.showInactive();
  rebuildTray();
  const cfg = rendererConfig();
  overlay?.webContents.send('capri:config', cfg);
  return cfg;
}

function toggleCompact(force) {
  if (typeof force === 'boolean') {
    return setLayout(force ? 'compact' : 'overlay');
  }
  const order = ['compact', 'overlay', 'full-experience'];
  const cur = resolveLayout();
  const next = order[(order.indexOf(cur) + 1) % order.length];
  return setLayout(next);
}

function resolveLang() {
  return 'es';
}

function rendererConfig() {
  const { apiKeys, ...cfg } = config.load();
  const layout = resolveLayout(cfg);
  return {
    ...cfg,
    keys: Object.keys(apiKeys || {}),
    provider: ai.resolveProvider(cfg),
    assistant: cfg.assistant || 'antigravity',
    layout,
    compact: layout === 'compact',
    lang: resolveLang(cfg.lang),
    langSetting: cfg.lang,
    floorGap: overlayArea().gap,
  };
}

function playDemo() {
  clearTimeout(demoTimer);
  const steps = demoSteps(resolveLang(config.load().lang));
  let i = 0;
  const next = () => {
    if (i >= steps.length) return;
    const [delay, evt] = steps[i++];
    demoTimer = setTimeout(() => {
      overlay?.webContents.send('claude:event', evt);
      next();
    }, delay);
  };
  next();
}

const DEMO_TERMINAL = `<body style="margin:0;background:#14101c;color:#8f8aa3;font:13px/1.7 Consolas,monospace;padding:14px 18px">
<div style="color:#36ff7a">~/night-city-api $ npm test -- gigs</div>
<div>&nbsp;&nbsp;GET /gigs</div><div style="color:#36ff7a">&nbsp;&nbsp;&nbsp;&nbsp;✓ returns 20 items per page</div>
<div style="color:#36ff7a">&nbsp;&nbsp;&nbsp;&nbsp;✓ paginates with a cursor</div><div style="color:#36ff7a">&nbsp;&nbsp;&nbsp;&nbsp;✓ rejects a bad cursor</div>
<div>&nbsp;&nbsp;6 passing (212ms)</div><div style="color:#36ff7a">~/night-city-api $ _</div></body>`;

function demoWindow(open) {
  demoWin?.destroy();
  demoWin = null;
  if (!open || !overlay || overlay.isDestroyed()) return false;
  const b = overlay.getBounds();
  demoWin = new BrowserWindow({
    x: Math.round(b.x + b.width * 0.5 - 310),
    y: Math.round(b.y + b.height * 0.42),
    width: 620,
    height: 300,
    show: false,
    alwaysOnTop: true,
    title: 'night-city-api — npm test',
    backgroundColor: '#14101c',
    autoHideMenuBar: true,
  });
  demoWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(DEMO_TERMINAL)}`);
  demoWin.once('ready-to-show', () => demoWin?.showInactive());
  demoWin.on('closed', () => { demoWin = null; });
  return true;
}

async function refreshOllamaModels() {
  try {
    ollamaModels = await ai.ollama.models();
    const account = await ai.ollama.account().catch(() => null);
    const free = account?.name ? await ai.ollama.freeModels().catch(() => []) : [];
    ollamaCloud = { free, account };
  } catch {
    ollamaModels = null;
    ollamaCloud = { free: [], account: null };
  }
  rebuildTray();
  return ollamaModels;
}

function forgetChats() {
  saveMemory({ history: [] });
  overlay?.webContents.send('chat:forget');
  sendCommand('forget');
}

async function pickProvider(provider) {
  updateConfig({ aiProvider: provider });
  if (provider === 'ollama') {
    await refreshOllamaModels();
    return;
  }
  const hasKey = provider === 'gemini'
    ? Boolean(ai.gemini.getApiKey())
    : provider === 'openrouter'
      ? Boolean(ai.openrouter.getApiKey())
      : true;
  if (!hasKey) {
    sendCommand('setupKey');
  }
}

function updateConfig(patch) {
  config.save(patch);
  fitOverlay();
  if ('rest' in patch) {
    windowWatch?.refresh();
  }
  const cfg = rendererConfig();
  overlay?.webContents.send('capri:config', cfg);

  if (cfg.mode === 'only-view') {
    if (bridgeServer) {
      bridgeServer.close();
      bridgeServer = null;
    }
  } else {
    if (!bridgeServer) {
      bridgeServer = createBridge({
        onEvent: (event) => {
          overlay?.webContents.send('ide:event', event);
        },
        onCommand: (cmd) => {
          const name = cmd.name || cmd.command;
          if (name === 'visible' || name === 'toggle-visible') toggleVisible();
          else if (name === 'compact' || name === 'toggle-compact') toggleCompact();
          else if (name === 'full-experience') setLayout('full-experience');
          else if (name === 'layout' && cmd.layout) setLayout(cmd.layout);
          else if (name) sendCommand(name, cmd.payload || cmd);
        },
      });
    }
  }

  rebuildTray();
  return cfg;
}

function rebuildTray() {
  if (!tray) return;
  const cfg = config.load();
  const lang = resolveLang(cfg.lang);
  const t = TRAY[lang] || TRAY.es;

  const screenList = displays();
  const current = targetDisplay().id;
  const isFull = cfg.mode !== 'only-view';
  const activeProvider = ai.resolveProvider(cfg);

  // Vínculo contigo (bond.js): 1000 xp = 100 %
  const xp = cfg.bond?.xp || 0;
  const stage = [0, 100, 300, 550, 850].filter((at) => xp >= at).length - 1;

  // Recordatorios guardados (reminders.js), los más próximos primero
  const reminders = [...(cfg.reminders || [])].sort((a, b) => a.at - b.at);
  const when = (at) => {
    const d = new Date(at);
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    if (sameDay) {
      return new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(d);
    }
    const diffDays = (d.getTime() - now.getTime()) / (24 * 3600 * 1000);
    return new Intl.DateTimeFormat(lang, diffDays <= 6
      ? { weekday: 'short', hour: '2-digit', minute: '2-digit' }
      : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
  };
  const cancelReminder = (id) => updateConfig({ reminders: (config.load().reminders || []).filter((r) => r.id !== id) });

  let niriOutputs = {};
  if (process.platform === 'linux') {
    try {
      const { spawnSync } = require('node:child_process');
      const raw = spawnSync('niri', ['msg', '--json', 'outputs'], { encoding: 'utf8', timeout: 500 }).stdout;
      if (raw) niriOutputs = JSON.parse(raw);
    } catch { }
  }

  const activeOllamaModel = cfg.ollamaModel || process.env.OLLAMA_MODEL || ollamaModels?.[0] || 'llama3.2:1b';
  const aiModelSubmenu = [
    { label: t.aiSetup, click: () => sendCommand('setupChat') },
    { type: 'separator' },
    {
      label: t.providerGemini,
      type: 'radio',
      checked: activeProvider === 'gemini',
      click: () => pickProvider('gemini'),
    },
    {
      label: t.providerOpenRouter,
      type: 'radio',
      checked: activeProvider === 'openrouter',
      click: () => pickProvider('openrouter'),
    },
    {
      label: t.providerOllama,
      type: 'radio',
      checked: activeProvider === 'ollama',
      click: () => pickProvider('ollama'),
    },
    ...(activeProvider === 'ollama' ? [
      { type: 'separator' },
      ...(ollamaModels?.length
        ? ollamaModels.map((name) => ({
          label: ollamaCloud.free.includes(name) ? `${name} · ${t.cloudFree}` : name,
          type: 'radio',
          checked: name === activeOllamaModel,
          click: () => updateConfig({ ollamaModel: name }),
        }))
        : [{ label: t.noOllama, enabled: false }]),
      ...(ollamaModels ? ollamaCloud.free.filter((n) => !ollamaModels.includes(n)).map((name) => ({
        label: `${name} · ${t.cloudFree}`,
        type: 'radio',
        checked: false,
        click: () => setup.pullModel(name).then(() => {
          updateConfig({ ollamaModel: name });
          refreshOllamaModels();
        }).catch(() => rebuildTray()),
      })) : []),
      ...(ollamaCloud.account?.signin ? [{ label: t.cloudSignin, click: () => shell.openExternal(ollamaCloud.account.signin) }] : []),
    ] : []),
    { type: 'separator' },
    { label: t.forget, click: forgetChats },
    { label: t.apiKey, click: () => sendCommand('setupKey') },
  ];

  const actionsSubmenu = [
    { label: t.voiceRec, accelerator: 'Ctrl+Alt+M', click: () => sendCommand('voice') },
    { label: t.lookNow, click: () => sendCommand('look') },
    {
      label: t.reminders,
      submenu: reminders.length
        ? reminders.map((r) => ({
          label: `${when(r.at)} · ${(r.text || '…').slice(0, 50)}`,
          submenu: [{ label: t.cancelReminder, click: () => cancelReminder(r.id) }],
        }))
        : [{ label: t.noReminders, enabled: false }],
    },
    {
      label: t.commands,
      submenu: commands.listCommands().map((cmd) => ({
        label: cmd.label,
        click: () => commands.runCommand(cmd.id),
      })),
    },
    { type: 'separator' },
    { label: t.teleport, accelerator: 'Ctrl+Alt+T', click: () => sendCommand('teleport') },
    { label: t.satellite, accelerator: 'Ctrl+Alt+S', click: () => sendCommand('satellite') },
    { label: t.demo, click: playDemo },
    ...(cfg.claude !== false ? [{ label: t.report, click: () => sendCommand('report') }] : []),
    { label: t.sleep, click: () => sendCommand('sleep') },
    { type: 'separator' },
    { label: t.help, click: () => sendCommand('welcome') },
  ];

  const behaviorSubmenu = [
    {
      label: t.wander,
      type: 'checkbox',
      checked: Boolean(cfg.wander),
      click: (item) => updateConfig({ wander: item.checked }),
    },
    {
      label: t.possess,
      type: 'checkbox',
      checked: Boolean(cfg.possess),
      click: (item) => updateConfig({ possess: item.checked }),
    },
    {
      label: t.jealous,
      type: 'checkbox',
      checked: cfg.jealous !== false,
      click: (item) => updateConfig({ jealous: item.checked }),
    },
    {
      label: t.closePages,
      type: 'checkbox',
      checked: cfg.closePages !== false,
      enabled: cfg.jealous !== false,
      click: (item) => updateConfig({ closePages: item.checked }),
    },
    {
      label: t.pcReact,
      type: 'checkbox',
      checked: cfg.pcReact !== false,
      click: (item) => updateConfig({ pcReact: item.checked }),
    },
    {
      label: t.breaks,
      type: 'checkbox',
      checked: cfg.breaks !== false,
      click: (item) => updateConfig({ breaks: item.checked }),
    },
    {
      label: t.lookAuto,
      type: 'checkbox',
      checked: Boolean(cfg.watchScreen),
      click: (item) => {
        sendCommand('watchScreen', { on: item.checked });
        rebuildTray();
      },
    },
    { type: 'separator' },
    {
      label: t.rest,
      submenu: [
        ['corner', t.restCorner],
        ['taskbar', t.restTaskbar],
      ].map(([rest, label]) => ({
        label,
        type: 'radio',
        checked: (cfg.rest || 'corner') === rest,
        click: () => updateConfig({ rest }),
      })),
    },
    {
      label: t.watch,
      submenu: [
        ...Object.entries(WATCH_ASSISTANTS).map(([id, name]) => ({
          label: name,
          type: 'radio',
          checked: cfg.claude !== false && (cfg.assistant || 'antigravity') === id,
          click: () => {
            const other = (cfg.assistant || 'antigravity') !== id;
            updateConfig({ claude: true, assistant: id });
            if (other) sendCommand('assistantChanged');
          },
        })),
        {
          label: t.watchNone,
          type: 'radio',
          checked: cfg.claude === false,
          click: () => updateConfig({ claude: false }),
        },
      ],
    },
  ];

  const appearanceSubmenu = [
    {
      label: t.size,
      submenu: [
        [t.small, 0.45],
        [t.medium, 0.6],
        [t.large, 0.8],
        [t.huge, 1.0],
      ].map(([label, scale]) => ({
        label,
        type: 'radio',
        checked: Math.abs(cfg.scale - scale) < 0.01,
        click: () => updateConfig({ scale }),
      })),
    },
    {
      label: t.theme,
      submenu: [
        ['nightcity', 'Night City'],
        ['classic', t.themeClassic],
      ].map(([theme, label]) => ({
        label,
        type: 'radio',
        checked: (cfg.theme || 'nightcity') === theme,
        click: () => updateConfig({ theme }),
      })),
    },
    {
      label: t.layout,
      submenu: [
        {
          label: t.layoutCompact,
          type: 'radio',
          checked: resolveLayout(cfg) === 'compact',
          click: () => setLayout('compact'),
        },
        {
          label: t.layoutOverlay,
          type: 'radio',
          checked: resolveLayout(cfg) === 'overlay',
          click: () => setLayout('overlay'),
        },
        {
          label: t.layoutFullExperience,
          type: 'radio',
          checked: resolveLayout(cfg) === 'full-experience',
          click: () => setLayout('full-experience'),
        },
      ],
    },
    {
      label: t.screen,
      enabled: screenList.length > 1,
      submenu: [
        ...screenList.map((d, i) => {
          const match = Object.entries(niriOutputs).find(([_, out]) =>
            Math.abs(out.logical.x - d.bounds.x) < 5 && Math.abs(out.logical.y - d.bounds.y) < 5
          );
          const outName = match ? ` (${match[0]})` : '';
          return {
            label: `${i + 1} — ${d.size.width}×${d.size.height}${outName}`,
            type: 'radio',
            checked: d.id === current,
            click: () => moveOverlay(d.id),
          };
        }),
        { type: 'separator' },
        {
          label: t.follow,
          type: 'checkbox',
          checked: cfg.follow !== false,
          click: (item) => updateConfig({ follow: item.checked }),
        },
      ],
    },
    {
      label: t.sound,
      submenu: [
        {
          label: t.mute,
          type: 'checkbox',
          checked: Boolean(cfg.muted),
          click: (item) => updateConfig({ muted: item.checked }),
        },
        { type: 'separator' },
        {
          label: t.soundsDir,
          click: () => {
            fs.mkdirSync(userSoundsDir(), { recursive: true });
            shell.openPath(userSoundsDir());
          },
        },
      ],
    },
    {
      label: t.motion,
      submenu: [
        ['auto', t.motionAuto],
        ['full', t.motionFull],
        ['reduced', t.motionReduced],
      ].map(([motion, label]) => ({
        label,
        type: 'radio',
        checked: (cfg.motion || 'auto') === motion,
        click: () => updateConfig({ motion, motionAsked: true }),
      })),
    },
    {
      label: t.display,
      submenu: [
        ['auto', t.displayAuto],
        ['gl', t.displayGl],
        ['software', t.displaySoftware],
      ].map(([render, label]) => ({
        label,
        type: 'radio',
        checked: (cfg.render || 'auto') === render,
        click: () => {
          if ((cfg.render || 'auto') === render) return;
          config.save({ render });
          app.relaunch();
          app.exit(0);
        },
      })),
    },
  ];

  const personalizationAiSubmenu = [
    { label: t.custom, click: () => sendCommand('customize') },
    { label: t.chatModel, submenu: aiModelSubmenu },
    { label: t.behavior, submenu: behaviorSubmenu },
  ];

  const systemSubmenu = [
    {
      label: t.mode,
      submenu: [
        {
          label: t.modeFull,
          type: 'radio',
          checked: isFull,
          click: () => updateConfig({ mode: 'full' }),
        },
        {
          label: t.modeOnlyView,
          type: 'radio',
          checked: !isFull,
          click: () => updateConfig({ mode: 'only-view' }),
        },
      ],
    },
    {
      label: t.startup,
      type: 'checkbox',
      checked: app.getLoginItemSettings(loginItemOptions()).openAtLogin,
      click: (item) => app.setLoginItemSettings({ ...loginItemOptions(), openAtLogin: item.checked }),
    },
  ];

  const menuItems = [
    { label: `${isFull ? t.online(PORT) : t.onlineOnlyView} · ${Math.min(100, Math.floor(xp / 10))}%`, enabled: false },
    { type: 'separator' },
    { label: t.talk, click: () => sendCommand('chat') },
    { label: t.actions, submenu: actionsSubmenu },
    { label: t.personalizationAi, submenu: personalizationAiSubmenu },
    { label: t.appearance, submenu: appearanceSubmenu },
    { label: t.systemMenu, submenu: systemSubmenu },
    { label: cfg.visible ? t.hide : t.show, accelerator: 'Ctrl+Alt+C', click: () => toggleVisible() },
    { type: 'separator' },
    { label: t.quit, click: () => app.quit() },
  ];

  const menu = Menu.buildFromTemplate(menuItems);

  tray.setContextMenu(menu);
  trayMenu = menu;
}

function loginItemOptions() {
  return app.isPackaged ? {} : { path: process.execPath, args: [ROOT] };
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(ROOT, 'assets', 'icons', 'tray.png'));
  tray = new Tray(icon);
  tray.setToolTip('Capri');
  tray.on('click', () => sendCommand('status'));
  rebuildTray();
}

function registerIpc() {
  ipcMain.on('overlay:interactive', (_e, on) => {
    if (process.platform !== 'linux' && resolveLayout() !== 'full-experience') {
      overlay?.setIgnoreMouseEvents(!on, { forward: true });
    }
  });
  ipcMain.on('overlay:expanded', (_e, on) => {
    if (isOverlayExpanded !== Boolean(on)) {
      isOverlayExpanded = Boolean(on);
      fitOverlay();
    }
  });
  ipcMain.on('overlay:set-shape', (_e, rects) => {
    if (!overlay || overlay.isDestroyed()) return;
    const cfg = config.load();
    const layout = resolveLayout(cfg);
    if (layout === 'compact' || layout === 'full-experience' || !cfg.visible) return;
    if (process.platform === 'linux' && typeof overlay.setShape === 'function') {
      try {
        if (!Array.isArray(rects) || !rects.length) return;
        overlay.setShape(rects);
      } catch (err) {
        console.error('[capri] setShape error:', err);
      }
    }
  });
  ipcMain.on('overlay:rearm', () => rearmOverlay());
  ipcMain.handle('overlay:cursor', () => {
    const p = screen.getCursorScreenPoint();
    const b = overlay?.getBounds() || { x: 0, y: 0, width: 0, height: 0 };
    const inside = p.x >= b.x && p.y >= b.y && p.x < b.x + b.width && p.y < b.y + b.height;
    return { x: p.x - b.x, y: p.y - b.y, inside, display: displayAt(p).id };
  });
  ipcMain.handle('screens:list', () => {
    const o = overlay?.getBounds() || { x: 0, y: 0 };
    return {
      current: targetDisplay().id,
      origin: { x: o.x, y: o.y },
      list: displays().map(({ id, bounds: b }) => ({ id, x: b.x, y: b.y, w: b.width, h: b.height })),
    };
  });
  ipcMain.handle('screens:move', async (_e, id) => {
    const area = moveOverlay(id);
    if (!area) return null;
    await new Promise((r) => setTimeout(r, 60));
    overlay?.setBounds(area);
    const o = overlay?.getBounds() || area;
    return { origin: { x: o.x, y: o.y }, width: o.width, height: o.height, gap: overlayArea().gap };
  });

  ipcMain.handle('config:get', () => rendererConfig());
  ipcMain.handle('hooks:status', () => ({ installed: true, file: '' }));
  ipcMain.handle('hooks:install', () => ({ action: 'install', ok: true }));
  ipcMain.handle('claude:found', () => false);
  ipcMain.on('claude:help', () => shell.openExternal('https://docs.anthropic.com/en/docs/agents-and-tools/claude-code/overview'));
  ipcMain.handle('guide:tray', () => ({ icon: null, corner: null }));
  ipcMain.handle('guide:claudeFolder', () => ({ found: false, dir: '' }));
  ipcMain.handle('config:set', (_e, patch) => updateConfig(patch));
  ipcMain.handle('demo:window', (_e, open) => demoWindow(open));
  ipcMain.handle('window:toggle-compact', () => toggleCompact());
  ipcMain.handle('window:set-layout', (_e, layout) => setLayout(layout));
  ipcMain.handle('window:toggle-visible', () => toggleVisible());
  ipcMain.on('menu:open', () => trayMenu?.popup({ window: overlay }));
  ipcMain.handle('windows:get', () => lastWindows);

  ipcMain.handle('sounds:list', () => {
    try {
      const dir = userSoundsDir();
      if (!fs.existsSync(dir)) return [];
      return fs.readdirSync(dir).filter((f) => SOUND_EXT.test(f));
    } catch {
      return [];
    }
  });

  ipcMain.handle('commands:list', () => commands.listCommands());
  ipcMain.handle('commands:run', (_e, id) => commands.runCommand(id));

  const chats = new Map();
  ipcMain.handle('chat:status', async () => ai.status(config.load()));
  ipcMain.handle('chat:send', async (_e, { id, messages }) => {
    const cfg = config.load();
    const provider = ai.resolveProvider(cfg);
    const abort = new AbortController();
    chats.set(id, abort);
    try {
      const sendDelta = (text) => overlay?.webContents.send('chat:delta', { id, text });
      const onToolStatus = (data) => overlay?.webContents.send('tool-status', data);
      const model = provider === 'ollama'
        ? cfg.ollamaModel
        : (provider === 'openrouter' ? cfg.openrouterModel : undefined);
      const onReminderAdd = ({ text, at }) => {
        const list = [...(config.load().reminders || [])];
        const norm = (s) => String(s || '').toLowerCase().trim();
        const duplicate = list.some((r) => Math.abs(r.at - at) < 5 * 60 * 1000 && norm(r.text) === norm(text));
        if (duplicate) return { duplicate: true };
        const entry = {
          id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          at,
          text,
          made: Date.now(),
        };
        list.push(entry);
        updateConfig({ reminders: list });
        return { duplicate: false, entry };
      };
      const text = await ai.chat(
        { messages, provider, model, onToolStatus, onReminderAdd },
        sendDelta,
        abort.signal
      );
      return { ok: true, text };
    } catch (err) {
      return {
        ok: false,
        error: abort.signal.aborted ? 'stopped' : err.message,
        code: abort.signal.aborted ? null : (err.code || null),
      };
    } finally {
      chats.delete(id);
    }
  });
  ipcMain.on('chat:stop', (_e, id) => {
    const c = chats.get(id);
    if (c) {
      c.abort();
      chats.delete(id);
    }
  });
  ipcMain.handle('chat:memory', () => readMemory().history || []);
  ipcMain.on('chat:remember', (_e, history) => Array.isArray(history) && saveMemory({ history }));
  ipcMain.on('chat:ollama', () => shell.openExternal(OLLAMA_SITE));

  // Configuración guiada desde el panel/chat (setup.js): Ollama, modelos y claves API
  const setupProgress = (payload) => overlay?.webContents.send('setup:progress', payload);
  let pulling = null;
  ipcMain.handle('setup:info', async () => {
    const models = await ai.ollama.models().catch(() => null);
    if (models) await refreshOllamaModels();
    return {
      models: setup.MODELS,
      cloud: ollamaCloud.free || [],
      ram: os.totalmem(),
      keyed: Object.keys(setup.KEY_PAGES),
    };
  });
  ipcMain.handle('setup:ollama', () => setup.ollamaState());
  ipcMain.handle('setup:install', () => setup.installOllama((line) => setupProgress({ kind: 'install', line })));
  ipcMain.handle('setup:start', async () => {
    const res = await setup.startOllama();
    if (res.ok) await refreshOllamaModels();
    return res;
  });
  ipcMain.handle('setup:pull', async (_e, name) => {
    const allowed = setup.MODELS.some((m) => m.name === name) || (ollamaCloud.free || []).includes(name);
    if (!allowed) return { ok: false, error: 'Modelo no reconocido' };
    pulling?.abort();
    const abort = new AbortController();
    pulling = abort;
    try {
      await setup.pullModel(name, (p) => setupProgress({ kind: 'pull', ...p }), abort.signal);
      updateConfig({ aiProvider: 'ollama', ollamaModel: name });
      await refreshOllamaModels();
      return { ok: true, model: name };
    } catch (err) {
      return { ok: false, error: abort.signal.aborted ? 'stopped' : err.message };
    } finally {
      if (pulling === abort) pulling = null;
    }
  });
  ipcMain.on('setup:cancel', () => pulling?.abort());
  ipcMain.handle('setup:use', async (_e, { provider, key, url }) => {
    if (!['gemini', 'openrouter', 'ollama'].includes(provider)) {
      return { ok: false, error: `Proveedor no soportado: ${provider}` };
    }
    const before = config.load();
    const patch = { aiProvider: provider };
    if (key) {
      patch.apiKeys = { ...(before.apiKeys || {}), [provider]: setup.sealKey(String(key).trim()) };
    }
    if (url) {
      patch.customUrl = String(url).trim();
    }
    updateConfig(patch);
    const check = await ai.status(config.load());
    if (check.ok) {
      if (provider === 'ollama') await refreshOllamaModels();
      return { ok: true, model: check.model };
    }
    // Revertir si la clave o el proveedor no funcionó
    updateConfig({
      aiProvider: before.aiProvider,
      apiKeys: before.apiKeys,
      customUrl: before.customUrl,
    });
    return { ok: false, error: check.message || check.error || 'No se pudo verificar la conexión' };
  });
  ipcMain.on('setup:keyPage', (_e, provider) => {
    if (setup.KEY_PAGES[provider]) shell.openExternal(setup.KEY_PAGES[provider]);
  });
  ipcMain.handle('setup:launch', (_e, integration) => setup.launchThroughOllama(integration));
  ipcMain.handle('audio:transcribe', async (_e, payload) => {
    try {
      const text = await ai.transcribeAudio(payload || {});
      return { ok: true, text };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('look:snap', async () => {
    try {
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      snaps.set(id, await snapScreen());
      setTimeout(() => snaps.delete(id), 120000);
      return { ok: true, id };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('look:say', (_e, request) => sayAboutSnap(request || {}));
  ipcMain.handle('look:where', () => {
    const cfg = config.load();
    const provider = ai.resolveProvider(cfg);
    if (provider === 'gemini') {
      return { local: false, provider: 'Google Gemini 4 Hydrogen', model: ai.gemini.getModel() };
    }
    if (provider === 'openrouter') {
      return { local: false, provider: 'OpenRouter', model: cfg.openrouterModel || ai.openrouter.getModel() };
    }
    const ollamaModel = cfg.ollamaModel || process.env.OLLAMA_MODEL || 'llama3.2:1b';
    const isOllamaCloud = ai.ollama.isCloud(ollamaModel);
    return {
      local: !isOllamaCloud,
      provider: isOllamaCloud ? 'Ollama Cloud' : 'Ollama local',
      model: ollamaModel,
    };
  });
  ipcMain.on('overlay:focus', (_e, on) => {
    if (overlay && !overlay.isDestroyed()) {
      if (on) {
        overlay.setFocusable(true);
        overlay.focus();
      } else {
        overlay.setFocusable(false);
      }
    }
  });
  ipcMain.handle('windows:closePage', (_e, { id, key }) => windowWatch?.close?.(id, key) ?? 'gone');
  ipcMain.handle('panel:copy', async (_e, rect) => {
    if (!overlay || overlay.isDestroyed()) return false;
    try {
      const bounds = overlay.getBounds();
      const captureRect = rect ? {
        x: Math.max(0, Math.min(bounds.width, Math.round(rect.x))),
        y: Math.max(0, Math.min(bounds.height, Math.round(rect.y))),
        width: Math.max(1, Math.min(bounds.width - Math.round(rect.x), Math.round(rect.width))),
        height: Math.max(1, Math.min(bounds.height - Math.round(rect.y), Math.round(rect.height))),
      } : undefined;

      const image = await overlay.webContents.capturePage(captureRect);
      if (!image || image.isEmpty()) {
        console.warn('[capri] capturePage devolvió imagen vacía');
        return false;
      }

      if (typeof clipboard?.writeImage === 'function') {
        try { clipboard.writeImage(image); } catch {}
      }

      if (process.platform === 'linux') {
        try {
          const pngBuffer = image.toPNG();
          const { spawn } = require('node:child_process');
          const wl = spawn('wl-copy', ['--type', 'image/png'], { stdio: ['pipe', 'ignore', 'ignore'] });
          wl.stdin.write(pngBuffer);
          wl.stdin.end();
          wl.on('error', () => {});
        } catch {}
      }

      return true;
    } catch (err) {
      console.error('[capri] Error copiando imagen al portapapeles:', err);
      return false;
    }
  });
  ipcMain.handle('pc:idle', () => {
    try {
      return powerMonitor.getSystemIdleTime();
    } catch {
      return 0;
    }
  });
  let cpuBefore = null;
  ipcMain.handle('pc:cpu', () => {
    const now = os.cpus().map(({ times: t }) => ({ idle: t.idle, total: t.user + t.nice + t.sys + t.idle + t.irq }));
    const before = cpuBefore;
    cpuBefore = now;
    if (!before) return null;
    let idle = 0, total = 0;
    now.forEach((c, i) => {
      idle += c.idle - (before[i]?.idle ?? 0);
      total += c.total - (before[i]?.total ?? 0);
    });
    return total > 0 ? Math.round(((total - idle) / total) * 100) : 0;
  });
  ipcMain.handle('pc:do', (_e, req) => Promise.resolve(system.act(req, {
    display: targetDisplay(),
    progress: (p) => overlay?.webContents.send('pc:progress', p),
  })).catch(() => null));
  ipcMain.handle('apps:list', () => apps.list());
  ipcMain.handle('apps:find', (_e, wanted) => apps.find(wanted));
  ipcMain.handle('apps:close', (_e, { name, force }) => apps.close(name, { force }));
  ipcMain.handle('apps:findLaunch', async (_e, text, opts) => launcher.find(String(text || ''), opts || {}));
  ipcMain.handle('apps:launch', async (_e, item) => launcher.launch(item));
  ipcMain.handle('apps:site', async (_e, req) => {
    const url = typeof req === 'string' ? req : req?.url;
    const browser = typeof req === 'object' ? req.browser : null;
    return launcher.openUrl(url, browser);
  });
  ipcMain.handle('apps:youtube', async (_e, query) => {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    const ok = await launcher.openUrl(url);
    return ok ? { title: query } : null;
  });
  ipcMain.handle('files:search', (_e, query) => files.search(query).catch(() => []));
  ipcMain.handle('files:open', (_e, { file, reveal }) => files.open(String(file), { reveal: Boolean(reveal) }).then(() => true, () => false));
  ipcMain.handle('files:screenshot', () => files.screenshot(targetDisplay()).catch(() => null));
  ipcMain.handle('web:search', (_e, query) => {
    const q = String(query || '').trim().slice(0, 300);
    if (!q) return false;
    return launcher.openUrl(`https://www.google.com/search?q=${encodeURIComponent(q)}`);
  });
  ipcMain.handle('tasks:generate', async (_e, req) => tasks.generateTasksMd(req));
}

function main() {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    console.log('[capri] Ya hay una instancia de Capri ejecutándose. Cierra la anterior si deseas reiniciar.');
    app.quit();
    return;
  }
  app.on('second-instance', () => {
    if (overlay) {
      overlay.showInactive();
      fitOverlay();
    }
    sendCommand('status');
  });

  app.setName('capri-desktop');

  app.whenReady().then(() => {
    session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
      if (permission === 'media') return true;
      return false;
    });
    session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
      if (permission === 'media') return callback(true);
      callback(false);
    });

    serveProtocol();
    registerIpc();
    createOverlay();
    createTray();

    windowWatch = startWindowWatch({
      overlay,
      onUpdate: (data) => {
        lastWindows = data;
        overlay?.webContents.send('windows:update', data);
      },
    });

    bridgeServer = createBridge({
      onEvent: (event) => {
        overlay?.webContents.send('ide:event', event);
      },
      onCommand: (cmd) => {
        const name = cmd.name || cmd.command;
        if (name === 'visible' || name === 'toggle-visible') toggleVisible();
        else if (name === 'compact' || name === 'toggle-compact') toggleCompact();
        else if (name === 'full-experience') setLayout('full-experience');
        else if (name === 'layout' && cmd.layout) setLayout(cmd.layout);
        else if (name) sendCommand(name, cmd.payload || cmd);
      },
    });

    if (config.load().mode !== 'only-view') {
      ai.warmOllama();
      refreshOllamaModels();
    }

    globalShortcut.register('Control+Alt+C', () => toggleVisible());
    globalShortcut.register('Control+Alt+V', () => toggleCompact());
    globalShortcut.register('Control+Alt+M', () => sendCommand('voice'));
    globalShortcut.register('Control+Alt+S', () => sendCommand('satellite'));
    globalShortcut.register('Control+Alt+P', () => sendCommand('possess'));
    globalShortcut.register('Control+Alt+T', () => sendCommand('teleport'));

    const screensChanged = () => {
      fitOverlay();
      windowWatch?.refresh();
      rebuildTray();
      sendCommand('screens');
    };
    screen.on('display-metrics-changed', screensChanged);
    screen.on('display-added', screensChanged);
    screen.on('display-removed', screensChanged);

    // Tras salir de suspensión o desbloquear pantalla en CachyOS/Niri, re-sincronizar posición y máscara XShape
    powerMonitor.on('resume', () => setTimeout(rearmOverlay, 2000));
    powerMonitor.on('unlock-screen', () => setTimeout(rearmOverlay, 1000));
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    windowWatch?.stop();
    bridgeServer?.close();
  });

  app.on('window-all-closed', (e) => e.preventDefault());
}

main();
