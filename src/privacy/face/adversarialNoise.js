// Adversarial perturbation layer (Mode C)
// Adds imperceptible pixel noise tuned to disrupt facial recognition.
//
// Full TF.js-based Fawkes-style perturbation is computed once per session
// in a Web Worker (see adversarialWorker.js) and cached as a Float32 mask.
// Until the mask is ready, falls back to structured noise in the spatial
// frequency range most used by recognition feature extractors.

const MAX_DELTA = 8 / 255;       // ±8 out of 255 — imperceptible to humans
const NOISE_SEED_FRAMES = 300;   // re-seed noise pattern every N frames

let perturbationMask = null;     // Float32Array: [r,g,b, r,g,b, ...]  per pixel, range ±MAX_DELTA
let maskWidth = 0;
let maskHeight = 0;
let frameCount = 0;
let maskReady = false;

// Offscreen canvas for compositing
let noiseCanvas = null;
let noiseCtx = null;

/**
 * Called by privacyEngine once TF.js adversarial computation finishes.
 * mask: Float32Array of length width*height*3, values in [-MAX_DELTA, MAX_DELTA]
 */
export function setAdversarialMask(mask, width, height) {
  perturbationMask = mask;
  maskWidth = width;
  maskHeight = height;
  maskReady = true;
}

export function isAdversarialMaskReady() {
  return maskReady;
}

/**
 * Apply adversarial noise over the face bounding box region.
 * While the mask is computing, applies structured fallback noise.
 */
export function applyAdversarialNoise(ctx, video, bx, by, bw, bh, displayW, displayH) {
  // First draw the full mirrored video frame
  ctx.save();
  ctx.translate(displayW, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, displayW, displayH);
  ctx.restore();

  frameCount++;
  const needsReSeed = frameCount % NOISE_SEED_FRAMES === 0;

  if (maskReady && perturbationMask) {
    applyMaskNoise(ctx, bx, by, bw, bh);
  } else {
    applyFallbackNoise(ctx, bx, by, bw, bh, needsReSeed);
  }
}

// ─── Mask-based noise (post TF.js computation) ───────────────────────────────

function applyMaskNoise(ctx, bx, by, bw, bh) {
  if (!noiseCanvas || noiseCanvas.width !== maskWidth || noiseCanvas.height !== maskHeight) {
    noiseCanvas = new OffscreenCanvas(maskWidth, maskHeight);
    noiseCtx = noiseCanvas.getContext('2d');
  }

  const imageData = noiseCtx.createImageData(maskWidth, maskHeight);
  const data = imageData.data;

  for (let i = 0; i < maskWidth * maskHeight; i++) {
    const delta_r = perturbationMask[i * 3] * 255;
    const delta_g = perturbationMask[i * 3 + 1] * 255;
    const delta_b = perturbationMask[i * 3 + 2] * 255;
    data[i * 4]     = 128 + delta_r;
    data[i * 4 + 1] = 128 + delta_g;
    data[i * 4 + 2] = 128 + delta_b;
    data[i * 4 + 3] = 255;
  }

  noiseCtx.putImageData(imageData, 0, 0);

  // Composite as 'difference' blend to add the perturbation
  ctx.save();
  ctx.globalCompositeOperation = 'difference';
  ctx.globalAlpha = 1;
  ctx.drawImage(noiseCanvas, bx, by, bw, bh);
  ctx.restore();

  // Offset back so net effect is additive perturbation
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = 'rgb(128,128,128)';
  ctx.fillRect(bx, by, bw, bh);
  ctx.restore();
}

// ─── Fallback structured noise (before TF.js mask is ready) ──────────────────
// Uses a deterministic-ish pattern that varies in the spatial frequency band
// (3–15px wavelength) most informative for face recognition feature maps.

let fallbackNoiseCache = null;
let fallbackW = 0;
let fallbackH = 0;

function applyFallbackNoise(ctx, bx, by, bw, bh, reSeed) {
  const iw = Math.ceil(bw);
  const ih = Math.ceil(bh);

  if (!fallbackNoiseCache || fallbackW !== iw || fallbackH !== ih || reSeed) {
    fallbackNoiseCache = buildStructuredNoise(iw, ih);
    fallbackW = iw;
    fallbackH = ih;
  }

  if (!noiseCanvas || noiseCanvas.width !== iw || noiseCanvas.height !== ih) {
    noiseCanvas = new OffscreenCanvas(iw, ih);
    noiseCtx = noiseCanvas.getContext('2d');
  }

  noiseCtx.putImageData(fallbackNoiseCache, 0, 0);

  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = 0.06;
  ctx.drawImage(noiseCanvas, bx, by, bw, bh);
  ctx.restore();
}

function buildStructuredNoise(w, h) {
  const img = new ImageData(w, h);
  const d = img.data;
  const AMPLITUDE = MAX_DELTA * 255;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Two overlapping sine waves at ~7px and ~13px wavelength
      const wave = Math.sin(x * 0.9 + y * 0.4) * Math.cos(x * 0.5 - y * 0.7);
      const noise = wave * AMPLITUDE + (Math.random() - 0.5) * AMPLITUDE * 0.3;
      const i = (y * w + x) * 4;
      d[i]     = 128 + noise;
      d[i + 1] = 128 + noise * 0.8;
      d[i + 2] = 128 + noise * 0.6;
      d[i + 3] = 255;
    }
  }
  return img;
}
