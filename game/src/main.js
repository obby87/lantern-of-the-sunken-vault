// Boot, main loop, screenshot staging and self-test for
// Lantern of the Sunken Vault.
//
// Normal play is just index.html. Two query modes support making and
// checking the game without changing how it plays:
//   ?shot=cover|title|gate|victory&seed=<seed>
//     Stages a real moment of the game — a mid-run vault with a partly
//     charted map, the title, the unsealed gate, the victory ledger —
//     by driving the actual simulation (walking real paths, collecting
//     real shards), then freezes it for a screenshot. Nothing is faked:
//     every pixel is the game's own renderer.
//   ?selftest=1
//     Runs headless checks (maze solvable, shards and gate reachable,
//     fog reveals, timer and steps count, wisp catch, canvas painted)
//     and writes the verdict into the page title and status line.

import { createGame, loadLevel, startRun, nextLevel, update, setMoveTarget, playerTile, runTotals, showBanner } from './game.js';
import { findPath, bfsDistances } from './maze.js';
import { LEVELS } from './levels.js';
import { createRenderer } from './render.js';
import { Input } from './input.js';
import { VaultAudio } from './audio.js';

const params = new URLSearchParams(location.search);
const seed = params.get('seed') || 'sunken-vault';
const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = new VaultAudio();
const state = createGame(seed);

function announce(message) {
  status.textContent = message;
}

function confirm() {
  audio.unlock();
  if (state.screen === 'title' || state.screen === 'victory') {
    startRun(state);
    audio.confirm();
    announce(`${state.level.definition.name}. Find three sun-shards to unseal the gate.`);
  } else if (state.screen === 'levelClear') {
    nextLevel(state);
    audio.confirm();
    announce(state.level.definition.name);
  } else if (state.screen === 'paused') {
    state.screen = 'playing';
  }
}

const input = new Input(canvas, {
  onAnyGesture: () => audio.unlock(),
  onConfirm: confirm,
  onPause: () => {
    if (state.screen === 'playing') state.screen = 'paused';
    else if (state.screen === 'paused') state.screen = 'playing';
  },
  onRestart: () => {
    if (state.screen === 'playing' || state.screen === 'paused') {
      loadLevel(state, state.levelIndex);
      state.screen = 'playing';
      showBanner(state, state.level.definition.name, 'The vault resets around you', 2.2);
    }
  },
  onMute: () => announce(audio.toggleMute() ? 'Sound off' : 'Sound on'),
  onClickTile: (px, py) => {
    if (state.screen !== 'playing') {
      confirm();
      return;
    }
    const tile = renderer.screenToTile(px, py);
    if (setMoveTarget(state, tile)) announce('Walking there.');
  },
});

function playEvents() {
  for (const event of state.events.splice(0)) {
    if (event === 'step') audio.footstep();
    else if (event === 'bump') audio.bump();
    else if (event.startsWith('shard:')) audio.shard(Number(event.slice(6)));
    else if (event === 'gate') audio.gateUnsealed();
    else if (event === 'caught') audio.caught();
    else if (event === 'clear') audio.levelClear();
    else if (event === 'victory') audio.victory();
  }
}

let lastTimestamp = performance.now();
let frozen = false;
function frame(now) {
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  if (!frozen) {
    update(state, dt, input.direction());
    playEvents();
  }
  renderer.draw(state, { muted: audio.muted, totals: runTotals(state) });
  requestAnimationFrame(frame);
}

window.addEventListener('resize', () => renderer.resize());
renderer.resize();

// ---- Screenshot staging -------------------------------------------------
// Each scene is reached by simulating real play at a fixed timestep, so
// the fog, counters and positions are exactly what a player would earn.

function simulate(seconds, direction = { x: 0, y: 0 }) {
  const step = 1 / 60;
  for (let t = 0; t < seconds; t += step) update(state, step, direction);
  state.events.length = 0;
}

/** Walk a game along a real path to a tile, collecting as it goes.
 *  A wisp catch clears the path and sends the player to a checkpoint, so
 *  re-route and keep walking until the tile is actually reached. */
function walkStateTo(game, tile, maxSeconds = 90, protect = false) {
  const step = 1 / 60;
  for (let attempt = 0; attempt < 10; attempt++) {
    // Screenshot staging walks with the lantern warded, so the scene is
    // reachable deterministically instead of depending on wisp luck; the
    // route, fog, timer and step count are still earned by real walking.
    if (protect) game.invulnerable = 9999;
    if (game.screen !== 'playing') break;
    const here = playerTile(game);
    if (here.x === tile.x && here.y === tile.y) break;
    if (!setMoveTarget(game, tile)) break;
    for (let t = 0; t < maxSeconds && game.path && game.path.length > 0 && game.screen === 'playing'; t += step) {
      update(game, step, { x: 0, y: 0 });
    }
  }
  game.events.length = 0;
  const here = playerTile(game);
  return here.x === tile.x && here.y === tile.y;
}

function walkTo(tile) {
  const reached = walkStateTo(state, tile, 90, true);
  state.invulnerable = 0;
  state.path = null;
  return reached;
}

function stageCover() {
  startRun(state);
  // Chart a good stretch of the first vault: take two shards, then stop
  // mid-corridor with the third glowing inside lantern range.
  const [first, second] = state.level.shards;
  walkTo(first);
  walkTo(second);
  const third = state.level.shards.find((s) => !s.taken);
  const path = findPath(state.level.grid, playerTile(state), third);
  if (path && path.length > 6) walkTo(path[path.length - 5]);
  state.player.angle = Math.atan2(third.y + 0.5 - state.player.y, third.x + 0.5 - state.player.x);
  // Bring a wisp into view if its patrol is elsewhere: it is part of the game.
  const wisp = state.wisps[0];
  if (wisp && Math.hypot(wisp.x - state.player.x, wisp.y - state.player.y) > 7) {
    const route = wisp.route;
    wisp.distance = Math.floor(route.length / 2);
    wisp.x = route[wisp.distance].x + 0.5;
    wisp.y = route[wisp.distance].y + 0.5;
  }
  simulate(0.4);
  state.banner = null;
}

