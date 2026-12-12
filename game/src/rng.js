// Deterministic randomness: a seeded generator so ?seed=N always deals the
// same descent, plus a tiny integer hash the renderer uses to speckle stone
// the same way every frame without storing decoration.

/** mulberry32: small, fast, good enough for mazes. Returns floats in [0, 1). */
export function createRng(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [0, bound). */
export function randInt(rng, bound) {
  return Math.floor(rng() * bound);
}

/** Pick one element of a non-empty array. */
export function pick(rng, list) {
  return list[randInt(rng, list.length)];
}

/** Fisher–Yates shuffle in place, driven by the seeded rng. */
export function shuffle(rng, list) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = randInt(rng, i + 1);
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

/** Stable 0..1 hash of a cell coordinate and a salt, for stone speckles. */
export function cellHash(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + salt * 974634211) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
