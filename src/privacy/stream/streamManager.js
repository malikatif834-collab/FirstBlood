// Stream Manager — captures the processed canvas as a video stream and
// merges it with the processed audio track to produce a shareable
// protected MediaStream.
//
// Phase 1: canvas.captureStream() + audio track → user screen-shares the window
// Phase 2: MediaStreamTrackGenerator virtual track (Chrome 94+)

import { VirtualTrack } from './virtualTrack.js';

let protectedStream = null;
let canvasStream = null;
let virtualTrackInstance = null;
let useVirtualTrack = false;

/**
 * Initialize the stream manager.
 *
 * @param {HTMLCanvasElement} canvas         - the processed output canvas
 * @param {MediaStream}       audioStream    - processed audio from voiceProcessor
 * @param {number}            fps            - target frame rate (default 30)
 * @returns {MediaStream} the merged protected stream
 */
export function initStreamManager(canvas, audioStream, fps = 30) {
  useVirtualTrack = VirtualTrack.isSupported();

  if (useVirtualTrack) {
    virtualTrackInstance = new VirtualTrack(canvas, fps);
    const videoTrack = virtualTrackInstance.getTrack();
    const audioTrack = audioStream.getAudioTracks()[0];
    protectedStream = new MediaStream([videoTrack, audioTrack].filter(Boolean));
  } else {
    // Fallback: captureStream — slightly higher latency but universally supported
    canvasStream = canvas.captureStream(fps);
    const videoTrack = canvasStream.getVideoTracks()[0];
    const audioTrack = audioStream.getAudioTracks()[0];
    protectedStream = new MediaStream([videoTrack, audioTrack].filter(Boolean));
  }

  return protectedStream;
}

/**
 * Must be called each animation frame after the canvas is drawn,
 * only when using the VirtualTrack path.
 */
export function tickStreamFrame() {
  if (useVirtualTrack && virtualTrackInstance) {
    virtualTrackInstance.tick();
  }
}

export function getProtectedStream() {
  return protectedStream;
}

export function isVirtualTrackMode() {
  return useVirtualTrack;
}

export function stopStreamManager() {
  if (virtualTrackInstance) virtualTrackInstance.stop();
  canvasStream?.getTracks().forEach(t => t.stop());
  protectedStream = null;
}
