// Avatar Overlay (Mode B)
// Draws a neutral synthetic face over the detected face landmarks.
// Uses canvas 2D transforms to warp a pre-defined avatar to match
// the user's head orientation and face size.

// Key landmark indices (MediaPipe FaceLandmarker 468-point mesh)
const LM = {
  LEFT_EYE_OUTER:   33,
  RIGHT_EYE_OUTER:  263,
  NOSE_TIP:         1,
  MOUTH_LEFT:       61,
  MOUTH_RIGHT:      291,
  CHIN:             152,
  FOREHEAD:         10,
  LEFT_EAR:         234,
  RIGHT_EAR:        454,
};

// Neutral avatar: drawn procedurally with Canvas 2D
// This produces a simple but consistent "generic face" avatar.
// Can be swapped for an image asset in the future.

let avatarCache = null;
let avatarSize = 0;

function getAvatarCanvas(size) {
  if (avatarCache && avatarSize === size) return avatarCache;
  avatarSize = size;
  avatarCache = new OffscreenCanvas(size, size);
  const ctx = avatarCache.getContext('2d');
  drawNeutralAvatar(ctx, size);
  return avatarCache;
}

function drawNeutralAvatar(ctx, s) {
  const cx = s / 2;
  const cy = s / 2;
  const r  = s * 0.42;

  // Skin base
  ctx.fillStyle = '#C8A882';
  ctx.beginPath();
  ctx.ellipse(cx, cy, r, r * 1.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Hair
  ctx.fillStyle = '#4A3728';
  ctx.beginPath();
  ctx.ellipse(cx, cy - r * 0.45, r * 0.98, r * 0.55, 0, Math.PI, 0);
  ctx.fill();

  // Left eye
  drawEye(ctx, cx - r * 0.32, cy - r * 0.15, r * 0.12);
  // Right eye
  drawEye(ctx, cx + r * 0.32, cy - r * 0.15, r * 0.12);

  // Nose
  ctx.strokeStyle = '#A07858';
  ctx.lineWidth = s * 0.012;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.05);
  ctx.lineTo(cx - r * 0.1, cy + r * 0.18);
  ctx.lineTo(cx + r * 0.1, cy + r * 0.18);
  ctx.stroke();

  // Mouth — neutral expression
  ctx.strokeStyle = '#8B5E52';
  ctx.lineWidth = s * 0.014;
  ctx.beginPath();
  ctx.arc(cx, cy + r * 0.38, r * 0.22, 0.1, Math.PI - 0.1);
  ctx.stroke();

  // Eyebrows
  ctx.strokeStyle = '#4A3728';
  ctx.lineWidth = s * 0.016;
  ctx.lineCap = 'round';
  // Left
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.5, cy - r * 0.38);
  ctx.quadraticCurveTo(cx - r * 0.3, cy - r * 0.45, cx - r * 0.14, cy - r * 0.38);
  ctx.stroke();
  // Right
  ctx.beginPath();
  ctx.moveTo(cx + r * 0.5, cy - r * 0.38);
  ctx.quadraticCurveTo(cx + r * 0.3, cy - r * 0.45, cx + r * 0.14, cy - r * 0.38);
  ctx.stroke();
}

function drawEye(ctx, ex, ey, er) {
  // White
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.ellipse(ex, ey, er * 1.4, er * 0.8, 0, 0, Math.PI * 2);
  ctx.fill();
  // Iris
  ctx.fillStyle = '#4A7CAF';
  ctx.beginPath();
  ctx.arc(ex, ey, er * 0.65, 0, Math.PI * 2);
  ctx.fill();
  // Pupil
  ctx.fillStyle = '#1A1A1A';
  ctx.beginPath();
  ctx.arc(ex, ey, er * 0.35, 0, Math.PI * 2);
  ctx.fill();
  // Highlight
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(ex + er * 0.15, ey - er * 0.15, er * 0.15, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Warp and draw the avatar over the face region.
 * Uses rotation + scale derived from landmark geometry so the avatar
 * tracks head tilt naturally.
 */
export function applyAvatarOverlay(ctx, landmarks, bx, by, bw, bh, displayW, displayH) {
  const size = Math.max(bw, bh) * 1.1;
  const avatar = getAvatarCanvas(Math.round(size));

  // Derive head rotation angle from eye landmarks
  const leftEye  = landmarks[LM.LEFT_EYE_OUTER];
  const rightEye = landmarks[LM.RIGHT_EYE_OUTER];

  // Flip x because video is mirrored
  const lx = (1 - leftEye.x)  * displayW;
  const ly = leftEye.y         * displayH;
  const rx = (1 - rightEye.x) * displayW;
  const ry = rightEye.y        * displayH;

  const angle = Math.atan2(ry - ly, rx - lx);
  const cx    = bx + bw / 2;
  const cy    = by + bh / 2;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.drawImage(avatar, -size / 2, -size / 2, size, size);
  ctx.restore();
}
