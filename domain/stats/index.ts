// ─────────────────────────────────────────────────────────────────────────────
// Everything derived.
//
// Nothing in this file is ever persisted. Records, win rates, leaderboards,
// rivalries, fighter usage, ban rates, draft rates and tier pull rates are all
// recomputed from the immutable match log on demand — which is exactly why
// correcting a two-week-old result silently fixes every number that depended on
// it, including the Elo ladder.
//
// Ranked and casual are kept in separate buckets throughout. Mixing a rated set
// into a casual win rate would make both meaningless.
// ─────────────────────────────────────────────────────────────────────────────

import { TIERS, TIER_ORDER } from '@/domain/tiers';
import { computeElo, STARTING_RATING, type EloLedger } from '@/domain/elo';
import type {
  CanonicalState,
  Match,
  ModeId,
  ScoringMode,
  TierValue,
} from '@/domain/types';

export type ModeBucket = 'ranked' | 'btb' | 'casual';

export function bucketOf(mode: ModeId): ModeBucket {
  if (mode === 'ranked') return 'ranked';
  if (mode === 'btb') return 'btb';
  return 'casual';
}

export type MatchFilter = {
  modes?: ModeId[];
  from?: string;
  to?: string;
  playerId?: string;
  includeVoided?: boolean;
};

export function selectMatches(state: CanonicalState, filter: MatchFilter = {}): Match[] {
  const modes = filter.modes && filter.modes.length > 0 ? new Set(filter.modes) : null;
  return Object.values(state.matches)
    .filter((m) => {
      if (!filter.includeVoided && m.voided) return false;
      if (modes && !modes.has(m.mode)) return false;
      if (filter.from && m.playedAt < filter.from) return false;
      if (filter.to && m.playedAt > filter.to) return false;
      if (filter.playerId && m.playerAId !== filter.playerId && m.playerBId !== filter.playerId) {
        return false;
      }
      return true;
    })
    .sort((a, b) => (a.playedAt < b.playedAt ? 1 : a.playedAt > b.playedAt ? -1 : 0));
}

// ── player records ──────────────────────────────────────────────────────────

export type Record0 = { played: number; wins: number; losses: number; draws: number; winRate: number };

function emptyRecord(): Record0 {
  return { played: 0, wins: 0, losses: 0, draws: 0, winRate: 0 };
}

function finalise(r: Record0): Record0 {
  const decided = r.wins + r.losses;
  return { ...r, winRate: decided > 0 ? r.wins / decided : 0 };
}

export type PlayerStats = {
  playerId: string;
  casual: Record0;
  ranked: Record0;
  btb: Record0;
  overall: Record0;
  elo: number;
  rankedSets: number;
  currentStreak: { kind: 'win' | 'loss' | 'none'; length: number };
  bestWinStreak: number;
  worstLossStreak: number;
  /** Battle-level tallies (individual games, not sets). */
  battleWins: number;
  battleLosses: number;
};

function addResult(r: Record0, outcome: 'win' | 'loss' | 'draw'): void {
  r.played += 1;
  if (outcome === 'win') r.wins += 1;
  else if (outcome === 'loss') r.losses += 1;
  else r.draws += 1;
}

export function outcomeFor(m: Match, playerId: string): 'win' | 'loss' | 'draw' {
  if (m.winnerPlayerId === null) return 'draw';
  return m.winnerPlayerId === playerId ? 'win' : 'loss';
}

export function computePlayerStats(
  state: CanonicalState,
  playerId: string,
  ledger?: EloLedger,
): PlayerStats {
  const elo = ledger ?? computeElo(Object.values(state.matches));
  const matches = selectMatches(state, { playerId }).slice().reverse(); // oldest first

  const casual = emptyRecord();
  const ranked = emptyRecord();
  const btb = emptyRecord();
  const overall = emptyRecord();

  let battleWins = 0;
  let battleLosses = 0;
  let streakKind: 'win' | 'loss' | 'none' = 'none';
  let streakLen = 0;
  let bestWin = 0;
  let worstLoss = 0;

  for (const m of matches) {
    const outcome = outcomeFor(m, playerId);
    const bucket = bucketOf(m.mode);
    addResult(bucket === 'ranked' ? ranked : bucket === 'btb' ? btb : casual, outcome);
    addResult(overall, outcome);

    const isA = m.playerAId === playerId;
    for (const b of m.battles) {
      if (b.voided || b.winnerSide === 'draw') continue;
      const won = (b.winnerSide === 'a') === isA;
      if (won) battleWins += 1;
      else battleLosses += 1;
    }

    if (outcome === 'draw') continue;
    if (streakKind === outcome) streakLen += 1;
    else {
      streakKind = outcome;
      streakLen = 1;
    }
    if (outcome === 'win') bestWin = Math.max(bestWin, streakLen);
    else worstLoss = Math.max(worstLoss, streakLen);
  }

  return {
    playerId,
    casual: finalise(casual),
    ranked: finalise(ranked),
    btb: finalise(btb),
    overall: finalise(overall),
    elo: elo.ratings[playerId] ?? STARTING_RATING,
    rankedSets: elo.sets[playerId] ?? 0,
    currentStreak: { kind: streakKind, length: streakLen },
    bestWinStreak: bestWin,
    worstLossStreak: worstLoss,
    battleWins,
    battleLosses,
  };
}

