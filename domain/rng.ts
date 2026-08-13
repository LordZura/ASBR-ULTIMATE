// ─────────────────────────────────────────────────────────────────────────────
// Deterministic seeded RNG.
//
// Every shared random outcome in ASBR ULTIMATE is generated ONCE, on the device
// that pressed the button, and then persisted with its seed. Other devices never
// re-roll — they replay. That makes reproducibility a correctness requirement,
// not a nicety, so this module is pure and dependency-free.
//
// xoshiro128** driven by a splitmix-style string hash. Fast, well-distributed,
// and stable across engines.
// ─────────────────────────────────────────────────────────────────────────────

export type Rng = {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform integer in [0, maxExclusive). */
  int(maxExclusive: number): number;
  /** Uniform pick. Throws on an empty array — callers must validate pools. */
  pick<T>(items: readonly T[]): T;
  /** A fresh independent stream derived from this one plus a label. */
  fork(label: string): Rng;
};

/** FNV-1a → 4 well-mixed 32-bit words. */
function seedWords(seed: string): [number, number, number, number] {
  let h = 0x811c9dc5;
  const words: number[] = [];
  for (let w = 0; w < 4; w += 1) {
    for (let i = 0; i < seed.length; i += 1) {
      h ^= seed.charCodeAt(i) + w * 0x9e37;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    // splitmix32 finalizer so short seeds still spread across the state
    let z = (h + 0x9e3779b9) >>> 0;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad) >>> 0;
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97) >>> 0;
    z = (z ^ (z >>> 15)) >>> 0;
    words.push(z);
    h = z;
  }
  return [
    words[0] || 0x9e3779b9,
    words[1] || 0x243f6a88,
    words[2] || 0xb7e15162,
    words[3] || 0x85ebca6b,
  ];
}

export function createRng(seed: string): Rng {
  let [s0, s1, s2, s3] = seedWords(seed);

  const rotl = (x: number, k: number) => ((x << k) | (x >>> (32 - k))) >>> 0;

  const nextUint = (): number => {
    const result = (Math.imul(rotl(Math.imul(s1, 5) >>> 0, 7), 9) >>> 0) >>> 0;
    const t = (s1 << 9) >>> 0;
    s2 = (s2 ^ s0) >>> 0;
    s3 = (s3 ^ s1) >>> 0;
    s1 = (s1 ^ s2) >>> 0;
    s0 = (s0 ^ s3) >>> 0;
    s2 = (s2 ^ t) >>> 0;
    s3 = rotl(s3, 11);
    return result;
  };

  // Discard a few outputs so closely-related seeds diverge immediately.
  for (let i = 0; i < 8; i += 1) nextUint();

  const rng: Rng = {
    next: () => nextUint() / 4294967296,
    int: (maxExclusive: number) => {
      if (!Number.isFinite(maxExclusive) || maxExclusive <= 0) return 0;
      return Math.floor((nextUint() / 4294967296) * maxExclusive) % maxExclusive;
    },
    pick: <T,>(items: readonly T[]): T => {
      if (items.length === 0) {
        throw new Error('rng.pick called with an empty pool');
      }
      return items[rng.int(items.length)] as T;
    },
    fork: (label: string) => createRng(`${seed}::${label}::${nextUint()}`),
  };

  return rng;
}

/**
 * Fisher–Yates. Unbiased, non-mutating, and driven entirely by `rng` so the same
 * seed always yields the same order on every device.
 */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = rng.int(i + 1);
    const a = out[i] as T;
    const b = out[j] as T;
    out[i] = b;
    out[j] = a;
  }
  return out;
}

/** Weighted pick over parallel arrays. Returns -1 only if every weight is <= 0. */
export function weightedIndex(weights: readonly number[], rng: Rng): number {
  let total = 0;
  for (const w of weights) if (w > 0) total += w;
  if (total <= 0) return -1;
  let r = rng.next() * total;
  for (let i = 0; i < weights.length; i += 1) {
    const w = weights[i] ?? 0;
    if (w <= 0) continue;
    r -= w;
    if (r <= 0) return i;
  }
  // Floating point straggler — hand back the last positive-weight entry.
  for (let i = weights.length - 1; i >= 0; i -= 1) {
    if ((weights[i] ?? 0) > 0) return i;
  }
  return -1;
}

/**
 * A fresh unpredictable seed for a NEW shared random action. Only ever called on
 * the device that initiates the action; everyone else consumes the stored value.
 */
export function newSeed(): string {
  const bytes = new Uint8Array(12);
  const g = globalThis as { crypto?: Crypto };
  if (g.crypto?.getRandomValues) {
    g.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}
