import { describe, expect, it } from 'vitest';
import { computeElo, expectedScore, K_FACTOR, STARTING_RATING } from '@/domain/elo';
import type { Match } from '@/domain/types';

function rankedMatch(
  id: string,
  playedAt: string,
  winner: 'a' | 'b' | null,
  score: [number, number] = [3, 1],
  patch: Partial<Match> = {},
): Match {
  return {
    id,
    sessionId: `s-${id}`,
    mode: 'ranked',
    algorithm: 'balanced',
    scoring: 'total-points',
    playedAt,
    playerAId: 'A',
    playerBId: 'B',
    teamA: [],
    teamB: [],
    scoreA: score[0],
    scoreB: score[1],
    winnerPlayerId: winner === 'a' ? 'A' : winner === 'b' ? 'B' : null,
    battles: [],
    bans: [],
    draftPool: [],
    voided: false,
    ranked: { outcome: 'normal' },
    ...patch,
  };
}

describe('Elo', () => {
  it('starts everyone at 1000', () => {
    const ledger = computeElo([]);
    expect(ledger.ratings.anyone ?? STARTING_RATING).toBe(1000);
  });

  it('uses the classic formula with K = 32', () => {
    expect(K_FACTOR).toBe(32);
    expect(expectedScore(1000, 1000)).toBeCloseTo(0.5, 10);
    expect(expectedScore(1200, 1000)).toBeCloseTo(1 / (1 + 10 ** (-200 / 400)), 10);
  });

  it('moves ±16 on an even first set', () => {
    const ledger = computeElo([rankedMatch('m1', '2026-01-01T00:00:00Z', 'a')]);
    expect(ledger.ratings.A).toBe(1016);
    expect(ledger.ratings.B).toBe(984);
  });

  it('is zero-sum', () => {
    const ledger = computeElo([
      rankedMatch('m1', '2026-01-01T00:00:00Z', 'a'),
      rankedMatch('m2', '2026-01-02T00:00:00Z', 'b'),
      rankedMatch('m3', '2026-01-03T00:00:00Z', 'a'),
    ]);
    expect((ledger.ratings.A ?? 0) + (ledger.ratings.B ?? 0)).toBe(2000);
  });

  it('does NOT scale with the score margin', () => {
    const sweep = computeElo([rankedMatch('m1', '2026-01-01T00:00:00Z', 'a', [3, 0])]);
    const grind = computeElo([rankedMatch('m1', '2026-01-01T00:00:00Z', 'a', [3, 2])]);
    expect(sweep.ratings.A).toBe(grind.ratings.A);
    expect(sweep.ratings.B).toBe(grind.ratings.B);
  });

  it('rewards an upset more than an expected win', () => {
    const history = [
      rankedMatch('m1', '2026-01-01T00:00:00Z', 'a'),
      rankedMatch('m2', '2026-01-02T00:00:00Z', 'a'),
      rankedMatch('m3', '2026-01-03T00:00:00Z', 'a'),
    ];
    const before = computeElo(history);
    const favourite = before.ratings.A ?? 1000;

    const withUpset = computeElo([...history, rankedMatch('m4', '2026-01-04T00:00:00Z', 'b')]);
    const withExpected = computeElo([...history, rankedMatch('m4', '2026-01-04T00:00:00Z', 'a')]);

    const upsetGain = (withUpset.ratings.B ?? 0) - (before.ratings.B ?? 0);
    const expectedGain = (withExpected.ratings.A ?? 0) - favourite;
    expect(upsetGain).toBeGreaterThan(expectedGain);
  });

  it('treats a forfeit as an ordinary ranked loss', () => {
    const normal = computeElo([rankedMatch('m1', '2026-01-01T00:00:00Z', 'a')]);
    const forfeit = computeElo([
      rankedMatch('m1', '2026-01-01T00:00:00Z', 'a', [3, 0], { ranked: { outcome: 'forfeit' } }),
    ]);
    expect(forfeit.ratings.A).toBe(normal.ratings.A);
    expect(forfeit.ratings.B).toBe(normal.ratings.B);
  });

  it('leaves ratings untouched on a no-contest', () => {
    const ledger = computeElo([
      rankedMatch('m1', '2026-01-01T00:00:00Z', 'a', [1, 1], { ranked: { outcome: 'no-contest' } }),
    ]);
    expect(ledger.ratings.A).toBe(1000);
    expect(ledger.ratings.B).toBe(1000);
    expect(ledger.history[0]?.deltaA).toBe(0);
    expect(ledger.sets.A ?? 0).toBe(0);
  });

  it('ignores non-ranked modes entirely', () => {
    const ledger = computeElo([
      rankedMatch('m1', '2026-01-01T00:00:00Z', 'a', [3, 0], { mode: 'btb' }),
      rankedMatch('m2', '2026-01-02T00:00:00Z', 'a', [3, 0], { mode: 'standard' }),
      rankedMatch('m3', '2026-01-03T00:00:00Z', 'a', [3, 0], { mode: 'draft' }),
    ]);
    expect(ledger.history).toHaveLength(0);
    expect(ledger.ratings.A ?? STARTING_RATING).toBe(1000);
  });

  it('ignores voided sets', () => {
    const ledger = computeElo([
      rankedMatch('m1', '2026-01-01T00:00:00Z', 'a', [3, 0], { voided: true }),
    ]);
    expect(ledger.history).toHaveLength(0);
  });

  it('updates once per set, not once per battle', () => {
    const ledger = computeElo([
      rankedMatch('m1', '2026-01-01T00:00:00Z', 'a', [3, 2], {
        battles: Array.from({ length: 5 }, (_, i) => ({
          id: `b${i}`,
          index: i,
          slot: i,
          winnerSide: (i < 3 ? 'a' : 'b') as 'a' | 'b',
          voided: false,
          recordedAt: '2026-01-01T00:00:00Z',
        })),
      }),
    ]);
    expect(ledger.history).toHaveLength(1);
    expect(ledger.ratings.A).toBe(1016);
  });

  it('replays chronologically, so a correction fixes everything after it', () => {
    const original = [
      rankedMatch('m1', '2026-01-01T00:00:00Z', 'a'),
      rankedMatch('m2', '2026-01-02T00:00:00Z', 'a'),
      rankedMatch('m3', '2026-01-03T00:00:00Z', 'a'),
    ];
    const before = computeElo(original);

    // Correct the OLDEST set: it was actually a B win.
    const corrected = [
      rankedMatch('m1', '2026-01-01T00:00:00Z', 'b'),
      rankedMatch('m2', '2026-01-02T00:00:00Z', 'a'),
      rankedMatch('m3', '2026-01-03T00:00:00Z', 'a'),
    ];
    const after = computeElo(corrected);

    expect(after.ratings.A).not.toBe(before.ratings.A);
    // Every later set is recomputed against the corrected starting ratings, so
    // the deltas themselves change — not just the final total.
    expect(after.history[1]?.beforeA).not.toBe(before.history[1]?.beforeA);
    expect(after.history[2]?.deltaA).not.toBe(before.history[2]?.deltaA);
    expect((after.ratings.A ?? 0) + (after.ratings.B ?? 0)).toBe(2000);
  });

  it('voiding an old set recalculates the whole ladder', () => {
    const withAll = computeElo([
      rankedMatch('m1', '2026-01-01T00:00:00Z', 'a'),
      rankedMatch('m2', '2026-01-02T00:00:00Z', 'b'),
    ]);
    const withVoid = computeElo([
      rankedMatch('m1', '2026-01-01T00:00:00Z', 'a', [3, 0], { voided: true }),
      rankedMatch('m2', '2026-01-02T00:00:00Z', 'b'),
    ]);
    expect(withVoid.ratings.A).not.toBe(withAll.ratings.A);
    expect(withVoid.history).toHaveLength(1);
    expect(withVoid.history[0]?.beforeA).toBe(1000);
  });

  it('is order-independent given the same played-at times', () => {
    const matches = [
      rankedMatch('m1', '2026-01-01T00:00:00Z', 'a'),
      rankedMatch('m2', '2026-01-02T00:00:00Z', 'b'),
      rankedMatch('m3', '2026-01-03T00:00:00Z', 'a'),
    ];
    const forward = computeElo(matches);
    const backward = computeElo(matches.slice().reverse());
    expect(backward.ratings).toEqual(forward.ratings);
  });

  it('counts rated sets per player', () => {
    const ledger = computeElo([
      rankedMatch('m1', '2026-01-01T00:00:00Z', 'a'),
      rankedMatch('m2', '2026-01-02T00:00:00Z', 'b'),
    ]);
    expect(ledger.sets.A).toBe(2);
    expect(ledger.sets.B).toBe(2);
  });
});
