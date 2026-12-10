// AudioWorkletProcessor optimizado para CPUs de bajo rendimiento.
// Ejecuta el VAD completo (RMS sin DC + ZCR + histéresis + ring-buffer de pre-roll)
// en el hilo de audio sin emitir mensajes durante el silencio.

const FRAME_SIZE = 512; // 32ms @ 16kHz
const PRE_ROLL_FRAMES = 15; // ~480ms previos para no cortar el inicio ("Capri" / "Abre")
const PRE_ROLL_SAMPLES = FRAME_SIZE * PRE_ROLL_FRAMES; // 7680
const MAX_SPEECH_SAMPLES = 128000; // 8.0s máximo por frase
const WARMUP_FRAMES = 8; // ~256ms para calibrar piso de ruido inicial
const ONSET_CONSECUTIVE = 2; // ~64ms de voz sostenida para disparar
const TAIL_KEEP_FRAMES = 5; // ~160ms de cola tras finalizar habla

class VadProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.paused = false;
    this.directListen = false;

    this.frameBuf = new Float32Array(FRAME_SIZE);
    this.frameOffset = 0;

    // Ring buffer preasignado para pre-roll (cero allocs por trama en silencio)
    this.preRoll = new Float32Array(PRE_ROLL_SAMPLES);
    this.preRollWrite = 0;
    this.preRollFilled = 0;

    // Acumulador preasignado para el segmento de habla activo
    this.speechBuf = new Float32Array(MAX_SPEECH_SAMPLES);
    this.speechLen = 0;

    this.warmupLeft = WARMUP_FRAMES;
    this.noiseFloor = 0.0012;
    this.speaking = false;
    this.onsetCount = 0;
    this.voicedFrames = 0;
    this.silenceFrames = 0;
    this.maxPeak = 0;
    this.readySent = false;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'config') {
        if (typeof msg.paused === 'boolean') {
          this.paused = msg.paused;
          if (this.paused) this.resetSpeechState();
        }
        if (typeof msg.directListen === 'boolean') {
          this.directListen = msg.directListen;
        }
      } else if (msg.type === 'reset') {
        this.resetSpeechState();
      }
    };
  }

  resetSpeechState() {
    if (this.speaking) {
      this.port.postMessage({ type: 'vad-state', speaking: false });
    }
    this.speaking = false;
    this.speechLen = 0;
    this.onsetCount = 0;
    this.voicedFrames = 0;
    this.silenceFrames = 0;
    this.maxPeak = 0;
    this.preRollWrite = 0;
    this.preRollFilled = 0;
    this.frameOffset = 0;
  }

  pushPreRoll(frame) {
    this.preRoll.set(frame, this.preRollWrite);
    this.preRollWrite = (this.preRollWrite + FRAME_SIZE) % PRE_ROLL_SAMPLES;
    if (this.preRollFilled < PRE_ROLL_SAMPLES) {
      this.preRollFilled += FRAME_SIZE;
    }
  }

  copyPreRollToSpeech() {
    if (this.preRollFilled === 0) return;
    if (this.preRollFilled < PRE_ROLL_SAMPLES) {
      this.speechBuf.set(this.preRoll.subarray(0, this.preRollFilled), 0);
      this.speechLen = this.preRollFilled;
    } else {
      const tailLen = PRE_ROLL_SAMPLES - this.preRollWrite;
      this.speechBuf.set(this.preRoll.subarray(this.preRollWrite), 0);
      if (this.preRollWrite > 0) {
        this.speechBuf.set(this.preRoll.subarray(0, this.preRollWrite), tailLen);
      }
      this.speechLen = PRE_ROLL_SAMPLES;
    }
    this.preRollWrite = 0;
    this.preRollFilled = 0;
  }

  appendFrame(frame) {
    const space = MAX_SPEECH_SAMPLES - this.speechLen;
    if (space <= 0) return false;
    const n = Math.min(space, FRAME_SIZE);
    this.speechBuf.set(frame.subarray(0, n), this.speechLen);
    this.speechLen += n;
    return true;
  }

  finalizeUtterance() {
    const excessSilenceFrames = Math.max(0, this.silenceFrames - TAIL_KEEP_FRAMES);
    const trimmedLen = Math.max(0, this.speechLen - excessSilenceFrames * FRAME_SIZE);

    const minFrames = this.directListen ? 4 : 5;
    const minLen = this.directListen ? 3600 : 4480;
    const minPeak = Math.max(0.008, this.noiseFloor * 3.2);

    const valid =
      this.voicedFrames >= minFrames &&
      trimmedLen >= minLen &&
      this.maxPeak >= minPeak;

    const peak = this.maxPeak;

    this.speaking = false;
    this.speechLen = 0;
    this.onsetCount = 0;
    this.voicedFrames = 0;
    this.silenceFrames = 0;
    this.maxPeak = 0;

    this.port.postMessage({ type: 'vad-state', speaking: false });

    if (!valid) return;

    // Copia nueva para transferir ArrayBuffer sin desconectar el buffer interno reutilizable
    const out = new Float32Array(trimmedLen);
    if (peak > 0.0008 && peak < 0.60) {
      const gain = Math.min(28, 0.80 / peak);
      for (let i = 0; i < trimmedLen; i++) {
        const v = this.speechBuf[i] * gain;
        out[i] = v > 1 ? 1 : v < -1 ? -1 : v;
      }
    } else {
      out.set(this.speechBuf.subarray(0, trimmedLen));
    }

    this.port.postMessage(
      { type: 'utterance', samples: out, sampleRate, peak },
      [out.buffer]
    );
  }

  processFrame(frame) {
    let mean = 0;
    for (let i = 0; i < FRAME_SIZE; i++) {
      mean += frame[i];
    }
    mean /= FRAME_SIZE;

    let sumSq = 0;
    let peak = 0;
    let crossings = 0;
    let prev = frame[0] - mean;
    for (let i = 0; i < FRAME_SIZE; i++) {
      const centered = frame[i] - mean;
      sumSq += centered * centered;
      const absV = centered < 0 ? -centered : centered;
      if (absV > peak) peak = absV;
      if (i > 0 && ((centered >= 0 && prev < 0) || (centered < 0 && prev >= 0))) {
        crossings++;
      }
      prev = centered;
    }

    if (!this.readySent && peak > 0) {
      this.readySent = true;
      this.port.postMessage({ type: 'ready', sampleRate });
    }

    const rms = Math.sqrt(sumSq / FRAME_SIZE);
    const zcr = crossings / FRAME_SIZE;

    if (this.warmupLeft > 0) {
      this.warmupLeft--;
      this.noiseFloor = Math.min(0.012, this.noiseFloor * 0.6 + Math.min(rms, 0.015) * 0.4);
      this.pushPreRoll(frame);
      return;
    }

    const onsetThreshold = Math.max(0.0038, this.noiseFloor * 2.5);
    const sustainThreshold = onsetThreshold * 0.70;
    const isSpeechLikeZcr = zcr >= 0.005 && zcr <= 0.58;

    if (!this.speaking) {
      if (rms > onsetThreshold && isSpeechLikeZcr) {
        this.onsetCount++;
        this.pushPreRoll(frame);
        if (peak > this.maxPeak) this.maxPeak = peak;

        if (this.onsetCount >= ONSET_CONSECUTIVE) {
          this.speaking = true;
          this.voicedFrames = this.onsetCount;
          this.silenceFrames = 0;
          this.copyPreRollToSpeech();
          this.port.postMessage({ type: 'vad-state', speaking: true });
        }
      } else {
        this.onsetCount = 0;
        this.maxPeak = 0;
        if (rms < 0.025) {
          this.noiseFloor = Math.min(0.012, this.noiseFloor * 0.94 + rms * 0.06);
        }
        this.pushPreRoll(frame);
      }
      return;
    }

    // Habla activa
    this.appendFrame(frame);
    if (peak > this.maxPeak) this.maxPeak = peak;

    if (rms > sustainThreshold && (isSpeechLikeZcr || rms > onsetThreshold)) {
      this.voicedFrames++;
      this.silenceFrames = 0;
    } else {
      this.silenceFrames++;
    }

    const hangoverFrames = this.speechLen < 40000 ? 17 : 22; // ~544ms comandos cortos, ~704ms frases largas
    if (this.silenceFrames >= hangoverFrames || this.speechLen >= MAX_SPEECH_SAMPLES) {
      this.finalizeUtterance();
    }
  }

  process(inputs) {
    if (this.paused) return true;
    const input = inputs[0];
    if (!input || !input[0]) return true;

    const channel = input[0];
    let i = 0;
    while (i < channel.length) {
      const remaining = FRAME_SIZE - this.frameOffset;
      const toCopy = Math.min(remaining, channel.length - i);
      this.frameBuf.set(channel.subarray(i, i + toCopy), this.frameOffset);
      this.frameOffset += toCopy;
      i += toCopy;

      if (this.frameOffset >= FRAME_SIZE) {
        this.processFrame(this.frameBuf);
        this.frameOffset = 0;
      }
    }

    return true;
  }
}

registerProcessor('vad-processor', VadProcessor);
