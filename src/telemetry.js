// Telemetry aggregator — collects all four signal streams and emits
// a combined snapshot at a capped rate (max 5Hz / every 200ms).
// This is the single source of truth for the telemetry panel.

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

const SNAPSHOT_INTERVAL = 200; // ms — max 5 snapshots/second

export class Telemetry {
  constructor() {
    const emitter = makeEmitter();
    this.on = emitter.on;
    this._emit = emitter.emit;

    this._state = {
      emotion: null,
      bodyLanguage: null,
      speech: null,
      heartRate: null,
    };
    this._lastSnapshotTime = 0;
  }

  onEmotion(data) {
    this._state.emotion = data;
    this._maybeEmit(data.timestamp);
  }

  onBodyLanguage(data) {
    this._state.bodyLanguage = data;
    this._maybeEmit(data.timestamp);
  }

  onSpeech(data) {
    this._state.speech = data;
    // Speech updates don't trigger snapshot on their own (high freq)
  }

  onRppg(data) {
    this._state.heartRate = data;
    // rPPG already throttled to 1Hz; let it drive a snapshot
    this._maybeEmit(data.timestamp);
  }

  _maybeEmit(now) {
    if (now - this._lastSnapshotTime < SNAPSHOT_INTERVAL) return;
    this._lastSnapshotTime = now;
    this._emit('telemetry:snapshot', { ...this._state, timestamp: now });
  }
}
