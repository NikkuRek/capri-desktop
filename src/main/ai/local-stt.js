'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { app } = require('electron');
const sherpaOnnx = require('sherpa-onnx-node');
const bilingual = require('../bilingual');

const execFileAsync = promisify(execFile);

const MODEL_ARCHIVE_URL =
  'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-base.tar.bz2';
const MODEL_SUBDIR = 'sherpa-onnx-whisper-base';

let recognizer = null;
let recognizerPromise = null;
let downloadPromise = null;
let decodeQueue = Promise.resolve();

function getModelRootDir() {
  if (process.env.CAPRI_STT_DIR) {
    return process.env.CAPRI_STT_DIR;
  }
  if (app && typeof app.getPath === 'function') {
    return path.join(app.getPath('userData'), 'stt-model');
  }
  return path.join(os.homedir(), '.config', 'capri-desktop', 'stt-model');
}

function getOptimalThreads() {
  const envThreads = Number(process.env.CAPRI_STT_THREADS);
  if (Number.isInteger(envThreads) && envThreads > 0) {
    return envThreads;
  }
  const logical = os.cpus().length || 2;
  if (logical <= 2) return 1;
  if (logical <= 4) return 2;
  return Math.min(4, Math.floor(logical / 2));
}

function findModelInDir(dir, prefix) {
  const tokens = path.join(dir, `${prefix}-tokens.txt`);
  if (!fs.existsSync(tokens)) return null;

  const preferFp32 = process.env.CAPRI_STT_PRECISION === 'fp32';
  const int8Encoder = path.join(dir, `${prefix}-encoder.int8.onnx`);
  const int8Decoder = path.join(dir, `${prefix}-decoder.int8.onnx`);
  const fp32Encoder = path.join(dir, `${prefix}-encoder.onnx`);
  const fp32Decoder = path.join(dir, `${prefix}-decoder.onnx`);

  if (!preferFp32 && fs.existsSync(int8Encoder) && fs.existsSync(int8Decoder)) {
    return { dir, encoder: int8Encoder, decoder: int8Decoder, tokens, precision: 'int8', variant: prefix };
  }
  if (fs.existsSync(fp32Encoder) && fs.existsSync(fp32Decoder)) {
    return { dir, encoder: fp32Encoder, decoder: fp32Decoder, tokens, precision: 'fp32', variant: prefix };
  }
  if (fs.existsSync(int8Encoder) && fs.existsSync(int8Decoder)) {
    return { dir, encoder: int8Encoder, decoder: int8Decoder, tokens, precision: 'int8', variant: prefix };
  }
  return null;
}

function findModelFiles(rootDir) {
  const preferTiny = process.env.CAPRI_STT_MODEL === 'tiny';
  const orderedSpecs = preferTiny
    ? [
        [path.join(rootDir, 'sherpa-onnx-whisper-tiny'), 'tiny'],
        [path.join(rootDir, MODEL_SUBDIR), 'base'],
        [rootDir, 'tiny'],
        [rootDir, 'base'],
      ]
    : [
        [path.join(rootDir, MODEL_SUBDIR), 'base'],
        [path.join(rootDir, 'sherpa-onnx-whisper-tiny'), 'tiny'],
        [rootDir, 'base'],
        [rootDir, 'tiny'],
      ];

  for (const [dir, prefix] of orderedSpecs) {
    const found = findModelInDir(dir, prefix);
    if (found) return found;
  }
  return null;
}

