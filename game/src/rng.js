// Seeded randomness for Lantern of the Sunken Vault.
//
// Every maze, shard, wisp patrol and decorative stone in the game comes from
// one of these generators, never from Math.random, so a seed always builds
// the same vault. That keeps runs fair (every player can replay a seed),
// makes the screenshot staging reproducible, and lets the self-test assert
// exact properties of a generated level.

/** Hash a string or number seed into a 32-bit unsigned integer. */
export function hashSeed(seed) {
  const text = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Final avalanche so nearby seeds ("vault-1", "vault-2") diverge hard.
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * A mulberry32 generator: tiny, fast, and good enough for level layout.
 * Returns a function producing floats in [0, 1) with helpers attached.
 */
export function makeRng(seed) {
  let state = hashSeed(seed) || 0x9e3779b9;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  /** Integer in [min, max], inclusive on both ends. */
  next.int = (min, max) => min + Math.floor(next() * (max - min + 1));
  /** Float in [min, max). */
  next.range = (min, max) => min + next() * (max - min);
  /** True with probability p. */
  next.chance = (p) => next() < p;
  /** One element of a non-empty array. */
  next.pick = (items) => items[Math.floor(next() * items.length)];
  /** A shuffled copy; the input array is left alone. */
  next.shuffle = (items) => {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  /** A child generator seeded from this one plus a label. */
  next.fork = (label) => makeRng(`${hashSeed(seed)}:${label}:${Math.floor(next() * 1e9)}`);
  return next;
}

/**
 * Deterministic per-tile decoration value in [0, 1): the same tile of the
 * same level always gets the same cracks, moss and stone tint, without
 * storing a decoration grid.
 */
export function tileNoise(seed, x, y, salt = 0) {
  let h = hashSeed(seed) ^ Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(salt + 1, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
