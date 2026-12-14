'use strict';

// Cliente para Google Gemini API (por defecto Gemini 4 Hydrogen).
// Conexión directa mediante REST API oficial de Google AI Studio con soporte streaming (SSE).
// Utiliza la API Key guardada desde el chat (config.json) o el archivo .env.

const config = require('../config');
const setup = require('../setup');

function getApiKey() {
  const stored = setup.openKey(config.load().apiKeys?.gemini);
  if (stored && stored !== 'tu_api_key_aqui') {
    return stored;
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key || key.trim() === '' || key === 'tu_api_key_aqui') {
    return null;
  }
  return key.trim();
}

function getModel() {
  return process.env.GEMINI_MODEL || 'gemini-4-hydrogen';
}

function buildThinkingConfig(model = getModel()) {
  if (/^gemini-4\b/i.test(String(model || ''))) {
    return { thinkingLevel: 'low' };
  }
  return { thinkingBudget: 0 };
}

function extractResponseText(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  let text = '';
  for (const part of parts) {
    if (!part || part.thought === true) continue;
    if (typeof part.text === 'string' && part.text.length > 0) {
      text += part.text;
    }
  }
  return text;
}

async function failure(res) {
  const body = await res.text().catch(() => '');
  try {
    const json = JSON.parse(body);
    return new Error(json.error?.message || `Gemini API respondió con código ${res.status}`);
  } catch {
    return new Error(body || `Gemini API error ${res.status}`);
  }
}

// Verifica si la API Key está configurada y accesible
async function checkStatus() {
  const apiKey = getApiKey();
  if (!apiKey) {
    return {
      ok: false,
      code: 'nokey',
      error: 'no_key',
      message: 'Falta configurar la API key de Gemini',
      model: getModel(),
    };
  }

  try {
    const model = getModel();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}?key=${apiKey}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) {
      return { ok: false, error: 'invalid_key', model };
    }
    return { ok: true, model };
  } catch (err) {
    return { ok: false, error: 'network', message: err.message, model: getModel() };
  }
}

function toGeminiTools(tools = []) {
  if (!tools.length) return undefined;
  return [{
    functionDeclarations: tools.map((t) => {
      const decl = {
        name: t.name,
        description: t.description,
      };
      const props = t.parameters?.properties || {};
      if (Object.keys(props).length > 0) {
        decl.parameters = {
          type: 'OBJECT',
          properties: Object.fromEntries(
            Object.entries(props).map(([k, v]) => {
              const prop = {
                type: String(v.type || 'string').toUpperCase(),
                description: v.description || '',
              };
              if (Array.isArray(v.enum)) prop.enum = v.enum;
              return [k, prop];
            })
          ),
          required: t.parameters?.required || [],
        };
      }
      return decl;
    }),
  }];
}

// Transforma el historial de mensajes [ { role: 'user'|'assistant'|'system', content } ]
// al formato de Gemini Contents y SystemInstruction
function formatGeminiPayload(messages, { disableThinking = true, tools = [], model = getModel() } = {}) {
  let systemText = '';
  const contents = [];

  for (const msg of messages) {
    if (msg.role === 'system') {
      systemText = systemText ? `${systemText}\n\n${msg.content}` : msg.content;
    } else if (msg.parts) {
      contents.push({
        role: msg.role === 'assistant' ? 'model' : msg.role,
        parts: msg.parts,
      });
    } else {
      contents.push({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: msg.content }],
      });
    }
  }

  // Gemini requiere al menos un mensaje de usuario si contents está vacío
  if (contents.length === 0) {
    contents.push({ role: 'user', parts: [{ text: 'Hola' }] });
  }

  const generationConfig = {
    temperature: 0.75,
    maxOutputTokens: 2048,
  };

  // Minimizar el thinking interno en chat conversacional rápido:
  // Gemini 4 usa thinkingLevel: 'low'; Gemini 2.5/3 usa thinkingBudget: 0
  if (disableThinking) {
    generationConfig.thinkingConfig = buildThinkingConfig(model);
  }

  const payload = {
    contents,
    generationConfig,
  };

  const geminiTools = toGeminiTools(tools);
  if (geminiTools) {
    payload.tools = geminiTools;
  }

  if (systemText) {
    payload.systemInstruction = {
      parts: [{ text: systemText }],
    };
  }

  return payload;
}