// ── head to head & rivalries ────────────────────────────────────────────────

export type HeadToHead = {
  aId: string;
  bId: string;
  aWins: number;
  bWins: number;
  draws: number;
  total: number;
};

function h2hKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function computeHeadToHead(matches: Match[]): Record<string, HeadToHead> {
  const out: Record<string, HeadToHead> = {};
  for (const m of matches) {
    const key = h2hKey(m.playerAId, m.playerBId);
    const [aId, bId] = key.split('|') as [string, string];
    const entry = (out[key] ??= { aId, bId, aWins: 0, bWins: 0, draws: 0, total: 0 });
    entry.total += 1;
    if (m.winnerPlayerId === null) entry.draws += 1;
    else if (m.winnerPlayerId === aId) entry.aWins += 1;
    else entry.bWins += 1;
  }
  return out;
}

export type Rivalry = HeadToHead & { closeness: number; heat: number };

/**
 * A rivalry is a matchup that's both frequent AND close. `closeness` is 1 when
 * the record is dead level and 0 when it's a clean sweep; `heat` weighs that by
 * how often they actually play.
 */
export function computeRivalries(matches: Match[], minimum: number): Rivalry[] {
  const h2h = computeHeadToHead(matches);
  return Object.values(h2h)
    .filter((h) => h.total >= minimum)
    .map((h) => {
      const decided = h.aWins + h.bWins;
      const closeness = decided === 0 ? 0 : 1 - Math.abs(h.aWins - h.bWins) / decided;
      return { ...h, closeness, heat: closeness * Math.log2(1 + h.total) };
    })
    .sort((x, y) => y.heat - x.heat);
}

// ── fighter statistics ──────────────────────────────────────────────────────

export type FighterStats = {
  fighterId: string;
  picks: number;
  wins: number;
  losses: number;
  winRate: number;
  bans: number;
  draftPoolAppearances: number;
  draftPicks: number;
  draftPickRate: number;
  battleWins: number;
  battleLosses: number;
  knockouts: number;
  defeats: number;
};

function emptyFighterStats(id: string): FighterStats {
  return {
    fighterId: id,
    picks: 0,
    wins: 0,
    losses: 0,
    winRate: 0,
    bans: 0,
    draftPoolAppearances: 0,
    draftPicks: 0,
    draftPickRate: 0,
    battleWins: 0,
    battleLosses: 0,
    knockouts: 0,
    defeats: 0,
  };
}

export function computeFighterStats(matches: Match[]): Record<string, FighterStats> {
  const out: Record<string, FighterStats> = {};
  const get = (id: string) => (out[id] ??= emptyFighterStats(id));

  for (const m of matches) {
    const aWon = m.winnerPlayerId === m.playerAId;
    const bWon = m.winnerPlayerId === m.playerBId;

    for (const id of m.teamA) {
      const s = get(id);
      s.picks += 1;
      if (aWon) s.wins += 1;
      else if (bWon) s.losses += 1;
    }
    for (const id of m.teamB) {
      const s = get(id);
      s.picks += 1;
      if (bWon) s.wins += 1;
      else if (aWon) s.losses += 1;
    }
    for (const id of m.bans) get(id).bans += 1;
    for (const id of m.draftPool) get(id).draftPoolAppearances += 1;
    if (m.draftPool.length > 0) {
      for (const id of [...m.teamA, ...m.teamB]) {
        if (m.draftPool.includes(id)) get(id).draftPicks += 1;
      }
    }
    for (const b of m.battles) {
      if (b.voided) continue;
      if (b.winnerFighterId) {
        const s = get(b.winnerFighterId);
        s.battleWins += 1;
        s.knockouts += 1;
      }
      if (b.loserFighterId) {
        const s = get(b.loserFighterId);
        s.battleLosses += 1;
        s.defeats += 1;
      }
    }
  }

  for (const s of Object.values(out)) {
    const decided = s.wins + s.losses;
    s.winRate = decided > 0 ? s.wins / decided : 0;
    s.draftPickRate =
      s.draftPoolAppearances > 0 ? s.draftPicks / s.draftPoolAppearances : 0;
  }
  return out;
}

export function pickRate(stats: Record<string, FighterStats>, fighterId: string, totalMatches: number): number {
  if (totalMatches <= 0) return 0;
  return (stats[fighterId]?.picks ?? 0) / (totalMatches * 2);
}

export function banRate(stats: Record<string, FighterStats>, fighterId: string, rankedMatches: number): number {
  if (rankedMatches <= 0) return 0;
  return (stats[fighterId]?.bans ?? 0) / rankedMatches;
}

// ── matchups ────────────────────────────────────────────────────────────────

