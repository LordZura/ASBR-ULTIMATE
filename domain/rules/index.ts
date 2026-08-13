// ─────────────────────────────────────────────────────────────────────────────
// Mode rules that are pure logic rather than state transitions. Kept out of the
// reducer so they can be unit-tested directly and reused by the UI to decide
// what to enable, disable, and explain.
// ─────────────────────────────────────────────────────────────────────────────

import { SOURCE_TITLES } from '@/data/fighters';
import type {
  Alignment,
  BtbFixture,
  BtbTeam,
  Fighter,
  FighterSource,
  Session,
} from '@/domain/types';
import { shuffle, type Rng } from '@/domain/rng';

// ── Part War ────────────────────────────────────────────────────────────────

export type PartAvailability = {
  source: FighterSource;
  title: string;
  count: number;
  available: boolean;
  reason?: string;
};

/**
 * Which Parts can actually field a team right now.
 *
 * Two hard rules live here:
 *  • Part 8 has only two playable fighters, so it cannot make a three-fighter
 *    team — it becomes selectable only when the team size is two. It is never
 *    padded with a duplicate.
 *  • Baoh is a guest from another manga entirely and belongs to no Part, so he
 *    never appears in Part War at all.
 */
export function partWarAvailability(roster: Fighter[], teamSize: number): PartAvailability[] {
  const counts = new Map<FighterSource, number>();
  for (const f of roster) {
    if (!f.enabled) continue;
    counts.set(f.source, (counts.get(f.source) ?? 0) + 1);
  }
  const parts: FighterSource[] = [1, 2, 3, 4, 5, 6, 7, 8];
  return parts.map((source) => {
    const count = counts.get(source) ?? 0;
    const available = count >= teamSize;
    return {
      source,
      title: SOURCE_TITLES[source],
      count,
      available,
      ...(available
        ? {}
        : {
            reason:
              source === 8
                ? `Part 8 has only ${count} playable fighter${count === 1 ? '' : 's'} in ASBR, so it needs a team size of ${count} or fewer. Duplicating a fighter is not allowed.`
                : `Only ${count} enabled fighter${count === 1 ? '' : 's'} in this Part — ${teamSize} are needed.`,
          }),
    };
  });
}

export function availablePartWarSources(roster: Fighter[], teamSize: number): FighterSource[] {
  return partWarAvailability(roster, teamSize)
    .filter((p) => p.available)
    .map((p) => p.source);
}

/** Uniform by PART, never weighted by how many fighters a Part happens to have. */
export function pickTwoParts(sources: FighterSource[], rng: Rng): [FighterSource, FighterSource] | null {
  if (sources.length < 2) return null;
  const s = shuffle(sources, rng);
  return [s[0] as FighterSource, s[1] as FighterSource];
}

// ── Hero vs Villain ─────────────────────────────────────────────────────────

export type AlignmentAvailability = {
  alignment: Alignment;
  count: number;
  available: boolean;
};

export function alignmentAvailability(roster: Fighter[], teamSize: number): AlignmentAvailability[] {
  const counts: Record<Alignment, number> = { hero: 0, villain: 0, neutral: 0 };
  for (const f of roster) {
    if (!f.enabled) continue;
    counts[f.alignment] += 1;
  }
  return (['hero', 'villain', 'neutral'] as Alignment[]).map((alignment) => ({
    alignment,
    count: counts[alignment],
    available: counts[alignment] >= teamSize,
  }));
}

// ── Ranked ──────────────────────────────────────────────────────────────────

export const RANKED_BAN_COUNT = 6;
export const RANKED_WINS_NEEDED = 3;

/** Whose turn it is to ban, or null when the phase is over. */
export function currentBanSide(session: Session): 'a' | 'b' | null {
  if (!session.ranked) return null;
  const next = session.ranked.bans.length;
  if (next >= RANKED_BAN_COUNT) return null;
  return session.ranked.banOrder[next] ?? null;
}

export function bannedFighterIds(session: Session): string[] {
  return session.ranked?.bans.map((b) => b.fighterId) ?? [];
}

/**
 * After every game the winner is locked into their picks and only the loser may
 * change. Game 1 is the exception: both choose in secret and reveal together.
 */
export function rankedCanChange(session: Session, gameIndex: number, side: 'a' | 'b'): boolean {
  if (gameIndex === 0) return true;
  const decided = session.battles.filter((b) => !b.voided);
  const previous = decided[gameIndex - 1];
  if (!previous) return true;
  return previous.winnerSide !== side;
}

// ── Draft Arena ─────────────────────────────────────────────────────────────

export function currentDraftSide(session: Session): 'a' | 'b' | null {
  if (!session.draft) return null;
  const next = session.draft.picks.length;
  if (next >= session.teamSize * 2) return null;
  return session.draft.order[next] ?? null;
}

export function remainingDraftPool(session: Session): string[] {
  if (!session.draft) return [];
  const taken = new Set(session.draft.picks.map((p) => p.fighterId));
  return session.draft.pool.filter((id) => !taken.has(id));
}

export function draftTeam(session: Session, side: 'a' | 'b'): string[] {
  return session.draft?.picks.filter((p) => p.side === side).map((p) => p.fighterId) ?? [];
}

// ── Better Team Battle ──────────────────────────────────────────────────────

export const BTB_FIXTURE_WINS_NEEDED = 2;

export type BtbValidation = { ok: true } | { ok: false; message: string };

