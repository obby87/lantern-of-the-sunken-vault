// The three vaults of Lantern of the Sunken Vault.
//
// Each level is a seeded maze that grows larger, darker and more haunted:
// more stone between you and the gate, more gloom wisps on patrol, and a
// tighter lantern. The palette shifts per level so progress is visible at a
// glance — teal shallows, violet deep, then the ember-lit heart.

export const LEVELS = [
  {
    id: 'shallows',
    name: 'I · The Drowned Shallows',
    blurb: 'Floodwater took the upper vault. Three sun-shards still burn below.',
    cols: 27,
    rows: 19,
    braid: 0.42,
    shards: 3,
    shardMinDistance: 12,
    shardSpread: 10,
    wisps: 1,
    wispMinDistance: 14,
    wispPatrolLength: 16,
    wispSpeed: 1.55,
    lanternRadius: 4.6,
    parTime: 78,
    parStepFactor: 1.9,
    palette: {
      deep: '#0a1620',
      floorA: '#1d3038',
      floorB: '#16262e',
      floorLine: '#0c1a20',
      wallTop: '#3d5a63',
      wallFace: '#243c44',
      wallEdge: '#5d828c',
      moss: '#3f7d5a',
      water: '#1d4e5e',
      accent: '#ffd97a',
      shard: '#ffcf5c',
      gate: '#7fe7d2',
      wisp: '#9fd8ff',
      ink: '#eaf6f2',
      muted: '#9db8b4',
    },
  },
  {
    id: 'deep',
    name: 'II · The Violet Deep',
    blurb: 'The stairs keep going. The wisps here remember intruders.',
    cols: 33,
    rows: 23,
    braid: 0.34,
    shards: 3,
    shardMinDistance: 16,
    shardSpread: 13,
    wisps: 2,
    wispMinDistance: 16,
    wispPatrolLength: 20,
    wispSpeed: 1.8,
    lanternRadius: 4.1,
    parTime: 108,
    parStepFactor: 1.9,
    palette: {
      deep: '#120e24',
      floorA: '#282040',
      floorB: '#1e1834',
      floorLine: '#130f26',
      wallTop: '#4c3f78',
      wallFace: '#2e2450',
      wallEdge: '#7768ad',
      moss: '#4a5d8f',
      water: '#2c2a63',
      accent: '#ffd97a',
      shard: '#ffcf5c',
      gate: '#8ef0c8',
      wisp: '#c4a8ff',
      ink: '#f0ecff',
      muted: '#b3a9d6',
    },
  },
  {
    id: 'heart',
    name: 'III · The Ember Heart',
    blurb: 'At the bottom, the vault is warm and the dark is hungry.',
    cols: 39,
    rows: 27,
    braid: 0.28,
    shards: 3,
    shardMinDistance: 20,
    shardSpread: 16,
    wisps: 3,
    wispMinDistance: 18,
    wispPatrolLength: 24,
    wispSpeed: 2.05,
    lanternRadius: 3.7,
    parTime: 148,
    parStepFactor: 1.9,
    palette: {
      deep: '#1c0f0c',
      floorA: '#38221a',
      floorB: '#2b1a13',
      floorLine: '#1d100b',
      wallTop: '#6e4433',
      wallFace: '#452a1e',
      wallEdge: '#9c6a4c',
      moss: '#7d5a33',
      water: '#5e2f1d',
      accent: '#ffd97a',
      shard: '#ffcf5c',
      gate: '#8ef0c8',
      wisp: '#ffb08a',
      ink: '#fff3e6',
      muted: '#d6b49d',
    },
  },
];

/** Seconds as m:ss.t — the HUD timer format, tenths and all. */
export function formatTime(seconds) {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  const whole = Math.floor(rest);
  const tenth = Math.floor((rest - whole) * 10);
  return `${minutes}:${String(whole).padStart(2, '0')}.${tenth}`;
}

/**
 * A 1–3 lantern rating for a finished level: one for escaping at all, one
 * for beating par time, one for an economical route under par steps.
 */
export function rateRun(level, seconds, steps) {
  let rating = 1;
  if (seconds <= level.parTime) rating++;
  if (steps <= level.parSteps) rating++;
  return rating;
}
