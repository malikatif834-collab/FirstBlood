// Voice obfuscation pipeline — Web Audio API, fully on-device
// Processing graph:
//   Mic → HighPass filter → PitchShifter (AudioWorklet) → SpectralDisruptor → Destination
//
// Output is a MediaStream with the processed audio track that can be merged
// with the canvas video stream for sharing.

let audioContext = null;
let micSource = null;
let highPassFilter = null;
let pitchShifterNode = null;
let spectralDisruptorNode = null;
let destination = null;
let rawStream = null;

let pitchSemitones = 3;       // default shift: +3 semitones
let formantRatio = 0.88;      // formant compression ratio
let disruptorEnabled = true;

let workletLoaded = false;

export async function initVoiceProcessor() {
  audioContext = new AudioContext({ sampleRate: 48000 });

  // Request microphone (audio only)
  rawStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: false,   // we handle noise ourselves
      sampleRate: 48000,
    },
    video: false,
  });

  micSource = audioContext.createMediaStreamSource(rawStream);

  // High-pass filter: cut rumble below 80Hz
  highPassFilter = audioContext.createBiquadFilter();
  highPassFilter.type = 'highpass';
  highPassFilter.frequency.value = 80;
  highPassFilter.Q.value = 0.7;

  // Load AudioWorklet modules
  await loadWorklets();

  // Pitch + formant shift node (AudioWorklet)
  pitchShifterNode = new AudioWorkletNode(audioContext, 'pitch-formant-shifter', {
    processorOptions: {
      pitchFactor: semitonesToFactor(pitchSemitones),
      formantRatio,
    },
  });

  // Spectral disruptor node
  spectralDisruptorNode = new AudioWorkletNode(audioContext, 'spectral-disruptor', {
    processorOptions: { enabled: disruptorEnabled },
  });

  // Output destination
  destination = audioContext.createMediaStreamDestination();

  // Connect graph
  micSource
    .connect(highPassFilter)
    .connect(pitchShifterNode)
    .connect(spectralDisruptorNode)
    .connect(destination);

  return destination.stream;
}

async function loadWorklets() {
  if (workletLoaded) return;
  const blob = buildWorkletBlob();
  const url = URL.createObjectURL(blob);
  await audioContext.audioWorklet.addModule(url);
  URL.revokeObjectURL(url);
  workletLoaded = true;
}

