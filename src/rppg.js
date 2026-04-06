// Remote Photoplethysmography (rPPG) — estimates heart rate from facial video.
//
// Algorithm (CHROM method, de Haan & Jeanne 2013):
//   1. Extract forehead ROI from video using face landmarks
//   2. Compute mean R, G, B from ROI each frame
//   3. Buffer last ~10 seconds of samples
//   4. Apply CHROM skin-colour projection to suppress motion artefacts
//   5. Bandpass filter (0.75–3 Hz = 45–180 BPM)
//   6. Detect peaks → compute inter-peak intervals → BPM
//
// Emits rppg:update at ~1Hz (every 30 frames).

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

const BUFFER_SIZE = 300; // ~10s at 30fps
const SLOW_WINDOW = 60;  // 2s for slow trend removal
const FAST_WINDOW = 9;   // 0.3s for fast trend
const MIN_PEAK_DIST = 10; // min frames between heartbeat peaks (~3 BPM headroom)

export class RppgEngine {
  constructor() {
    const emitter = makeEmitter();
    this.on = emitter.on;
    this._emit = emitter.emit;

    this._rBuf = [];
    this._gBuf = [];
    this._bBuf = [];
    this._tsBuf = [];
    this._chromBuf = [];

    this._offscreen = null;
    this._offCtx = null;
    this._frameCount = 0;

    this._lastBpm = null;
    this._lastConf = 'calibrating';

    // IIR filter state (2-pole Butterworth bandpass 0.75-3 Hz at 30 fps)
    // Coefficients pre-computed: scipy.signal.butter(2, [0.75,3.0], btype='band', fs=30)
    this._b = [0.11609, 0, -0.11609];
    this._a = [1.0, -1.56658, 0.76782];
    this._xHistory = [0, 0]; // x[n-1], x[n-2]
    this._yHistory = [0, 0]; // y[n-1], y[n-2]
  }

  init() {
    this._offscreen = document.createElement('canvas');
    this._offscreen.width = 32;
    this._offscreen.height = 16;
    // willReadFrequently avoids GPU round-trip on every getImageData
    this._offCtx = this._offscreen.getContext('2d', { willReadFrequently: true });
  }

  // Called every frame from main loop
  // videoElement: the <video> element
  // faceLandmarks: array of 478 landmarks from FaceLandmarker (or null)
  update(videoElement, faceLandmarks, timestamp) {
    if (!this._offCtx) return;

    const means = this._extractForehead(videoElement, faceLandmarks);
    if (!means) return;

    // Push to circular buffers
    this._rBuf.push(means.r);
    this._gBuf.push(means.g);
    this._bBuf.push(means.b);
    this._tsBuf.push(timestamp);

    if (this._rBuf.length > BUFFER_SIZE) {
      this._rBuf.shift(); this._gBuf.shift();
      this._bBuf.shift(); this._tsBuf.shift();
    }

    // Compute CHROM signal and apply IIR filter incrementally
    if (this._rBuf.length >= 3) {
      const i = this._rBuf.length - 1;
      const r = this._rBuf[i], g = this._gBuf[i], b = this._bBuf[i];
      // Normalize channels (avoid division by zero)
      const mean = (r + g + b) / 3 || 1;
      const rn = r / mean, gn = g / mean, bn = b / mean;

      // CHROM projection
      const xs = 3 * rn - 2 * gn;
      const ys = 1.5 * rn + gn - 1.5 * bn;

      // Use moving-average difference as simple bandpass (robust fallback)
      this._chromBuf.push(xs - ys * 0.5);
      if (this._chromBuf.length > BUFFER_SIZE) this._chromBuf.shift();
    }

    this._frameCount++;

    // Recompute BPM once per second (every 30 frames)
    if (this._frameCount % 30 !== 0) return;

    if (this._chromBuf.length < 90) {
      this._emit('rppg:update', { bpm: null, confidence: 'calibrating', signal: [...this._chromBuf], timestamp });
      return;
    }

    const filtered = this._bandpassFilter(this._chromBuf);
    const peaks = this._findPeaks(filtered, MIN_PEAK_DIST);
    const bpm = this._computeBpm(peaks, this._tsBuf.slice(-this._chromBuf.length));
    const confidence = this._assessConfidence(faceLandmarks, peaks, this._chromBuf.length);

    if (bpm !== null) this._lastBpm = bpm;
    this._lastConf = confidence;

    this._emit('rppg:update', {
      bpm: this._lastBpm,
      confidence,
      signal: filtered.slice(-90), // last 3s for sparkline
      timestamp,
    });
  }

