// Reconocimiento de voz y comandos hablados para Capri.
// Optimizado para bajo rendimiento (VAD en AudioWorklet con cero tráfico en silencio,
// transferencia directa Float32Array sin WAV/Base64 y cola acotada de 1 slot)
// y comprensión bilingüe (es/en + Spanglish fonético).

import { extractWakeWord, normalizeSpanglishCommand, isNoiseFiller, isDirectBackgroundCommand } from './voice-bilingual.js';

export class VoiceRecognition {
  constructor(host) {
    this.host = host;
    this.active = false;
    this.alwaysOn = false;
    this.isPaused = false;
    this.waitingForFollowup = false;
    this.followupKind = null; // null | 'wake' | 'manual' | 'auto'
    this.followupTimer = null;

    this.recognition = null;
    this.audioStream = null;
    this.audioContext = null;
    this.processor = null;
    this.isWorkletNode = false;
    this.keepAliveTimer = null;
    this._boundResume = null;

    this.recordedSamples = [];
    this.isSpeaking = false;
    this.silenceTicks = 0;
    this.isTranscribing = false;
    this.pendingUtterance = null; // Cola acotada de 1 slot para no perder la siguiente orden

    this.callbacks = null;
    this.onWakeWordDetected = null;
    this.mode = null; // 'speech-api' | 'audio-record'
  }

