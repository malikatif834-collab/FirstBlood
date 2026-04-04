import { ZONES, GESTURE, SCALES, SCALE_NAMES, ROOT_NOTES, MODES } from './constants.js';

export class GestureEngine {
  constructor() {
    this.listeners = {};
    this.history = { leftWrist: [], rightWrist: [] };
    this.zoneCooldowns = {};
    this.pinchCooldown = 0;
    this.currentMode = 0;
    this.currentScale = 0;
    this.currentRoot = 0;
    this.lastPinchState = { left: false, right: false };
    this.lastWristAngle = { left: 0, right: 0 };
    this.wristRotationAccum = 0;
  }

  on(event, fn) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(fn);
  }

  emit(event, data) {
    (this.listeners[event] || []).forEach(fn => fn(data));
  }

  update(landmarks, now) {
    if (!landmarks.poseLandmarks) return;

    const pose = landmarks.poseLandmarks;

    // Wrist positions from pose (landmarks 15=left wrist, 16=right wrist)
    // Note: these are mirrored since camera is flipped
    const leftWrist = pose[16];  // user's left = pose index 16 (mirrored)
    const rightWrist = pose[15]; // user's right = pose index 15 (mirrored)

    // Update history
    this._pushHistory('leftWrist', leftWrist, now);
    this._pushHistory('rightWrist', rightWrist, now);

    // Strike detection for each hand
    this._detectStrike('left', leftWrist, now);
    this._detectStrike('right', rightWrist, now);

    // Continuous gestures
    this._detectContinuousGestures(landmarks, leftWrist, rightWrist, now);

    // Hand-based gestures (pinch, finger spread)
    this._detectHandGestures(landmarks, now);
  }

  _pushHistory(key, point, now) {
    this.history[key].push({ x: point.x, y: point.y, z: point.z, t: now });
    if (this.history[key].length > GESTURE.TRAIL_LENGTH) {
      this.history[key].shift();
    }
  }

  _detectStrike(hand, wrist, now) {
    const key = hand === 'left' ? 'leftWrist' : 'rightWrist';
    const hist = this.history[key];
    if (hist.length < GESTURE.VELOCITY_FRAMES) return;

    // Calculate Y velocity (positive = moving down in screen coords)
    const recent = hist.slice(-GESTURE.VELOCITY_FRAMES);
    const vy = (recent[recent.length - 1].y - recent[0].y) / GESTURE.VELOCITY_FRAMES;

    if (vy > GESTURE.STRIKE_VELOCITY) {
      // Determine which zone the wrist is in (mirror X for display)
      const mx = 1 - wrist.x; // mirror X
      const zone = this._getZone(mx, wrist.y);
      if (!zone) return;

      // Check cooldown
      const cooldownKey = `${hand}_${zone.id}`;
      if (this.zoneCooldowns[cooldownKey] && now - this.zoneCooldowns[cooldownKey] < GESTURE.STRIKE_COOLDOWN) {
        return;
      }
      this.zoneCooldowns[cooldownKey] = now;

      // Map velocity to volume (0.3 - 1.0)
      const velocity = Math.min(1, Math.max(0.3, vy / (GESTURE.STRIKE_VELOCITY * 4)));

      this.emit('gesture:strike', {
        hand,
        zone,
        velocity,
        x: mx,
        y: wrist.y,
        timestamp: now,
      });
    }
  }

  _detectContinuousGestures(landmarks, leftWrist, rightWrist, now) {
    const pose = landmarks.poseLandmarks;

    // Two-hand distance (for reverb/filter)
    if (leftWrist && rightWrist) {
      const dx = leftWrist.x - rightWrist.x;
      const dy = leftWrist.y - rightWrist.y;
      const distance = Math.sqrt(dx * dx + dy * dy);
      this.emit('gesture:spread', { distance: Math.min(1, distance * 2), timestamp: now });
    }

    // Hand height for pitch (use average of both wrists, or whichever is detected)
    const heights = [];
    if (leftWrist) heights.push(1 - leftWrist.y); // invert: higher hand = higher value
    if (rightWrist) heights.push(1 - rightWrist.y);
    if (heights.length > 0) {
      const avgHeight = heights.reduce((a, b) => a + b, 0) / heights.length;
      this.emit('gesture:height', { height: Math.max(0, Math.min(1, avgHeight)), timestamp: now });
    }
  }

  _detectHandGestures(landmarks, now) {
    // Pinch detection (thumb tip to index tip distance)
    const hands = [
      { key: 'left', data: landmarks.leftHand },
      { key: 'right', data: landmarks.rightHand },
    ];

    for (const { key, data } of hands) {
      if (!data) {
        this.lastPinchState[key] = false;
        continue;
      }

      // Thumb tip = landmark 4, Index tip = landmark 8
      const thumb = data[4];
      const index = data[8];
      const dx = thumb.x - index.x;
      const dy = thumb.y - index.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      const isPinching = dist < GESTURE.PINCH_THRESHOLD;

      // Detect pinch start (transition from not pinching to pinching)
      if (isPinching && !this.lastPinchState[key] && now - this.pinchCooldown > GESTURE.PINCH_COOLDOWN) {
        this.pinchCooldown = now;
        this.currentMode = (this.currentMode + 1) % MODES.length;
        this.emit('mode:change', { mode: MODES[this.currentMode], timestamp: now });
      }
      this.lastPinchState[key] = isPinching;

      // Finger spread (distance from thumb tip to pinky tip)
      const pinky = data[20];
      const spreadDx = thumb.x - pinky.x;
      const spreadDy = thumb.y - pinky.y;
      const spread = Math.sqrt(spreadDx * spreadDx + spreadDy * spreadDy);
      const normalizedSpread = Math.max(0, Math.min(1,
        (spread - GESTURE.SPREAD_MIN) / (GESTURE.SPREAD_MAX - GESTURE.SPREAD_MIN)
      ));
      this.emit('gesture:fingerSpread', { hand: key, spread: normalizedSpread, timestamp: now });

      // Wrist rotation detection (angle of index MCP to pinky MCP line)
      const indexMcp = data[5];
      const pinkyMcp = data[17];
      const angle = Math.atan2(pinkyMcp.y - indexMcp.y, pinkyMcp.x - indexMcp.x);
      const prevAngle = this.lastWristAngle[key];
      const angleDelta = angle - prevAngle;
      this.lastWristAngle[key] = angle;

      // Accumulate rotation for scale changes
      if (Math.abs(angleDelta) < 0.5) { // ignore large jumps (detection noise)
        this.wristRotationAccum += angleDelta;
        if (Math.abs(this.wristRotationAccum) > 1.2) { // ~70 degrees
          const direction = this.wristRotationAccum > 0 ? 1 : -1;
          this.currentScale = (this.currentScale + direction + SCALE_NAMES.length) % SCALE_NAMES.length;
          this.emit('gesture:scaleChange', {
            scale: SCALE_NAMES[this.currentScale],
            root: ROOT_NOTES[this.currentRoot],
            timestamp: now,
          });
          this.wristRotationAccum = 0;
        }
      }
    }
  }

  _getZone(x, y) {
    for (const zone of ZONES) {
      if (x >= zone.x && x < zone.x + zone.w && y >= zone.y && y < zone.y + zone.h) {
        return zone;
      }
    }
    return null;
  }

  getActiveZone(wristX, wristY) {
    const mx = 1 - wristX; // mirror
    return this._getZone(mx, wristY);
  }

  getCurrentMode() {
    return MODES[this.currentMode];
  }

  getCurrentScale() {
    return SCALE_NAMES[this.currentScale];
  }

  getCurrentRoot() {
    return ROOT_NOTES[this.currentRoot];
  }

  getTrail(hand) {
    const key = hand === 'left' ? 'leftWrist' : 'rightWrist';
    return this.history[key].map(p => ({ x: 1 - p.x, y: p.y })); // mirror X
  }
}