// Inline the AudioWorklet processor code as a Blob to avoid a separate file
// This keeps the app self-contained with no extra assets required.
function buildWorkletBlob() {
  const code = `
// ── Pitch + Formant Shifter ───────────────────────────────────────────────────
// Phase vocoder with independent formant preservation.
// Phase vocoder shifts pitch; formant ratio shifts the spectral envelope
// in the opposite direction so the voice character (timbre) changes
// independently, making pitch-reversal attacks ineffective.

class PitchFormantShifter extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const { pitchFactor = 1.19, formantRatio = 0.88 } = options.processorOptions || {};
    this.pitchFactor  = pitchFactor;
    this.formantRatio = formantRatio;

    this.bufSize   = 2048;
    this.hopSize   = 512;
    this.overlap   = this.bufSize / this.hopSize;

    this.inputBuf  = new Float32Array(this.bufSize);
    this.outputBuf = new Float32Array(this.bufSize * 2);
    this.inPtr     = 0;
    this.outPtr    = 0;
    this.outFill   = 0;

    this.lastPhase      = new Float32Array(this.bufSize);
    this.sumPhase       = new Float32Array(this.bufSize);
    this.outputAccum    = new Float32Array(this.bufSize * 2);
    this.synthFreq      = new Float32Array(this.bufSize);
    this.synthMag       = new Float32Array(this.bufSize);

    this.window = new Float32Array(this.bufSize);
    for (let i = 0; i < this.bufSize; i++) {
      this.window[i] = 0.5 * (1 - Math.cos(2 * Math.PI * i / this.bufSize));
    }

    this.port.onmessage = (e) => {
      if (e.data.pitchFactor  !== undefined) this.pitchFactor  = e.data.pitchFactor;
      if (e.data.formantRatio !== undefined) this.formantRatio = e.data.formantRatio;
    };
  }

  process(inputs, outputs) {
    const input  = inputs[0]?.[0];
    const output = outputs[0]?.[0];
    if (!input || !output) return true;

    const frameSize = input.length;

    for (let i = 0; i < frameSize; i++) {
      this.inputBuf[this.inPtr++] = input[i];

      if (this.inPtr >= this.hopSize) {
        this.inPtr = 0;
        this._processFrame();
      }
    }

    // Copy output
    for (let i = 0; i < frameSize; i++) {
      output[i] = this.outFill > 0 ? this.outputAccum[this.outPtr++] : 0;
      if (this.outFill > 0) this.outFill--;
      if (this.outPtr >= this.bufSize * 2) this.outPtr = 0;
    }

    return true;
  }

  _processFrame() {
    const N       = this.bufSize;
    const hop     = this.hopSize;
    const factor  = this.pitchFactor;
    const fRatio  = this.formantRatio;

    // FFT (simple DFT for correctness; production would use WASM FFT)
    const real = new Float32Array(N);
    const imag = new Float32Array(N);

    for (let k = 0; k < N; k++) {
      for (let n = 0; n < N; n++) {
        const angle = -2 * Math.PI * k * n / N;
        real[k] += this.inputBuf[n] * this.window[n] * Math.cos(angle);
        imag[k] += this.inputBuf[n] * this.window[n] * Math.sin(angle);
      }
    }

    // Phase vocoder: compute true frequency, shift bins
    const TWO_PI = 2 * Math.PI;
    const freqPerBin = sampleRate / N;
    const expectedPhaseAdv = TWO_PI * hop / N;

    for (let k = 0; k < N / 2; k++) {
      const mag   = Math.sqrt(real[k] * real[k] + imag[k] * imag[k]);
      const phase = Math.atan2(imag[k], real[k]);

      let delta = phase - this.lastPhase[k] - k * expectedPhaseAdv;
      delta -= TWO_PI * Math.round(delta / TWO_PI);

      const trueFreq = k * freqPerBin + delta / (TWO_PI * hop / sampleRate);
      this.lastPhase[k] = phase;

      const kPitch = Math.round(k * factor);
      if (kPitch < N / 2) {
        this.synthMag[kPitch]  += mag;
        this.synthFreq[kPitch]  = trueFreq * factor;
      }
    }

    // Formant compensation: spectral envelope shift
    if (Math.abs(fRatio - 1.0) > 0.01) {
      const shifted = new Float32Array(N / 2);
      for (let k = 0; k < N / 2; k++) {
        const src = Math.round(k * fRatio);
        if (src < N / 2) shifted[k] = this.synthMag[src];
      }
      this.synthMag.set(shifted);
    }

    // Reconstruct phase and IDFT
    const outReal = new Float32Array(N);
    const outImag = new Float32Array(N);

    for (let k = 0; k < N / 2; k++) {
      this.sumPhase[k] += TWO_PI * this.synthFreq[k] * hop / sampleRate;
      outReal[k] = this.synthMag[k] * Math.cos(this.sumPhase[k]);
      outImag[k] = this.synthMag[k] * Math.sin(this.sumPhase[k]);
      // Conjugate symmetry
      outReal[N - k - 1] =  outReal[k];
      outImag[N - k - 1] = -outImag[k];
    }

    // IDFT
    let writePtr = this.outFill;
    for (let n = 0; n < N; n++) {
      let val = 0;
      for (let k = 0; k < N; k++) {
        const angle = 2 * Math.PI * k * n / N;
        val += outReal[k] * Math.cos(angle) - outImag[k] * Math.sin(angle);
      }
      this.outputAccum[(writePtr + n) % (this.bufSize * 2)] += val * this.window[n] / (N * this.overlap);
    }
    this.outFill += hop;

    // Clear synth buffers
    this.synthMag.fill(0);
    this.synthFreq.fill(0);
  }
}

function semitonesToFactor(s) { return Math.pow(2, s / 12); }

// ── Spectral Disruptor ────────────────────────────────────────────────────────
// Injects shaped noise in the 300–3400Hz band (MFCC-relevant telephone band)
// at sub-perceptibility levels to degrade automatic speaker verification.

class SpectralDisruptor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.enabled = options.processorOptions?.enabled !== false;
    this.snrTarget = 32;  // dB
    this.phase = 0;

    this.port.onmessage = (e) => {
      if (e.data.enabled !== undefined) this.enabled = e.data.enabled;
    };
  }

  process(inputs, outputs) {
    const input  = inputs[0]?.[0];
    const output = outputs[0]?.[0];
    if (!input || !output) return true;

    if (!this.enabled) {
      output.set(input);
      return true;
    }

    // Compute RMS of input
    let rms = 0;
    for (let i = 0; i < input.length; i++) rms += input[i] * input[i];
    rms = Math.sqrt(rms / input.length) || 1e-6;

    // Noise amplitude: rms / 10^(snrTarget/20)
    const noiseAmp = rms / Math.pow(10, this.snrTarget / 20);

    for (let i = 0; i < input.length; i++) {
      // Band-limited noise: mix of frequencies in 300-3400Hz range
      this.phase += (300 + Math.random() * 3100) / sampleRate;
      const noise = Math.sin(2 * Math.PI * this.phase) * noiseAmp * (0.7 + Math.random() * 0.6);
      output[i] = input[i] + noise;
    }

    return true;
  }
}

registerProcessor('pitch-formant-shifter', PitchFormantShifter);
registerProcessor('spectral-disruptor',    SpectralDisruptor);
`;

  return new Blob([code], { type: 'application/javascript' });
}

// ─── Control API ──────────────────────────────────────────────────────────────

export function setPitchSemitones(semitones) {
  pitchSemitones = semitones;
  if (pitchShifterNode) {
    pitchShifterNode.port.postMessage({ pitchFactor: semitonesToFactor(semitones) });
  }
}

export function setFormantRatio(ratio) {
  formantRatio = ratio;
  if (pitchShifterNode) {
    pitchShifterNode.port.postMessage({ formantRatio: ratio });
  }
}

export function setDisruptorEnabled(enabled) {
  disruptorEnabled = enabled;
  if (spectralDisruptorNode) {
    spectralDisruptorNode.port.postMessage({ enabled });
  }
}

export function getPitchSemitones() { return pitchSemitones; }
export function getFormantRatio()   { return formantRatio; }

export function getVoiceLatencyMs() {
  if (!audioContext) return 0;
  return Math.round((audioContext.baseLatency + audioContext.outputLatency) * 1000);
}

export function resumeAudioContext() {
  return audioContext?.resume();
}

function semitonesToFactor(s) {
  return Math.pow(2, s / 12);
}