  isSupported() {
    return Boolean(
      (typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)) ||
      (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia)
    );
  }

  syncWorkletConfig(patch = {}) {
    if (!this.isWorkletNode || !this.processor?.port) return;
    try {
      this.processor.port.postMessage({ type: 'config', ...patch });
    } catch {}
  }

  // Inicia el modo de escucha continua tipo Jarvis (Wake Word "Capri")
  async startContinuous({ onWakeWord, onWakeWordDetected, onSpeechStateChange, onTranscribing, onFollowupTimeout, onInterim, onError, lang = 'es-ES' } = {}) {
    this.alwaysOn = true;
    this.isPaused = false;
    if (typeof onWakeWordDetected === 'function') {
      this.onWakeWordDetected = onWakeWordDetected;
    }
    this.callbacks = {
      ...this.callbacks,
      onWakeWord,
      onWakeWordDetected: this.onWakeWordDetected,
      onSpeechStateChange,
      onTranscribing,
      onFollowupTimeout,
      onInterim,
      onError,
      lang,
    };

    if (this.active) {
      this.syncWorkletConfig({ paused: false, directListen: Boolean(this.waitingForFollowup) });
      await this.ensureAudioRunning();
      return;
    }
    await this.initStream();
  }

  pauseContinuous() {
    this.isPaused = true;
    this.clearFollowupState();
    this.syncWorkletConfig({ paused: true, directListen: false });
    if (this.audioContext && this.audioContext.state === 'running') {
      this.audioContext.suspend().catch(() => {});
    }
    this.callbacks?.onSpeechStateChange?.(false);
  }

  resumeContinuous() {
    this.isPaused = false;
    this.syncWorkletConfig({ paused: false, directListen: Boolean(this.waitingForFollowup) });
    if (!this.active) {
      this.initStream();
    } else {
      this.ensureAudioRunning();
    }
  }

  toggleContinuous() {
    if (!this.alwaysOn) {
      this.startContinuous(this.callbacks || {});
      return true;
    }
    if (this.isPaused) {
      this.resumeContinuous();
      return true;
    }
    this.pauseContinuous();
    return false;
  }

  setFollowupState(active, timeoutMs = 8000, kind = 'manual') {
    this.waitingForFollowup = Boolean(active);
    this.followupKind = active ? kind : null;
    this.syncWorkletConfig({ directListen: this.waitingForFollowup });
    this.clearFollowupTimer();

    if (active) {
      this.followupTimer = setTimeout(() => {
        this.waitingForFollowup = false;
        this.followupKind = null;
        this.syncWorkletConfig({ directListen: false });
        this.callbacks?.onFollowupTimeout?.();
      }, timeoutMs);
    }
  }

  clearFollowupState() {
    this.waitingForFollowup = false;
    this.followupKind = null;
    this.clearFollowupTimer();
    this.syncWorkletConfig({ directListen: false });
  }

  // Pone a Capri a escuchar directamente la orden sin necesidad de decir "Capri" primero
  triggerDirectListen(timeoutMs = 8000, { auto = false } = {}) {
    this.isPaused = false;
    this.syncWorkletConfig({ paused: false, directListen: true });
    this.ensureAudioRunning();
    this.setFollowupState(true, timeoutMs, auto ? 'auto' : 'manual');
  }

  clearFollowupTimer() {
    if (this.followupTimer) {
      clearTimeout(this.followupTimer);
      this.followupTimer = null;
    }
  }

  // Inicializa el flujo de micrófono (WebSpeech API en navegador o getUserMedia + VAD en Electron)
  async initStream() {
    if (this.active) return;
    const isElectron = typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent);
    const SpeechRec = !isElectron && (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (SpeechRec) {
      try {
        let gotResult = false;
        let fallbackTriggered = false;

        const rec = new SpeechRec();
        rec.lang = this.callbacks?.lang || 'es-ES';
        rec.continuous = true;
        rec.interimResults = true;
        rec.maxAlternatives = 1;

        rec.onresult = (event) => {
          if (this.isPaused) return;
          gotResult = true;
          let interim = '';
          let final = '';

          for (let i = event.resultIndex; i < event.results.length; ++i) {
            const item = event.results[i];
            const text = item[0]?.transcript || '';
            if (item.isFinal) final += text;
            else interim += text;
          }

          if (interim) {
            this.callbacks?.onInterim?.(interim);
            this.callbacks?.onSpeechStateChange?.(true);
          }

          if (final) {
            this.callbacks?.onSpeechStateChange?.(false);
            this.handleTranscription(final.trim());
          }
        };

        rec.onerror = async (err) => {
          console.warn('[capri:voice] WebSpeech error:', err.error);
          if (!gotResult && !fallbackTriggered && (err.error === 'network' || err.error === 'not-allowed' || err.error === 'service-not-allowed' || err.error === 'audio-capture')) {
            fallbackTriggered = true;
            try { rec.abort(); } catch {}
            this.recognition = null;
            await this.startAudioFallback();
          }
        };

        rec.onend = () => {
          if (this.alwaysOn && !this.isPaused && !fallbackTriggered) {
            try { rec.start(); } catch {}
          } else if (!fallbackTriggered) {
            this.active = false;
          }
        };

        this.recognition = rec;
        this.mode = 'speech-api';
        this.active = true;
        rec.start();
        return;
      } catch (err) {
        console.warn('[capri:voice] Fallo inicializando WebSpeech, usando fallback VAD:', err);
      }
    }

    await this.startAudioFallback();
  }

  async ensureAudioRunning() {
    if (this.isPaused || !this.audioContext || this.audioContext.state === 'closed') return;
    if (this.audioContext.state === 'suspended') {
      try {
        await this.audioContext.resume();
      } catch {}
    }
  }

  bindAudioResumeListeners() {
    if (this._boundResume || typeof window === 'undefined') return;
    this._boundResume = () => {
      if (!this.isPaused) this.ensureAudioRunning();
    };
    window.addEventListener('pointerdown', this._boundResume, { passive: true });
    window.addEventListener('keydown', this._boundResume, { passive: true });
    window.addEventListener('focus', this._boundResume, { passive: true });
  }

  unbindAudioResumeListeners() {
    if (!this._boundResume || typeof window === 'undefined') return;
    window.removeEventListener('pointerdown', this._boundResume);
    window.removeEventListener('keydown', this._boundResume);
    window.removeEventListener('focus', this._boundResume);
    this._boundResume = null;
  }

  resetVadState() {
    this.isSpeaking = false;
    this.silenceTicks = 0;
    this.recordedSamples = [];
    this.pendingUtterance = null;
    if (this.isWorkletNode && this.processor?.port) {
      try {
        this.processor.port.postMessage({ type: 'reset' });
      } catch {}
    }
  }

  async startAudioFallback() {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.callbacks?.onError?.('no_mic_support');
      this.cleanup();
      return;
    }

    try {
      this.mode = 'audio-record';
      this._firstAudioChunkReceived = false;

      let chosenDeviceId;
      if (navigator.mediaDevices.enumerateDevices) {
        const allDevices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        const audioInputs = allDevices.filter((d) => d.kind === 'audioinput');
        console.log('[Capri:VAD] Micrófonos detectados:', audioInputs.map((d) => ({ deviceId: d.deviceId, label: d.label })));
        const realMic = audioInputs.find((d) => d.deviceId && d.deviceId !== 'default' && !/monitor|virtual|audiorelay/i.test(d.label || ''))
          || audioInputs.find((d) => !/monitor|virtual|audiorelay/i.test(d.label || ''));
        if (realMic?.deviceId) {
          chosenDeviceId = realMic.deviceId;
        }
      }

      const audioConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      };
      if (chosenDeviceId) {
        audioConstraints.deviceId = { ideal: chosenDeviceId };
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
      }).catch((err) => {
        console.error('[Capri] Error de micrófono:', err);
        throw err;
      });
      console.log('[Capri:VAD] Micrófono capturado:', stream.getAudioTracks()[0]?.label || '(sin etiqueta)');

      this.audioStream = stream;
      this.resetVadState();

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const audioCtx = new AudioCtx({ sampleRate: 16000 });
      this.audioContext = audioCtx;
      await this.ensureAudioRunning();
      this.bindAudioResumeListeners();

      audioCtx.onstatechange = () => {
        if (this.active && !this.isPaused && audioCtx.state === 'suspended') {
          this.ensureAudioRunning();
        }
      };

      const source = audioCtx.createMediaStreamSource(stream);
      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0;

      let workletAttached = false;
      if (audioCtx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
        const workletUrl = new URL('./vad-processor.js', import.meta.url).href;
        try {
          await audioCtx.audioWorklet.addModule(workletUrl);
          const workletNode = new AudioWorkletNode(audioCtx, 'vad-processor');
          workletNode.port.onmessage = (event) => {
            const data = event.data;
            if (!data || typeof data !== 'object') return;
            if (data.type === 'ready') {
              this._workletReady = true;
              console.log('[Capri:VAD] Worklet VAD listo (captura activa @ ' + (data.sampleRate || 16000) + 'Hz).');
              return;
            }
            if (!this._firstAudioChunkReceived) {
              this._firstAudioChunkReceived = true;
              console.log('[Capri:VAD] Worklet VAD listo (modo bajo consumo).');
            }
            if (data.type === 'vad-state') {
              this.isSpeaking = Boolean(data.speaking);
              this.callbacks?.onSpeechStateChange?.(this.isSpeaking);
            } else if (data.type === 'utterance' && data.samples instanceof Float32Array) {
              this.enqueueUtterance(data.samples, data.sampleRate || audioCtx.sampleRate || 16000);
            }
          };
          this.processor = workletNode;
          this.isWorkletNode = true;
          source.connect(workletNode);
          workletNode.connect(silentGain);
          silentGain.connect(audioCtx.destination);
          this.syncWorkletConfig({
            paused: this.isPaused,
            directListen: Boolean(this.waitingForFollowup),
          });
          setTimeout(() => {
            if (this.active && !this.isPaused && audioCtx.state !== 'running') {
              this.ensureAudioRunning();
            }
          }, 1500);
          workletAttached = true;
        } catch (workletErr) {
          console.error('[Capri:VAD] Fallo al cargar vad-processor.js:', workletUrl, workletErr);
        }
      }

      if (!workletAttached) {
        this.attachLegacyScriptProcessor(audioCtx, source, silentGain);
      }

      // Keep-alive espaciado (10s) y solo cuando no está pausado
      clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = setInterval(() => {
        if (this.active && !this.isPaused) {
          this.ensureAudioRunning();
        }
      }, 10000);

      this.active = true;
      console.warn('[capri:voice] Micrófono activo (AudioWorklet VAD optimizado listo).');
    } catch (err) {
      console.error('[capri:voice] Error accediendo al micrófono:', err);
      this.callbacks?.onError?.(err.name || 'permission_denied');
      this.cleanup();
    }
  }

  attachLegacyScriptProcessor(audioCtx, source, silentGain) {
    this.isWorkletNode = false;
    let preRoll = [];
    const PRE_ROLL_CHUNKS = 2;
    const MAX_SPEECH_CHUNKS = 32;
    let warmupChunks = 2;
    let noiseFloor = 0.004;

    const handleAudioChunk = (channelData) => {
      if (!this.active || this.isPaused || this.mode !== 'audio-record') return;

      let sum = 0;
      for (let i = 0; i < channelData.length; i++) {
        sum += channelData[i] * channelData[i];
      }
      const rms = Math.sqrt(sum / channelData.length);

      if (warmupChunks > 0) {
        warmupChunks--;
        noiseFloor = Math.min(0.012, noiseFloor * 0.5 + Math.min(rms, 0.015) * 0.5);
        return;
      }

      const threshold = Math.max(0.014, noiseFloor * 2.6);
      if (rms > threshold && (!this.isSpeaking || this.recordedSamples.length < MAX_SPEECH_CHUNKS)) {
        if (!this.isSpeaking) {
          this.isSpeaking = true;
          this.recordedSamples = [...preRoll];
          preRoll = [];
          this.callbacks?.onSpeechStateChange?.(true);
        }
        this.silenceTicks = 0;
        this.recordedSamples.push(new Float32Array(channelData));
      } else if (this.isSpeaking) {
        this.silenceTicks++;
        this.recordedSamples.push(new Float32Array(channelData));
        if (this.silenceTicks >= 3 || this.recordedSamples.length >= MAX_SPEECH_CHUNKS) {
          this.isSpeaking = false;
          this.silenceTicks = 0;
          this.callbacks?.onSpeechStateChange?.(false);

          const chunks = this.recordedSamples;
          this.recordedSamples = [];
          let totalLen = 0;
          let maxPeak = 0;
          for (const c of chunks) {
            totalLen += c.length;
            for (let i = 0; i < c.length; i += 4) {
              const v = Math.abs(c[i]);
              if (v > maxPeak) maxPeak = v;
            }
          }
          if (totalLen >= 6400 && maxPeak >= 0.035) {
            const merged = new Float32Array(totalLen);
            let offset = 0;
            for (const c of chunks) {
              merged.set(c, offset);
              offset += c.length;
            }
            if (maxPeak > 0.001 && maxPeak < 0.55) {
              const gain = Math.min(10, 0.78 / maxPeak);
              for (let i = 0; i < merged.length; i++) {
                merged[i] = Math.max(-1, Math.min(1, merged[i] * gain));
              }
            }
            this.enqueueUtterance(merged, audioCtx.sampleRate || 16000);
          }
        }
      } else {
        if (rms < 0.025) noiseFloor = Math.min(0.012, noiseFloor * 0.92 + rms * 0.08);
        preRoll.push(new Float32Array(channelData));
        if (preRoll.length > PRE_ROLL_CHUNKS) preRoll.shift();
      }
    };

    const processor = audioCtx.createScriptProcessor(4096, 1, 1);
    this.processor = processor;
    processor.onaudioprocess = (e) => handleAudioChunk(e.inputBuffer.getChannelData(0));
    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(audioCtx.destination);
  }

  enqueueUtterance(samples, sampleRate = 16000) {
    if (!samples || samples.length === 0) return;
    if (this.isTranscribing) {
      // Cola acotada de 1 slot: conserva siempre la última orden sin acumular atrasos
      this.pendingUtterance = { samples, sampleRate };
      return;
    }
    this.processRecordedSamples(samples, sampleRate);
  }

  async processRecordedSamples(samples, sampleRate = 16000) {
    if (this.isTranscribing) return;
    this.isTranscribing = true;
    this.callbacks?.onTranscribing?.(true);

    try {
      const res = await this.host
        .transcribeAudio({ samples, sampleRate })
        .catch((err) => ({ ok: false, error: err?.message || 'ipc_transcribe_error' }));

      if (res?.ok && res.text && res.text.trim()) {
        console.warn('[capri:voice] Transcripción:', res.text.trim());
        this.handleTranscription(res.text.trim());
      } else if (res && !res.ok) {
        console.warn('[capri:voice] Fallo transcripción:', res.error);
        this.resetVadState();
        this.callbacks?.onError?.(res.error || 'stt_unavailable');
      }
    } catch (err) {
      console.warn('[capri:voice] Error procesando transcripción:', err?.message || err);
      this.resetVadState();
      this.callbacks?.onError?.(err?.message || 'stt_error');
    } finally {
      this.isTranscribing = false;
      this.callbacks?.onTranscribing?.(false);
      this.callbacks?.onSpeechStateChange?.(false);

      if (this.pendingUtterance && this.active && !this.isPaused) {
        const next = this.pendingUtterance;
        this.pendingUtterance = null;
        this.processRecordedSamples(next.samples, next.sampleRate);
      }
    }
  }

  // Maneja el texto transcrito con normalización bilingüe y activación por palabra clave "Capri"
  handleTranscription(rawText) {
    const text = normalizeSpanglishCommand(rawText);
    if (!text) return;

    console.log('[capri:voice] Escuchado:', text);

    // Caso 1: Estábamos esperando la instrucción directa (se dijo "Capri" antes, se pulsó el mic, o auto-followup)
    if (this.waitingForFollowup) {
      if (this.followupKind === 'auto' && isNoiseFiller(text)) {
        return;
      }

      // Si dijo "Capri, ..." dentro de la ventana de seguimiento, quitar el wake word igualmente
      const wakeInFollowup = extractWakeWord(text);
      const command = wakeInFollowup.matched
        ? (wakeInFollowup.command || '')
        : text;

      if (wakeInFollowup.matched && wakeInFollowup.isPrompt) {
        this.setFollowupState(true, 8000, 'wake');
        return;
      }

      this.clearFollowupState();
      this.callbacks?.onWakeWord?.({
        fullText: text,
        command,
        isPrompt: false,
        implicitWake: false,
      });
      return;
    }

    // Caso 2: Comprobar si la frase incluye la palabra clave "Capri"
    const wake = extractWakeWord(text);
    if (wake.matched) {
      this.onWakeWordDetected?.({
        fullText: text,
        command: wake.command,
        isPrompt: wake.isPrompt,
      });

      if (!wake.isPrompt && wake.command.length >= 2) {
        this.clearFollowupState();
        this.callbacks?.onWakeWord?.({
          fullText: text,
          command: wake.command,
          isPrompt: false,
          implicitWake: false,
        });
      } else {
        this.setFollowupState(true, 8000, 'wake');
        this.callbacks?.onWakeWord?.({
          fullText: text,
          command: '',
          isPrompt: true,
          implicitWake: false,
        });
      }
      return;
    }

    // Caso 2.5: Comando imperativo explícito en segundo plano sin decir "Capri" (ej. "Abre brave")
    if (isDirectBackgroundCommand(text)) {
      this.callbacks?.onWakeWord?.({
        fullText: text,
        command: text,
        isPrompt: false,
        implicitWake: true,
      });
      return;
    }

    // Caso 3: Charla ajena o ruido que no menciona "Capri": se ignora completamente
  }

  // Método legado / directo para pulsación única de botón
  async start({ onInterim, onResult, onError, onStateChange, lang = 'es-ES' } = {}) {
    if (this.alwaysOn && !this.isPaused) {
      this.triggerDirectListen();
      onStateChange?.(true);
      return;
    }

    this.callbacks = { ...this.callbacks, onInterim, onResult, onError, onStateChange, lang };
    await this.startContinuous({
      onWakeWord: ({ command }) => {
        if (command) onResult?.(command);
      },
      onSpeechStateChange: onStateChange,
      onInterim,
      onError,
      lang,
    });
  }

  stop() {
    this.clearFollowupState();
    this.callbacks?.onSpeechStateChange?.(false);
  }

  cancel() {
    this.stop();
  }

  cleanup() {
    this.active = false;
    this.clearFollowupState();
    this.resetVadState();
    this.unbindAudioResumeListeners();

    if (this.keepAliveTimer) {
      clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }

    if (this.recognition) {
      try { this.recognition.abort(); } catch {}
      this.recognition = null;
    }

    if (this.processor) {
      try {
        if (this.processor.port) this.processor.port.onmessage = null;
        this.processor.disconnect();
      } catch {}
      this.processor = null;
      this.isWorkletNode = false;
    }

    if (this.audioStream) {
      try {
        this.audioStream.getTracks().forEach((track) => track.stop());
      } catch {}
      this.audioStream = null;
    }

    if (this.audioContext && this.audioContext.state !== 'closed') {
      try { this.audioContext.close(); } catch {}
      this.audioContext = null;
    }

    this.callbacks?.onSpeechStateChange?.(false);
  }
}
