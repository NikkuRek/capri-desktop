'use strict';

// Cliente para OpenRouter (https://openrouter.ai/api/v1).
// Soporta rotación automática entre múltiples API keys, fallback entre modelos gratuitos,
// streaming SSE, Tool Calling estilo OpenAI y visión multimodal.

const config = require('../config');
const setup = require('../setup');

const BASE_URL = 'https://openrouter.ai/api/v1';
const DEFAULT_MODEL = 'openrouter/free';
const FALLBACK_FREE_MODELS = [
  'openrouter/free',
  'google/gemma-4-26b-a4b-it:free',
  'google/gemma-4-31b-it:free',
];
const VISION_FALLBACK_MODELS = [
  'nvidia/nemotron-3.5-super-vl:free',
  'meta/muse-ember-1.1:free',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'google/gemma-4-26b-a4b-it:free',
  'google/gemma-4-31b-it:free',
];
const RETRYABLE_KEY_STATUSES = new Set([401, 402, 403, 429, 500, 502, 503, 504]);

function isValidKey(val) {
  const s = String(val || '').trim();
  return Boolean(s && s !== 'tu_api_key_aqui');
}

function getApiKeys() {
  const stored = setup.openKey(config.load().apiKeys?.openrouter);
  const raw = [
    stored,
    process.env.OPENROUTER_API_KEY,
    process.env.OPENROUTER_API_KEY_FALLBACK,
    ...String(process.env.OPENROUTER_API_KEYS || '').split(','),
  ];
  const seen = new Set();
  const keys = [];
  for (const item of raw) {
    const trimmed = String(item || '').trim();
    if (!isValidKey(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    keys.push(trimmed);
  }
  return keys;
}

function getApiKey() {
  return getApiKeys()[0] || null;
}

function getModel() {
  const m = String(process.env.OPENROUTER_MODEL || '').trim();
  return m || DEFAULT_MODEL;
}

function headersFor(apiKey) {
  return {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': 'https://github.com/mochiiwuff/capri-desktop',
    'X-Title': 'Capri Desktop',
  };
}

async function failure(res) {
  const body = await res.text().catch(() => '');
  let message = body || `OpenRouter respondió con código ${res.status}`;
  try {
    const json = JSON.parse(body);
    message = json.error?.message || json.message || message;
  } catch {
    // body en texto plano
  }
  const code = res.status === 429 || res.status === 503 ? 'busy'
    : res.status === 401 || res.status === 403 ? 'signin'
      : res.status === 402 ? 'quota'
        : null;
  return Object.assign(new Error(message), { status: res.status, code });
}

async function checkStatus() {
  const keys = getApiKeys();
  const model = getModel();
  if (!keys.length) {
    return {
      ok: false,
      code: 'nokey',
      error: 'no_key',
      message: 'Falta configurar la API key de OpenRouter',
      model,
    };
  }

  let sawAuthError = false;
  let lastError = null;

  for (let i = 0; i < keys.length; i++) {
    try {
      const res = await fetch(`${BASE_URL}/key`, {
        headers: { Authorization: `Bearer ${keys[i]}` },
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        return {
          ok: true,
          model,
          keyIndex: i,
          totalKeys: keys.length,
        };
      }
      if (res.status === 401 || res.status === 403) {
        sawAuthError = true;
      }
      lastError = await failure(res);
    } catch (err) {
      lastError = err;
    }
  }

  return {
    ok: false,
    error: sawAuthError ? 'invalid_key' : 'network',
    message: lastError?.message || 'No se pudo conectar con OpenRouter',
    model,
  };
}

function toOpenAiTools(tools = []) {
  if (!Array.isArray(tools) || !tools.length) return undefined;
  return tools.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description || '',
      parameters: t.parameters || { type: 'object', properties: {} },
    },
  }));
}

async function postChatCompletions(body, apiKey, signal) {
  return fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: headersFor(apiKey),
    body: JSON.stringify(body),
    signal,
  });
}

function hasImageContent(messages = []) {
  return messages.some((m) =>
    Array.isArray(m?.content) && m.content.some((p) => p?.type === 'image_url')
  );
}