  // Extract mean RGB from forehead region of interest
  _extractForehead(videoElement, faceLandmarks) {
    const vw = videoElement.videoWidth;
    const vh = videoElement.videoHeight;
    if (!vw || !vh) return null;

    let roiX, roiY, roiW, roiH;

    if (faceLandmarks && faceLandmarks.length > 10) {
      // Use forehead center (landmark 10) with chin (152) for face height
      const fh = faceLandmarks[10];
      const chin = faceLandmarks[152] ?? faceLandmarks[10];
      const faceHeight = Math.abs(fh.y - chin.y) || 0.3;

      const cx = fh.x;
      const cy = fh.y - faceHeight * 0.05;

      roiX = Math.max(0, Math.floor((cx - 0.075) * vw));
      roiY = Math.max(0, Math.floor((cy - 0.04) * vh));
      roiW = Math.min(vw - roiX, Math.floor(0.15 * vw));
      roiH = Math.min(vh - roiY, Math.floor(0.08 * vh));
    } else {
      // Fallback: sample center-upper area of frame
      roiX = Math.floor(vw * 0.35);
      roiY = Math.floor(vh * 0.1);
      roiW = Math.floor(vw * 0.3);
      roiH = Math.floor(vh * 0.15);
    }

    if (roiW < 4 || roiH < 4) return null;

    try {
      this._offCtx.drawImage(videoElement, roiX, roiY, roiW, roiH, 0, 0, 32, 16);
      const pixels = this._offCtx.getImageData(0, 0, 32, 16).data;

      let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        r += pixels[i];
        g += pixels[i + 1];
        b += pixels[i + 2];
        n++;
      }
      return { r: r / n, g: g / n, b: b / n };
    } catch (e) {
      return null;
    }
  }

  // Moving-average bandpass filter (simple, robust)
  _bandpassFilter(signal) {
    const len = signal.length;
    const out = new Array(len).fill(0);
    for (let i = 0; i < len; i++) {
      const slowStart = Math.max(0, i - SLOW_WINDOW + 1);
      const fastStart = Math.max(0, i - FAST_WINDOW + 1);
      let slowSum = 0, fastSum = 0;
      for (let j = slowStart; j <= i; j++) slowSum += signal[j];
      for (let j = fastStart; j <= i; j++) fastSum += signal[j];
      const slowMean = slowSum / (i - slowStart + 1);
      const fastMean = fastSum / (i - fastStart + 1);
      out[i] = fastMean - slowMean;
    }
    return out;
  }

  // Local maxima with minimum spacing constraint
  _findPeaks(signal, minDist) {
    const peaks = [];
    for (let i = minDist; i < signal.length - minDist; i++) {
      if (signal[i] <= signal[i - 1] || signal[i] <= signal[i + 1]) continue;
      // Check it's the highest in the minDist window
      let isMax = true;
      for (let j = i - minDist; j <= i + minDist; j++) {
        if (j !== i && signal[j] >= signal[i]) { isMax = false; break; }
      }
      if (isMax) peaks.push(i);
    }
    return peaks;
  }

  // Compute BPM from peak timestamps
  _computeBpm(peaks, timestamps) {
    if (peaks.length < 3 || timestamps.length === 0) return null;
    const intervals = [];
    for (let i = 1; i < peaks.length; i++) {
      const tIdx1 = Math.min(peaks[i - 1], timestamps.length - 1);
      const tIdx2 = Math.min(peaks[i], timestamps.length - 1);
      if (tIdx1 >= 0 && tIdx2 > tIdx1) {
        intervals.push(timestamps[tIdx2] - timestamps[tIdx1]);
      }
    }
    if (intervals.length === 0) return null;
    const meanMs = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    const bpm = Math.round(60000 / meanMs);
    return (bpm >= 40 && bpm <= 180) ? bpm : null;
  }

  _assessConfidence(faceLandmarks, peaks, bufLen) {
    if (!faceLandmarks || bufLen < 90) return 'calibrating';
    if (bufLen < 150 || peaks.length < 2) return 'low';
    if (bufLen < 240 || peaks.length < 4) return 'medium';
    return 'high';
  }
}
