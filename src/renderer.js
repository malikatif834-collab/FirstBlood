import { COLORS, ZONES, POSE_CONNECTIONS, HAND_CONNECTIONS } from './constants.js';

export class Renderer {
  constructor(ctx, displayWidth, displayHeight, particles) {
    this.ctx = ctx;
    this.w = displayWidth;
    this.h = displayHeight;
    this.particles = particles;
    this.activeZones = new Map(); // zone.id -> { intensity, timestamp }
    this.frameCount = 0;
  }

  resize(displayWidth, displayHeight) {
    this.w = displayWidth;
    this.h = displayHeight;
  }

  clear() {
    const ctx = this.ctx;
    // Semi-transparent clear for trail effect
    ctx.fillStyle = 'rgba(10, 10, 15, 0.35)';
    ctx.fillRect(0, 0, this.w, this.h);
    this.frameCount++;
  }

  drawZones(currentMode) {
    const ctx = this.ctx;
    ctx.save();

    for (const zone of ZONES) {
      const x = zone.x * this.w;
      const y = zone.y * this.h;
      const w = zone.w * this.w;
      const h = zone.h * this.h;

      // Subtle zone borders
      ctx.strokeStyle = zone.color;
      ctx.globalAlpha = 0.08;
      ctx.lineWidth = 1;
      ctx.setLineDash([8, 8]);
      ctx.strokeRect(x, y, w, h);

      // Zone label
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = zone.color;
      ctx.font = '11px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(zone.name, x + w / 2, y + h / 2);

      // Active zone glow
      const active = this.activeZones.get(zone.id);
      if (active && active.intensity > 0) {
        ctx.globalAlpha = active.intensity * 0.2;
        ctx.fillStyle = zone.color;
        ctx.shadowColor = zone.color;
        ctx.shadowBlur = 30;
        ctx.fillRect(x, y, w, h);
        ctx.shadowBlur = 0;

        // Decay
        active.intensity *= 0.92;
        if (active.intensity < 0.01) {
          this.activeZones.delete(zone.id);
        }
      }
    }

    ctx.globalAlpha = 1;
    ctx.restore();
  }

  flashZone(zone, intensity = 1) {
    this.activeZones.set(zone.id, { intensity, timestamp: performance.now() });
  }

  drawSkeleton(poseLandmarks) {
    if (!poseLandmarks) return;
    const ctx = this.ctx;
    ctx.save();

    // Draw connections with glow
    for (const [i, j] of POSE_CONNECTIONS) {
      const a = poseLandmarks[i];
      const b = poseLandmarks[j];
      if (!a || !b || a.visibility < 0.3 || b.visibility < 0.3) continue;

      // Mirror X coordinates
      const ax = (1 - a.x) * this.w;
      const ay = a.y * this.h;
      const bx = (1 - b.x) * this.w;
      const by = b.y * this.h;

      // Glow pass (wider, more transparent)
      this._drawGlowLine(ctx, ax, ay, bx, by, COLORS.skeleton, COLORS.skeletonAlt, 3);
    }

    // Draw keypoints
    for (let i = 0; i < poseLandmarks.length; i++) {
      const lm = poseLandmarks[i];
      if (!lm || lm.visibility < 0.3) continue;

      const x = (1 - lm.x) * this.w;
      const y = lm.y * this.h;
      const size = i <= 10 ? 3 : 4; // smaller dots for face

      ctx.globalAlpha = Math.min(1, lm.visibility);
      ctx.fillStyle = COLORS.skeleton;
      ctx.shadowColor = COLORS.skeleton;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  drawHands(leftHand, rightHand) {
    if (leftHand) this._drawHand(leftHand, '#ff00ff');
    if (rightHand) this._drawHand(rightHand, '#00f0ff');
  }

  _drawHand(landmarks, color) {
    const ctx = this.ctx;
    ctx.save();

    // Draw connections
    for (const [i, j] of HAND_CONNECTIONS) {
      const a = landmarks[i];
      const b = landmarks[j];
      if (!a || !b) continue;

      const ax = (1 - a.x) * this.w;
      const ay = a.y * this.h;
      const bx = (1 - b.x) * this.w;
      const by = b.y * this.h;

      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }

    // Draw fingertips (landmarks 4, 8, 12, 16, 20)
    const tips = [4, 8, 12, 16, 20];
    for (const i of tips) {
      const lm = landmarks[i];
      if (!lm) continue;
      const x = (1 - lm.x) * this.w;
      const y = lm.y * this.h;

      ctx.globalAlpha = 0.9;
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 15;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  drawTrails(trails) {
    const ctx = this.ctx;
    ctx.save();

    for (const { points, color } of trails) {
      if (points.length < 2) continue;

      for (let i = 1; i < points.length; i++) {
        const progress = i / points.length;
        const prev = points[i - 1];
        const curr = points[i];

        ctx.globalAlpha = progress * 0.6;
        ctx.strokeStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 6;
        ctx.lineWidth = progress * 3;
        ctx.beginPath();
        ctx.moveTo(prev.x * this.w, prev.y * this.h);
        ctx.lineTo(curr.x * this.w, curr.y * this.h);
        ctx.stroke();
      }
    }

    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  drawParticles(dt) {
    this.particles.update(dt);
    this.particles.draw(this.ctx, this.w, this.h);
  }

  _drawGlowLine(ctx, x1, y1, x2, y2, color1, color2, width) {
    // Create gradient along line
    const grad = ctx.createLinearGradient(x1, y1, x2, y2);
    grad.addColorStop(0, color1);
    grad.addColorStop(1, color2);

    // Outer glow
    ctx.globalAlpha = 0.15;
    ctx.strokeStyle = grad;
    ctx.lineWidth = width * 4;
    ctx.shadowColor = color1;
    ctx.shadowBlur = 20;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Mid glow
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = width * 2;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Core line
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = width;
    ctx.shadowBlur = 4;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }
}