async function requestWithFallback(baseBody, keys, fallbackModels = FALLBACK_FREE_MODELS, signal) {
  const primaryModel = baseBody.model || getModel();
  const modelCandidates = [...new Set([primaryModel, ...fallbackModels])];
  let lastError = null;

  for (let mIdx = 0; mIdx < modelCandidates.length; mIdx++) {
    const model = modelCandidates[mIdx];
    let tryWithoutTools = false;
    let tryWithoutReasoning = false;
    let shouldTryNextModel = false;

    for (let kIdx = 0; kIdx < keys.length; kIdx++) {
      const key = keys[kIdx];
      let payload = { ...baseBody, model };
      if (tryWithoutTools) delete payload.tools;
      if (tryWithoutReasoning) delete payload.reasoning;

      let res = await postChatCompletions(payload, key, signal);

      if (res.status === 400 && payload.reasoning) {
        const errText = await res.clone().text().catch(() => '');
        if (/reasoning/i.test(errText)) {
          tryWithoutReasoning = true;
          const stripped = { ...payload };
          delete stripped.reasoning;
          res = await postChatCompletions(stripped, key, signal);
        }
      }

      if ((res.status === 400 || res.status === 404) && payload.tools) {
        const errText = await res.clone().text().catch(() => '');
        if (/tool|function/i.test(errText)) {
          tryWithoutTools = true;
          const stripped = { ...payload };
          delete stripped.tools;
          res = await postChatCompletions(stripped, key, signal);
        }
      }

      if (res.ok) {
        return { res, model, keyIndex: kIdx };
      }

      lastError = await failure(res);

      if ([404, 429, 503].includes(res.status)) {
        shouldTryNextModel = true;
      }
      if (RETRYABLE_KEY_STATUSES.has(res.status) && kIdx < keys.length - 1) {
        console.warn(`[capri:openrouter] Clave #${kIdx + 1} falló (${res.status}), rotando a respaldo...`);
        continue;
      }
      break;
    }

    if (!shouldTryNextModel && mIdx < modelCandidates.length - 1) {
      // Si falló con 400 por el modelo actual (p. ej. no soporta imágenes), permitir probar el siguiente modelo
      if (lastError?.status === 400) {
        shouldTryNextModel = true;
      }
    }
    if (!shouldTryNextModel) break;
  }

  throw lastError || new Error('OpenRouter no respondió correctamente.');
}

