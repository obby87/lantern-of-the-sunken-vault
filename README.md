# Lantern of the Sunken Vault

[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/obby87/lantern-of-the-sunken-vault/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/obby87/lantern-of-the-sunken-vault/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

A fog-of-war maze game for the [make.fun best maze game bounty](https://make.fun/bounty/best-maze-game-20261212-1200).
You carry a lantern into a drowned stone vault. Three sun-shards burn somewhere
in the dark; gather them to unseal the glowing gate, dodge the gloom wisps
that patrol the corridors, and get out — every run is timed and counted, and
your map fills in tile by tile as you explore.

## The game

- **Three vaults** — the Drowned Shallows, the Violet Deep, the Ember Heart —
  each a seeded procedural maze that grows larger, darker and more haunted:
  tighter lantern, more wisps, fewer loops to escape through.
- **A map that fills as you go.** The lantern charts the corridors you walk
  (fog of war by corridor distance, never through stone); the minimap shows
  explored stone, charted shards, the gate, nearby wisps, and how much of
  the vault you have charted.
- **A way out worth finding.** The exit gate stands chained with three shard
  sockets that light as you collect. Unsealed, it floods green, throws a
  beacon arrow at the screen edge, and waits.
- **Timed and counted.** The HUD always shows elapsed time (tenths), steps
  taken, shards held and charted share. Beat par time and par steps to earn
  up to three lanterns per vault.
- **Wrong turns cost.** Gloom wisps patrol real routes through the maze;
  one touch sends you back to your last shard and adds 5 seconds.
- **Keyboard and mouse.** WASD/arrows walk; clicking a corridor pathfinds
  there and walks the route. P/Esc pauses, R restarts, M mutes.
- **All original, all synthesised.** Canvas-drawn stone, moss, puddles and
  torchlight; WebAudio footsteps, shard chimes, the gate's hum and a small
  victory fanfare. No images, no audio files, no network requests.

## Layout

- `game/index.html` — the page; opens in desktop Chrome and plays offline.
- `game/src/maze.js` — seeded maze carving with braided loops, BFS distances,
  pathfinding, and placement of gate, shards and wisp patrols.
- `game/src/game.js` — simulation: movement and collision, fog of war,
  wisps, shards, the timed/counted run, ratings.
- `game/src/render.js` — canvas rendering: beveled stone, lantern light,
  minimap, HUD, title/pause/clear/victory screens.
- `game/src/levels.js` — the three vaults and their palettes.
- `game/src/input.js`, `game/src/audio.js`, `game/src/rng.js` — controls,
  synthesised sound, seeded randomness.
- `game/src/main.js` — boot and loop, plus `?shot=` screenshot staging and
  `?selftest=1` headless checks.
- `main.ts` — the entry program: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` via `vendor/makefun-game.ts`.
- `screenshots/` — four real renders of the game (cover first).

## Run it

```sh
node serve.ts            # then open http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # the hand-in, locally
```

Node 22.18 or later; no dependencies and nothing to install. MIT licensed.