async function ensureModelDownloaded() {
  const rootDir = getModelRootDir();
  const existing = findModelFiles(rootDir);
  if (existing) return existing;

  if (downloadPromise) return downloadPromise;

  downloadPromise = (async () => {
    fs.mkdirSync(rootDir, { recursive: true });
    const archivePath = path.join(rootDir, 'whisper-base.tar.bz2');
    console.log(`[capri:stt] Modelo local no encontrado en ${rootDir}. Descargando ${MODEL_SUBDIR}...`);

    try {
      const res = await fetch(MODEL_ARCHIVE_URL, { redirect: 'follow' });
      if (!res.ok) {
        throw new Error(`Descarga fallida (${res.status} ${res.statusText})`);
      }
      const arrayBuf = await res.arrayBuffer();
      await fs.promises.writeFile(archivePath, Buffer.from(arrayBuf));

      await execFileAsync('tar', ['-xjf', archivePath, '-C', rootDir], { timeout: 120000 });
      await fs.promises.unlink(archivePath).catch(() => {});

      const files = findModelFiles(rootDir);
      if (!files) {
        throw new Error(`No se encontraron los archivos ONNX tras extraer en ${rootDir}`);
      }
      console.log(`[capri:stt] Modelo Whisper (${files.variant} ${files.precision}) listo en: ${files.dir}`);
      return files;
    } finally {
      await fs.promises.unlink(archivePath).catch(() => {});
      downloadPromise = null;
    }
  })();

  return downloadPromise;
}

async function getRecognizer() {
  if (recognizer) return recognizer;
  if (recognizerPromise) return recognizerPromise;

  recognizerPromise = (async () => {
    try {
      const files = await ensureModelDownloaded();
      const threads = getOptimalThreads();
      const config = {
        featConfig: {
          sampleRate: 16000,
          featureDim: 80,
        },
        modelConfig: {
          whisper: {
            encoder: files.encoder,
            decoder: files.decoder,
            language: 'es',
            task: 'transcribe',
            tailPaddings: 500,
          },
          tokens: files.tokens,
          numThreads: threads,
          provider: 'cpu',
          debug: 0,
        },
      };

      recognizer = typeof sherpaOnnx.OfflineRecognizer.createAsync === 'function'
        ? await sherpaOnnx.OfflineRecognizer.createAsync(config)
        : new sherpaOnnx.OfflineRecognizer(config);

      console.log(
        `[capri:stt] Motor STT local inicializado (Whisper ${files.variant} ${files.precision}, ${threads} hilos, async).`
      );
      return recognizer;
    } finally {
      recognizerPromise = null;
    }
  })();

  return recognizerPromise;
}

function cleanWhisperText(raw) {
  let text = String(raw || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\((?:m[úu]sica|music|silencio|silence|risas|aplausos|sonido[^)]*)\)/gi, ' ')
    .replace(/[♪♫]+/g, ' ')
    .replace(/\b(?:subt[ií]tulos?(?:\s+realizados|\s+por)?[^.!\n]*|amara\.org|gracias por ver[^.!\n]*|suscr[ií]bete al canal[^.!\n]*|thank you for watching[^.!\n]*)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Colapsar alucinaciones en bucle (p. ej. "después de la noche después de la noche después de la noche")
  text = text.replace(/\b(\S+(?:\s+\S+){0,4})(?:\s+\1){2,}\b/giu, '$1').trim();
  return text;
}

function wavBufferToFloat32(audioBuffer) {
  const buf = Buffer.isBuffer(audioBuffer) ? audioBuffer : Buffer.from(audioBuffer);
  let sampleRate = 16000;
  let pcmOffset = 0;

  if (buf.length >= 44 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') {
    sampleRate = buf.readUInt32LE(24) || 16000;
    pcmOffset = 44;
  }

  const pcmBytes = buf.subarray(pcmOffset);
  const sampleCount = Math.floor(pcmBytes.length / 2);
  const samples = new Float32Array(sampleCount);

  for (let i = 0; i < sampleCount; i++) {
    samples[i] = pcmBytes.readInt16LE(i * 2) / 32768;
  }

  return { sampleRate, samples };
}

