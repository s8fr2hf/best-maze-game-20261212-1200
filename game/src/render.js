// All drawing for Lanternwick: the stone maze under a flickering lantern,
// the sidebar map that fills as you explore, the timed-and-counted HUD, and
// the title / help / pause / clear / game-over panels. Pure canvas, system
// fonts, no images — every sprite is shapes, so the game loads nothing.

import { DIFFICULTIES, SIDEBAR, THEMES, TOPBAR } from './config.js';
import { cellHash } from './rng.js';
import { DIRS, cellIndex, openTowards } from './maze.js';
import {
  SCREEN_CLEAR, SCREEN_HELP, SCREEN_OVER, SCREEN_PAUSE, SCREEN_PLAY,
  SCREEN_TITLE, exploredPercent, formatTime, lightRadius, trapPhase,
} from './state.js';

const FONT = 'system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function text(ctx, str, x, y, { size = 14, color = '#e8e4d8', weight = 600, align = 'left', font = FONT, spacing = 0 } = {}) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (spacing && 'letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
  ctx.fillText(str, x, y);
  if (spacing && 'letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const cam = { x: 0, y: 0, snapped: false };
  let cellPx = 46; // pixels per cell, adapted to the maze size each frame
  let view = { w: 1280, h: 800, mazeW: 976, mazeH: 746 };

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    view = {
      w: window.innerWidth,
      h: window.innerHeight,
      mazeW: window.innerWidth - SIDEBAR,
      mazeH: window.innerHeight - TOPBAR,
    };
  }
  window.addEventListener('resize', resize);
  resize();

  function themeOf(game) {
    return THEMES[(game.level - 1) % THEMES.length];
  }

  /** Pixel position of a cell-space point (cell centres sit at +0.5). */
  function px(cellX) {
    return view.mazeW / 2 + (cellX - cam.x) * cellPx;
  }
  function py(cellY) {
    return TOPBAR + view.mazeH / 2 + (cellY - cam.y) * cellPx;
  }

  function clampCamera(game) {
    const halfW = view.mazeW / cellPx / 2;
    const halfH = view.mazeH / cellPx / 2;
    cam.x = game.maze.cols <= halfW * 2
      ? game.maze.cols / 2
      : Math.min(Math.max(cam.x, halfW - 1), game.maze.cols - halfW + 1);
    cam.y = game.maze.rows <= halfH * 2
      ? game.maze.rows / 2
      : Math.min(Math.max(cam.y, halfH - 1), game.maze.rows - halfH + 1);
  }

  function updateCamera(game, dt) {
    if (game.screen === SCREEN_TITLE) {
      cam.x = game.maze.cols / 2;
      cam.y = game.maze.rows / 2;
      cam.snapped = true;
      return;
    }
    const targetX = game.player.px + 0.5;
    const targetY = game.player.py + 0.5;
    if (!cam.snapped) {
      cam.x = targetX;
      cam.y = targetY;
      cam.snapped = true;
    } else {
      const k = 1 - Math.exp(-dt * 7);
      cam.x += (targetX - cam.x) * k;
      cam.y += (targetY - cam.y) * k;
    }
    clampCamera(game);
  }

  function visibleRange(game) {
    const halfW = view.mazeW / cellPx / 2 + 1;
    const halfH = view.mazeH / cellPx / 2 + 1;
    return {
      x0: Math.max(0, Math.floor(cam.x - halfW)),
      x1: Math.min(game.maze.cols - 1, Math.ceil(cam.x + halfW)),
      y0: Math.max(0, Math.floor(cam.y - halfH)),
      y1: Math.min(game.maze.rows - 1, Math.ceil(cam.y + halfH)),
    };
  }

  function drawFloorAndWalls(game, theme) {
    const range = visibleRange(game);
    for (let y = range.y0; y <= range.y1; y += 1) {
      for (let x = range.x0; x <= range.x1; x += 1) {
        const left = px(x);
        const top = py(y);
        ctx.fillStyle = (x + y) % 2 === 0 ? theme.floorA : theme.floorB;
        ctx.fillRect(left, top, cellPx, cellPx);
        // A worn flagstone crack or pebble, fixed per cell.
        const h = cellHash(x, y, 7);
        if (h > 0.72) {
          ctx.strokeStyle = theme.floorLine;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          const cx = left + cellPx * (0.25 + h * 0.5);
          const cy = top + cellPx * (0.3 + cellHash(x, y, 8) * 0.4);
          ctx.moveTo(cx - 7, cy + 4);
          ctx.lineTo(cx, cy - 3);
          ctx.lineTo(cx + 8, cy + 2);
          ctx.stroke();
        }
      }
    }
    // Wall bars on cell edges, drawn with a lit top face and a shadow side.
    const bar = 11;
    for (let y = range.y0; y <= range.y1; y += 1) {
      for (let x = range.x0; x <= range.x1; x += 1) {
        const left = px(x);
        const top = py(y);
        const walls = game.maze.walls[cellIndex(game.maze, x, y)];
        const drawBar = (bx, by, bw, bh, horizontal) => {
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.fillRect(bx, by + 4, bw, bh);
          ctx.fillStyle = theme.wallSide;
          ctx.fillRect(bx, by, bw, bh);
          ctx.fillStyle = theme.wall;
          if (horizontal) ctx.fillRect(bx, by - 3, bw, bh - 3);
          else ctx.fillRect(bx, by - 3, bw, bh);
          ctx.fillStyle = theme.wallTop;
          if (horizontal) ctx.fillRect(bx, by - 3, bw, 3);
          else ctx.fillRect(bx, by - 3, 3, bh);
          // Moss / frost / ember speckles along the stone.
          ctx.fillStyle = theme.speck;
          for (let i = 0; i < 3; i += 1) {
            const h = cellHash(x * 3 + i, y * 5 + (horizontal ? 1 : 2), 11);
            if (h < 0.45) continue;
            const sx = horizontal ? bx + h * bw : bx + 2 + h * (bw - 4);
            const sy = horizontal ? by + 1 + h * (bh - 4) : by + h * bh;
            ctx.globalAlpha = 0.5;
            ctx.beginPath();
            ctx.arc(sx, sy, 1.6, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
        };
        if (walls & 1) drawBar(left - bar / 2, top - bar / 2, cellPx + bar, bar, true);
        if (walls & 8) drawBar(left - bar / 2, top - bar / 2, bar, cellPx + bar, false);
        if (y === game.maze.rows - 1 && (walls & 4)) drawBar(left - bar / 2, top + cellPx - bar / 2, cellPx + bar, bar, true);
        if (x === game.maze.cols - 1 && (walls & 2)) drawBar(left + cellPx - bar / 2, top - bar / 2, bar, cellPx + bar, false);
      }
    }
  }

  function drawTrap(game, trap) {
    const cx = px(trap.x + 0.5);
    const cy = py(trap.y + 0.5);
    const phase = trapPhase(game, trap);
    const jitter = phase === 'rattling' ? Math.sin(game.clock * 70 + trap.phase * 9) * 1.6 : 0;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    roundRect(ctx, cx - 16 + jitter, cy - 13, 32, 27, 5);
    ctx.fill();
    ctx.fillStyle = '#3a3f4a';
    roundRect(ctx, cx - 15 + jitter, cy - 14, 30, 26, 5);
    ctx.fill();
    ctx.fillStyle = '#14161c';
    for (let i = -1; i <= 1; i += 1) {
      for (let j = -1; j <= 1; j += 1) {
        ctx.beginPath();
        ctx.arc(cx + i * 9 + jitter, cy + j * 8 - 1, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const rise = phase === 'up' ? 1 : phase === 'rattling' ? 0.22 : 0;
    if (rise > 0) {
      ctx.fillStyle = '#c8ccd6';
      for (let i = -1; i <= 1; i += 1) {
        for (let j = -1; j <= 1; j += 1) {
          const sx = cx + i * 9 + jitter;
          const sy = cy + j * 8 - 1;
          const hgt = 15 * rise;
          ctx.beginPath();
          ctx.moveTo(sx - 3.4, sy + 3);
          ctx.lineTo(sx, sy + 3 - hgt);
          ctx.lineTo(sx + 3.4, sy + 3);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    if (phase === 'rattling') {
      text(ctx, '!', cx, cy - 26, { size: 15, color: '#ffcf6e', weight: 800, align: 'center' });
    }
  }

  function drawEmber(game, x, y) {
    const cx = px(x + 0.5);
    const cy = py(y + 0.5) + Math.sin(game.clock * 2.6 + cellHash(x, y, 3) * 6.28) * 2.4;
    const pulse = 1 + Math.sin(game.clock * 3.4 + x * 1.7 + y) * 0.14;
    const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, 17 * pulse);
    glow.addColorStop(0, 'rgba(255,190,90,0.85)');
    glow.addColorStop(0.45, 'rgba(255,130,50,0.35)');
    glow.addColorStop(1, 'rgba(255,110,40,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, 17 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.arc(cx, cy, 5.4 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath();
    ctx.arc(cx - 1.4, cy - 1.6, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawKey(cx, cy, scale, color, dark, bob) {
    ctx.save();
    ctx.translate(cx, cy + bob);
    ctx.rotate(-0.5);
    ctx.scale(scale, scale);
    ctx.strokeStyle = color;
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.arc(-8, 0, 6.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillRect(-2, -2.2, 19, 4.4);
    ctx.fillRect(11, 1.5, 4, 7);
    ctx.fillRect(16.5, 1.5, 4, 9.5);
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(-8, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawDoor(game, door) {
    const left = px(door.x);
    const top = py(door.y);
    ctx.fillStyle = '#241a12';
    ctx.fillRect(left + 3, top + 2, cellPx - 6, cellPx - 4);
    if (door.open) {
      ctx.strokeStyle = 'rgba(201,141,74,0.4)';
      ctx.lineWidth = 2;
      ctx.strokeRect(left + 5, top + 4, cellPx - 10, cellPx - 8);
      return;
    }
    ctx.fillStyle = '#4a3421';
    ctx.fillRect(left + 3, top + 2, cellPx - 6, 7);
    ctx.fillRect(left + 3, top + cellPx - 9, cellPx - 6, 7);
    for (let i = 0; i < 5; i += 1) {
      const bx = left + 8 + i * ((cellPx - 16) / 4);
      const grad = ctx.createLinearGradient(bx, top, bx + 5, top);
      grad.addColorStop(0, '#8a5a2e');
      grad.addColorStop(0.5, '#d29a52');
      grad.addColorStop(1, '#7a4e26');
      ctx.fillStyle = grad;
      ctx.fillRect(bx - 2.4, top + 4, 4.8, cellPx - 8);
    }
    // The lock: a bronze disc that says "key wanted" at a glance.
    const cx = left + cellPx / 2;
    const cy = top + cellPx / 2;
    ctx.fillStyle = '#2c1e10';
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e0aa5e';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#e0aa5e';
    ctx.beginPath();
    ctx.arc(cx, cy - 2.4, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx - 1.7, cy - 1, 3.4, 6.4);
  }

  function drawExit(game, theme) {
    const cx = px(game.exit.x + 0.5);
    const base = py(game.exit.y + 1);
    const top = py(game.exit.y) - 4;
    const sealed = !game.hasSunKey;
    // Doorway of light.
    const glow = ctx.createRadialGradient(cx, (top + base) / 2, 4, cx, (top + base) / 2, cellPx * 1.25);
    glow.addColorStop(0, sealed ? 'rgba(255,214,130,0.5)' : 'rgba(255,224,150,0.95)');
    glow.addColorStop(1, 'rgba(255,200,100,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, (top + base) / 2, cellPx * 1.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx - 15, base);
    ctx.lineTo(cx - 15, top + 16);
    ctx.quadraticCurveTo(cx - 15, top, cx, top);
    ctx.quadraticCurveTo(cx + 15, top, cx + 15, top + 16);
    ctx.lineTo(cx + 15, base);
    ctx.closePath();
    const doorGrad = ctx.createLinearGradient(0, top, 0, base);
    doorGrad.addColorStop(0, sealed ? '#8a6a34' : '#ffe9b0');
    doorGrad.addColorStop(1, sealed ? '#5e4722' : '#ffb85c');
    ctx.fillStyle = doorGrad;
    ctx.fill();
    ctx.strokeStyle = '#3a2a12';
    ctx.lineWidth = 3;
    ctx.stroke();
    if (sealed) {
      // Chains and a sun-disc lock while the gate is shut.
      ctx.strokeStyle = 'rgba(40,30,18,0.85)';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(cx - 14, top + 14);
      ctx.lineTo(cx + 14, base - 12);
      ctx.moveTo(cx + 14, top + 14);
      ctx.lineTo(cx - 14, base - 12);
      ctx.stroke();
      ctx.fillStyle = '#e8b45a';
      ctx.beginPath();
      ctx.arc(cx, (top + base) / 2, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5e4722';
      ctx.beginPath();
      ctx.arc(cx, (top + base) / 2 - 2, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(cx - 1.5, (top + base) / 2 - 1, 3, 5.6);
    } else {
      // Open: daylight and a stair up.
      ctx.fillStyle = 'rgba(255,255,240,0.9)';
      ctx.beginPath();
      ctx.moveTo(cx - 10, base);
      ctx.lineTo(cx - 10, top + 18);
      ctx.quadraticCurveTo(cx, top + 4, cx + 10, top + 18);
      ctx.lineTo(cx + 10, base);
      ctx.closePath();
      ctx.fill();
    }
    // The sign nobody can miss.
    const signY = top - 13 + Math.sin(game.clock * 2) * 1.6;
    ctx.fillStyle = 'rgba(20,14,6,0.88)';
    roundRect(ctx, cx - 27, signY - 11, 54, 22, 6);
    ctx.fill();
    ctx.strokeStyle = theme.glow;
    ctx.lineWidth = 1.6;
    roundRect(ctx, cx - 27, signY - 11, 54, 22, 6);
    ctx.stroke();
    text(ctx, 'EXIT', cx, signY + 0.5, { size: 14, color: '#ffd98a', weight: 800, align: 'center', spacing: 2 });
  }

  function drawSentinel(game, sentinel) {
    const cx = px(sentinel.px + 0.5);
    const cy = py(sentinel.py + 0.5) + Math.sin(game.clock * 3 + sentinel.roost.x) * 2.6;
    ctx.save();
    if (sentinel.stun > 0) ctx.globalAlpha = 0.55;
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 17, 13, 4.6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tattered cloak with a wavy hem.
    ctx.fillStyle = sentinel.chasing ? '#3d2440' : '#2e2438';
    ctx.beginPath();
    ctx.moveTo(cx - 13, cy + 14);
    ctx.quadraticCurveTo(cx - 15, cy - 12, cx, cy - 17);
    ctx.quadraticCurveTo(cx + 15, cy - 12, cx + 13, cy + 14);
    for (let i = 4; i >= 0; i -= 1) {
      const hx = cx - 13 + (i / 4) * 26;
      const hy = cy + 14 + Math.sin(game.clock * 6 + i * 1.7 + sentinel.roost.y) * 3.2;
      ctx.quadraticCurveTo(hx + 3.2, hy + 4, hx, hy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,110,200,0.35)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Pale mask and burning eyes.
    ctx.fillStyle = '#d9d2c4';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 7, 7.6, 9.4, 0, 0, Math.PI * 2);
    ctx.fill();
    const eye = sentinel.chasing ? '#ff5a3c' : '#ffb347';
    ctx.fillStyle = eye;
    ctx.shadowColor = eye;
    ctx.shadowBlur = sentinel.chasing ? 12 : 7;
    ctx.beginPath();
    ctx.arc(cx - 3.2, cy - 8.4, 1.9, 0, Math.PI * 2);
    ctx.arc(cx + 3.2, cy - 8.4, 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#241a2e';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 1.6, 2.2, 3.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (sentinel.chasing) {
      text(ctx, '!', cx, cy - 30 + Math.sin(game.clock * 8) * 2, { size: 19, color: '#ff7a5c', weight: 900, align: 'center' });
    }
    if (sentinel.stun > 0) {
      text(ctx, '✦ ✦', cx, cy - 28, { size: 12, color: '#cfc4e8', weight: 700, align: 'center' });
    }
  }

  function drawPlayer(game) {
    const player = game.player;
    const cx = px(player.px + 0.5);
    const moving = player.step !== null;
    const bob = moving ? Math.abs(Math.sin(player.walkPhase)) * 3 : Math.sin(game.clock * 2.2) * 1.1;
    const cy = py(player.py + 0.5) - bob;
    ctx.save();
    if (game.invuln > 0 && Math.floor(game.clock * 12) % 2 === 0) ctx.globalAlpha = 0.45;
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(cx, py(player.py + 0.5) + 17, 12.5, 4.6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cloak.
    const cloak = ctx.createLinearGradient(0, cy - 18, 0, cy + 18);
    cloak.addColorStop(0, '#2e7d8c');
    cloak.addColorStop(1, '#1c4e5e');
    ctx.fillStyle = cloak;
    ctx.beginPath();
    ctx.moveTo(cx - 12.5, cy + 17);
    ctx.quadraticCurveTo(cx - 14, cy - 8, cx, cy - 17);
    ctx.quadraticCurveTo(cx + 14, cy - 8, cx + 12.5, cy + 17);
    ctx.quadraticCurveTo(cx, cy + 12.5, cx - 12.5, cy + 17);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,220,230,0.4)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Scarf.
    ctx.fillStyle = '#e8a13c';
    roundRect(ctx, cx - 8.5, cy - 4.5, 17, 5.6, 2.8);
    ctx.fill();
    // Hood and face, eyes toward the facing direction.
    ctx.fillStyle = '#256b7a';
    ctx.beginPath();
    ctx.arc(cx, cy - 10, 10.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2c99a';
    ctx.beginPath();
    ctx.arc(cx, cy - 9.2, 7.6, 0, Math.PI * 2);
    ctx.fill();
    const look = DIRS[player.facing];
    ctx.fillStyle = '#26303a';
    ctx.beginPath();
    ctx.arc(cx - 2.8 + look.dx * 2.2, cy - 9.6 + look.dy * 1.6, 1.45, 0, Math.PI * 2);
    ctx.arc(cx + 2.8 + look.dx * 2.2, cy - 9.6 + look.dy * 1.6, 1.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#b5793f';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx + look.dx * 2.2, cy - 5.6 + look.dy * 1.4, 2.6, 0.25, Math.PI - 0.25);
    ctx.stroke();
    // The lantern, held out to the side, flame breathing.
    const lx = cx + 14.5;
    const ly = cy + 4 + Math.sin(game.clock * 3.1) * 1.6;
    ctx.strokeStyle = '#8a6a34';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + 7, cy + 3);
    ctx.lineTo(lx, ly - 8);
    ctx.stroke();
    ctx.fillStyle = '#3a2c16';
    roundRect(ctx, lx - 5.4, ly - 8, 10.8, 15, 2.4);
    ctx.fill();
    const flame = 1 + Math.sin(game.clock * 13) * 0.16 + Math.sin(game.clock * 7.3) * 0.1;
    const fg = ctx.createRadialGradient(lx, ly, 0.5, lx, ly, 10 * flame);
    fg.addColorStop(0, 'rgba(255,240,200,1)');
    fg.addColorStop(0.4, 'rgba(255,190,90,0.95)');
    fg.addColorStop(1, 'rgba(255,140,50,0.15)');
    ctx.fillStyle = fg;
    roundRect(ctx, lx - 3.8, ly - 6.2, 7.6, 11.4, 2);
    ctx.fill();
    ctx.restore();
  }

  function drawDarkness(game) {
    const cx = px(game.player.px + 0.5);
    const cy = py(game.player.py + 0.5);
    const flicker = 1 + Math.sin(game.clock * 11) * 0.014 + Math.sin(game.clock * 5.7) * 0.012;
    const radius = lightRadius(game) * cellPx * flicker;
    const alpha = game.difficulty.darkness;
    const grad = ctx.createRadialGradient(cx, cy, radius * 0.18, cx, cy, radius);
    grad.addColorStop(0, 'rgba(3,5,12,0)');
    grad.addColorStop(0.5, `rgba(3,5,12,${alpha * 0.1})`);
    grad.addColorStop(0.82, `rgba(3,5,12,${alpha * 0.58})`);
    grad.addColorStop(1, `rgba(3,5,12,${alpha})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, TOPBAR, view.mazeW, view.mazeH);
    // Warm tint inside the light.
    const warm = ctx.createRadialGradient(cx, cy, 6, cx, cy, radius * 0.72);
    warm.addColorStop(0, 'rgba(255,196,110,0.20)');
    warm.addColorStop(1, 'rgba(255,196,110,0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, TOPBAR, view.mazeW, view.mazeH);
  }

  /** Glows that shine through the dark: the exit beacon, found keys. */
  function drawBeacons(game) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const ex = px(game.exit.x + 0.5);
    const ey = py(game.exit.y + 0.5);
    const distCells = Math.hypot(game.exit.x - game.player.px, game.exit.y - game.player.py);
    if (distCells < 9) {
      const strength = (1 - distCells / 9) * (game.hasSunKey ? 0.55 : 0.3);
      const grad = ctx.createRadialGradient(ex, ey, 2, ex, ey, cellPx * 1.7);
      grad.addColorStop(0, `rgba(255,214,130,${strength})`);
      grad.addColorStop(1, 'rgba(255,214,130,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(ex, ey, cellPx * 1.7, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!game.sunKey.taken) {
      const kx = px(game.sunKey.x + 0.5);
      const ky = py(game.sunKey.y + 0.5);
      const kd = Math.hypot(game.sunKey.x - game.player.px, game.sunKey.y - game.player.py);
      if (kd < 7) {
        const grad = ctx.createRadialGradient(kx, ky, 2, kx, ky, cellPx * 1.15);
        grad.addColorStop(0, `rgba(255,220,140,${(1 - kd / 7) * 0.5})`);
        grad.addColorStop(1, 'rgba(255,220,140,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(kx, ky, cellPx * 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** Gold arrow at the view edge pointing at the current objective. */
  function drawObjectiveArrow(game) {
    let target = null;
    let label = '';
    if (game.hasSunKey) {
      target = game.exit;
      label = 'EXIT';
    } else if (game.explored[cellIndex(game.maze, game.sunKey.x, game.sunKey.y)]) {
      target = game.sunKey;
      label = 'SUN KEY';
    }
    if (!target) return;
    const tx = px(target.x + 0.5);
    const ty = py(target.y + 0.5);
    const margin = 46;
    const inside = tx > margin && tx < view.mazeW - margin && ty > TOPBAR + margin && ty < view.h - margin;
    if (inside) return;
    const cx = view.mazeW / 2;
    const cy = TOPBAR + view.mazeH / 2;
    const angle = Math.atan2(ty - cy, tx - cx);
    const ax = Math.min(Math.max(tx, margin), view.mazeW - margin);
    const ay = Math.min(Math.max(ty, TOPBAR + margin), view.h - margin);
    const pulse = 1 + Math.sin(game.clock * 4) * 0.12;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(24,17,7,0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffd98a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.rotate(angle);
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(-6, -7.5);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-6, 7.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    text(ctx, label, ax, ay + 33, { size: 11, color: '#ffd98a', weight: 800, align: 'center', spacing: 1 });
  }

  function drawHoverPath(game, ui) {
    if (!ui.hoverPath || ui.hoverPath.length === 0 || game.screen !== SCREEN_PLAY) return;
    ctx.save();
    ctx.fillStyle = 'rgba(255,217,138,0.85)';
    ui.hoverPath.forEach((cell, i) => {
      if (i % 1 !== 0) return;
      ctx.globalAlpha = 0.35 + 0.5 * (1 - i / Math.max(1, ui.hoverPath.length));
      ctx.beginPath();
      ctx.arc(px(cell.x + 0.5), py(cell.y + 0.5), i === ui.hoverPath.length - 1 ? 6 : 3.6, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  function drawMazeScene(game, ui, { lit = false } = {}) {
    const theme = themeOf(game);
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, TOPBAR, view.mazeW, view.mazeH);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, TOPBAR, view.mazeW, view.mazeH);
    ctx.clip();
    if (game.shake > 0) {
      const s = game.shake * 14;
      ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    }
    drawFloorAndWalls(game, theme);
    for (const trap of game.traps) drawTrap(game, trap);
    drawExit(game, theme);
    for (const door of game.doors) drawDoor(game, door);
    const range = visibleRange(game);
    for (const index of game.embers) {
      const x = index % game.maze.cols;
      const y = Math.floor(index / game.maze.cols);
      if (x >= range.x0 && x <= range.x1 && y >= range.y0 && y <= range.y1) drawEmber(game, x, y);
    }
    for (const key of game.bronzeKeys) {
      if (key.taken) continue;
      drawKey(px(key.x + 0.5), py(key.y + 0.5), 0.82, '#d29a52', '#5e3c1a',
        Math.sin(game.clock * 2.4 + key.x) * 2.2);
    }
    if (!game.sunKey.taken) {
      const kx = px(game.sunKey.x + 0.5);
      const ky = py(game.sunKey.y + 0.5);
      const halo = ctx.createRadialGradient(kx, ky, 2, kx, ky, 30);
      halo.addColorStop(0, 'rgba(255,226,150,0.75)');
      halo.addColorStop(1, 'rgba(255,226,150,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(kx, ky, 30, 0, Math.PI * 2);
      ctx.fill();
      drawKey(kx, ky, 1.25, '#ffd34d', '#8a5f10', Math.sin(game.clock * 2.8) * 2.8);
      text(ctx, 'SUN KEY', kx, ky - 30, { size: 10.5, color: '#ffe9a8', weight: 800, align: 'center', spacing: 1 });
    }
    drawHoverPath(game, ui);
    for (const sentinel of game.sentinels) drawSentinel(game, sentinel);
    drawPlayer(game);
    if (ui.particles) ui.particles.draw(ctx, (x) => px(x), (y) => py(y), cellPx);
    if (!lit) {
      drawDarkness(game);
      drawBeacons(game);
      drawObjectiveArrow(game);
    }
    ctx.restore();
    if (game.flash > 0) {
      ctx.fillStyle = `rgba(220,50,40,${game.flash * 0.34})`;
      ctx.fillRect(0, TOPBAR, view.mazeW, view.mazeH);
    }
  }

  function objectiveLine(game) {
    if (game.message && game.clock < game.message.until) return game.message.text;
    if (game.hasSunKey) return 'The Sun Gate is open — reach the EXIT!';
    return 'Find the Sun Key, then escape through the EXIT.';
  }

  function drawTopbar(game) {
    const theme = themeOf(game);
    ctx.fillStyle = '#141a20';
    ctx.fillRect(0, 0, view.mazeW, TOPBAR);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, TOPBAR - 2.5, view.mazeW, 2.5);
    text(ctx, `LEVEL ${game.level}`, 18, 20, { size: 17, color: '#f4ecd8', weight: 800, spacing: 1.5 });
    text(ctx, theme.name, 18, 40, { size: 12.5, color: theme.accent, weight: 700, font: SERIF });
    const objective = objectiveLine(game);
    text(ctx, objective, view.mazeW / 2 + 30, TOPBAR / 2, {
      size: 16.5, color: '#ffe9b8', weight: 700, align: 'center', font: SERIF,
    });
    // The run clock and step counter, big enough to read at a glance.
    text(ctx, `TIME  ${formatTime(game.time)}`, view.mazeW - 18, 19, {
      size: 19, color: '#ffffff', weight: 800, align: 'right',
    });
    text(ctx, `MOVES  ${game.moves}`, view.mazeW - 18, 41, {
      size: 14, color: '#b9c4ce', weight: 700, align: 'right', spacing: 1,
    });
  }

  function drawMinimap(game, x, y, w) {
    const theme = themeOf(game);
    const cell = Math.min(w / game.maze.cols, 268 / game.maze.rows);
    const mapW = cell * game.maze.cols;
    const mapH = cell * game.maze.rows;
    const ox = x + (w - mapW) / 2;
    text(ctx, 'MAP', x, y + 8, { size: 13, color: '#f4ecd8', weight: 800, spacing: 2.5 });
    text(ctx, `${exploredPercent(game)}% explored`, x + w, y + 8, {
      size: 12.5, color: theme.accent, weight: 700, align: 'right',
    });
    const top = y + 20;
    ctx.fillStyle = '#0b0f14';
    roundRect(ctx, ox - 6, top - 6, mapW + 12, mapH + 12, 8);
    ctx.fill();
    ctx.strokeStyle = '#33404c';
    ctx.lineWidth = 1.4;
    roundRect(ctx, ox - 6, top - 6, mapW + 12, mapH + 12, 8);
    ctx.stroke();
    for (let cy = 0; cy < game.maze.rows; cy += 1) {
      for (let cx = 0; cx < game.maze.cols; cx += 1) {
        if (!game.explored[cellIndex(game.maze, cx, cy)]) continue;
        ctx.fillStyle = (cx + cy) % 2 === 0 ? '#3d5247' : '#35493f';
        ctx.fillRect(ox + cx * cell, top + cy * cell, cell, cell);
      }
    }
    ctx.strokeStyle = 'rgba(214,230,214,0.75)';
    ctx.lineWidth = Math.max(1, cell * 0.16);
    ctx.beginPath();
    for (let cy = 0; cy < game.maze.rows; cy += 1) {
      for (let cx = 0; cx < game.maze.cols; cx += 1) {
        if (!game.explored[cellIndex(game.maze, cx, cy)]) continue;
        const left = ox + cx * cell;
        const t = top + cy * cell;
        if (!openTowards(game.maze, cx, cy, 0)) { ctx.moveTo(left, t); ctx.lineTo(left + cell, t); }
        if (!openTowards(game.maze, cx, cy, 3)) { ctx.moveTo(left, t); ctx.lineTo(left, t + cell); }
        if (cy === game.maze.rows - 1 && !openTowards(game.maze, cx, cy, 2)) { ctx.moveTo(left, t + cell); ctx.lineTo(left + cell, t + cell); }
        if (cx === game.maze.cols - 1 && !openTowards(game.maze, cx, cy, 1)) { ctx.moveTo(left + cell, t); ctx.lineTo(left + cell, t + cell); }
      }
    }
    ctx.stroke();
    const dot = (cx, cy, color, r) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(ox + (cx + 0.5) * cell, top + (cy + 0.5) * cell, r, 0, Math.PI * 2);
      ctx.fill();
    };
    for (const door of game.doors) {
      if (!door.open && game.explored[cellIndex(game.maze, door.x, door.y)]) dot(door.x, door.y, '#d29a52', cell * 0.34);
    }
    if (!game.sunKey.taken && game.explored[cellIndex(game.maze, game.sunKey.x, game.sunKey.y)]) {
      dot(game.sunKey.x, game.sunKey.y, '#ffd34d', cell * 0.42);
    }
    if (game.explored[cellIndex(game.maze, game.exit.x, game.exit.y)]) {
      const pulse = 1 + Math.sin(game.clock * 4) * 0.25;
      dot(game.exit.x, game.exit.y, '#ffe9a8', cell * 0.5 * pulse);
      text(ctx, 'EXIT', ox + (game.exit.x + 0.5) * cell, top + game.exit.y * cell + (game.exit.y === 0 ? cell + 8 : -7), {
        size: 9.5, color: '#ffd98a', weight: 800, align: 'center',
      });
    }
    for (const sentinel of game.sentinels) {
      if (game.explored[cellIndex(game.maze, sentinel.cx, sentinel.cy)]) {
        dot(sentinel.cx, sentinel.cy, '#ff6a4d', cell * 0.36);
      }
    }
    const pr = cell * (0.44 + Math.sin(game.clock * 5) * 0.07);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ox + (game.player.px + 0.5) * cell, top + (game.player.py + 0.5) * cell, pr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2e7d8c';
    ctx.lineWidth = 2;
    ctx.stroke();
    return top + mapH + 16;
  }

  function drawHeart(cx, cy, filled) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1.05, 1.05);
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.bezierCurveTo(-11, -2, -8.5, -10, -4, -10);
    ctx.bezierCurveTo(-1.2, -10, 0, -7.6, 0, -5.6);
    ctx.bezierCurveTo(0, -7.6, 1.2, -10, 4, -10);
    ctx.bezierCurveTo(8.5, -10, 11, -2, 0, 7);
    ctx.closePath();
    ctx.fillStyle = filled ? '#e84a5f' : 'rgba(120,130,140,0.3)';
    ctx.fill();
    if (filled) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.arc(-3.6, -5.4, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function statRow(x, y, w, label, value, color = '#f4ecd8') {
    text(ctx, label, x, y, { size: 12, color: '#93a3ae', weight: 700, spacing: 1.6 });
    text(ctx, value, x + w, y, { size: 17, color, weight: 800, align: 'right' });
    return y + 27;
  }

  function drawSidebar(game, ui) {
    const x0 = view.mazeW;
    ctx.fillStyle = '#10151c';
    ctx.fillRect(x0, 0, SIDEBAR, view.h);
    ctx.fillStyle = '#2a3540';
    ctx.fillRect(x0, 0, 2, view.h);
    const x = x0 + 18;
    const w = SIDEBAR - 36;
    text(ctx, 'LANTERNWICK', x, 24, { size: 19, color: '#ffd98a', weight: 800, font: SERIF, spacing: 2 });
    text(ctx, `${game.difficulty.label} · seed ${game.seed}`, x, 45, { size: 12, color: '#93a3ae', weight: 600 });
    let y = drawMinimap(game, x, 62, w);
    y += 6;
    // Hearts and oil: the two ways the dark wins.
    text(ctx, 'HEARTS', x, y + 2, { size: 12, color: '#93a3ae', weight: 700, spacing: 1.6 });
    for (let i = 0; i < game.maxHearts; i += 1) {
      drawHeart(x + w - 14 - i * 27, y + 2, i < game.hearts);
    }
    y += 26;
    text(ctx, 'LANTERN OIL', x, y + 2, { size: 12, color: '#93a3ae', weight: 700, spacing: 1.6 });
    const oilW = w - 118;
    ctx.fillStyle = '#232c35';
    roundRect(ctx, x + 118, y - 6, oilW, 14, 7);
    ctx.fill();
    const oilColor = game.oil > 40 ? '#ffb347' : game.oil > 18 ? '#ff8a3c' : '#ff5a3c';
    if (game.oil > 0) {
      ctx.fillStyle = oilColor;
      roundRect(ctx, x + 118, y - 6, Math.max(12, (oilW * game.oil) / 100), 14, 7);
      ctx.fill();
    }
    y += 30;
    y = statRow(x, y, w, 'EMBERS', `${game.embersGot} / ${game.embersTotal}`, '#ffb347');
    y = statRow(x, y, w, 'BRONZE KEYS', `${game.bronzeHeld}`, '#d29a52');
    y = statRow(x, y, w, 'SUN KEY', game.hasSunKey ? 'HELD — GO!' : 'not yet', game.hasSunKey ? '#ffd34d' : '#93a3ae');
    y = statRow(x, y, w, 'SCORE', `${game.score}`, '#ffffff');
    y = statRow(x, y, w, 'BEST', `${Math.max(ui.best, game.score)}`, '#b9c4ce');
    y += 8;
    ctx.fillStyle = '#2a3540';
    ctx.fillRect(x, y, w, 1.4);
    y += 20;
    const legend = [
      ['#ffb347', 'Ember — score + lantern oil'],
      ['#ffd34d', 'Sun Key — opens the EXIT gate'],
      ['#d29a52', 'Bronze door — spend a bronze key'],
      ['#ff6a4d', 'Sentinel — do not let it touch you'],
    ];
    for (const [color, label] of legend) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x + 6, y, 5, 0, Math.PI * 2);
      ctx.fill();
      text(ctx, label, x + 20, y, { size: 12.5, color: '#c6d0d8', weight: 600 });
      y += 21;
    }
    y += 4;
    const controls = [
      'WASD / arrows — walk',
      'Click a corridor — walk there',
      'P pause · H help · M sound',
    ];
    for (const line of controls) {
      text(ctx, line, x, y, { size: 12.5, color: '#7e8d98', weight: 600 });
      y += 20;
    }
    // The descent so far, and what waits below.
    y += 10;
    ctx.fillStyle = 'rgba(255,217,138,0.07)';
    roundRect(ctx, x, y, w, 86, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(201,164,92,0.35)';
    ctx.lineWidth = 1.2;
    roundRect(ctx, x, y, w, 86, 10);
    ctx.stroke();
    const theme = themeOf(game);
    const nextTheme = THEMES[game.level % THEMES.length];
    text(ctx, 'THE DESCENT', x + 14, y + 20, { size: 11.5, color: '#c9a45c', weight: 800, spacing: 2 });
    text(ctx, `Level ${game.level} — ${theme.name}`, x + 14, y + 42, {
      size: 14.5, color: '#f4ecd8', weight: 700, font: SERIF,
    });
    text(ctx, `Below: ${nextTheme.name}, a larger maze`, x + 14, y + 64, {
      size: 12.5, color: '#93a3ae', weight: 600,
    });
  }

  function panel(w, h) {
    const x = (view.mazeW - w) / 2;
    const y = TOPBAR + (view.mazeH - h) / 2;
    ctx.fillStyle = 'rgba(5,8,12,0.55)';
    ctx.fillRect(0, TOPBAR, view.mazeW, view.mazeH);
    ctx.fillStyle = 'rgba(17,23,31,0.97)';
    roundRect(ctx, x, y, w, h, 16);
    ctx.fill();
    ctx.strokeStyle = '#c9a45c';
    ctx.lineWidth = 2;
    roundRect(ctx, x, y, w, h, 16);
    ctx.stroke();
    return { x, y, w, h };
  }

  function drawStar(cx, cy, r, filled) {
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? r : r * 0.46;
      const sx = cx + Math.cos(angle) * rad;
      const sy = cy + Math.sin(angle) * rad;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fillStyle = filled ? '#ffd34d' : 'rgba(140,150,160,0.3)';
    ctx.fill();
    if (filled) {
      ctx.strokeStyle = '#a87c1e';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }

  function difficultyRects() {
    const w = 196;
    const gap = 16;
    const total = w * 3 + gap * 2;
    const x0 = (view.mazeW - total) / 2;
    const y = TOPBAR + view.mazeH / 2 + 58;
    return DIFFICULTIES.map((d, i) => ({ x: x0 + i * (w + gap), y, w, h: 92, index: i }));
  }

  function drawTitle(game, ui) {
    drawMazeScene(game, ui, { lit: true });
    ctx.fillStyle = 'rgba(6,10,14,0.62)';
    ctx.fillRect(0, TOPBAR, view.mazeW, view.mazeH);
    const cx = view.mazeW / 2;
    const cy = TOPBAR + view.mazeH / 2;
    // Lantern emblem.
    const flicker = 1 + Math.sin(game.clock * 9) * 0.08;
    const halo = ctx.createRadialGradient(cx, cy - 196, 4, cx, cy - 196, 86 * flicker);
    halo.addColorStop(0, 'rgba(255,214,130,0.85)');
    halo.addColorStop(1, 'rgba(255,180,80,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy - 196, 86 * flicker, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a2c16';
    roundRect(ctx, cx - 17, cy - 222, 34, 50, 6);
    ctx.fill();
    const flame = ctx.createRadialGradient(cx, cy - 196, 1, cx, cy - 196, 20);
    flame.addColorStop(0, '#fff6dc');
    flame.addColorStop(0.55, '#ffbe5a');
    flame.addColorStop(1, 'rgba(255,140,50,0.2)');
    ctx.fillStyle = flame;
    roundRect(ctx, cx - 11, cy - 215, 22, 36, 5);
    ctx.fill();
    ctx.strokeStyle = '#c9a45c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy - 226, 9, Math.PI, 0);
    ctx.stroke();

    text(ctx, 'LANTERNWICK', cx, cy - 128, {
      size: 64, color: '#ffe9b8', weight: 800, align: 'center', font: SERIF, spacing: 6,
    });
    text(ctx, 'A lantern, a sun key, and a maze that deepens as you descend.', cx, cy - 86, {
      size: 17.5, color: '#d8e2e8', weight: 600, align: 'center', font: SERIF,
    });
    text(ctx, 'Find the Sun Key · gather embers to feed your light · escape through the EXIT', cx, cy - 56, {
      size: 14.5, color: '#aebbc4', weight: 600, align: 'center',
    });
    text(ctx, 'CHOOSE YOUR DESCENT  (1 · 2 · 3)', cx, cy - 14, {
      size: 12.5, color: '#93a3ae', weight: 800, align: 'center', spacing: 2.4,
    });
    for (const rect of difficultyRects()) {
      const d = DIFFICULTIES[rect.index];
      const selected = rect.index === game.difficultyIndex;
      ctx.fillStyle = selected ? 'rgba(58,44,20,0.96)' : 'rgba(17,23,31,0.92)';
      roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 12);
      ctx.fill();
      ctx.strokeStyle = selected ? '#ffd34d' : '#3a4652';
      ctx.lineWidth = selected ? 2.6 : 1.6;
      roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 12);
      ctx.stroke();
      text(ctx, d.label, rect.x + rect.w / 2, rect.y + 26, {
        size: 20, color: selected ? '#ffd98a' : '#e8e4d8', weight: 800, align: 'center', font: SERIF,
      });
      text(ctx, d.blurb, rect.x + rect.w / 2, rect.y + 52, {
        size: 12, color: '#aebbc4', weight: 600, align: 'center',
      });
      text(ctx, `${d.hearts} hearts`, rect.x + rect.w / 2, rect.y + 74, {
        size: 12, color: '#7e8d98', weight: 700, align: 'center',
      });
    }
    const pulse = 0.75 + Math.sin(game.clock * 3.4) * 0.25;
    ctx.globalAlpha = pulse;
    text(ctx, 'Press ENTER or click to descend', cx, cy + 196, {
      size: 20, color: '#ffffff', weight: 800, align: 'center',
    });
    ctx.globalAlpha = 1;
    text(ctx, 'WASD / arrows walk · click a corridor to walk there · P pause · H help · M sound', cx, cy + 228, {
      size: 13.5, color: '#93a3ae', weight: 600, align: 'center',
    });
    if (ui.best > 0) {
      text(ctx, `Best score ${ui.best}`, cx, cy + 254, { size: 13, color: '#c9a45c', weight: 700, align: 'center' });
    }
  }

  function drawHelp(game) {
    const p = panel(620, 520);
    const x = p.x + 42;
    let y = p.y + 48;
    text(ctx, 'How to descend', p.x + p.w / 2, y, { size: 30, color: '#ffe9b8', weight: 800, align: 'center', font: SERIF });
    y += 44;
    const lines = [
      ['The goal', 'Each level seals its EXIT behind a Sun Gate. Find the golden Sun Key, then reach the EXIT. Levels deepen: bigger mazes, more doors, traps and sentinels.'],
      ['Your lantern', 'Light spills along corridors and the map fills where it has been. Oil burns down as you walk; embers refill it. A starving lantern shrinks to a candle.'],
      ['Embers & doors', 'Embers score and feed the flame. Bronze keys open bronze vault doors — optional, but the vaults are rich. A wrong turn costs time and oil.'],
      ['Sentinels & spikes', 'Sentinels patrol, then chase when they catch your scent (the !). Touch costs a heart and banishes the sentinel to its roost. Spike plates rattle before they rise.'],
      ['Controls', 'WASD / arrow keys walk. Click any corridor you can reach and you will pathfind there; the dotted line previews the route. P pause, H help, M mute, R restart the run.'],
      ['Scoring', 'Embers, keys, doors and explored map all score. Clearing adds a bonus for time under par and hearts kept. Stars reward speed and greed.'],
    ];
    for (const [head, body] of lines) {
      text(ctx, head, x, y, { size: 15.5, color: '#ffd98a', weight: 800, font: SERIF });
      y += 22;
      // Simple word wrap at the panel width.
      const words = body.split(' ');
      let line = '';
      for (const word of words) {
        if (ctx.measureText(`${line} ${word}`).width > p.w - 84 && line) {
          text(ctx, line, x, y, { size: 13.5, color: '#d8e2e8', weight: 500 });
          y += 19;
          line = word;
        } else {
          line = line ? `${line} ${word}` : word;
        }
      }
      if (line) {
        text(ctx, line, x, y, { size: 13.5, color: '#d8e2e8', weight: 500 });
        y += 19;
      }
      y += 13;
    }
    text(ctx, 'Press H or ENTER to return', p.x + p.w / 2, p.y + p.h - 30, {
      size: 15, color: '#ffffff', weight: 800, align: 'center',
    });
  }

  function drawClear(game) {
    const s = game.clearStats;
    const p = panel(520, 486);
    const cx = p.x + p.w / 2;
    let y = p.y + 52;
    text(ctx, `LEVEL ${s.level} CLEAR!`, cx, y, { size: 34, color: '#ffe9b8', weight: 800, align: 'center', font: SERIF, spacing: 2 });
    y += 52;
    for (let i = 0; i < 3; i += 1) {
      drawStar(cx + (i - 1) * 62, y, 25, i < s.stars);
    }
    y += 48;
    const rows = [
      ['Time', `${formatTime(s.time)}   (par ${formatTime(s.par)})`],
      ['Moves', `${s.moves}`],
      ['Embers', `${s.embersGot} / ${s.embersTotal}`],
      ['Map explored', `${s.exploredPct}%`],
      ['Hearts kept', `${s.hearts}  (+${s.heartBonus})`],
      ['Time bonus', `+${s.timeBonus}`],
      ['Clear bonus', `+${s.bonus}`],
    ];
    for (const [label, value] of rows) {
      text(ctx, label, p.x + 70, y, { size: 15.5, color: '#93a3ae', weight: 700 });
      text(ctx, value, p.x + p.w - 70, y, { size: 16.5, color: '#f4ecd8', weight: 800, align: 'right' });
      y += 31;
    }
    y += 6;
    text(ctx, `SCORE  ${s.score}`, cx, y, { size: 24, color: '#ffd34d', weight: 900, align: 'center' });
    y += 42;
    const pulse = 0.75 + Math.sin(game.clock * 3.4) * 0.25;
    ctx.globalAlpha = pulse;
    text(ctx, `Press ENTER to descend to level ${s.level + 1}`, cx, y, { size: 17, color: '#ffffff', weight: 800, align: 'center' });
    ctx.globalAlpha = 1;
  }

  function drawOver(game, ui) {
    const p = panel(520, 430);
    const cx = p.x + p.w / 2;
    let y = p.y + 58;
    text(ctx, 'THE LIGHT GOES OUT', cx, y, { size: 32, color: '#ff9a8a', weight: 800, align: 'center', font: SERIF, spacing: 1.5 });
    y += 40;
    text(ctx, `You fell on level ${game.level} — ${themeOf(game).name}.`, cx, y, {
      size: 16, color: '#d8e2e8', weight: 600, align: 'center', font: SERIF,
    });
    y += 52;
    const rows = [
      ['Final score', `${game.score}`],
      ['Best score', `${Math.max(ui.best, game.score)}`],
      ['Total time', formatTime(game.runTime)],
      ['Total moves', `${game.runMoves}`],
      ['Embers gathered', `${game.runEmbers}`],
    ];
    for (const [label, value] of rows) {
      text(ctx, label, p.x + 80, y, { size: 15.5, color: '#93a3ae', weight: 700 });
      text(ctx, value, p.x + p.w - 80, y, { size: 17, color: '#f4ecd8', weight: 800, align: 'right' });
      y += 33;
    }
    y += 16;
    const pulse = 0.75 + Math.sin(game.clock * 3.4) * 0.25;
    ctx.globalAlpha = pulse;
    text(ctx, 'Press ENTER or R to descend again', cx, y, { size: 17, color: '#ffffff', weight: 800, align: 'center' });
    ctx.globalAlpha = 1;
  }

  function drawPause(game) {
    const p = panel(420, 300);
    const cx = p.x + p.w / 2;
    text(ctx, 'PAUSED', cx, p.y + 66, { size: 34, color: '#ffe9b8', weight: 800, align: 'center', font: SERIF, spacing: 4 });
    text(ctx, `Level ${game.level} · ${themeOf(game).name}`, cx, p.y + 108, {
      size: 15.5, color: '#aebbc4', weight: 600, align: 'center',
    });
    text(ctx, `Time ${formatTime(game.time)} · Moves ${game.moves} · Score ${game.score}`, cx, p.y + 140, {
      size: 15.5, color: '#d8e2e8', weight: 700, align: 'center',
    });
    text(ctx, 'P or ENTER — resume', cx, p.y + 196, { size: 16, color: '#ffffff', weight: 800, align: 'center' });
    text(ctx, 'H — help · R — restart run · M — sound', cx, p.y + 228, {
      size: 13.5, color: '#93a3ae', weight: 600, align: 'center',
    });
  }

  return {
    resize,
    difficultyRects,
    snapCamera() {
      cam.snapped = false;
    },
    /** Maze cell under a canvas pixel, or null outside the maze view. */
    cellAtPixel(x, y) {
      if (x < 0 || x >= view.mazeW || y < TOPBAR || y >= view.h) return null;
      const cx = Math.floor(cam.x + (x - view.mazeW / 2) / cellPx);
      const cy = Math.floor(cam.y + (y - TOPBAR - view.mazeH / 2) / cellPx);
      return { x: cx, y: cy };
    },
    draw(game, ui, dt) {
      cellPx = Math.round(Math.min(52, Math.max(40, view.mazeH / (game.maze.rows + 1.5))));
      updateCamera(game, dt);
      ctx.fillStyle = '#0a0e13';
      ctx.fillRect(0, 0, view.w, view.h);
      if (game.screen === SCREEN_TITLE) {
        drawTitle(game, ui);
      } else {
        drawMazeScene(game, ui);
        if (game.screen === SCREEN_PAUSE) drawPause(game);
        else if (game.screen === SCREEN_HELP) drawHelp(game);
        else if (game.screen === SCREEN_CLEAR) drawClear(game);
        else if (game.screen === SCREEN_OVER) drawOver(game, ui);
      }
      drawTopbar(game);
      drawSidebar(game, ui);
      if (ui.muted) {
        text(ctx, 'SOUND OFF (M)', view.mazeW - 18, view.h - 18, {
          size: 12, color: '#7e8d98', weight: 700, align: 'right', spacing: 1,
        });
      }
    },
  };
}
