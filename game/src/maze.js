// Maze generation and pathfinding for Lantern of the Sunken Vault.
//
// A level is a tile grid: 1 is solid stone, 0 is open floor. Generation is a
// recursive-backtracker carve over the odd-coordinate cells, then a "braid"
// pass that knocks out a few extra walls so the vault has loops — a wrong
// turn can be recovered from, and a wisp cannot seal the only corridor.
// Placement (start, exit, sun-shards, wisp patrols) is driven by BFS
// distances so everything worth finding is genuinely far apart and every
// objective is reachable by construction.

import { makeRng } from './rng.js';

export const WALL = 1;
export const FLOOR = 0;

const DIRS = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

/** True when (x, y) is inside the grid and open floor. */
export function isFloor(grid, x, y) {
  return y >= 0 && y < grid.length && x >= 0 && x < grid[0].length && grid[y][x] === FLOOR;
}

/**
 * Carve a maze of cols x rows tiles (both forced odd). `braid` is the share
 * of dead ends that get an extra opening, turning the perfect maze into one
 * with loops. Returns the grid.
 */
export function carveMaze(cols, rows, rng, braid = 0.35) {
  cols = cols % 2 === 0 ? cols + 1 : cols;
  rows = rows % 2 === 0 ? rows + 1 : rows;
  const grid = Array.from({ length: rows }, () => new Array(cols).fill(WALL));
  const stack = [{ x: 1, y: 1 }];
  grid[1][1] = FLOOR;
  while (stack.length > 0) {
    const cell = stack[stack.length - 1];
    const options = DIRS
      .map((d) => ({ x: cell.x + d.x * 2, y: cell.y + d.y * 2, wx: cell.x + d.x, wy: cell.y + d.y }))
      .filter((n) => n.x > 0 && n.y > 0 && n.x < cols - 1 && n.y < rows - 1 && grid[n.y][n.x] === WALL);
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const next = rng.pick(options);
    grid[next.wy][next.wx] = FLOOR;
    grid[next.y][next.x] = FLOOR;
    stack.push({ x: next.x, y: next.y });
  }
  braidDeadEnds(grid, rng, braid);
  return grid;
}

/** Knock a second opening into a share of the dead ends, making loops. */
function braidDeadEnds(grid, rng, share) {
  const rows = grid.length;
  const cols = grid[0].length;
  for (let y = 1; y < rows - 1; y += 2) {
    for (let x = 1; x < cols - 1; x += 2) {
      const open = DIRS.filter((d) => isFloor(grid, x + d.x, y + d.y));
      if (open.length !== 1 || !rng.chance(share)) continue;
      const closed = DIRS.filter((d) => {
        const nx = x + d.x * 2;
        const ny = y + d.y * 2;
        return nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && grid[y + d.y][x + d.x] === WALL;
      });
      if (closed.length === 0) continue;
      const d = rng.pick(closed);
      grid[y + d.y][x + d.x] = FLOOR;
    }
  }
}

/**
 * Breadth-first distances over floor tiles from `from`.
 * Returns a rows x cols array; unreachable tiles are -1.
 */
export function bfsDistances(grid, from) {
  const rows = grid.length;
  const cols = grid[0].length;
  const dist = Array.from({ length: rows }, () => new Array(cols).fill(-1));
  if (!isFloor(grid, from.x, from.y)) return dist;
  const queue = [from];
  dist[from.y][from.x] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    for (const d of DIRS) {
      const nx = cell.x + d.x;
      const ny = cell.y + d.y;
      if (isFloor(grid, nx, ny) && dist[ny][nx] === -1) {
        dist[ny][nx] = dist[cell.y][cell.x] + 1;
        queue.push({ x: nx, y: ny });
      }
    }
  }
  return dist;
}

/**
 * Shortest floor path from `from` to `to` as a list of tiles (both ends
 * included), or null when unreachable. Powers click-to-move and the wisps.
 */
