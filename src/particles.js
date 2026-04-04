const POOL_SIZE = 200;

export class ParticleSystem {
  constructor() {
    this.pool = [];
    this.activeCount = 0;
    this.ripples = [];

    // Pre-allocate particle pool
    for (let i = 0; i < POOL_SIZE; i++) {
      this.pool.push({
        active: false,
        x: 0, y: 0,
        vx: 0, vy: 0,
        life: 0, maxLife: 0,
        color: '#ffffff',
        size: 3,
      });
    }
  }

  spawn(x, y, count, color) {
    for (let i = 0; i < count; i++) {
      const p = this._getInactive();
      if (!p) break;

      const angle = Math.random() * Math.PI * 2;
      const speed = 1 + Math.random() * 4;

      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - 2; // bias upward
      p.life = 1;
      p.maxLife = 300 + Math.random() * 300; // 300-600ms
      p.color = color;
      p.size = 2 + Math.random() * 3;
      this.activeCount++;
    }

    // Also spawn a ripple
    this.ripples.push({
      x, y,
      radius: 5,
      maxRadius: 60 + Math.random() * 40,
      life: 1,
      color,
    });
  }

  update(dt) {
    const gravity = 0.08;
    const dtScale = dt / 16; // normalize to ~60fps

    for (const p of this.pool) {
      if (!p.active) continue;

      p.x += p.vx * dtScale;
      p.y += p.vy * dtScale;
      p.vy += gravity * dtScale;
      p.life -= dt / p.maxLife;

      if (p.life <= 0) {
        p.active = false;
        this.activeCount--;
      }
    }

    // Update ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.radius += 2.5 * dtScale;
      r.life -= dt / 400;
      if (r.life <= 0) {
        this.ripples.splice(i, 1);
      }
    }
  }

  draw(ctx, displayWidth, displayHeight) {
    // Draw particles
    for (const p of this.pool) {
      if (!p.active) continue;
      ctx.globalAlpha = Math.max(0, p.life * 0.8);
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw ripples
    for (const r of this.ripples) {
      ctx.globalAlpha = Math.max(0, r.life * 0.5);
      ctx.strokeStyle = r.color;
      ctx.shadowColor = r.color;
      ctx.shadowBlur = 12;
      ctx.lineWidth = 2 * r.life;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  }

  _getInactive() {
    for (const p of this.pool) {
      if (!p.active) return p;
    }
    return null;
  }
}