export type FighterMatchup = { aId: string; bId: string; count: number; aWins: number; bWins: number };

export function computeFighterMatchups(matches: Match[]): FighterMatchup[] {
  const out: Record<string, FighterMatchup> = {};
  for (const m of matches) {
    for (const b of m.battles) {
      if (b.voided || !b.winnerFighterId || !b.loserFighterId) continue;
      const key = h2hKey(b.winnerFighterId, b.loserFighterId);
      const [aId, bId] = key.split('|') as [string, string];
      const entry = (out[key] ??= { aId, bId, count: 0, aWins: 0, bWins: 0 });
      entry.count += 1;
      if (b.winnerFighterId === aId) entry.aWins += 1;
      else entry.bWins += 1;
    }
  }
  return Object.values(out).sort((x, y) => y.count - x.count);
}

// ── tier distribution ───────────────────────────────────────────────────────

export type TierDistribution = { tier: TierValue; label: string; count: number; share: number };

export function tierDistribution(
  fighterIds: string[],
  tierOf: (id: string) => TierValue | undefined,
): TierDistribution[] {
  const counts: Record<number, number> = {};
  let total = 0;
  for (const id of fighterIds) {
    const t = tierOf(id);
    if (t === undefined) continue;
    counts[t] = (counts[t] ?? 0) + 1;
    total += 1;
  }
  return TIER_ORDER.map((tier) => ({
    tier,
    label: TIERS[tier].label,
    count: counts[tier] ?? 0,
    share: total > 0 ? (counts[tier] ?? 0) / total : 0,
  }));
}

/** Actual historical pull rates from a player's collection, per tier. */
export function pullTierRates(
  pulls: Record<string, number>,
  tierOf: (id: string) => TierValue | undefined,
): { total: number; rates: Record<number, number>; counts: Record<number, number> } {
  const counts: Record<number, number> = {};
  let total = 0;
  for (const [id, n] of Object.entries(pulls)) {
    const t = tierOf(id);
    if (t === undefined) continue;
    counts[t] = (counts[t] ?? 0) + n;
    total += n;
  }
  const rates: Record<number, number> = {};
  for (const tier of TIER_ORDER) rates[tier] = total > 0 ? (counts[tier] ?? 0) / total : 0;
  return { total, rates, counts };
}

// ── leaderboards ────────────────────────────────────────────────────────────

export type LeaderboardRow = {
  playerId: string;
  value: number;
  record: Record0;
  extra?: string;
};

export function rankedLeaderboard(state: CanonicalState, ledger: EloLedger): LeaderboardRow[] {
  return Object.values(state.players)
    .filter((p) => !p.archived)
    .map((p) => {
      const stats = computePlayerStats(state, p.id, ledger);
      return { playerId: p.id, value: stats.elo, record: stats.ranked };
    })
    .sort((a, b) => b.value - a.value || a.playerId.localeCompare(b.playerId));
}

export function casualLeaderboard(state: CanonicalState): LeaderboardRow[] {
  return Object.values(state.players)
    .filter((p) => !p.archived)
    .map((p) => {
      const stats = computePlayerStats(state, p.id);
      return { playerId: p.id, value: stats.casual.winRate, record: stats.casual };
    })
    .sort((a, b) => b.value - a.value || b.record.played - a.record.played);
}

export function btbLeaderboard(state: CanonicalState): LeaderboardRow[] {
  return Object.values(state.players)
    .filter((p) => !p.archived)
    .map((p) => {
      const stats = computePlayerStats(state, p.id);
      return { playerId: p.id, value: stats.btb.winRate, record: stats.btb };
    })
    .sort((a, b) => b.value - a.value || b.record.played - a.record.played);
}

// ── global summary ──────────────────────────────────────────────────────────

export type GlobalSummary = {
  totalMatches: number;
  totalBattles: number;
  byMode: Record<ModeId, number>;
  byScoring: Record<ScoringMode, number>;
  ledger: EloLedger;
};

const ALL_MODES: ModeId[] = [
  'standard',
  'btb',
  'ranked',
  'part-war',
  'hero-villain',
  'draft',
  'mirror',
];

export function computeGlobalSummary(state: CanonicalState, filter: MatchFilter = {}): GlobalSummary {
  const matches = selectMatches(state, filter);
  const byMode = Object.fromEntries(ALL_MODES.map((m) => [m, 0])) as Record<ModeId, number>;
  const byScoring: Record<ScoringMode, number> = { 'total-points': 0, knockout: 0 };
  let totalBattles = 0;
  for (const m of matches) {
    byMode[m.mode] += 1;
    byScoring[m.scoring] += 1;
    totalBattles += m.battles.filter((b) => !b.voided).length;
  }
  return {
    totalMatches: matches.length,
    totalBattles,
    byMode,
    byScoring,
    ledger: computeElo(Object.values(state.matches)),
  };
}

/** Small-sample guard used everywhere a rate is shown. */
export function hasEnoughSamples(n: number, minimum = 5): boolean {
  return n >= minimum;
}