export function findPath(grid, from, to) {
  if (!isFloor(grid, from.x, from.y) || !isFloor(grid, to.x, to.y)) return null;
  const rows = grid.length;
  const cols = grid[0].length;
  const prev = new Map();
  const seen = Array.from({ length: rows }, () => new Array(cols).fill(false));
  const queue = [from];
  seen[from.y][from.x] = true;
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head];
    if (cell.x === to.x && cell.y === to.y) break;
    for (const d of DIRS) {
      const nx = cell.x + d.x;
      const ny = cell.y + d.y;
      if (isFloor(grid, nx, ny) && !seen[ny][nx]) {
        seen[ny][nx] = true;
        prev.set(`${nx},${ny}`, cell);
        queue.push({ x: nx, y: ny });
      }
    }
  }
  if (!seen[to.y][to.x]) return null;
  const path = [to];
  let cell = to;
  while (!(cell.x === from.x && cell.y === from.y)) {
    cell = prev.get(`${cell.x},${cell.y}`);
    path.push(cell);
  }
  return path.reverse();
}

/** Every floor tile, in row order. */
export function floorTiles(grid) {
  const tiles = [];
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[0].length; x++) {
      if (grid[y][x] === FLOOR) tiles.push({ x, y });
    }
  }
  return tiles;
}

/**
 * Build one complete level: maze plus placed start, exit gate, sun-shards
 * and wisp patrol routes. Placement rules, all by BFS distance:
 *  - the exit is one of the farthest floor tiles from the start;
 *  - each shard sits far from the start, the exit and the other shards,
 *    preferring dead ends and far corners so finding one feels earned;
 *  - each wisp patrols between two distant floor tiles.
 */
export function buildLevel(definition, seed) {
  const rng = makeRng(`${seed}:${definition.id}`);
  const grid = carveMaze(definition.cols, definition.rows, rng, definition.braid);
  const rows = grid.length;
  const cols = grid[0].length;
  const start = { x: 1, y: 1 };
  const fromStart = bfsDistances(grid, start);
  const floors = floorTiles(grid).filter((t) => fromStart[t.y][t.x] > 0);

  const farthest = floors.slice().sort((a, b) => fromStart[b.y][b.x] - fromStart[a.y][a.x]);
  const exitPool = farthest.slice(0, Math.max(4, Math.floor(farthest.length * 0.04)));
  const exit = rng.pick(exitPool);
  const fromExit = bfsDistances(grid, exit);

  const shards = [];
  const shardFields = [];
  const candidates = rng.shuffle(
    floors.filter((t) => !(t.x === exit.x && t.y === exit.y) && fromStart[t.y][t.x] >= definition.shardMinDistance),
  );
  const deadEndBonus = (t) => (DIRS.filter((d) => isFloor(grid, t.x + d.x, t.y + d.y)).length === 1 ? 14 : 0);
  candidates.sort((a, b) => {
    const score = (t) => fromStart[t.y][t.x] + fromExit[t.y][t.x] * 0.6 + deadEndBonus(t);
    return score(b) - score(a);
  });
  for (const tile of candidates) {
    if (shards.length >= definition.shards) break;
    const farFromOthers = shardFields.every((field) => field[tile.y][tile.x] >= definition.shardSpread);
    if (!farFromOthers) continue;
    shards.push({ x: tile.x, y: tile.y, taken: false });
    shardFields.push(bfsDistances(grid, tile));
  }
  // A cramped definition could starve the spread rule; top up greedily.
  for (const tile of candidates) {
    if (shards.length >= definition.shards) break;
    if (shards.some((s) => s.x === tile.x && s.y === tile.y)) continue;
    shards.push({ x: tile.x, y: tile.y, taken: false });
  }

  const wisps = [];
  for (let i = 0; i < definition.wisps; i++) {
    const homePool = floors.filter(
      (t) => fromStart[t.y][t.x] >= definition.wispMinDistance && !(t.x === exit.x && t.y === exit.y),
    );
    const home = rng.pick(homePool.length > 0 ? homePool : floors);
    const fromHome = bfsDistances(grid, home);
    const farPool = floors
      .filter((t) => fromHome[t.y][t.x] >= definition.wispPatrolLength)
      .sort((a, b) => fromHome[b.y][b.x] - fromHome[a.y][a.x])
      .slice(0, 24);
    const away = farPool.length > 0 ? rng.pick(farPool) : home;
    wisps.push({
      home,
      away,
      route: findPath(grid, home, away) ?? [home],
      speed: definition.wispSpeed * rng.range(0.9, 1.12),
      phase: rng.range(0, 1),
    });
  }

  const solution = findPath(grid, start, exit);
  return {
    definition,
    seed,
    grid,
    cols,
    rows,
    start,
    exit,
    shards,
    wisps,
    parTime: definition.parTime,
    parSteps: solution ? Math.round(solution.length * definition.parStepFactor) : 999,
    solutionLength: solution ? solution.length : -1,
  };
}
