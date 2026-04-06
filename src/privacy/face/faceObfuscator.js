// Face obfuscation pipeline — three selectable modes
// Mode A: blur/pixelate  Mode B: avatar overlay  Mode C: adversarial noise
// Called once per animation frame after face detection.

import { applyAvatarOverlay } from './avatarOverlay.js';
import { applyAdversarialNoise } from './adversarialNoise.js';

export const OBFUSCATION_MODES = {
  OFF: 'off',
  BLUR: 'blur',
  PIXEL: 'pixel',
  AVATAR: 'avatar',
  ADVERSARIAL: 'adversarial',
};

let currentMode = OBFUSCATION_MODES.BLUR;
let jitterEnabled = true;

// Offscreen canvas for intermediate compositing
let offscreen = null;
let offCtx = null;

function getOffscreen(w, h) {
  if (!offscreen || offscreen.width !== w || offscreen.height !== h) {
    offscreen = new OffscreenCanvas(w, h);
    offCtx = offscreen.getContext('2d');
  }
  return { offscreen, offCtx };
}

export function setObfuscationMode(mode) {
  currentMode = mode;
}

export function setJitterEnabled(enabled) {
  jitterEnabled = enabled;
}

export function getObfuscationMode() {
  return currentMode;
}

/**
 * Apply face obfuscation to the destination canvas context.
 *
 * @param {CanvasRenderingContext2D} ctx      - destination canvas context
 * @param {HTMLVideoElement}         video    - source video element
 * @param {object}                   faceData - result from detectFace()
 * @param {number}                   displayW - canvas display width
 * @param {number}                   displayH - canvas display height
 */
export function applyFaceObfuscation(ctx, video, faceData, displayW, displayH) {
  if (!faceData || currentMode === OBFUSCATION_MODES.OFF) return;

  const { boundingBox, landmarks } = faceData;

  // Convert normalized bounding box to pixel coordinates.
  // Video is mirrored (scaleX(-1)), so x is flipped.
  const bx = (1 - boundingBox.x - boundingBox.width) * displayW;
  const by = boundingBox.y * displayH;
  const bw = boundingBox.width * displayW;
  const bh = boundingBox.height * displayH;

  // Optional mannerism jitter — sub-pixel affine shift each frame
  let jx = 0, jy = 0;
  if (jitterEnabled) {
    jx = (Math.random() - 0.5) * 4;  // ±2px
    jy = (Math.random() - 0.5) * 4;
  }

  ctx.save();

  switch (currentMode) {
    case OBFUSCATION_MODES.BLUR:
      applyBlur(ctx, video, bx + jx, by + jy, bw, bh, displayW, displayH);
      break;
    case OBFUSCATION_MODES.PIXEL:
      applyPixelate(ctx, video, bx + jx, by + jy, bw, bh, displayW, displayH);
      break;
    case OBFUSCATION_MODES.AVATAR:
      // Draw the full video frame first so the background is visible
      ctx.save();
      ctx.translate(displayW, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, displayW, displayH);
      ctx.restore();
      applyAvatarOverlay(ctx, landmarks, bx + jx, by + jy, bw, bh, displayW, displayH);
      break;
    case OBFUSCATION_MODES.ADVERSARIAL:
      applyAdversarialNoise(ctx, video, bx + jx, by + jy, bw, bh, displayW, displayH);
      break;
  }

  ctx.restore();
}

// ─── Mode A: Gaussian blur ────────────────────────────────────────────────────

function applyBlur(ctx, video, bx, by, bw, bh, displayW, displayH) {
  const { offCtx } = getOffscreen(displayW, displayH);

  // Draw the full mirrored video frame to offscreen
  offCtx.save();
  offCtx.translate(displayW, 0);
  offCtx.scale(-1, 1);
  offCtx.drawImage(video, 0, 0, displayW, displayH);
  offCtx.restore();

  // Draw the full frame first (unblurred) onto main ctx
  ctx.save();
  ctx.translate(displayW, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, displayW, displayH);
  ctx.restore();

  // Clip to face region, apply blur filter, redraw just that region
  ctx.save();
  ctx.beginPath();
  ctx.rect(bx, by, bw, bh);
  ctx.clip();
  ctx.filter = 'blur(18px)';
  ctx.drawImage(offscreen, 0, 0);
  ctx.filter = 'none';
  ctx.restore();
}

// ─── Mode A: Pixelate ─────────────────────────────────────────────────────────

function applyPixelate(ctx, video, bx, by, bw, bh, displayW, displayH) {
  const PIXEL_SIZE = 12;
  const { offCtx } = getOffscreen(displayW, displayH);

  offCtx.save();
  offCtx.translate(displayW, 0);
  offCtx.scale(-1, 1);
  offCtx.drawImage(video, 0, 0, displayW, displayH);
  offCtx.restore();

  // Draw full frame
  ctx.save();
  ctx.translate(displayW, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, displayW, displayH);
  ctx.restore();

  // Pixelate: scale down then up within face region
  const smallW = Math.max(1, Math.floor(bw / PIXEL_SIZE));
  const smallH = Math.max(1, Math.floor(bh / PIXEL_SIZE));

  // Pull face slice into tiny canvas
  const tiny = new OffscreenCanvas(smallW, smallH);
  const tinyCtx = tiny.getContext('2d');
  tinyCtx.drawImage(offscreen, bx, by, bw, bh, 0, 0, smallW, smallH);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.beginPath();
  ctx.rect(bx, by, bw, bh);
  ctx.clip();
  ctx.drawImage(tiny, 0, 0, smallW, smallH, bx, by, bw, bh);
  ctx.imageSmoothingEnabled = true;
  ctx.restore();
}
