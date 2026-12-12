// A tiny pooled particle system in cell coordinates: ember sparks when one
// is gathered, lantern motes drifting in the light, a burst when a door
// grinds open, and gold rain on a clear. The renderer converts to pixels.

const MAX_PARTICLES = 420;

export function createParticles() {
  const pool = [];

  function spawn(x, y, vx, vy, life, size, color, gravity, drag) {
    if (pool.length >= MAX_PARTICLES) pool.shift();
    pool.push({ x, y, vx, vy, life, maxLife: life, size, color, gravity, drag });
  }

  return {
    /** A ring of sparks, e.g. an ember gathered or a key taken. */
    burst(x, y, color, count = 14, speed = 2.6) {
      for (let i = 0; i < count; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const v = speed * (0.35 + Math.random() * 0.85);
        spawn(x, y, Math.cos(angle) * v, Math.sin(angle) * v - 0.6,
          0.45 + Math.random() * 0.5, 0.05 + Math.random() * 0.07, color, 2.2, 0.92);
      }
    },
    /** Slow gold motes rising, e.g. around the exit doorway. */
    motes(x, y, color, count = 2) {
      for (let i = 0; i < count; i += 1) {
        spawn(x + (Math.random() - 0.5) * 0.7, y + (Math.random() - 0.5) * 0.7,
          (Math.random() - 0.5) * 0.25, -0.35 - Math.random() * 0.4,
          1.1 + Math.random() * 0.9, 0.035 + Math.random() * 0.05, color, -0.15, 0.995);
      }
    },
    /** Dust kicked up by a grinding bronze door. */
    dust(x, y) {
      for (let i = 0; i < 18; i += 1) {
        spawn(x + (Math.random() - 0.5) * 0.8, y + 0.35,
          (Math.random() - 0.5) * 1.4, -0.3 - Math.random() * 0.7,
          0.6 + Math.random() * 0.7, 0.07 + Math.random() * 0.1, '#c9b18c', 0.4, 0.94);
      }
    },
    update(dt) {
      for (let i = pool.length - 1; i >= 0; i -= 1) {
        const p = pool[i];
        p.life -= dt;
        if (p.life <= 0) {
          pool.splice(i, 1);
          continue;
        }
        p.vy += p.gravity * dt;
        const drag = Math.pow(p.drag, dt * 60);
        p.vx *= drag;
        p.vy *= drag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    },
    draw(ctx, toPixelX, toPixelY, cellPx) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const p of pool) {
        const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
        ctx.globalAlpha = alpha * 0.9;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(toPixelX(p.x), toPixelY(p.y), Math.max(1, p.size * cellPx), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    },
    clear() {
      pool.length = 0;
    },
  };
}