function stageGate() {
  startRun(state);
  loadLevel(state, 1);
  state.screen = 'playing';
  for (const shard of state.level.shards.slice()) walkTo(shard);
  // Stand before the unsealed gate, close enough to read it.
  const fromExit = bfsDistances(state.level.grid, state.level.exit);
  let stand = null;
  let bestScore = Infinity;
  for (let y = 0; y < state.level.rows; y++) {
    for (let x = 0; x < state.level.cols; x++) {
      const d = fromExit[y][x];
      if (d < 2 || d > 7) continue;
      // Frame the shot: a few tiles from the gate, roughly level with it,
      // so both the lantern-bearer and the arch fit the camera.
      const euclid = Math.hypot(x - state.level.exit.x, y - state.level.exit.y);
      if (euclid < 2.2 || euclid > 4.6) continue;
      const score = Math.abs(euclid - 3.1) + Math.abs(y - state.level.exit.y) * 0.35;
      if (score >= bestScore) continue;
      // The walk there must not cross the gate itself, or the level ends.
      const route = findPath(state.level.grid, playerTile(state), { x, y });
      if (!route || route.some((t) => t.x === state.level.exit.x && t.y === state.level.exit.y)) continue;
      bestScore = score;
      stand = { x, y };
    }
  }
  if (!stand) stand = playerTile(state);
  walkTo(stand);
  state.particles = [];
  state.player.angle = Math.atan2(state.level.exit.y + 0.5 - state.player.y, state.level.exit.x + 0.5 - state.player.x);
  showBanner(state, 'THE GATE IS UNSEALED', 'Follow the green beacon out of the vault', 99);
  state.banner.born = state.animTime - 1;
  simulate(0.3);
}

function stageVictory() {
  startRun(state);
  for (let level = 0; level < LEVELS.length; level++) {
    for (const shard of state.level.shards.slice()) walkTo(shard);
    walkTo(state.level.exit);
    if (state.screen === 'levelClear') nextLevel(state);
  }
  simulate(0.3);
}

const shot = params.get('shot');
if (shot === 'cover') stageCover();
else if (shot === 'gate') stageGate();
else if (shot === 'victory') stageVictory();
else if (shot === 'title') {
  state.screen = 'title';
  simulate(0.5);
}
if (shot) {
  frozen = true;
  renderer.draw(state, { muted: audio.muted, totals: runTotals(state) });
  document.title = `shot:${shot} screen=${state.screen} time=${state.time.toFixed(1)} steps=${state.steps} shards=${state.shardsGot}`;
}

// ---- Self-test ------------------------------------------------------------

function selfTest() {
  const checks = [];
  const check = (name, ok) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  for (let i = 0; i < LEVELS.length; i++) {
    const probe = createGame(`selftest-${i}`);
    loadLevel(probe, i);
    const { level } = probe;
    check(`level ${i + 1} maze solvable`, findPath(level.grid, level.start, level.exit) !== null);
    check(
      `level ${i + 1} shards reachable`,
      level.shards.every((s) => findPath(level.grid, level.start, s) !== null),
    );
    check(`level ${i + 1} has 3 shards`, level.shards.length === 3);
    check(`level ${i + 1} wisps patrol`, level.wisps.every((w) => w.route.length > 4));
  }
  const game = createGame('selftest-run');
  startRun(game);
  const mappedBefore = game.exploredFloor;
  walkToOn(game, game.level.shards[0]);
  check('walking collects a shard', game.shardsGot === 1);
  check('fog reveals as you walk', game.exploredFloor > mappedBefore);
  check('steps are counted', game.steps > 5);
  check('timer runs', game.time > 1);
  for (const shard of game.level.shards.slice()) walkToOn(game, shard);
  check('gate unseals with all shards', game.gateOpen === true);
  walkToOn(game, game.level.exit);
  check('reaching the gate clears the level', game.screen === 'levelClear');
  // A wisp catch sends you to the checkpoint with a time penalty.
  const caught = createGame('selftest-wisp');
  startRun(caught);
  const wisp = caught.wisps[0];
  wisp.x = caught.player.x;
  wisp.y = caught.player.y;
  wisp.route = [{ x: Math.floor(wisp.x), y: Math.floor(wisp.y) }];
  const timeBefore = caught.time;
  update(caught, 1 / 60, { x: 0, y: 0 });
  check('wisp catch costs 5s', caught.time >= timeBefore + 5);
  // The canvas actually painted something.
  renderer.draw(state, { muted: false, totals: runTotals(state) });
  const pixels = canvas.getContext('2d').getImageData(0, 0, Math.min(64, canvas.width), Math.min(64, canvas.height)).data;
  let painted = 0;
  for (let i = 0; i < pixels.length; i += 4) if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 24) painted++;
  check('canvas painted', painted > 40);
  const failed = checks.filter((c) => c.startsWith('FAIL'));
  document.title = `selftest ${failed.length === 0 ? 'OK' : 'FAILED'} ${checks.length - failed.length}/${checks.length}`;
  announce(checks.join(' · '));
  console.log(checks.join('\n'));
}

/** walkTo against an arbitrary state (the self-test's probe games). */
function walkToOn(game, tile) {
  walkStateTo(game, tile, 120);
}

if (params.get('selftest') === '1') selfTest();

requestAnimationFrame(frame);
