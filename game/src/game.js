// Game state and simulation for Lantern of the Sunken Vault.
//
// One state object holds the whole run: which screen is showing, the current
// level's maze, the lantern-bearer, the patrolling gloom wisps, the fog of
// war, and the timed, counted run (elapsed seconds, steps taken, shards
// held). update() advances it by a fixed slice of real time; rendering and
// input live in their own modules and only read or poke this state.

import { buildLevel, bfsDistances, findPath, isFloor } from './maze.js';
import { LEVELS, rateRun } from './levels.js';

export const PLAYER_SPEED = 4.7; // tiles per second
export const PLAYER_RADIUS = 0.32;
export const REVEAL_RADIUS = 4; // BFS tiles the lantern maps around you
export const CATCH_PENALTY_SECONDS = 5;

const key = (x, y) => `${x},${y}`;

/** A fresh run on the title screen, level one already built behind it. */
export function createGame(seed = 'sunken-vault') {
  const state = {
    seed,
    screen: 'title', // title | playing | paused | levelClear | victory
    levelIndex: 0,
    level: null,
    player: { x: 1.5, y: 1.5, angle: 0, moving: false, stride: 0 },
    wisps: [],
    explored: new Set(),
    exploredFloor: 0,
    floorTotal: 0,
    time: 0,
    steps: 0,
    shardsGot: 0,
    gateOpen: false,
    checkpoint: { x: 1, y: 1 },
    invulnerable: 0,
    caughtFlash: 0,
    sealedHintAt: -99,
    banner: null,
    particles: [],
    path: null,
    events: [],
    results: [],
    animTime: 0,
    lastTile: { x: 1, y: 1 },
    bumpAt: -99,
  };
  loadLevel(state, 0);
  return state;
}

/** (Re)build a level and reset the per-level run counters. */
export function loadLevel(state, index) {
  state.levelIndex = index;
  state.level = buildLevel(LEVELS[index], state.seed);
  const { level } = state;
  state.player = { x: level.start.x + 0.5, y: level.start.y + 0.5, angle: 0, moving: false, stride: 0 };
  state.lastTile = { ...level.start };
  state.checkpoint = { ...level.start };
  state.wisps = level.wisps.map((wisp) => ({
    ...wisp,
    distance: wisp.phase * Math.max(1, wisp.route.length - 1),
    direction: 1,
    x: wisp.home.x + 0.5,
    y: wisp.home.y + 0.5,
  }));
  state.explored = new Set();
  state.floorTotal = level.grid.flat().filter((cell) => cell === 0).length;
  state.exploredFloor = 0;
  state.time = 0;
  state.steps = 0;
  state.shardsGot = 0;
  state.gateOpen = false;
  state.invulnerable = 0;
  state.caughtFlash = 0;
  state.banner = null;
  state.path = null;
  state.particles = [];
  revealAround(state, level.start);
  placeWisps(state);
}

/** Begin a full run from level one. */
export function startRun(state) {
  state.results = [];
  loadLevel(state, 0);
  state.screen = 'playing';
  showBanner(state, state.level.definition.name, 'Find 3 sun-shards to unseal the gate', 3.2);
}

/** Advance to the next level after a clear, or finish the run. */
export function nextLevel(state) {
  if (state.levelIndex + 1 >= LEVELS.length) {
    state.screen = 'victory';
    return;
  }
  loadLevel(state, state.levelIndex + 1);
  state.screen = 'playing';
  showBanner(state, state.level.definition.name, state.level.definition.blurb, 3.6);
}

/** A transient centre-screen message. */
export function showBanner(state, title, sub = '', seconds = 2.6) {
  state.banner = { title, sub, until: state.animTime + seconds, born: state.animTime };
}

/** The tile the player currently stands on. */
export function playerTile(state) {
  return { x: Math.floor(state.player.x), y: Math.floor(state.player.y) };
}

/**
 * Fog of war: the lantern maps every floor tile within REVEAL_RADIUS steps
 * (through corridors, never through stone), plus the wall faces around
 * them, so the minimap fills in exactly where you have actually been.
 */
export function revealAround(state, tile) {
  const { grid } = state.level;
  const dist = bfsDistances(grid, tile);
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[0].length; x++) {
      if (dist[y][x] >= 0 && dist[y][x] <= REVEAL_RADIUS) markExplored(state, x, y);
    }
  }
}

/** Mark one tile (and its wall neighbours) as mapped. */
export function markExplored(state, x, y) {
  const { grid } = state.level;
  const cells = [
    [x, y],
    [x + 1, y],
    [x - 1, y],
    [x, y + 1],
    [x, y - 1],
  ];
  for (const [cx, cy] of cells) {
    if (cy < 0 || cy >= grid.length || cx < 0 || cx >= grid[0].length) continue;
    const k = key(cx, cy);
    if (!state.explored.has(k)) {
      state.explored.add(k);
      if (grid[cy][cx] === 0) state.exploredFloor++;
    }
  }
}

