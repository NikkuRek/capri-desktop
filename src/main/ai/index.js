'use strict';

// Despachador unificado de Inteligencia Artificial para Capri.
// Soporta Google Gemini 4 Hydrogen y Llama 3 (Ollama local).

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const gemini = require('./gemini');
const openrouter = require('./openrouter');
const ollama = require('./ollama');
const localStt = require('./local-stt');
const memory = require('../memory');
const vision = require('../vision');
const web = require('../web');
const windows = require('../windows');

const SYSTEM_TOOLS = [
  {
    name: 'recordar_hecho',
    description: 'Guarda información importante y persistente sobre el usuario (preferencias, equipo, compras, relaciones, datos personales) en la memoria a largo plazo.',
    parameters: {
      type: 'object',
      properties: {
        concept: {
          type: 'string',
          description: "Tema o entidad principal (ej. 'PC', 'Mascota', 'Teclado').",
        },
        fact: {
          type: 'string',
          description: "El hecho detallado (ej. 'Tiene 24GB de RAM', 'Compró un teclado en MercadoLibre').",
        },
      },
      required: ['concept', 'fact'],
    },
  },
  {
    name: 'observar_camara',
    description: "Toma una fotografía instantánea usando la webcam del usuario para ver su entorno, objetos o a él mismo. Úsala SOLO cuando el usuario te pida explícitamente que mires algo físico ('mira esto', 'qué opinas de mi ropa', 'voltea a verme').",
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'buscar_internet',
    description: 'Busca en internet información en tiempo real, precios, noticias o datos actualizados que no conoces. Usa esta herramienta cuando el usuario te pida buscar un producto, una noticia o resolver una duda que requiera acceso a la web.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: "Los términos de búsqueda exactos y concisos para el buscador (ej. 'teclados mecánicos mercadolibre venezuela', 'precio del dólar hoy').",
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'controlar_entorno',
    description: 'Controla el entorno de escritorio del usuario. Permite listar ventanas abiertas, abrir programas, enfocar o cerrar ventanas, y cambiar de escritorio virtual.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['listar', 'abrir', 'enfocar', 'cerrar', 'workspace'],
          description: 'Acción a ejecutar sobre el entorno de escritorio.',
        },
        target: {
          type: 'string',
          description: "Nombre del programa a abrir (ej. 'alacritty', 'code', 'dolphin'), el ID de la ventana para enfocar/cerrar, o el número del workspace. Vacío si la acción es 'listar'.",
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'crear_recordatorio',
    description: 'Guarda un recordatorio programado en la agenda de Capri cuando el usuario pide que le recuerdes algo en una fecha u hora específica y no aparece ya guardado en la lista de recordatorios actuales.',
    parameters: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: "Qué recordar al usuario (ej. 'pagar la luz', 'llamar a mamá').",
        },
        datetime_iso: {
          type: 'string',
          description: "Fecha y hora local en formato ISO-8601 sin Z (ej. '2026-12-15T09:00:00'). Si el usuario no especifica hora, usa las 09:00:00.",
        },
      },
      required: ['text', 'datetime_iso'],
    },
  },
];

function injectMemoryContext(messages = []) {
  const cloned = messages.map((m) => ({ ...m }));
  const lastUser = [...cloned].reverse().find((m) => m.role === 'user');
  const userPrompt = typeof lastUser?.content === 'string' ? lastUser.content : '';
  if (!userPrompt) return cloned;

  const recalledFacts = memory.recallContext(userPrompt);
  if (!recalledFacts) return cloned;

  const block = `\n\n[CONTEXTO DE MEMORIA A LARGO PLAZO]\n${recalledFacts}\nUsa esta información de forma sutil y natural en tu respuesta solo si es estrictamente relevante.`;
  const sysIndex = cloned.findIndex((m) => m.role === 'system');
  if (sysIndex >= 0) {
    cloned[sysIndex].content = `${cloned[sysIndex].content || ''}${block}`;
  } else {
    cloned.unshift({ role: 'system', content: block.trim() });
  }
  return cloned;
}

