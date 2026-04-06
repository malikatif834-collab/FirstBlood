const isMobile = () => window.innerWidth <= 768;

let _rawVideoStream = null;

export async function initCamera(videoElement) {
  const constraints = {
    video: {
      facingMode: 'user',
      width: { ideal: isMobile() ? 640 : 1280 },
      height: { ideal: isMobile() ? 480 : 720 },
    },
    audio: false,
  };

  try {
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    _rawVideoStream = stream;
    videoElement.srcObject = stream;
    await new Promise((resolve) => {
      videoElement.onloadedmetadata = resolve;
    });
    await videoElement.play();
    return { width: videoElement.videoWidth, height: videoElement.videoHeight };
  } catch (err) {
    if (err.name === 'NotAllowedError') {
      throw new Error('Camera permission denied. Please allow camera access and reload.');
    }
    throw new Error(`Camera error: ${err.message}`);
  }
}

/** Returns the raw (unprocessed) video MediaStream for use by the privacy engine. */
export function getRawVideoStream() {
  return _rawVideoStream;
}

export function setupCanvas(canvas, videoWidth, videoHeight) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  const ctx = canvas.getContext('2d', { willReadFrequently: false });
  ctx.scale(dpr, dpr);
  return { ctx, displayWidth: rect.width, displayHeight: rect.height };
}