export function isExplored(state, x, y) {
  return state.explored.has(key(x, y));
}

/** Share of the level's floor mapped so far, 0..1. */
export function mappedShare(state) {
  return state.floorTotal === 0 ? 0 : state.exploredFloor / state.floorTotal;
}

/** Click-to-move: pathfind to a floor tile and walk the route. */
export function setMoveTarget(state, tile) {
  if (state.screen !== 'playing') return false;
  if (!isFloor(state.level.grid, tile.x, tile.y)) return false;
  const path = findPath(state.level.grid, playerTile(state), tile);
  if (!path || path.length < 2) return false;
  state.path = path.slice(1);
  return true;
}

/** Position each wisp along its patrol route. */
function placeWisps(state) {
  for (const wisp of state.wisps) {
    const route = wisp.route;
    const clamped = Math.max(0, Math.min(route.length - 1, wisp.distance));
    const index = Math.min(route.length - 2, Math.floor(clamped));
    const frac = clamped - index;
    const a = route[Math.max(0, index)];
    const b = route[Math.min(route.length - 1, index + 1)];
    wisp.x = a.x + (b.x - a.x) * frac + 0.5;
    wisp.y = a.y + (b.y - a.y) * frac + 0.5;
  }
}

/** Circle-versus-stone collision, resolved one axis at a time. */
function tryMove(state, dx, dy) {
  const { grid } = state.level;
  const p = state.player;
  const collides = (x, y) => {
    const r = PLAYER_RADIUS;
    for (const [cx, cy] of [
      [x - r, y - r],
      [x + r, y - r],
      [x - r, y + r],
      [x + r, y + r],
    ]) {
      if (!isFloor(grid, Math.floor(cx), Math.floor(cy))) return true;
    }
    return false;
  };
  let moved = false;
  if (dx !== 0 && !collides(p.x + dx, p.y)) {
    p.x += dx;
    moved = true;
  }
  if (dy !== 0 && !collides(p.x, p.y + dy)) {
    p.y += dy;
    moved = true;
  }
  return moved;
}

function burst(state, x, y, color, count = 18, speed = 1.6) {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + state.animTime;
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed * (0.4 + ((i * 37) % 10) / 14),
      vy: Math.sin(angle) * speed * (0.4 + ((i * 53) % 10) / 14) - 0.4,
      life: 0.9,
      maxLife: 0.9,
      color,
      size: 0.05 + ((i * 29) % 10) / 220,
    });
  }
}

function onEnterTile(state, tile) {
  state.steps++;
  state.events.push('step');
  revealAround(state, tile);
  const { level } = state;
  for (const shard of level.shards) {
    if (!shard.taken && shard.x === tile.x && shard.y === tile.y) collectShard(state, shard);
  }
}

function collectShard(state, shard) {
  shard.taken = true;
  state.shardsGot++;
  state.checkpoint = { x: shard.x, y: shard.y };
  burst(state, shard.x + 0.5, shard.y + 0.5, state.level.definition.palette.shard, 26, 2);
  const total = state.level.shards.length;
  if (state.shardsGot >= total) {
    state.gateOpen = true;
    state.events.push('gate');
    showBanner(state, 'THE GATE IS UNSEALED', 'Follow the green beacon out of the vault', 3.4);
    burst(state, state.level.exit.x + 0.5, state.level.exit.y + 0.5, state.level.definition.palette.gate, 34, 2.4);
  } else {
    state.events.push(`shard:${state.shardsGot - 1}`);
    showBanner(state, `SUN-SHARD ${state.shardsGot} OF ${total}`, 'The gate loosens its chains…', 2.2);
  }
}

function caughtByWisp(state) {
  state.time += CATCH_PENALTY_SECONDS;
  state.invulnerable = 2.5;
  state.caughtFlash = 0.7;
  state.path = null;
  state.player.x = state.checkpoint.x + 0.5;
  state.player.y = state.checkpoint.y + 0.5;
  state.lastTile = { ...state.checkpoint };
  revealAround(state, state.checkpoint);
  state.events.push('caught');
  showBanner(state, 'THE GLOOM TAKES YOU', `Back to the last shard · +${CATCH_PENALTY_SECONDS}s`, 2.4);
}

function finishLevel(state) {
  const rating = rateRun(state.level, state.time, state.steps);
  state.results.push({
    level: state.level.definition.name,
    time: state.time,
    steps: state.steps,
    mapped: mappedShare(state),
    rating,
  });
  if (state.levelIndex + 1 >= LEVELS.length) {
    state.screen = 'victory';
    state.events.push('victory');
  } else {
    state.screen = 'levelClear';
    state.events.push('clear');
  }
}