export function validateBtbTeams(teamA: BtbTeam, teamB: BtbTeam, size: number): BtbValidation {
  if (teamA.playerIds.length !== size || teamB.playerIds.length !== size) {
    return { ok: false, message: `Both teams need exactly ${size} players.` };
  }
  const all = [...teamA.playerIds, ...teamB.playerIds];
  if (new Set(all).size !== all.length) {
    return { ok: false, message: 'The same player cannot be on both teams.' };
  }
  return { ok: true };
}

/** Pair team A against team B, either in order or randomized. */
export function buildFixturePairs(
  teamA: BtbTeam,
  teamB: BtbTeam,
  rng: Rng | null,
): { playerAId: string; playerBId: string }[] {
  const bs = rng ? shuffle(teamB.playerIds, rng) : teamB.playerIds.slice();
  return teamA.playerIds.map((playerAId, i) => ({
    playerAId,
    playerBId: bs[i] as string,
  }));
}

export type BtbStanding = {
  pointsA: number;
  pointsB: number;
  battleWinsA: number;
  battleWinsB: number;
  complete: boolean;
  winnerSide: 'a' | 'b' | null;
  /** Set when the fixture points are level and a tiebreak is required. */
  tiebreakNeeded: null | 'battle-wins' | 'captain-duel';
};

/**
 * BTB standings and the tiebreak ladder.
 *
 * Even team counts (2v2, 4v4) can finish level on fixture points, so:
 *   1. compare total individual battle wins across every fixture,
 *   2. if that is level too, one captain-versus-captain sudden-death battle.
 * BTB never touches Ranked Elo, whatever the outcome.
 */
export function btbStanding(session: Session): BtbStanding {
  const btb = session.btb;
  if (!btb) {
    return {
      pointsA: 0,
      pointsB: 0,
      battleWinsA: 0,
      battleWinsB: 0,
      complete: false,
      winnerSide: null,
      tiebreakNeeded: null,
    };
  }

  let pointsA = 0;
  let pointsB = 0;
  let battleWinsA = 0;
  let battleWinsB = 0;
  let done = 0;

  for (const fx of btb.fixtures) {
    if (fx.status === 'complete') {
      done += 1;
      if (fx.winnerSide === 'a') pointsA += 1;
      else if (fx.winnerSide === 'b') pointsB += 1;
    }
    for (const b of fx.battles) {
      if (b.voided) continue;
      if (b.winnerSide === 'a') battleWinsA += 1;
      else if (b.winnerSide === 'b') battleWinsB += 1;
    }
  }

  const complete = btb.fixtures.length > 0 && done === btb.fixtures.length;
  if (!complete) {
    return {
      pointsA,
      pointsB,
      battleWinsA,
      battleWinsB,
      complete,
      winnerSide: null,
      tiebreakNeeded: null,
    };
  }

  if (pointsA !== pointsB) {
    return {
      pointsA,
      pointsB,
      battleWinsA,
      battleWinsB,
      complete,
      winnerSide: pointsA > pointsB ? 'a' : 'b',
      tiebreakNeeded: null,
    };
  }

  if (battleWinsA !== battleWinsB) {
    return {
      pointsA,
      pointsB,
      battleWinsA,
      battleWinsB,
      complete,
      winnerSide: battleWinsA > battleWinsB ? 'a' : 'b',
      tiebreakNeeded: 'battle-wins',
    };
  }

  return {
    pointsA,
    pointsB,
    battleWinsA,
    battleWinsB,
    complete,
    winnerSide: session.winnerSide ?? null,
    tiebreakNeeded: 'captain-duel',
  };
}

export function fixtureStatusLabel(fx: BtbFixture): string {
  switch (fx.status) {
    case 'ready':
      return 'Ready';
    case 'playing':
      return 'Playing';
    case 'awaiting-result':
      return 'Awaiting result';
    case 'complete':
      return 'Complete';
    default:
      return 'Ready';
  }
}

// ── Total Points / Knockout helpers used by the tracker UI ──────────────────

/** In Total Points the slots face each other one-to-one: 1v1, 2v2, 3v3. */
export function totalPointsPairings(
  teamA: string[],
  teamB: string[],
): { slot: number; aId: string; bId: string }[] {
  const n = Math.min(teamA.length, teamB.length);
  const out: { slot: number; aId: string; bId: string }[] = [];
  for (let i = 0; i < n; i += 1) {
    out.push({ slot: i, aId: teamA[i] as string, bId: teamB[i] as string });
  }
  return out;
}

/**
 * In Knockout the winner stays on and the loser is out; the real game handles
 * carried health, we only log who fell and in what order.
 */
export function knockoutFrontline(session: Session): { aId: string | null; bId: string | null } {
  const orderA = session.orderA ?? session.draw?.teamA ?? [];
  const orderB = session.orderB ?? session.draw?.teamB ?? [];
  let lostA = 0;
  let lostB = 0;
  for (const b of session.battles) {
    if (b.voided) continue;
    if (b.winnerSide === 'a') lostB += 1;
    else if (b.winnerSide === 'b') lostA += 1;
  }
  return {
    aId: orderA[lostA] ?? null,
    bId: orderB[lostB] ?? null,
  };
}

export function knockoutChain(session: Session): { side: 'a' | 'b'; fighterId?: string }[] {
  const out: { side: 'a' | 'b'; fighterId?: string }[] = [];
  for (const b of session.battles) {
    if (b.voided || b.winnerSide === 'draw') continue;
    out.push({
      side: b.winnerSide === 'a' ? 'b' : 'a',
      ...(b.loserFighterId ? { fighterId: b.loserFighterId } : {}),
    });
  }
  return out;
}
