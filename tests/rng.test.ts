import { describe, expect, it } from 'vitest';
import { createRng, shuffle, weightedIndex } from '@/domain/rng';

describe('seeded RNG', () => {
  it('is reproducible for the same seed', () => {
    const a = createRng('abc');
    const b = createRng('abc');
    const seqA = Array.from({ length: 50 }, () => a.next());
    const seqB = Array.from({ length: 50 }, () => b.next());
    expect(seqA).toEqual(seqB);
  });

  it('diverges for different seeds', () => {
    const a = Array.from({ length: 30 }, () => 0).map(() => createRng('seed-1').next());
    const b = createRng('seed-2');
    const other = Array.from({ length: 30 }, () => b.next());
    expect(a[0]).not.toEqual(other[0]);
  });

  it('produces values inside [0, 1)', () => {
    const rng = createRng('range');
    for (let i = 0; i < 5000; i += 1) {
      const v = rng.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('int() stays inside the requested bound', () => {
    const rng = createRng('ints');
    for (let i = 0; i < 5000; i += 1) {
      const v = rng.int(7);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(7);
    }
  });

  it('forks into independent streams', () => {
    const base = createRng('fork');
    const left = base.fork('a');
    const right = base.fork('b');
    expect(left.next()).not.toEqual(right.next());
  });

  it('pick throws rather than returning undefined on an empty pool', () => {
    expect(() => createRng('x').pick([])).toThrow();
  });
});

describe('Fisher–Yates shuffle', () => {
  it('is a permutation and does not mutate the input', () => {
    const input = [1, 2, 3, 4, 5, 6, 7, 8];
    const frozen = input.slice();
    const out = shuffle(input, createRng('perm'));
    expect(input).toEqual(frozen);
    expect(out.slice().sort((a, b) => a - b)).toEqual(frozen);
  });

  it('is reproducible for a given seed', () => {
    const items = ['a', 'b', 'c', 'd', 'e'];
    expect(shuffle(items, createRng('s'))).toEqual(shuffle(items, createRng('s')));
  });

  it('is approximately uniform across positions', () => {
    // Every element should land in every position roughly 1/n of the time.
    // A biased shuffle (the classic "swap with any index" bug) fails this.
    const n = 5;
    const trials = 30_000;
    const counts = Array.from({ length: n }, () => Array.from({ length: n }, () => 0));
    for (let t = 0; t < trials; t += 1) {
      const out = shuffle([0, 1, 2, 3, 4], createRng(`u${t}`));
      out.forEach((value, position) => {
        (counts[value] as number[])[position] = ((counts[value] as number[])[position] ?? 0) + 1;
      });
    }
    const expected = trials / n;
    for (const row of counts) {
      for (const c of row) {
        // ±6% band — generous enough to never flake, tight enough to catch bias.
        expect(Math.abs(c - expected) / expected).toBeLessThan(0.06);
      }
    }
  });
});

describe('weightedIndex', () => {
  it('never returns a zero-weight index', () => {
    const rng = createRng('w');
    const weights = [0, 5, 0, 3, 0];
    for (let i = 0; i < 2000; i += 1) {
      const idx = weightedIndex(weights, rng);
      expect([1, 3]).toContain(idx);
    }
  });

  it('returns -1 when every weight is zero', () => {
    expect(weightedIndex([0, 0, 0], createRng('z'))).toBe(-1);
  });

  it('respects the weight ratio', () => {
    const rng = createRng('ratio');
    const weights = [1, 9];
    let ones = 0;
    const trials = 40_000;
    for (let i = 0; i < trials; i += 1) if (weightedIndex(weights, rng) === 1) ones += 1;
    expect(ones / trials).toBeGreaterThan(0.87);
    expect(ones / trials).toBeLessThan(0.93);
  });
});
