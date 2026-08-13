// ─────────────────────────────────────────────────────────────────────────────
// COMMUNITY RANKED rating.
//
// This is the friend group's own private ladder — it has nothing to do with
// ASBR's official online ranking, and the UI always labels it as such.
//
// Classic Elo, K = 32, one update per COMPLETED Ranked set. Deliberately NOT
// margin-scaled: a 3–0 is more impressive than a 3–2 and the statistics say so,
// but the rating moves by the same amount either way. Ratings are never stored;
// they are replayed from the match log every time, which is what makes a
// correction to an old set fix every rating that came after it.
// ─────────────────────────────────────────────────────────────────────────────

import type { Match } from '@/domain/types';

export const STARTING_RATING = 1000;
export const K_FACTOR = 32;

export function expectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + 10 ** ((ratingB - ratingA) / 400));
}

export function nextRating(rating: number, expected: number, actual: number): number {
  return Math.round(rating + K_FACTOR * (actual - expected));
}

export type EloChange = {
  matchId: string;
  playedAt: string;
  playerAId: string;
  playerBId: string;
  beforeA: number;
  beforeB: number;
  afterA: number;
  afterB: number;
  deltaA: number;
  deltaB: number;
  scoreA: number;
  scoreB: number;
  winnerPlayerId: string | null;
};

export type EloLedger = {
  ratings: Record<string, number>;
  history: EloChange[];
  /** Completed, rating-affecting sets per player. */
  sets: Record<string, number>;
};

function ratingOf(ratings: Record<string, number>, id: string): number {
  return ratings[id] ?? STARTING_RATING;
}

/**
 * Replay every Ranked match in chronological order.
 *
 * Only completed, non-void Ranked sets move the needle:
 *  • a forfeit counts as an ordinary Ranked loss,
 *  • a no-contest changes nothing,
 *  • BTB never touches Elo at all.
 */
export function computeElo(matches: Match[]): EloLedger {
  const ranked = matches
    .filter((m) => m.mode === 'ranked' && !m.voided)
    .sort((a, b) => (a.playedAt < b.playedAt ? -1 : a.playedAt > b.playedAt ? 1 : a.id < b.id ? -1 : 1));

  const ratings: Record<string, number> = {};
  const sets: Record<string, number> = {};
  const history: EloChange[] = [];

  for (const m of ranked) {
    const beforeA = ratingOf(ratings, m.playerAId);
    const beforeB = ratingOf(ratings, m.playerBId);

    if (m.ranked?.outcome === 'no-contest' || m.winnerPlayerId === null) {
      // Recorded for the audit trail, but it moves nothing.
      history.push({
        matchId: m.id,
        playedAt: m.playedAt,
        playerAId: m.playerAId,
        playerBId: m.playerBId,
        beforeA,
        beforeB,
        afterA: beforeA,
        afterB: beforeB,
        deltaA: 0,
        deltaB: 0,
        scoreA: m.scoreA,
        scoreB: m.scoreB,
        winnerPlayerId: null,
      });
      ratings[m.playerAId] = beforeA;
      ratings[m.playerBId] = beforeB;
      continue;
    }

    const actualA = m.winnerPlayerId === m.playerAId ? 1 : 0;
    const expA = expectedScore(beforeA, beforeB);
    const expB = expectedScore(beforeB, beforeA);
    const afterA = nextRating(beforeA, expA, actualA);
    const afterB = nextRating(beforeB, expB, 1 - actualA);

    ratings[m.playerAId] = afterA;
    ratings[m.playerBId] = afterB;
    sets[m.playerAId] = (sets[m.playerAId] ?? 0) + 1;
    sets[m.playerBId] = (sets[m.playerBId] ?? 0) + 1;

    history.push({
      matchId: m.id,
      playedAt: m.playedAt,
      playerAId: m.playerAId,
      playerBId: m.playerBId,
      beforeA,
      beforeB,
      afterA,
      afterB,
      deltaA: afterA - beforeA,
      deltaB: afterB - beforeB,
      scoreA: m.scoreA,
      scoreB: m.scoreB,
      winnerPlayerId: m.winnerPlayerId,
    });
  }

  return { ratings, history, sets };
}

export function ratingFor(ledger: EloLedger, playerId: string): number {
  return ledger.ratings[playerId] ?? STARTING_RATING;
}

/** The change produced by one specific set, for the post-commit reveal. */
export function changeForMatch(ledger: EloLedger, matchId: string): EloChange | undefined {
  return ledger.history.find((h) => h.matchId === matchId);
}