async function handleToolCall(name, args = {}, ctx = {}) {
  if (name === 'recordar_hecho') {
    const saved = memory.saveFact(args.concept, args.fact);
    return {
      status: saved ? 'success' : 'error',
      message: saved ? 'Hecho recordado en SQLite' : 'No se pudo guardar el hecho en SQLite',
    };
  }
  if (name === 'observar_camara') {
    const frame = await vision.captureFrame();
    if (!frame.ok) {
      return {
        status: 'error',
        message: frame.error || 'No se pudo capturar el fotograma de la webcam.',
      };
    }
    return {
      status: 'success',
      message: 'Fotograma capturado desde la webcam.',
      image: {
        mimeType: frame.mimeType || 'image/jpeg',
        base64: frame.base64,
      },
    };
  }
  if (name === 'buscar_internet') {
    const query = String(args?.query ?? '').trim();
    if (!query) {
      return { status: 'error', message: 'No se proporcionó el parámetro query para buscar en internet.' };
    }
    const text = await web.searchWeb(query);
    return {
      status: text.startsWith('Error al buscar') ? 'error' : 'success',
      message: text,
    };
  }
  if (name === 'controlar_entorno') {
    const action = String(args?.action ?? '').toLowerCase().trim();
    if (action === 'listar') {
      const list = windows.getWindows();
      return {
        status: 'success',
        message: JSON.stringify(list),
      };
    }
    const res = windows.manage(action, args?.target);
    return {
      status: res.ok ? 'success' : 'error',
      message: res.ok ? res.message : res.error,
    };
  }
  if (name === 'crear_recordatorio') {
    const text = String(args?.text ?? '').trim().slice(0, 140);
    const at = Date.parse(String(args?.datetime_iso ?? '').trim());
    if (!text || !Number.isFinite(at) || at <= Date.now()) {
      return { status: 'error', message: 'Fecha u hora inválida o en el pasado.' };
    }
    if (typeof ctx.onReminderAdd === 'function') {
      const saved = ctx.onReminderAdd({ text, at });
      return {
        status: 'success',
        message: saved?.duplicate
          ? 'El recordatorio ya estaba guardado.'
          : `Recordatorio guardado: "${text}" para ${new Date(at).toLocaleString('es')}.`,
      };
    }
    return { status: 'error', message: 'No hay gestor de recordatorios conectado.' };
  }
  return { status: 'error', message: `Herramienta no soportada: ${name}` };
}

function resolveProvider(cfg = {}) {
  if (cfg.aiProvider === 'gemini' || cfg.aiProvider === 'openrouter' || cfg.aiProvider === 'ollama') {
    return cfg.aiProvider;
  }
  // Si no está especificado explícitamente, preferir Gemini, luego OpenRouter, luego Ollama
  if (gemini.getApiKey()) return 'gemini';
  if (openrouter.getApiKey()) return 'openrouter';
  return 'ollama';
}

async function status(cfg = {}) {
  const provider = resolveProvider(cfg);

  if (provider === 'gemini') {
    const s = await gemini.checkStatus();
    return {
      ...s,
      provider: 'gemini',
      model: s.model || gemini.getModel(),
    };
  }

  if (provider === 'openrouter') {
    const s = await openrouter.checkStatus();
    return {
      ...s,
      provider: 'openrouter',
      model: s.model || openrouter.getModel(),
    };
  }

  // Ollama local o Ollama Cloud gratuito
  try {
    const list = await ollama.models();
    const acct = await ollama.account().catch(() => null);
    const signedIn = Boolean(acct?.name);
    let freeCloud = [];
    if (signedIn && (!list.length || ollama.isCloud(cfg.ollamaModel) || ollama.isCloud(process.env.OLLAMA_MODEL))) {
      freeCloud = await ollama.freeModels().catch(() => []);
    }
    const allModels = [...new Set([...list, ...freeCloud])];
    if (!allModels.length) {
      return { ok: false, provider: 'ollama', error: 'no_model', model: 'llama3.2:1b', account: acct };
    }
    const wanted = cfg.ollamaModel || process.env.OLLAMA_MODEL;
    const chosen = (wanted && allModels.includes(wanted) ? wanted : null)
      || list.find((m) => m.includes('1b'))
      || list.find((m) => m.startsWith('llama3.2'))
      || list[0]
      || freeCloud[0];
    ollama.warm(chosen);
    return {
      ok: true,
      provider: 'ollama',
      model: chosen,
      cloud: ollama.isCloud(chosen),
      account: acct,
      list: allModels,
    };
  } catch (err) {
    return { ok: false, provider: 'ollama', error: 'offline', message: err.message, model: 'llama3.2:1b' };
  }
}