async function chat({ messages, model: modelOverride, tools = [], onToolCall }, onDelta, signal) {
  const keys = getApiKeys();
  if (!keys.length) {
    throw new Error('No se encontró OPENROUTER_API_KEY. Configura tu clave en el archivo .env.');
  }

  let activeModel = modelOverride || getModel();
  const openAiTools = toOpenAiTools(tools);
  const conversation = messages.map((m) => ({ ...m }));
  const MAX_TOOL_TURNS = 3;
  let fullText = '';

  for (let turn = 0; turn <= MAX_TOOL_TURNS; turn++) {
    const needsVision = hasImageContent(conversation);
    const candidateModels = needsVision
      ? [...new Set([
          ...(activeModel === 'openrouter/free' ? [] : [activeModel]),
          ...VISION_FALLBACK_MODELS,
          'openrouter/free',
        ])]
      : [...new Set([activeModel, ...FALLBACK_FREE_MODELS])];

    let turnText = '';
    let toolCalls = [];
    let usedModel = candidateModels[0];

    for (let cIdx = 0; cIdx < candidateModels.length; cIdx++) {
      const tryModel = candidateModels[cIdx];
      const body = {
        model: tryModel,
        messages: conversation,
        stream: true,
        temperature: 0.75,
        max_tokens: 1024,
        reasoning: { effort: 'none' },
        ...(openAiTools ? { tools: openAiTools } : {}),
      };

      const resp = await requestWithFallback(
        body,
        keys,
        candidateModels.slice(cIdx + 1),
        signal
      );
      usedModel = resp.model;

      const decoder = new TextDecoder();
      let buffer = '';
      turnText = '';
      const toolCallsByIndex = new Map();

      const processLine = (line) => {
        if (!line || line.startsWith(':')) return;
        if (!line.startsWith('data:')) return;
        const rawJson = line.slice(5).trim();
        if (!rawJson || rawJson === '[DONE]') return;
        try {
          const parsed = JSON.parse(rawJson);
          if (parsed.error) {
            throw new Error(parsed.error.message || 'Error en stream de OpenRouter');
          }
          const choice = parsed.choices?.[0];
          const delta = choice?.delta;
          if (!delta) return;

          if (typeof delta.content === 'string' && delta.content.length > 0) {
            turnText += delta.content;
            fullText += delta.content;
            if (typeof onDelta === 'function') {
              onDelta(delta.content);
            }
          }

          if (Array.isArray(delta.tool_calls)) {
            for (const tc of delta.tool_calls) {
              const idx = typeof tc.index === 'number' ? tc.index : 0;
              let entry = toolCallsByIndex.get(idx);
              if (!entry) {
                entry = {
                  id: tc.id || `call_${turn}_${idx}`,
                  type: 'function',
                  function: { name: '', arguments: '' },
                };
                toolCallsByIndex.set(idx, entry);
              }
              if (tc.id) entry.id = tc.id;
              if (tc.function?.name) entry.function.name += tc.function.name;
              if (typeof tc.function?.arguments === 'string') {
                entry.function.arguments += tc.function.arguments;
              }
            }
          }
        } catch (err) {
          if (err?.message?.includes('Error en stream')) throw err;
        }
      };

      for await (const chunk of resp.res.body) {
        buffer += decoder.decode(chunk, { stream: true });
        let nl;
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          processLine(line);
        }
      }
      if (buffer.trim()) {
        processLine(buffer.trim());
      }

      toolCalls = [...toolCallsByIndex.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([, tc]) => tc)
        .filter((tc) => tc.function?.name);

      if (turnText.trim() || toolCalls.length > 0) {
        break;
      }

      const usedIdx = candidateModels.indexOf(usedModel);
      if (usedIdx >= 0 && usedIdx > cIdx) {
        cIdx = usedIdx;
      }
      console.warn(`[capri:openrouter] Modelo ${usedModel} devolvió respuesta vacía en chat, probando siguiente...`);
    }

    activeModel = usedModel;

    if (toolCalls.length > 0 && typeof onToolCall === 'function' && turn < MAX_TOOL_TURNS) {
      conversation.push({
        role: 'assistant',
        content: turnText || null,
        tool_calls: toolCalls,
      });

      const pendingImages = [];
      for (const tc of toolCalls) {
        let parsedArgs = {};
        try {
          parsedArgs = tc.function.arguments ? JSON.parse(tc.function.arguments) : {};
        } catch {
          parsedArgs = {};
        }
        const result = await onToolCall(tc.function.name, parsedArgs);
        const { image, ...jsonResult } = result || {};
        conversation.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify(jsonResult),
        });
        if (image?.base64) {
          pendingImages.push(image);
        }
      }

      if (pendingImages.length > 0) {
        conversation.push({
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'Aquí está la imagen capturada desde la webcam. Úsala para responderle al usuario.',
            },
            ...pendingImages.map((img) => ({
              type: 'image_url',
              image_url: {
                url: `data:${img.mimeType || 'image/jpeg'};base64,${img.base64}`,
              },
            })),
          ],
        });
      }
      continue;
    }

    if (!fullText.trim()) {
      throw new Error('OpenRouter no generó texto en su respuesta.');
    }

    return fullText;
  }

  return fullText;
}

async function vision({ persona, prompt, imageBase64, mimeType = 'image/jpeg', model: modelOverride } = {}) {
  const keys = getApiKeys();
  const model = modelOverride || getModel();
  if (!keys.length) {
    return { ok: false, code: 'noai', error: 'Falta OPENROUTER_API_KEY en .env', model };
  }

  const messages = [];
  if (persona) {
    messages.push({ role: 'system', content: persona });
  }
  messages.push({
    role: 'user',
    content: [
      { type: 'text', text: prompt || 'Describe brevemente lo que ves en pantalla.' },
      {
        type: 'image_url',
        image_url: { url: `data:${mimeType};base64,${imageBase64}` },
      },
    ],
  });

  const requested = modelOverride || getModel();
  const candidates = [...new Set([
    ...VISION_FALLBACK_MODELS,
    ...(requested && !VISION_FALLBACK_MODELS.includes(requested) ? [requested] : []),
  ])];

  let lastError = null;
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    try {
      const { res, model: usedModel } = await requestWithFallback(
        {
          model: candidate,
          messages,
          stream: false,
          temperature: 0.7,
          max_tokens: 512,
          reasoning: { effort: 'none' },
        },
        keys,
        candidates.slice(i + 1)
      );
      const data = await res.json();
      const text = String(data?.choices?.[0]?.message?.content || '').trim();
      if (text) {
        return { ok: true, text, model: usedModel };
      }
      lastError = 'OpenRouter no devolvió descripción de la imagen.';
      const usedIdx = candidates.indexOf(usedModel);
      if (usedIdx > i) i = usedIdx;
    } catch (err) {
      lastError = err?.message || 'Error en visión de OpenRouter';
    }
  }

  return { ok: false, error: lastError || 'Error en visión de OpenRouter', model: requested };
}

module.exports = {
  getApiKey,
  getApiKeys,
  getModel,
  checkStatus,
  chat,
  vision,
};