// Envío de mensaje a Gemini con streaming de respuestas en tiempo real y soporte Tool Calling
async function chat({ messages, model: modelOverride, tools = [], onToolCall }, onDelta, signal) {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new Error('No se encontró GEMINI_API_KEY. Configura tu clave en el archivo .env.');
  }

  const model = modelOverride || getModel();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${apiKey}`;

  const conversation = [...messages];
  const MAX_TOOL_TURNS = 3;
  let fullText = '';

  for (let turn = 0; turn <= MAX_TOOL_TURNS; turn++) {
    let payload = formatGeminiPayload(conversation, { disableThinking: true, tools, model });
    let res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });

    // Si el modelo rechaza thinkingConfig (400), reintentamos sin thinkingConfig
    if (res.status === 400) {
      const errorBody = await res.clone().text().catch(() => '');
      if (errorBody.includes('thinkingConfig') || errorBody.includes('thinkingBudget') || errorBody.includes('thinkingLevel')) {
        payload = formatGeminiPayload(conversation, { disableThinking: false, tools, model });
        res = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          signal,
        });
      }
    }

    if (!res.ok) throw await failure(res);

    const decoder = new TextDecoder();
    let buffer = '';
    let turnText = '';
    let finishReason = null;
    const modelParts = [];
    const functionCalls = [];

    function processLine(line) {
      if (!line.startsWith('data: ')) return;
      const rawJson = line.slice(6).trim();
      if (!rawJson || rawJson === '[DONE]') return;
      try {
        const parsed = JSON.parse(rawJson);
        const candidate = parsed.candidates?.[0];
        if (candidate?.finishReason) {
          finishReason = candidate.finishReason;
        }
        if (candidate?.content?.parts && Array.isArray(candidate.content.parts)) {
          for (const part of candidate.content.parts) {
            if (!part) continue;
            if (part.functionCall) {
              modelParts.push(part);
              functionCalls.push(part.functionCall);
            } else if (part.thought) {
              modelParts.push(part);
            } else if (typeof part.text === 'string' && part.text.length > 0) {
              modelParts.push(part);
              turnText += part.text;
              fullText += part.text;
              if (typeof onDelta === 'function') {
                onDelta(part.text);
              }
            } else if (part.thoughtSignature) {
              modelParts.push(part);
            }
          }
        }
      } catch {
        // Fragmento no parseable, omitir
      }
    }

    for await (const chunk of res.body) {
      buffer += decoder.decode(chunk, { stream: true });
      let nl;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        processLine(line);
      }
    }

    // Procesar cualquier línea remanente en el buffer
    if (buffer.trim()) {
      processLine(buffer.trim());
    }

    // Si Gemini invocó herramientas y tenemos manejador, ejecutarlas y continuar el ciclo
    if (functionCalls.length > 0 && typeof onToolCall === 'function' && turn < MAX_TOOL_TURNS) {
      conversation.push({ role: 'assistant', parts: modelParts });

      const responseParts = [];
      for (const call of functionCalls) {
        const result = await onToolCall(call.name, call.args || {});
        const { image, ...jsonResult } = result || {};
        responseParts.push({
          functionResponse: {
            name: call.name,
            response: jsonResult,
          },
        });
        if (image?.base64) {
          responseParts.push({
            inlineData: {
              mimeType: image.mimeType || 'image/jpeg',
              data: image.base64,
            },
          });
        }
      }
      conversation.push({ role: 'user', parts: responseParts });
      continue;
    }

    if (!fullText.trim()) {
      if (finishReason === 'SAFETY') {
        throw new Error('La respuesta fue bloqueada por filtros de seguridad de Gemini.');
      }
      if (finishReason === 'MAX_TOKENS') {
        throw new Error('Gemini agotó el límite de tokens antes de emitir la respuesta.');
      }
      throw new Error('Gemini no generó texto en su respuesta.');
    }

    return fullText;
  }

  return fullText;
}

// Transcribe un fragmento de audio codificado en base64 usando la API multimodal de Gemini
async function transcribeAudio({ base64, mimeType = 'audio/webm' }) {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new Error('Falta configurar GEMINI_API_KEY en .env');
  }

  const cleanMime = mimeType.split(';')[0].trim() || 'audio/webm';
  const prompt = 'Transcribe fielmente lo que dice la persona en este audio (en español; puede incluir el nombre "Capri" o términos técnicos en inglés). Devuelve EXCLUSIVAMENTE el texto hablado, sin comillas ni explicaciones. Si no hay voz humana clara o solo hay silencio/ruido, responde exactamente "[SILENCIO]".';

  const candidateModels = [...new Set([getModel(), 'gemini-flash-lite-latest'])];
  let lastError = null;

  for (const model of candidateModels) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    try {
      const makeReq = (withThinking) => fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: cleanMime,
                  data: base64,
                },
              },
            ],
          }],
          generationConfig: {
            temperature: 0.0,
            maxOutputTokens: 512,
            ...(withThinking ? { thinkingConfig: buildThinkingConfig(model) } : {}),
          },
        }),
      });

      let res = await makeReq(true);
      if (res.status === 400) {
        const errorBody = await res.clone().text().catch(() => '');
        if (errorBody.includes('thinkingConfig') || errorBody.includes('thinkingBudget') || errorBody.includes('thinkingLevel')) {
          res = await makeReq(false);
        }
      }

      if (res.ok) {
        const data = await res.json();
        const transcript = extractResponseText(data).trim();
        if (!transcript || transcript.includes('[SILENCIO]')) {
          return '';
        }
        return transcript;
      }

      lastError = await failure(res);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('No se pudo transcribir el audio');
}

module.exports = {
  getApiKey,
  getModel,
  buildThinkingConfig,
  extractResponseText,
  checkStatus,
  chat,
  transcribeAudio,
};



