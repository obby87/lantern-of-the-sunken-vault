// Canvas rendering for Lantern of the Sunken Vault.
//
// Everything is drawn with 2D canvas shapes — no images, no fonts to load:
// beveled stone walls with moss and brick courses, wet flagstone floors, a
// warm lantern glow that pushes back the dark, gloom wisps with trailing
// tails, a chained exit gate that floods green when it unseals, and the
// fog-of-war minimap that fills in tile by tile as you explore. The HUD
// keeps the run's timer, step count, shards and mapped share always in
// view, because a run here is timed and counted.

import { isExplored, mappedShare } from './game.js';
import { formatTime, LEVELS } from './levels.js';
import { tileNoise } from './rng.js';

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Segoe UI", system-ui, -apple-system, sans-serif';

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, palette, alpha = 0.82) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#060b10';
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 1.4;
  roundRect(ctx, x + 0.7, y + 0.7, w - 1.4, h - 1.4, 11);
  ctx.stroke();
  ctx.restore();
}

function text(ctx, value, x, y, { font, color, align = 'left', alpha = 1, spacing = 0 }) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (spacing > 0 && 'letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
  ctx.fillText(value, x, y);
  ctx.restore();
}

/** A small diamond: the sun-shard glyph used in the world and the HUD. */
function diamond(ctx, cx, cy, r, fill, stroke = null) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * 0.68, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r * 0.68, cy);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
}

