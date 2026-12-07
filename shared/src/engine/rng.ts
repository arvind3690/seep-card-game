/**
 * Seeded, serialisable RNG. The engine never uses Math.random: the generator state is a single uint32
 * stored in MatchState, so a match is fully reproducible from its seed.
 *
 * - `hashSeed`: string → uint32 (xmur3-style mixing).
 * - `nextUint32`: mulberry32 step.
 */

export function hashSeed(seed: string): number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  h ^= h >>> 16;
  return h >>> 0;
}

export interface RngStep<T> {
  value: T;
  state: number;
}

/** One mulberry32 step: returns a uint32 and the next state. */
export function nextUint32(state: number): RngStep<number> {
  const next = (state + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: (t ^ (t >>> 14)) >>> 0, state: next };
}

/** Uniform integer in [0, maxExclusive). */
export function nextInt(state: number, maxExclusive: number): RngStep<number> {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new Error(`nextInt: maxExclusive must be a positive integer, got ${maxExclusive}`);
  }
  const step = nextUint32(state);
  return { value: Math.floor((step.value / 4294967296) * maxExclusive), state: step.state };
}

/** Fisher–Yates shuffle (returns a new array). */
export function shuffle<T>(items: readonly T[], state: number): RngStep<T[]> {
  const out = [...items];
  let s = state;
  for (let i = out.length - 1; i > 0; i--) {
    const step = nextInt(s, i + 1);
    s = step.state;
    const j = step.value;
    const tmp = out[i] as T;
    out[i] = out[j] as T;
    out[j] = tmp;
  }
  return { value: out, state: s };
}

/** Small mutable convenience wrapper (for bots, tests and the CLI — the engine itself uses the pure functions). */
export class SeededRng {
  private state: number;

  constructor(seed: string | number) {
    this.state = typeof seed === 'number' ? seed >>> 0 : hashSeed(seed);
  }

  int(maxExclusive: number): number {
    const step = nextInt(this.state, maxExclusive);
    this.state = step.state;
    return step.value;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('SeededRng.pick: empty array');
    return items[this.int(items.length)] as T;
  }
}