function extractAudioInput(input) {
  if (!input) return { sampleRate: 16000, samples: new Float32Array(0) };

  if (input instanceof Float32Array) {
    return { sampleRate: 16000, samples: input };
  }

  if (typeof input === 'object' && !Buffer.isBuffer(input) && !(input instanceof Uint8Array) && input.samples) {
    const sampleRate = Number(input.sampleRate) || 16000;
    const raw = input.samples;
    if (raw instanceof Float32Array) {
      return { sampleRate, samples: raw };
    }
    if (raw instanceof Int16Array) {
      const f32 = new Float32Array(raw.length);
      for (let i = 0; i < raw.length; i++) f32[i] = raw[i] / 32768;
      return { sampleRate, samples: f32 };
    }
    if (ArrayBuffer.isView(raw)) {
      const f32 = new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4));
      return { sampleRate, samples: new Float32Array(f32) };
    }
    if (Array.isArray(raw)) {
      return { sampleRate, samples: Float32Array.from(raw) };
    }
  }

  return wavBufferToFloat32(input);
}

/**
 * Recorta silencio inicial y final preservando ~350ms de colchón inicial (para que Whisper
 * int8 no recorte la primera palabra) y ~200ms de cola final.
 * @param {Float32Array} samples
 * @param {number} sampleRate
 * @returns {Float32Array}
 */
function trimSilence(samples, sampleRate = 16000) {
  if (!samples || samples.length === 0) return new Float32Array(0);
  const threshold = 0.005;
  let first = -1;
  let last = -1;

  for (let i = 0; i < samples.length; i++) {
    if (Math.abs(samples[i]) > threshold) {
      first = i;
      break;
    }
  }
  if (first === -1) return new Float32Array(0);

  for (let i = samples.length - 1; i >= first; i--) {
    if (Math.abs(samples[i]) > threshold) {
      last = i;
      break;
    }
  }

  // Mínimo ~180ms de habla activa
  const activeMin = Math.round(sampleRate * 0.18);
  if (last - first + 1 < activeMin) {
    return new Float32Array(0);
  }

  const leadPad = Math.round(sampleRate * 0.35); // 5600 muestras @ 16kHz
  const tailPad = Math.round(sampleRate * 0.20); // 3200 muestras @ 16kHz
  const end = Math.min(samples.length, last + 1 + tailPad);

  if (first >= leadPad) {
    return samples.subarray(first - leadPad, end);
  }

  const zeroLead = leadPad - first;
  const slice = samples.subarray(0, end);
  const padded = new Float32Array(zeroLead + slice.length);
  padded.set(slice, zeroLead);
  return padded;
}

/**
 * Transcribe audio PCM/WAV o Float32Array directo a texto local con Whisper (sherpa-onnx async).
 * @param {Buffer|Uint8Array|Float32Array|{samples: Float32Array|Int16Array, sampleRate?: number}} audioInput
 * @returns {Promise<string>}
 */
async function transcribeLocal(audioInput) {
  const { sampleRate, samples: rawSamples } = extractAudioInput(audioInput);
  if (!rawSamples || rawSamples.length === 0) {
    return '';
  }

  const samples = trimSilence(rawSamples, sampleRate);
  if (!samples || samples.length === 0) {
    return '';
  }

  const runDecode = async () => {
    const rec = await getRecognizer();
    const stream = rec.createStream();
    stream.acceptWaveform({ sampleRate, samples });

    const result = typeof rec.decodeAsync === 'function'
      ? await rec.decodeAsync(stream)
      : (() => {
          rec.decode(stream);
          return rec.getResult(stream);
        })();

    const cleaned = cleanWhisperText(result?.text);
    if (!cleaned) return '';

    const normalized = bilingual.normalizeBilingualText(cleaned);
    if (normalized !== cleaned) {
      console.log(`[Capri:STT] Texto reconocido: "${cleaned}" -> "${normalized}"`);
    } else {
      console.log('[Capri:STT] Texto reconocido:', normalized);
    }
    return normalized;
  };

  // Serializar inferencias ONNX para no saturar núcleos en CPU de bajo rendimiento
  const task = decodeQueue.then(runDecode, runDecode);
  decodeQueue = task.catch(() => {});
  return task;
}

module.exports = {
  transcribeLocal,
  getModelRootDir,
  getOptimalThreads,
  ensureModelDownloaded,
  trimSilence,
  cleanWhisperText,
};