/** A little lantern glyph for ratings: lit gold or cold grey. */
function lanternGlyph(ctx, cx, cy, size, lit, palette) {
  ctx.save();
  ctx.strokeStyle = lit ? palette.accent : 'rgba(200,210,215,0.4)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy - size * 0.62, size * 0.22, Math.PI, 0);
  ctx.stroke();
  roundRect(ctx, cx - size * 0.42, cy - size * 0.5, size * 0.84, size * 1.05, 3);
  ctx.stroke();
  if (lit) {
    const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, size * 0.95);
    glow.addColorStop(0, 'rgba(255,205,110,0.85)');
    glow.addColorStop(1, 'rgba(255,180,70,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.95, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe9b0';
    ctx.beginPath();
    ctx.ellipse(cx, cy + size * 0.05, size * 0.16, size * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { width: 0, height: 0, tile: 44, camX: 0, camY: 0 };

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    view.width = window.innerWidth;
    view.height = window.innerHeight;
    canvas.width = Math.round(view.width * dpr);
    canvas.height = Math.round(view.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    view.tile = Math.max(30, Math.min(56, Math.round(view.height / 11)));
  }

  /** Camera: follow the player, clamped so the vault fills the screen. */
  function updateCamera(state) {
    const { level, player } = state;
    const tile = view.tile;
    const worldW = level.cols * tile;
    const worldH = level.rows * tile;
    view.camX = clamp(player.x * tile - view.width / 2, Math.min(0, worldW - view.width), Math.max(0, worldW - view.width));
    view.camY = clamp(player.y * tile - view.height / 2, Math.min(0, worldH - view.height), Math.max(0, worldH - view.height));
    if (worldW < view.width) view.camX = (worldW - view.width) / 2;
    if (worldH < view.height) view.camY = (worldH - view.height) / 2;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  const sx = (worldX) => worldX * view.tile - view.camX;
  const sy = (worldY) => worldY * view.tile - view.camY;

  /** Convert a canvas pixel to a maze tile (for click-to-move). */
  function screenToTile(px, py) {
    return {
      x: Math.floor((px + view.camX) / view.tile),
      y: Math.floor((py + view.camY) / view.tile),
    };
  }

  function brightness(state, x, y) {
    if (state.screen === 'title') return 0.66;
    const dx = x + 0.5 - state.player.x;
    const dy = y + 0.5 - state.player.y;
    const dist = Math.hypot(dx, dy);
    const radius = state.level.definition.lanternRadius;
    const lantern = clamp(1.2 - dist / (radius * 1.7), 0, 1);
    if (!isExplored(state, x, y)) return Math.min(0.17, lantern * 0.4);
    return Math.max(0.54, lantern);
  }

  function drawFloorTile(state, x, y, palette) {
    const tile = view.tile;
    const px = sx(x);
    const py = sy(y);
    ctx.fillStyle = (x + y) % 2 === 0 ? palette.floorA : palette.floorB;
    ctx.fillRect(px, py, tile + 1, tile + 1);
    const noise = tileNoise(state.seed + state.level.definition.id, x, y, 3);
    if (noise > 0.72) {
      // A shallow puddle catching the light.
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = palette.water;
      ctx.beginPath();
      ctx.ellipse(px + tile * (0.3 + noise * 0.4), py + tile * 0.62, tile * 0.3, tile * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#cfe8ef';
      ctx.beginPath();
      ctx.ellipse(px + tile * (0.26 + noise * 0.4), py + tile * 0.57, tile * 0.16, tile * 0.05, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (noise < 0.16) {
      // A crack wandering across the flagstone.
      ctx.save();
      ctx.strokeStyle = palette.floorLine;
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px + tile * 0.15, py + tile * (0.2 + noise));
      ctx.lineTo(px + tile * 0.45, py + tile * 0.5);
      ctx.lineTo(px + tile * 0.8, py + tile * (0.75 - noise));
      ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = palette.floorLine;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, tile - 1, tile - 1);
    ctx.globalAlpha = 1;
  }

  function drawWallTile(state, x, y, palette) {
    const tile = view.tile;
    const px = sx(x);
    const py = sy(y);
    const lift = Math.max(5, tile * 0.16);
    const { grid } = state.level;
    const floorBelow = y + 1 < grid.length && grid[y + 1][x] === 0;
    // Drop shadow onto the corridor below the wall.
    if (floorBelow) {
      const shadow = ctx.createLinearGradient(0, py + tile, 0, py + tile * 1.45);
      shadow.addColorStop(0, 'rgba(0,0,0,0.5)');
      shadow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = shadow;
      ctx.fillRect(px, py + tile, tile + 1, tile * 0.45);
    }
    // Front face with brick courses.
    ctx.fillStyle = palette.wallFace;
    ctx.fillRect(px, py, tile + 1, tile + 1);
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    const course = tile / 3;
    for (let row = 1; row < 3; row++) {
      ctx.beginPath();
      ctx.moveTo(px, py + course * row);
      ctx.lineTo(px + tile, py + course * row);
      ctx.stroke();
    }
    const offset = (x + y) % 2 === 0 ? 0.5 : 0.25;
    for (let row = 0; row < 3; row++) {
      const jointX = px + tile * ((offset + row * 0.33) % 1);
      ctx.beginPath();
      ctx.moveTo(jointX, py + course * row);
      ctx.lineTo(jointX, py + course * (row + 1));
      ctx.stroke();
    }
    ctx.restore();
    // Beveled top surface, catching the lantern.
    ctx.fillStyle = palette.wallTop;
    ctx.fillRect(px, py - lift * 0.4, tile + 1, lift + tile * 0.34);
    ctx.fillStyle = palette.wallEdge;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(px, py - lift * 0.4, tile + 1, 2.4);
    ctx.globalAlpha = 0.4;
    ctx.fillRect(px, py - lift * 0.4, 2.2, lift + tile * 0.34);
    ctx.globalAlpha = 1;
    // Moss creeping over some stones.
    const noise = tileNoise(state.seed + state.level.definition.id, x, y, 7);
    if (noise > 0.62) {
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = palette.moss;
      for (let i = 0; i < 4; i++) {
        const mx = px + tile * tileNoise(state.seed, x * 3 + i, y, 11);
        const my = py + tile * (0.1 + 0.5 * tileNoise(state.seed, x, y * 3 + i, 13));
        ctx.beginPath();
        ctx.ellipse(mx, my, tile * 0.13, tile * 0.07, noise * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    // Occasional wall torch in a sconce, purely for warmth.
    if (floorBelow && noise > 0.9) drawTorch(state, px + tile / 2, py + tile * 0.42, palette);
  }

  function drawTorch(state, cx, cy, palette) {
    const flicker = 0.85 + 0.15 * Math.sin(state.animTime * 11 + cx * 0.37);
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, view.tile * 1.5 * flicker);
    glow.addColorStop(0, 'rgba(255,176,84,0.5)');
    glow.addColorStop(1, 'rgba(255,140,50,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, view.tile * 1.5 * flicker, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a2a1c';
    ctx.fillRect(cx - 2, cy, 4, view.tile * 0.3);
    ctx.fillStyle = '#ffb054';
    ctx.beginPath();
    ctx.ellipse(cx, cy - view.tile * 0.1, view.tile * 0.09, view.tile * 0.17 * flicker, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe9b0';
    ctx.beginPath();
    ctx.ellipse(cx, cy - view.tile * 0.06, view.tile * 0.045, view.tile * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawGate(state, palette) {
    const { exit } = state.level;
    const tile = view.tile;
    const cx = sx(exit.x + 0.5);
    const cy = sy(exit.y + 0.5);
    const open = state.gateOpen;
    const pulse = 0.75 + 0.25 * Math.sin(state.animTime * 3.2);
    // Halo on the floor.
    const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, tile * (open ? 2.1 : 1.25));
    halo.addColorStop(0, open ? `rgba(110,255,205,${0.5 * pulse})` : 'rgba(120,200,180,0.2)');
    halo.addColorStop(1, 'rgba(80,255,200,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, tile * (open ? 2.1 : 1.25), 0, Math.PI * 2);
    ctx.fill();
    // Stone arch: two pillars and a lintel, taller than one tile so the
    // way out reads from down the corridor.
    const w = tile * 1.02;
    const h = tile * 1.3;
    ctx.fillStyle = palette.wallTop;
    ctx.fillRect(cx - w / 2, cy - h / 2, tile * 0.2, h);
    ctx.fillRect(cx + w / 2 - tile * 0.2, cy - h / 2, tile * 0.2, h);
    ctx.fillRect(cx - w / 2 - 3, cy - h / 2 - tile * 0.14, w + 6, tile * 0.24);
    ctx.fillStyle = palette.wallEdge;
    ctx.fillRect(cx - w / 2 - 3, cy - h / 2 - tile * 0.14, w + 6, 3);
    ctx.fillRect(cx - w / 2, cy - h / 2, 3, h);
    ctx.fillRect(cx + w / 2 - 3, cy - h / 2, 3, h);
    // The portal itself.
    const portal = ctx.createLinearGradient(cx, cy - h / 2, cx, cy + h / 2);
    if (open) {
      portal.addColorStop(0, '#d8fff0');
      portal.addColorStop(0.5, palette.gate);
      portal.addColorStop(1, '#1d8f6e');
    } else {
      portal.addColorStop(0, '#274b46');
      portal.addColorStop(1, '#10231f');
    }
    ctx.fillStyle = portal;
    roundRect(ctx, cx - w / 2 + tile * 0.2, cy - h / 2 + tile * 0.1, w - tile * 0.4, h - tile * 0.1, tile * 0.2);
    ctx.fill();
    if (open) {
      // Rising motes inside the light.
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (let i = 0; i < 9; i++) {
        const rise = (state.animTime * 0.35 + i / 9) % 1;
        const mx = cx + Math.sin(i * 2.7 + state.animTime * 2) * tile * 0.2;
        const my = cy + h / 2 - rise * h;
        ctx.globalAlpha = 1 - rise;
        ctx.beginPath();
        ctx.arc(mx, my, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else {
      // Chains and the shard sockets that seal it.
      ctx.save();
      ctx.strokeStyle = 'rgba(190,205,210,0.85)';
      ctx.lineWidth = 3;
      for (const flip of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx - w / 2 + tile * 0.16, cy + flip * h * 0.3);
        ctx.quadraticCurveTo(cx, cy + flip * h * 0.12, cx + w / 2 - tile * 0.16, cy - flip * h * 0.3);
        ctx.stroke();
      }
      ctx.restore();
      const total = state.level.shards.length;
      for (let i = 0; i < total; i++) {
        const px = cx + (i - (total - 1) / 2) * tile * 0.3;
        const lit = i < state.shardsGot;
        diamond(ctx, px, cy - h / 2 - tile * 0.02, tile * 0.11, lit ? palette.shard : 'rgba(160,175,180,0.35)', lit ? '#fff2c4' : null);
      }
    }
    const label = open ? 'EXIT — GO!' : 'SEALED GATE';
    ctx.save();
    ctx.font = `700 ${Math.max(11, tile * 0.3)}px ${SANS}`;
    const labelW = ctx.measureText(label).width + 22;
    ctx.fillStyle = 'rgba(4,10,13,0.78)';
    roundRect(ctx, cx - labelW / 2, cy + h / 2 + 3, labelW, 21, 8);
    ctx.fill();
    ctx.restore();
    text(ctx, label, cx, cy + h / 2 + 14, {
      font: `700 ${Math.max(11, tile * 0.3)}px ${SANS}`,
      color: open ? '#a9ffd9' : palette.muted,
      align: 'center',
      spacing: 1.5,
    });
  }

  function drawShard(state, shard, palette) {
    const tile = view.tile;
    const cx = sx(shard.x + 0.5);
    const cy = sy(shard.y + 0.5) + Math.sin(state.animTime * 2.6 + shard.x) * tile * 0.06;
    const pulse = 0.8 + 0.2 * Math.sin(state.animTime * 4 + shard.y * 1.7);
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, tile * 1.15 * pulse);
    glow.addColorStop(0, 'rgba(255,205,92,0.65)');
    glow.addColorStop(1, 'rgba(255,180,60,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, tile * 1.15 * pulse, 0, Math.PI * 2);
    ctx.fill();
    diamond(ctx, cx, cy, tile * 0.3, palette.shard, '#fff6d8');
    diamond(ctx, cx, cy - tile * 0.05, tile * 0.15, '#fff3c4');
    // Four sparkle ticks.
    ctx.save();
    ctx.strokeStyle = 'rgba(255,240,200,0.9)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2 + state.animTime * 1.4;
      const r1 = tile * 0.42;
      const r2 = tile * (0.52 + 0.08 * pulse);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
      ctx.lineTo(cx + Math.cos(angle) * r2, cy + Math.sin(angle) * r2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawWisp(state, wisp, palette) {
    const tile = view.tile;
    const cx = sx(wisp.x);
    const cy = sy(wisp.y) + Math.sin(state.animTime * 3.4 + wisp.phase * 9) * tile * 0.07;
    const r = tile * 0.34;
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, tile * 1.25);
    glow.addColorStop(0, 'rgba(150,200,255,0.4)');
    glow.addColorStop(1, 'rgba(120,170,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, tile * 1.25, 0, Math.PI * 2);
    ctx.fill();
    // Body: a round head dissolving into a wavy tail.
    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = palette.wisp;
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.25, r, Math.PI, 0);
    const waves = 4;
    for (let i = 0; i <= waves; i++) {
      const wx = cx + r - (2 * r * i) / waves;
      const wy = cy + r * (0.95 + 0.35 * Math.sin(state.animTime * 7 + i * 1.9 + wisp.phase * 7));
      ctx.lineTo(wx, wy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.35, cy - r * 0.62, r * 0.42, r * 0.3, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Hollow eyes that track the lantern-bearer.
    const look = Math.atan2(state.player.y - wisp.y, state.player.x - wisp.x);
    const ex = Math.cos(look) * r * 0.16;
    const ey = Math.sin(look) * r * 0.16;
    ctx.fillStyle = '#0b1526';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(cx + side * r * 0.36 + ex, cy - r * 0.3 + ey, r * 0.15, r * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(cx + ex, cy + r * 0.22 + ey, r * 0.13, r * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawPlayer(state, palette) {
    const tile = view.tile;
    const p = state.player;
    const cx = sx(p.x);
    const cy = sy(p.y);
    if (state.invulnerable > 0 && Math.floor(state.animTime * 10) % 2 === 0) ctx.globalAlpha = 0.45;
    const bob = p.moving ? Math.abs(Math.sin(p.stride * Math.PI * 2)) * tile * 0.05 : Math.sin(state.animTime * 2.2) * tile * 0.015;
    // Ground shadow.
    ctx.save();
    ctx.globalAlpha *= 0.45;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(cx, cy + tile * 0.34, tile * 0.3, tile * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Cloak.
    const sway = p.moving ? Math.sin(p.stride * Math.PI * 2) * tile * 0.03 : 0;
    ctx.fillStyle = '#8a4b2d';
    ctx.beginPath();
    ctx.moveTo(cx, cy - tile * 0.42 - bob);
    ctx.quadraticCurveTo(cx + tile * 0.34, cy - tile * 0.1 - bob, cx + tile * 0.3 + sway, cy + tile * 0.36);
    ctx.quadraticCurveTo(cx, cy + tile * 0.46, cx - tile * 0.3 + sway, cy + tile * 0.36);
    ctx.quadraticCurveTo(cx - tile * 0.34, cy - tile * 0.1 - bob, cx, cy - tile * 0.42 - bob);
    ctx.fill();
    ctx.fillStyle = '#a85f38';
    ctx.beginPath();
    ctx.moveTo(cx, cy - tile * 0.42 - bob);
    ctx.quadraticCurveTo(cx + tile * 0.2, cy - tile * 0.05 - bob, cx + tile * 0.16 + sway, cy + tile * 0.36);
    ctx.quadraticCurveTo(cx - tile * 0.05, cy + tile * 0.4, cx - tile * 0.14 + sway, cy + tile * 0.36);
    ctx.quadraticCurveTo(cx - tile * 0.18, cy - tile * 0.08 - bob, cx, cy - tile * 0.42 - bob);
    ctx.fill();
    // Hood and shadowed face.
    ctx.fillStyle = '#6e3a21';
    ctx.beginPath();
    ctx.arc(cx, cy - tile * 0.34 - bob, tile * 0.21, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a1a12';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(p.angle) * tile * 0.05, cy - tile * 0.32 - bob + Math.sin(p.angle) * tile * 0.03, tile * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd97a';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + Math.cos(p.angle) * tile * 0.07 + side * tile * 0.05, cy - tile * 0.34 - bob, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    // Scarf tail.
    ctx.strokeStyle = '#d9a441';
    ctx.lineWidth = tile * 0.09;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(p.angle) * tile * 0.12, cy - tile * 0.18 - bob);
    ctx.quadraticCurveTo(
      cx - Math.cos(p.angle) * tile * 0.34,
      cy - tile * 0.05 - bob + Math.sin(state.animTime * 5) * 2,
      cx - Math.cos(p.angle) * tile * 0.42 + sway,
      cy + tile * 0.14,
    );
    ctx.stroke();
    // The lantern, held out toward the facing direction.
    const lx = cx + Math.cos(p.angle) * tile * 0.42;
    const ly = cy - tile * 0.02 - bob + Math.sin(p.angle) * tile * 0.3;
    ctx.strokeStyle = '#3a2a1c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(p.angle) * tile * 0.16, cy - tile * 0.12 - bob);
    ctx.lineTo(lx, ly - tile * 0.14);
    ctx.stroke();
    lanternGlyph(ctx, lx, ly, tile * 0.34, true, palette);
    ctx.globalAlpha = 1;
  }

  function drawWorld(state, palette) {
    const { level } = state;
    const tile = view.tile;
    ctx.fillStyle = palette.deep;
    ctx.fillRect(0, 0, view.width, view.height);
    const x0 = Math.max(0, Math.floor(view.camX / tile) - 1);
    const y0 = Math.max(0, Math.floor(view.camY / tile) - 1);
    const x1 = Math.min(level.cols - 1, Math.ceil((view.camX + view.width) / tile) + 1);
    const y1 = Math.min(level.rows - 1, Math.ceil((view.camY + view.height) / tile) + 1);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (level.grid[y][x] === 0) drawFloorTile(state, x, y, palette);
      }
    }
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (level.grid[y][x] === 1) drawWallTile(state, x, y, palette);
      }
    }
    // Fog shading per tile: mapped stone stays dimly readable, the rest is dark.
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const shade = 1 - brightness(state, x, y);
        if (shade > 0.02) {
          ctx.fillStyle = `rgba(3,7,11,${shade.toFixed(3)})`;
          ctx.fillRect(sx(x), sy(y) - tile * 0.2, tile + 1, tile * 1.2 + 1);
        }
      }
    }
    // Click-to-move route: a dotted trail of lantern sparks.
    if (state.path && state.path.length > 0) {
      ctx.save();
      ctx.fillStyle = palette.accent;
      state.path.forEach((step, i) => {
        ctx.globalAlpha = 0.25 + 0.55 * (1 - i / state.path.length);
        ctx.beginPath();
        ctx.arc(sx(step.x + 0.5), sy(step.y + 0.5), 3.4, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }
    // The gate and shards glow above the fog once charted (or unsealed).
    if (isExplored(state, level.exit.x, level.exit.y) || state.gateOpen || state.screen === 'title') {
      drawGate(state, palette);
    }
    for (const shard of level.shards) {
      if (!shard.taken && (isExplored(state, shard.x, shard.y) || state.screen === 'title')) drawShard(state, shard, palette);
    }
    for (const wisp of state.wisps) {
      const near = Math.hypot(wisp.x - state.player.x, wisp.y - state.player.y) < state.level.definition.lanternRadius + 1;
      if (near || isExplored(state, Math.floor(wisp.x), Math.floor(wisp.y)) || state.screen === 'title') {
        drawWisp(state, wisp, palette);
      }
    }
    if (state.screen !== 'title') drawPlayer(state, palette);
    // Particles.
    for (const particle of state.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife) * (particle.alpha ?? 0.85);
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(sx(particle.x), sy(particle.y), Math.max(1.2, particle.size * tile), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Lantern warmth and the closing dark.
    if (state.screen !== 'title') {
      const cx = sx(state.player.x);
      const cy = sy(state.player.y);
      const radius = state.level.definition.lanternRadius * tile;
      const flicker = 1 + 0.03 * Math.sin(state.animTime * 9.3) + 0.02 * Math.sin(state.animTime * 23.7);
      const warm = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius * flicker);
      warm.addColorStop(0, 'rgba(255,196,96,0.30)');
      warm.addColorStop(0.55, 'rgba(255,170,80,0.12)');
      warm.addColorStop(1, 'rgba(255,150,60,0)');
      ctx.fillStyle = warm;
      ctx.fillRect(0, 0, view.width, view.height);
      const dark = ctx.createRadialGradient(cx, cy, radius * 0.55, cx, cy, radius * 2.3);
      dark.addColorStop(0, 'rgba(2,5,9,0)');
      dark.addColorStop(1, 'rgba(2,5,9,0.42)');
      ctx.fillStyle = dark;
      ctx.fillRect(0, 0, view.width, view.height);
    }
    if (state.caughtFlash > 0) {
      ctx.fillStyle = `rgba(140,190,255,${(state.caughtFlash * 0.4).toFixed(3)})`;
      ctx.fillRect(0, 0, view.width, view.height);
    }
    drawGateBeacon(state, palette);
  }

  /** When the gate is open and off-screen, an arrow at the edge points home. */
  function drawGateBeacon(state, palette) {
    if (!state.gateOpen || state.screen !== 'playing') return;
    const gx = sx(state.level.exit.x + 0.5);
    const gy = sy(state.level.exit.y + 0.5);
    if (gx > 40 && gx < view.width - 40 && gy > 90 && gy < view.height - 40) return;
    const cx = view.width / 2;
    const cy = view.height / 2;
    const angle = Math.atan2(gy - cy, gx - cx);
    const margin = 54;
    const bx = clamp(gx, margin, view.width - margin);
    const by = clamp(gy, 104, view.height - margin);
    const pulse = 1 + 0.14 * Math.sin(state.animTime * 5);
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(angle);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = palette.gate;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-8, -11);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-8, 11);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    text(ctx, 'EXIT', bx, by + 26, { font: `700 11px ${SANS}`, color: '#a9ffd9', align: 'center', spacing: 2 });
  }

  function hudChip(x, y, label, value, palette, icon) {
    const w = 128;
    panel(ctx, x, y, w, 52, palette, 0.78);
    if (icon) icon(x + 24, y + 26);
    text(ctx, label, x + 44, y + 16, { font: `700 10px ${SANS}`, color: palette.muted, spacing: 2 });
    text(ctx, value, x + 44, y + 36, { font: `700 21px ${SANS}`, color: palette.ink });
    return x + w + 10;
  }

  function drawHud(state, palette, muted) {
    const pad = 14;
    // Level name and objective, top-left.
    panel(ctx, pad, pad, 300, 52, palette, 0.78);
    text(ctx, state.level.definition.name.toUpperCase(), pad + 16, pad + 17, {
      font: `700 14px ${SERIF}`,
      color: palette.accent,
      spacing: 1,
    });
    const shardsLeft = state.level.shards.length - state.shardsGot;
    const objective = state.gateOpen
      ? 'The gate is open — escape!'
      : state.shardsGot === 0
        ? `Find ${shardsLeft} sun-shards to unseal the gate`
        : `${shardsLeft} more sun-shard${shardsLeft === 1 ? '' : 's'} to unseal the gate`;
    text(ctx, objective, pad + 16, pad + 37, { font: `13px ${SANS}`, color: palette.ink });
    // Timed and counted: the run's clock and step counter.
    let x = pad + 312;
    x = hudChip(x, pad, 'TIME', formatTime(state.time), palette, (cx, cy) => {
      ctx.save();
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(cx, cy, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx, cy - 7);
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + 5, cy + 2);
      ctx.stroke();
      ctx.restore();
    });
    x = hudChip(x, pad, 'STEPS', String(state.steps), palette, (cx, cy) => {
      ctx.save();
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.ellipse(cx - 4, cy - 4, 4.4, 7, 0.25, 0, Math.PI * 2);
      ctx.ellipse(cx + 6, cy + 6, 4.4, 7, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
    // Shards held.
    panel(ctx, x, pad, 128, 52, palette, 0.78);
    text(ctx, 'SUN-SHARDS', x + 16, pad + 16, { font: `700 10px ${SANS}`, color: palette.muted, spacing: 2 });
    for (let i = 0; i < state.level.shards.length; i++) {
      const lit = i < state.shardsGot;
      diamond(ctx, x + 28 + i * 34, pad + 36, 11, lit ? palette.shard : 'rgba(170,185,190,0.3)', lit ? '#fff2c4' : null);
    }
    drawMinimap(state, palette);
    // Controls reminder, bottom-left; sound state, bottom-right.
    text(ctx, 'WASD / arrows walk · click a corridor to pathfind · P pause · R restart', pad + 2, view.height - 18, {
      font: `12.5px ${SANS}`,
      color: palette.ink,
      alpha: 0.75,
    });
    text(ctx, muted ? 'M — sound off' : 'M — sound on', view.width - pad - 2, view.height - 18, {
      font: `12.5px ${SANS}`,
      color: palette.ink,
      align: 'right',
      alpha: 0.75,
    });
  }

  /** The map that fills as you go: only explored stone is drawn. */
  function drawMinimap(state, palette) {
    const { level } = state;
    const maxW = 252;
    const maxH = 196;
    const cell = Math.min(maxW / level.cols, maxH / level.rows);
    const mapW = level.cols * cell;
    const mapH = level.rows * cell;
    const x = view.width - mapW - 26;
    const y = 78;
    panel(ctx, x - 12, y - 12, mapW + 24, mapH + 46, palette, 0.84);
    text(ctx, 'MAP', x, y - 1, { font: `700 11px ${SANS}`, color: palette.muted, spacing: 3 });
    text(ctx, `${Math.round(mappedShare(state) * 100)}% charted`, x + mapW, y - 1, {
      font: `700 11px ${SANS}`,
      color: palette.accent,
      align: 'right',
    });
    const oy = y + 12;
    ctx.save();
    ctx.fillStyle = 'rgba(10,18,24,0.9)';
    ctx.fillRect(x, oy, mapW, mapH);
    for (let ty = 0; ty < level.rows; ty++) {
      for (let tx = 0; tx < level.cols; tx++) {
        if (!isExplored(state, tx, ty)) continue;
        // Charted corridors glow pale against dark stone, so the shape of
        // where you have been reads instantly at minimap size.
        ctx.fillStyle = level.grid[ty][tx] === 1 ? '#24363f' : '#7fb3c2';
        ctx.fillRect(x + tx * cell, oy + ty * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
    // Exit, once charted or unsealed.
    if (isExplored(state, level.exit.x, level.exit.y) || state.gateOpen) {
      const pulse = 0.7 + 0.3 * Math.sin(state.animTime * 5);
      ctx.globalAlpha = pulse;
      ctx.fillStyle = palette.gate;
      ctx.fillRect(x + level.exit.x * cell - 1.5, oy + level.exit.y * cell - 1.5, cell + 3, cell + 3);
      ctx.globalAlpha = 1;
    }
    for (const shard of level.shards) {
      if (!shard.taken && isExplored(state, shard.x, shard.y)) {
        diamond(ctx, x + (shard.x + 0.5) * cell, oy + (shard.y + 0.5) * cell, Math.max(3.4, cell * 0.55), palette.shard, '#fff2c4');
      }
    }
    for (const wisp of state.wisps) {
      if (isExplored(state, Math.floor(wisp.x), Math.floor(wisp.y))) {
        ctx.fillStyle = palette.wisp;
        ctx.beginPath();
        ctx.arc(x + wisp.x * cell, oy + wisp.y * cell, Math.max(2.6, cell * 0.42), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // The lantern-bearer: a white dot inside a breathing gold ring.
    const px = x + state.player.x * cell;
    const py = oy + state.player.y * cell;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(5, cell * 0.95) * (1 + 0.12 * Math.sin(state.animTime * 4)), 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(px, py, Math.max(2.8, cell * 0.45), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBanner(state, palette) {
    if (!state.banner) return;
    const age = state.animTime - state.banner.born;
    const left = state.banner.until - state.animTime;
    const alpha = clamp(Math.min(age / 0.25, left / 0.4), 0, 1);
    const cx = view.width / 2;
    const y = 104;
    ctx.save();
    ctx.globalAlpha = alpha;
    panel(ctx, cx - 270, y - 34, 540, state.banner.sub ? 72 : 52, palette, 0.8);
    text(ctx, state.banner.title, cx, y - (state.banner.sub ? 12 : 0), {
      font: `700 25px ${SERIF}`,
      color: palette.accent,
      align: 'center',
      spacing: 2,
    });
    if (state.banner.sub) {
      text(ctx, state.banner.sub, cx, y + 18, { font: `14.5px ${SANS}`, color: palette.ink, align: 'center' });
    }
    ctx.restore();
  }

  function keyChip(x, y, label, palette) {
    ctx.font = `700 12px ${SANS}`;
    const w = ctx.measureText(label).width + 18;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    roundRect(ctx, x, y - 12, w, 24, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.stroke();
    ctx.restore();
    text(ctx, label, x + w / 2, y + 1, { font: `700 12px ${SANS}`, color: palette.ink, align: 'center' });
    return w;
  }

  function drawTitle(state, palette) {
    ctx.fillStyle = 'rgba(3,7,11,0.45)';
    ctx.fillRect(0, 0, view.width, view.height);
    const w = Math.min(680, view.width - 48);
    const h = Math.min(408, view.height - 40);
    const x = (view.width - w) / 2;
    const y = (view.height - h) / 2;
    panel(ctx, x, y, w, h, palette, 0.9);
    const cx = view.width / 2;
    lanternGlyph(ctx, cx, y + 52, 30, true, palette);
    text(ctx, 'LANTERN OF THE', cx, y + 104, { font: `700 21px ${SERIF}`, color: palette.muted, align: 'center', spacing: 6 });
    text(ctx, 'SUNKEN VAULT', cx, y + 146, { font: `700 52px ${SERIF}`, color: palette.accent, align: 'center', spacing: 3 });
    text(ctx, 'Three drowned vaults. Three sun-shards apiece. One way out.', cx, y + 184, {
      font: `italic 16px ${SERIF}`,
      color: palette.ink,
      align: 'center',
    });
    const rows = [
      ['WASD / ARROWS', 'walk the corridors by lantern light'],
      ['CLICK', 'pathfind to a corridor and walk there'],
      ['◆ ◆ ◆', 'gather the sun-shards to unseal the glowing gate'],
      ['WISPS', 'gloom wisps send you back to your last shard (+5s)'],
      ['MAP', 'your chart fills in as you explore — beat par for 3 lanterns'],
    ];
    let ry = y + 216;
    for (const [keys, meaning] of rows) {
      if (ry > y + h - 58) break;
      const chipW = keyChip(x + 64, ry, keys, palette);
      text(ctx, meaning, x + 76 + chipW, ry + 1, { font: `14.5px ${SANS}`, color: palette.ink });
      ry += 29;
    }
    const pulse = 0.72 + 0.28 * Math.sin(state.animTime * 3.4);
    text(ctx, 'PRESS ENTER OR CLICK TO DESCEND', cx, y + h - 30, {
      font: `700 16px ${SANS}`,
      color: palette.gate,
      align: 'center',
      spacing: 2,
      alpha: pulse,
    });
  }

  function statRow(x, y, label, value, palette, width = 360) {
    text(ctx, label, x, y, { font: `13px ${SANS}`, color: palette.muted, spacing: 1.5 });
    text(ctx, value, x + width, y, { font: `700 16px ${SANS}`, color: palette.ink, align: 'right' });
  }

  function drawLevelClear(state, palette) {
    const result = state.results[state.results.length - 1];
    ctx.fillStyle = 'rgba(3,7,11,0.55)';
    ctx.fillRect(0, 0, view.width, view.height);
    const w = 520;
    const h = 330;
    const x = (view.width - w) / 2;
    const y = (view.height - h) / 2;
    panel(ctx, x, y, w, h, palette, 0.92);
    const cx = view.width / 2;
    text(ctx, 'VAULT ESCAPED', cx, y + 46, { font: `700 34px ${SERIF}`, color: palette.gate, align: 'center', spacing: 2 });
    text(ctx, result.level, cx, y + 80, { font: `italic 15px ${SERIF}`, color: palette.muted, align: 'center' });
    for (let i = 0; i < 3; i++) {
      lanternGlyph(ctx, cx + (i - 1) * 58, y + 126, 26, i < result.rating, palette);
    }
    const sx0 = x + 80;
    statRow(sx0, y + 178, 'TIME', `${formatTime(result.time)}  (par ${formatTime(state.level.parTime)})`, palette);
    statRow(sx0, y + 206, 'STEPS', `${result.steps}  (par ${state.level.parSteps})`, palette);
    statRow(sx0, y + 234, 'VAULT CHARTED', `${Math.round(result.mapped * 100)}%`, palette);
    const pulse = 0.72 + 0.28 * Math.sin(state.animTime * 3.4);
    text(ctx, `ENTER — DESCEND TO ${LEVELS[state.levelIndex + 1].name.split('·')[1].trim().toUpperCase()}`, cx, y + h - 34, {
      font: `700 15px ${SANS}`,
      color: palette.accent,
      align: 'center',
      spacing: 1.5,
      alpha: pulse,
    });
  }

  function drawVictory(state, palette, totals) {
    ctx.fillStyle = 'rgba(3,7,11,0.6)';
    ctx.fillRect(0, 0, view.width, view.height);
    const w = 640;
    const h = Math.min(430, view.height - 32);
    const x = (view.width - w) / 2;
    const y = (view.height - h) / 2;
    panel(ctx, x, y, w, h, palette, 0.93);
    const cx = view.width / 2;
    lanternGlyph(ctx, cx, y + 44, 28, true, palette);
    text(ctx, 'THE VAULT GIVES YOU BACK', cx, y + 96, { font: `700 36px ${SERIF}`, color: palette.accent, align: 'center', spacing: 1 });
    text(ctx, 'Dawn, wet boots, and a lantern still burning.', cx, y + 128, {
      font: `italic 15.5px ${SERIF}`,
      color: palette.ink,
      align: 'center',
    });
    let ry = y + 168;
    for (const result of state.results) {
      text(ctx, result.level, x + 56, ry, { font: `14.5px ${SANS}`, color: palette.ink });
      text(ctx, formatTime(result.time), x + 360, ry, { font: `700 15px ${SANS}`, color: palette.ink, align: 'right' });
      text(ctx, `${result.steps} steps`, x + 470, ry, { font: `14.5px ${SANS}`, color: palette.muted, align: 'right' });
      for (let i = 0; i < 3; i++) lanternGlyph(ctx, x + 510 + i * 34, ry, 13, i < result.rating, palette);
      ry += 34;
    }
    ctx.save();
    ctx.strokeStyle = 'rgba(255,217,122,0.4)';
    ctx.beginPath();
    ctx.moveTo(x + 56, ry - 8);
    ctx.lineTo(x + w - 56, ry - 8);
    ctx.stroke();
    ctx.restore();
    statRow(x + 56, ry + 18, 'TOTAL TIME', formatTime(totals.time), palette, w - 112);
    statRow(x + 56, ry + 46, 'TOTAL STEPS', String(totals.steps), palette, w - 112);
    statRow(x + 56, ry + 74, 'LANTERNS EARNED', `${totals.rating} of ${LEVELS.length * 3}`, palette, w - 112);
    const pulse = 0.72 + 0.28 * Math.sin(state.animTime * 3.4);
    text(ctx, 'ENTER — DESCEND AGAIN', cx, y + h - 28, {
      font: `700 15px ${SANS}`,
      color: palette.gate,
      align: 'center',
      spacing: 2,
      alpha: pulse,
    });
  }

  function drawPaused(state, palette) {
    ctx.fillStyle = 'rgba(3,7,11,0.62)';
    ctx.fillRect(0, 0, view.width, view.height);
    const cx = view.width / 2;
    const cy = view.height / 2;
    panel(ctx, cx - 220, cy - 96, 440, 192, palette, 0.92);
    text(ctx, 'PAUSED', cx, cy - 48, { font: `700 34px ${SERIF}`, color: palette.accent, align: 'center', spacing: 4 });
    text(ctx, 'The lantern waits with you.', cx, cy - 12, { font: `italic 15px ${SERIF}`, color: palette.ink, align: 'center' });
    text(ctx, 'P / ESC resume · R restart level · M sound', cx, cy + 34, {
      font: `14px ${SANS}`,
      color: palette.muted,
      align: 'center',
    });
  }

  /** Draw one frame. `totals` is only needed on the victory screen. */
  function draw(state, { muted = false, totals = null } = {}) {
    const palette = state.level.definition.palette;
    updateCamera(state);
    drawWorld(state, palette);
    if (state.screen === 'title') {
      drawTitle(state, palette);
      return;
    }
    drawHud(state, palette, muted);
    drawBanner(state, palette);
    if (state.screen === 'paused') drawPaused(state, palette);
    if (state.screen === 'levelClear') drawLevelClear(state, palette);
    if (state.screen === 'victory' && totals) drawVictory(state, palette, totals);
  }

  return { resize, draw, screenToTile, view };
}
