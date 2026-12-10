'use strict';

const os = require('node:os');

// Cliente para Ollama local (https://ollama.com).
// Comunicación directa con el daemon de Ollama en Linux (127.0.0.1:11434).

function base() {
  let host = process.env.OLLAMA_HOST || '127.0.0.1:11434';
  if (!/^https?:\/\//.test(host)) host = `http://${host}`;
  return host.replace('://0.0.0.0', '://127.0.0.1').replace(/\/+$/, '');
}

async function failure(res) {
  const body = await res.text().catch(() => '');
  let message = body || `Ollama respondió con código ${res.status}`;
  try {
    message = JSON.parse(body).error || message;
  } catch {
    // body en texto plano
  }
  const code = res.status === 429 || res.status === 503 ? 'busy'
    : res.status === 401 ? 'signin'
      : [402, 403, 404].includes(res.status) ? 'gone' : null;
  return Object.assign(new Error(message), { status: res.status, code });
}

function getKeepAlive() {
  const envVal = process.env.OLLAMA_KEEP_ALIVE;
  if (envVal !== undefined && envVal !== '') {
    const num = Number(envVal);
    return isNaN(num) ? envVal : num;
  }
  return '5m'; // Se descarga automáticamente de RAM tras 5 minutos sin uso para no saturar la CPU
}

// Metadatos reportados por Ollama para cada modelo: { cloud, thinking }
const known = new Map();

// Lista los modelos instalados en Ollama ("llama3.2:1b", "beam:cloud", etc.)
async function models() {
  const res = await fetch(`${base()}/api/tags`, { signal: AbortSignal.timeout(2500) });
  if (!res.ok) throw await failure(res);
  const { models: list = [] } = await res.json();
  for (const m of list) {
    known.set(m.name, {
      cloud: Boolean(m.remote_host),
      thinking: Boolean(m.capabilities?.includes('thinking')),
    });
  }
  return list.map((m) => m.name);
}

// Indica si el modelo corre en los servidores de Ollama Cloud en lugar de este PC
const isCloud = (model) => known.get(model)?.cloud ?? /[:-]cloud$/i.test(model || '');

// Cuenta de Ollama vinculada en este PC: { name, plan } o { signin } si no ha iniciado sesión
async function account() {
  const res = await fetch(`${base()}/api/me`, { method: 'POST', signal: AbortSignal.timeout(6000) }).catch(() => null);
  if (!res) return null;
  const body = await res.json().catch(() => ({}));
  if (res.ok && body.name) return { name: body.name, plan: body.plan || '' };
  const url = String(body.signin_url || '');
  return url.startsWith('https://ollama.com/') ? { signin: url } : null;
}

// Modelos cloud gratuitos de Ollama ("slug:cloud"), cacheados por 6 horas
let free = { at: 0, names: [] };
async function freeModels() {
  if (Date.now() - free.at < 6 * 3600e3) return free.names;
  const res = await fetch('https://ollama.com/search?c=cloud', { signal: AbortSignal.timeout(8000) }).catch(() => null);
  const page = res?.ok ? await res.text().catch(() => '') : '';
  if (!page) return free.names;
  const names = [];
  for (const [card] of page.matchAll(/<li\b[\s\S]*?<\/li>/g)) {
    const slug = /href="\/library\/([\w.-]+)/.exec(card)?.[1];
    if (slug && />\s*free\s*</i.test(card)) names.push(`${slug}:cloud`);
  }
  free = { at: Date.now(), names: [...new Set(names)] };
  return free.names;
}

// Verifica si un modelo soporta visión (imágenes)
async function canSee(model) {
  const res = await fetch(`${base()}/api/show`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (!res?.ok) return true;
  const info = await res.json().catch(() => ({}));
  return !Array.isArray(info.capabilities) || info.capabilities.includes('vision');
}

function localOptions() {
  const threads = Math.max(2, os.cpus().length);
  return {
    temperature: 0.75,
    num_predict: 80,
    num_ctx: 512,
    num_thread: threads,
  };
}

// Carga previa del modelo en RAM/VRAM de forma eficiente (no aplica a modelos cloud)
function warm(model) {
  const m = model || process.env.OLLAMA_MODEL || 'llama3.2:1b';
  if (isCloud(m)) return Promise.resolve();
  return fetch(`${base()}/api/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: m, keep_alive: getKeepAlive(), options: localOptions() }),
  }).catch((err) => {
    console.warn('[capri:ollama] No se pudo precargar modelo:', err.message);
  });
}

function toOllamaTools(tools = []) {
  if (!tools.length) return undefined;
  return tools.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));
}

// Streaming de respuesta de Ollama con persistencia eficiente y soporte Tool Calling
async function chat({ model, messages, tools = [], onToolCall }, onDelta, signal) {
  const chosenModel = model || process.env.OLLAMA_MODEL || 'llama3.2:1b';
  const conversation = [...messages];
  const MAX_TOOL_TURNS = 3;
  let fullText = '';
  let useTools = tools.length > 0;

  const cloud = isCloud(chosenModel);
  const thinks = cloud && Boolean(known.get(chosenModel)?.thinking);

  for (let turn = 0; turn <= MAX_TOOL_TURNS; turn++) {
    const opts = cloud
      ? { temperature: 0.85, num_predict: thinks ? 1200 : 240 }
      : localOptions();
    if (!cloud && useTools && opts.num_ctx < 768) {
      opts.num_ctx = 768;
    }

    const body = {
      model: chosenModel,
      messages: conversation,
      stream: true,
      keep_alive: cloud ? '15m' : getKeepAlive(),
      ...(thinks && { think: 'low' }),
      options: opts,
    };
    const ollamaTools = useTools ? toOllamaTools(tools) : undefined;
    if (ollamaTools) body.tools = ollamaTools;

    let res = await fetch(`${base()}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });

    // Si el modelo local no soporta tools, reintentar sin tools para no romper el chat
    if (res.status === 400 && useTools) {
      const errText = await res.clone().text().catch(() => '');
      if (/does not support tools/i.test(errText)) {
        useTools = false;
        delete body.tools;
        res = await fetch(`${base()}/api/chat`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal,
        });
      }
    }

    if (!res.ok) throw await failure(res);

    const decoder = new TextDecoder();
    let buffer = '';
    let turnText = '';
    const toolCalls = [];

    for await (const chunk of res.body) {
      buffer += decoder.decode(chunk, { stream: true });
      let nl;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        if (msg.error) throw new Error(msg.error);

        if (Array.isArray(msg.message?.tool_calls) && msg.message.tool_calls.length > 0) {
          toolCalls.push(...msg.message.tool_calls);
        }

        const piece = msg.message?.content || '';
        if (piece) {
          turnText += piece;
          fullText += piece;
          if (typeof onDelta === 'function') onDelta(piece);
        }
        if (msg.done) break;
      }
    }

    if (toolCalls.length > 0 && typeof onToolCall === 'function' && turn < MAX_TOOL_TURNS) {
      conversation.push({
        role: 'assistant',
        content: turnText || '',
        tool_calls: toolCalls,
      });

      for (const tc of toolCalls) {
        const name = tc.function?.name;
        let args = tc.function?.arguments || {};
        if (typeof args === 'string') {
          try { args = JSON.parse(args); } catch { args = {}; }
        }
        const result = await onToolCall(name, args);
        const { image, ...jsonResult } = result || {};
        conversation.push({
          role: 'tool',
          content: JSON.stringify(jsonResult),
        });
        if (image?.base64) {
          conversation.push({
            role: 'user',
            content: 'Aquí está la imagen capturada desde la webcam. Úsala para responderle al usuario.',
            images: [image.base64],
          });
        }
      }
      continue;
    }

    return fullText;
  }

  return fullText;
}

module.exports = {
  base,
  models,
  isCloud,
  account,
  freeModels,
  canSee,
  warm,
  chat,
};
