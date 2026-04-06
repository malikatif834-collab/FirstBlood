// Body language signal derivation from MediaPipe pose landmarks (33 points).
// Uses existing poseLandmarks already produced by pose.js — no new ML model needed.
//
// Landmark index reference:
//   0=nose  7=leftEar  8=rightEar
//   11=leftShoulder  12=rightShoulder
//   15=leftWrist     16=rightWrist
//   23=leftHip       24=rightHip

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

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export class BodyLanguageEngine {
  constructor() {
    const emitter = makeEmitter();
    this.on = emitter.on;
    this._emit = emitter.emit;

    // Smoothed values from previous frame
    this._prev = {
      openness: 0.5,
      forwardLean: 0,
      slouch: 0,
      headTilt: 0,
      lateralLean: 0,
    };
  }

  update(poseLandmarks, timestamp) {
    if (!poseLandmarks || poseLandmarks.length < 25) return;

    const lm = poseLandmarks;

    const nose        = lm[0];
    const leftEar     = lm[7];
    const rightEar    = lm[8];
    const leftShoulder  = lm[11];
    const rightShoulder = lm[12];
    const leftWrist   = lm[15];
    const rightWrist  = lm[16];
    const leftHip     = lm[23];
    const rightHip    = lm[24];

    // Only compute signals for landmarks with sufficient visibility
    const vis = (lm) => (lm?.visibility ?? 1) > 0.3;

    // --- OPENNESS: arm span relative to shoulder width ---
    let openness = 0.5;
    if (vis(leftWrist) && vis(rightWrist) && vis(leftShoulder) && vis(rightShoulder)) {
      const dx = leftWrist.x - rightWrist.x;
      const dy = leftWrist.y - rightWrist.y;
      const armSpan = Math.sqrt(dx * dx + dy * dy);
      const shoulderWidth = Math.abs(leftShoulder.x - rightShoulder.x) || 0.01;
      openness = clamp(armSpan / (shoulderWidth * 3), 0, 1);
    }

    // --- FORWARD LEAN: shoulder z vs hip z (depth) ---
    let forwardLean = 0;
    if (vis(leftShoulder) && vis(rightShoulder) && vis(leftHip) && vis(rightHip)) {
      const shoulderMidZ = (leftShoulder.z + rightShoulder.z) / 2;
      const hipMidZ = (leftHip.z + rightHip.z) / 2;
      forwardLean = clamp((hipMidZ - shoulderMidZ) * 10, -1, 1);
    }

    // --- SLOUCH: torso height compression ---
    let slouch = 0;
    if (vis(leftShoulder) && vis(rightShoulder) && vis(leftHip) && vis(rightHip)) {
      const shoulderMidY = (leftShoulder.y + rightShoulder.y) / 2;
      const hipMidY = (leftHip.y + rightHip.y) / 2;
      const torsoHeight = hipMidY - shoulderMidY;
      const expectedHeight = 0.28;
      slouch = clamp((expectedHeight - torsoHeight) / 0.1, 0, 1);
    }

    // --- HEAD TILT: ear line angle in degrees ---
    let headTilt = 0;
    if (vis(leftEar) && vis(rightEar)) {
      const dy = leftEar.y - rightEar.y;
      const dx = leftEar.x - rightEar.x || 0.001;
      headTilt = Math.atan2(dy, dx) * (180 / Math.PI);
      headTilt = clamp(headTilt, -45, 45);
    }

    // --- LATERAL LEAN: shoulder midpoint vs hip midpoint horizontal offset ---
    let lateralLean = 0;
    if (vis(leftShoulder) && vis(rightShoulder) && vis(leftHip) && vis(rightHip)) {
      const shoulderMidX = (leftShoulder.x + rightShoulder.x) / 2;
      const hipMidX = (leftHip.x + rightHip.x) / 2;
      // Mirror x (camera is mirrored) so positive = lean toward user's right
      lateralLean = clamp((hipMidX - shoulderMidX) * 10, -1, 1);
    }

    // Temporal smoothing
    const alpha = 0.25;
    const smooth = (key, val) => alpha * val + (1 - alpha) * this._prev[key];

    const result = {
      openness:     smooth('openness', openness),
      forwardLean:  smooth('forwardLean', forwardLean),
      slouch:       smooth('slouch', slouch),
      headTilt:     smooth('headTilt', headTilt),
      lateralLean:  smooth('lateralLean', lateralLean),
      timestamp,
    };

    this._prev = {
      openness: result.openness,
      forwardLean: result.forwardLean,
      slouch: result.slouch,
      headTilt: result.headTilt,
      lateralLean: result.lateralLean,
    };

    this._emit('bodylanguage:update', result);
  }
}
