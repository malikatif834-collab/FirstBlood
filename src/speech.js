// Speech analysis using Web Speech API (transcription + word rate)
// and Web Audio API AnalyserNode (RMS volume + pitch via autocorrelation).
//
// Gracefully disables itself if microphone access is denied or
// SpeechRecognition is unavailable.

function makeEmitter() {
  const listeners = {};
  return {
    on(event, fn) {
      if (!listeners[event]) listeners[event] = [];
      listeners[event].push(fn);
    },
    emit(event, data) {
      listeners[event]?.forEach(fn => fn(data));
    },
  };
}

export class SpeechEngine {
  constructor() {
    const emitter = makeEmitter();
    this.on = emitter.on;
    this._emit = emitter.emit;

    this._analyser = null;
    this._timeDomainBuf = null;
    this._recognition = null;
    this._wordTimestamps = [];
    this._lastTranscript = '';
    this._volumeSmooth = 0;
    this._pitchSmooth = 0;
    this._active = false;
    this._supported = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  // micStream: MediaStream from getUserMedia({ audio: true, video: false })
  async init(micStream) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(micStream);
      this._analyser = ctx.createAnalyser();
      this._analyser.fftSize = 2048;
      source.connect(this._analyser);
      this._timeDomainBuf = new Float32Array(this._analyser.fftSize);
    } catch (e) {
      console.warn('SpeechEngine: AudioContext init failed', e);
    }

    if (this._supported) {
      try {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        this._recognition = new SR();
        this._recognition.continuous = true;
        this._recognition.interimResults = true;
        this._recognition.lang = 'en-US';
        this._recognition.onresult = (e) => this._onResult(e);
        this._recognition.onerror = () => {};
        // Auto-restart on end (continuous mode sometimes stops)
        this._recognition.onend = () => {
          if (this._active) {
            try { this._recognition.start(); } catch (_) {}
          }
        };
        this._recognition.start();
        this._active = true;
      } catch (e) {
        console.warn('SpeechEngine: SpeechRecognition init failed', e);
      }
    }
  }

  // Called each frame from the main loop
  update(timestamp) {
    if (!this._analyser) return;

    this._analyser.getFloatTimeDomainData(this._timeDomainBuf);

    // RMS volume
    let sumSq = 0;
    for (let i = 0; i < this._timeDomainBuf.length; i++) {
      sumSq += this._timeDomainBuf[i] * this._timeDomainBuf[i];
    }
    const rms = Math.sqrt(sumSq / this._timeDomainBuf.length);
    // Normalize roughly to 0-1 (typical speech RMS is 0.01-0.1)
    const volumeNorm = Math.min(1, rms * 10);
    this._volumeSmooth = 0.1 * volumeNorm + 0.9 * this._volumeSmooth;

    // Pitch via autocorrelation (Yin-lite), only when signal is present
    if (rms > 0.005) {
      const pitch = this._estimatePitch(this._timeDomainBuf, 44100);
      if (pitch > 0) {
        this._pitchSmooth = 0.15 * pitch + 0.85 * this._pitchSmooth;
      }
    }

    // Word rate: words spoken in last 10 seconds
    const cutoff = timestamp - 10000;
    this._wordTimestamps = this._wordTimestamps.filter(t => t > cutoff);
    const wordRate = this._wordTimestamps.length / 10;

    this._emit('speech:update', {
      volume: this._volumeSmooth,
      pitch: Math.round(this._pitchSmooth),
      wordRate: Math.round(wordRate * 10) / 10,
      transcript: this._lastTranscript,
      timestamp,
    });
  }

  stop() {
    this._active = false;
    try { this._recognition?.stop(); } catch (_) {}
  }

  _onResult(event) {
    let finalText = '';
    let interimText = '';

    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      if (result.isFinal) {
        finalText += result[0].transcript;
        // Count words for rate calculation
        const words = result[0].transcript.trim().split(/\s+/).filter(Boolean);
        const now = performance.now();
        words.forEach(() => this._wordTimestamps.push(now));
      } else {
        interimText += result[0].transcript;
      }
    }

    if (finalText) {
      this._lastTranscript = finalText.trim();
    } else if (interimText) {
      this._lastTranscript = interimText.trim();
    }
  }

  // Yin-lite autocorrelation pitch estimator
  // Returns frequency in Hz, or 0 if no reliable pitch found
  _estimatePitch(buffer, sampleRate) {
    const SIZE = buffer.length;
    const MAX_SAMPLES = Math.floor(SIZE / 2);
    const MIN_PERIOD = Math.floor(sampleRate / 800); // max 800 Hz
    const MAX_PERIOD = Math.floor(sampleRate / 80);  // min 80 Hz

    let bestCorrelation = 0;
    let bestOffset = -1;
    let lastCorrelation = 1;
    const threshold = 0.9;

    for (let offset = MIN_PERIOD; offset <= MAX_PERIOD; offset++) {
      let correlation = 0;
      for (let i = 0; i < MAX_SAMPLES; i++) {
        correlation += Math.abs((buffer[i] || 0) - (buffer[i + offset] || 0));
      }
      correlation = 1 - (correlation / MAX_SAMPLES);
      if (correlation > threshold && correlation > lastCorrelation) {
        if (correlation > bestCorrelation) {
          bestCorrelation = correlation;
          bestOffset = offset;
        }
      }
      lastCorrelation = correlation;
    }

    if (bestOffset === -1) return 0;
    return sampleRate / bestOffset;
  }
}