const IMAGE_PATH_RE = /(?:~\/|\/)[^\s"'`<>]+\.(?:png|jpe?g|webp|gif)\b/gi;
const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

function attachLocalImages(messages = [], provider) {
  let lastUserIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]?.role === 'user' && typeof messages[i]?.content === 'string') {
      lastUserIdx = i;
      break;
    }
  }
  if (lastUserIdx < 0) return messages;

  const text = messages[lastUserIdx].content;
  const matches = text.match(IMAGE_PATH_RE);
  if (!matches || !matches.length) return messages;

  const attachments = [];
  for (const rawPath of [...new Set(matches)].slice(0, 3)) {
    const resolved = rawPath.startsWith('~/')
      ? path.join(os.homedir(), rawPath.slice(2))
      : rawPath;
    try {
      const stat = fs.statSync(resolved);
      if (!stat.isFile() || stat.size === 0 || stat.size > 8 * 1024 * 1024) continue;
      const ext = path.extname(resolved).toLowerCase();
      const mimeType = MIME_BY_EXT[ext] || 'image/jpeg';
      const base64 = fs.readFileSync(resolved).toString('base64');
      attachments.push({ mimeType, base64 });
    } catch {
      // Archivo no accesible, ignorar
    }
  }
  if (!attachments.length) return messages;

  const cloned = messages.map((m) => ({ ...m }));
  if (provider === 'gemini') {
    cloned[lastUserIdx] = {
      role: 'user',
      parts: [
        { text },
        ...attachments.map((a) => ({ inlineData: { mimeType: a.mimeType, data: a.base64 } })),
      ],
    };
  } else if (provider === 'openrouter') {
    cloned[lastUserIdx] = {
      role: 'user',
      content: [
        { type: 'text', text },
        ...attachments.map((a) => ({
          type: 'image_url',
          image_url: { url: `data:${a.mimeType};base64,${a.base64}` },
        })),
      ],
    };
  } else {
    cloned[lastUserIdx] = {
      ...cloned[lastUserIdx],
      images: attachments.map((a) => a.base64),
    };
  }
  return cloned;
}

async function chat({ messages, provider: reqProvider, model, onToolStatus, onReminderAdd }, onDelta, signal) {
  const provider = reqProvider || (gemini.getApiKey() ? 'gemini' : (openrouter.getApiKey() ? 'openrouter' : 'ollama'));
  const enrichedMessages = attachLocalImages(injectMemoryContext(messages), provider);

  const notifyToolCall = async (name, args) => {
    try {
      onToolStatus?.({ tool: name, status: 'started' });
      return await handleToolCall(name, args, { onReminderAdd });
    } finally {
      onToolStatus?.({ tool: name, status: 'finished' });
    }
  };

  if (provider === 'gemini') {
    return gemini.chat(
      { messages: enrichedMessages, model, tools: SYSTEM_TOOLS, onToolCall: notifyToolCall },
      onDelta,
      signal
    );
  } else if (provider === 'openrouter') {
    return openrouter.chat(
      { messages: enrichedMessages, model, tools: SYSTEM_TOOLS, onToolCall: notifyToolCall },
      onDelta,
      signal
    );
  } else {
    try {
      return await ollama.chat(
        { messages: enrichedMessages, model, tools: SYSTEM_TOOLS, onToolCall: notifyToolCall },
        onDelta,
        signal
      );
    } catch (err) {
      // Si el modelo de Ollama Cloud falla por límite (busy) o sesión (signin), caer a modelo local si existe
      if (ollama.isCloud(model || process.env.OLLAMA_MODEL) && ['busy', 'signin', 'gone'].includes(err?.code)) {
        const localList = (await ollama.models().catch(() => [])).filter((m) => !ollama.isCloud(m));
        const fallback = localList.find((m) => m.includes('1b')) || localList.find((m) => m.startsWith('llama3.2')) || localList[0];
        if (fallback) {
          console.warn(`[capri:ollama] Modelo cloud no disponible (${err.code}), usando fallback local: ${fallback}`);
          return ollama.chat(
            { messages: enrichedMessages, model: fallback, tools: SYSTEM_TOOLS, onToolCall: notifyToolCall },
            onDelta,
            signal
          );
        }
      }
      throw err;
    }
  }
}

function warmOllama() {
  ollama.models().then((list) => {
    if (list && list.length) {
      const chosen = list.find((m) => m.includes('1b')) || list.find((m) => m.startsWith('llama3.2')) || list[0];
      ollama.warm(chosen);
      console.log(`[capri:ollama] Modelo liviano ${chosen} inicializado.`);
    }
  }).catch(() => {});
}

async function transcribeAudio(payload = {}) {
  if (payload?.samples) {
    return localStt.transcribeLocal({
      samples: payload.samples,
      sampleRate: payload.sampleRate || 16000,
    });
  }
  if (!payload?.base64) {
    throw new Error('No se recibió audio para transcribir.');
  }
  const audioBuffer = Buffer.from(payload.base64, 'base64');
  return localStt.transcribeLocal(audioBuffer);
}

module.exports = {
  resolveProvider,
  status,
  chat,
  transcribeAudio,
  warmOllama,
  gemini,
  openrouter,
  ollama,
  localStt,
};
