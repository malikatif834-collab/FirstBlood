// Blendshape-to-emotion classifier using MediaPipe FaceLandmarker blendshapes.
// Pure computation — no model loading, no DOM.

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

export class FaceEmotionEngine {
  constructor() {
    const emitter = makeEmitter();
    this.on = emitter.on;
    this._emit = emitter.emit;

    // Smoothed scores from previous frame (for temporal smoothing)
    this._prev = {
      happiness: 0, sadness: 0, surprise: 0,
      anger: 0, disgust: 0, fear: 0,
    };
  }

  // Called each frame with the blendshapes array from FaceLandmarker
  // blendshapes: Array<{ categoryName: string, score: number }>
  update(blendshapes, timestamp) {
    if (!blendshapes || blendshapes.length === 0) return;

    const bs = {};
    for (const { categoryName, score } of blendshapes) {
      bs[categoryName] = score;
    }
    const g = name => bs[name] ?? 0;

    // Raw weighted scores per emotion
    const raw = {
      happiness:
        g('mouthSmileLeft') + g('mouthSmileRight') +
        g('cheekSquintLeft') * 0.6 + g('cheekSquintRight') * 0.6 -
        g('mouthFrownLeft') * 0.5 - g('mouthFrownRight') * 0.5,

      sadness:
        g('mouthFrownLeft') + g('mouthFrownRight') +
        g('browInnerUp') * 0.5 -
        g('mouthSmileLeft') * 0.5 - g('mouthSmileRight') * 0.5,

      surprise:
        g('eyeWideLeft') + g('eyeWideRight') +
        g('jawOpen') * 0.8 +
        g('browOuterUpLeft') * 0.6 + g('browOuterUpRight') * 0.6,

      anger:
        g('browDownLeft') + g('browDownRight') +
        g('noseSneerLeft') * 0.7 + g('noseSneerRight') * 0.7 +
        g('jawForward') * 0.5 -
        g('mouthSmileLeft') * 0.5,

      disgust:
        g('noseSneerLeft') + g('noseSneerRight') +
        g('mouthLeft') * 0.5 +
        g('browDownLeft') * 0.4 + g('browDownRight') * 0.4,

      fear:
        g('eyeWideLeft') * 0.8 + g('eyeWideRight') * 0.8 +
        g('browInnerUp') * 0.9 +
        g('mouthStretchLeft') * 0.6 + g('mouthStretchRight') * 0.6 -
        g('jawOpen') * 0.3,
    };

    // Clamp negatives
    const keys = Object.keys(raw);
    const clamped = keys.map(k => Math.max(0, raw[k]));
    const sum = clamped.reduce((a, b) => a + b, 0) || 1;

    // Normalize
    const current = {};
    keys.forEach((k, i) => { current[k] = clamped[i] / sum; });

    // Temporal smoothing: 20% new frame, 80% previous
    const alpha = 0.2;
    const scores = {};
    keys.forEach(k => {
      scores[k] = alpha * current[k] + (1 - alpha) * this._prev[k];
    });
    this._prev = { ...scores };

    // Dominant emotion
    const dominant = keys.reduce((a, b) => scores[a] > scores[b] ? a : b);
    const confidence = scores[dominant];

    // Neutral boost when no emotion dominates
    scores.neutral = Math.max(0, 1 - confidence * 1.5);

    this._emit('emotion:update', { dominant, confidence, scores, timestamp });
  }
}