/**
 * Advance the simulation. `input` is {x, y} in [-1, 1] from the keyboard;
 * a click-to-move path is followed whenever the keyboard is idle.
 */
export function update(state, dt, input) {
  if (state.screen !== 'paused') state.animTime += dt;
  if (state.banner && state.animTime > state.banner.until) state.banner = null;
  state.caughtFlash = Math.max(0, state.caughtFlash - dt);
  updateParticles(state, dt);
  if (state.screen !== 'playing') {
    driftWisps(state, dt * 0.35); // the vault stays alive behind menus
    return;
  }

  state.time += dt;
  state.invulnerable = Math.max(0, state.invulnerable - dt);

  const p = state.player;
  let vx = input.x;
  let vy = input.y;
  if (vx !== 0 || vy !== 0) {
    state.path = null;
  } else if (state.path && state.path.length > 0) {
    const target = state.path[0];
    const dx = target.x + 0.5 - p.x;
    const dy = target.y + 0.5 - p.y;
    if (Math.hypot(dx, dy) < 0.08) {
      state.path.shift();
    } else {
      vx = dx;
      vy = dy;
    }
  }
  const length = Math.hypot(vx, vy);
  p.moving = length > 0.01;
  if (p.moving) {
    vx /= length;
    vy /= length;
    p.angle = Math.atan2(vy, vx);
    const moved = tryMove(state, vx * PLAYER_SPEED * dt, vy * PLAYER_SPEED * dt);
    if (moved) {
      p.stride += dt * PLAYER_SPEED;
    } else if (state.animTime - state.bumpAt > 0.35) {
      state.bumpAt = state.animTime;
      state.events.push('bump');
      state.path = null;
    }
  }

  const tile = playerTile(state);
  if (tile.x !== state.lastTile.x || tile.y !== state.lastTile.y) {
    state.lastTile = tile;
    onEnterTile(state, tile);
  }

  driftWisps(state, dt);
  if (state.invulnerable <= 0) {
    for (const wisp of state.wisps) {
      if (Math.hypot(wisp.x - p.x, wisp.y - p.y) < 0.55) {
        caughtByWisp(state);
        break;
      }
    }
  }

  const exit = state.level.exit;
  const exitDistance = Math.hypot(exit.x + 0.5 - p.x, exit.y + 0.5 - p.y);
  if (exitDistance < 0.55) {
    if (state.gateOpen) {
      finishLevel(state);
    } else if (state.animTime - state.sealedHintAt > 3) {
      state.sealedHintAt = state.animTime;
      const left = state.level.shards.length - state.shardsGot;
      showBanner(state, 'THE GATE IS SEALED', `${left} sun-shard${left === 1 ? '' : 's'} still burn in the dark`, 2.4);
    }
  }
}

function driftWisps(state, dt) {
  for (const wisp of state.wisps) {
    const span = Math.max(0, wisp.route.length - 1);
    if (span === 0) continue;
    wisp.distance += wisp.direction * wisp.speed * dt;
    if (wisp.distance >= span) {
      wisp.distance = span;
      wisp.direction = -1;
    } else if (wisp.distance <= 0) {
      wisp.distance = 0;
      wisp.direction = 1;
    }
  }
  placeWisps(state);
}

function updateParticles(state, dt) {
  for (const particle of state.particles) {
    particle.life -= dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy -= dt * 0.7;
    particle.vx *= 1 - dt * 1.6;
    particle.vy *= 1 - dt * 1.2;
  }
  state.particles = state.particles.filter((particle) => particle.life > 0);
  // Lantern dust: a sparse drift of motes inside the light.
  if (state.screen === 'playing' && state.particles.length < 34) {
    const p = state.player;
    const angle = state.animTime * 2.399963; // golden-angle scatter, no RNG state
    const radius = 0.7 + ((Math.floor(state.animTime * 7) * 37) % 10) / 6;
    state.particles.push({
      x: p.x + Math.cos(angle) * radius,
      y: p.y + Math.sin(angle) * radius,
      vx: Math.cos(angle + 1.7) * 0.1,
      vy: -0.07,
      life: 2.2,
      maxLife: 2.2,
      color: state.level.definition.palette.accent,
      size: 0.022,
      alpha: 0.32,
    });
  }
}

/** Totals across finished levels, for the victory screen. */
export function runTotals(state) {
  return state.results.reduce(
    (sum, r) => ({
      time: sum.time + r.time,
      steps: sum.steps + r.steps,
      rating: sum.rating + r.rating,
      mapped: sum.mapped + r.mapped,
    }),
    { time: 0, steps: 0, rating: 0, mapped: 0 },
  );
}
