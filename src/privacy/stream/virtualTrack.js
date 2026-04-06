// VirtualTrack — wraps MediaStreamTrackGenerator (Chrome 94+) to produce
// a synthetic video track from canvas frames. This lets the processed
// stream be used directly in WebRTC without screen sharing.
//
// Falls back gracefully: call VirtualTrack.isSupported() before instantiating.

export class VirtualTrack {
  static isSupported() {
    return (
      typeof MediaStreamTrackGenerator !== 'undefined' &&
      typeof VideoFrame !== 'undefined'
    );
  }

  constructor(canvas, fps = 30) {
    this._canvas   = canvas;
    this._fps      = fps;
    this._interval = 1000 / fps;
    this._lastTime = 0;
    this._stopped  = false;

    this._generator = new MediaStreamTrackGenerator({ kind: 'video' });
    this._writer    = this._generator.writable.getWriter();
  }

  getTrack() {
    return this._generator;
  }

  /**
   * Call once per animation frame after the canvas has been drawn.
   * Throttles to the target fps.
   */
  tick() {
    if (this._stopped) return;

    const now = performance.now();
    if (now - this._lastTime < this._interval) return;
    this._lastTime = now;

    try {
      const frame = new VideoFrame(this._canvas, {
        timestamp: now * 1000,   // microseconds
      });
      this._writer.write(frame);
      frame.close();
    } catch {
      // Frame may be closed or canvas not ready — skip silently
    }
  }

  stop() {
    this._stopped = true;
    this._writer.close().catch(() => {});
  }
}
