// ─────────────────────────────────────────────────────────────────────────────
// The deterministic reducer.
//
// Same events in canonical order → same state, on every device, forever. It is
// pure: no clock reads, no randomness, no I/O. Anything derived (Elo, win rates,
// leaderboards, usage, ban rates) is deliberately NOT stored here — it is
// recomputed from this state in domain/stats.
//
// Two passes:
//   1. Collect the ids neutralised by compensating events (undo / void /
//      correction), because an undo can legitimately arrive before the thing it
//      undoes has been applied on this device.
//   2. Apply everything else in order, rejecting events that lost a race.
// ─────────────────────────────────────────────────────────────────────────────

import { DEFAULT_TIERS, FIGHTERS } from '@/data/fighters';
import { COMEBACK_DEFAULTS, cloneComebackConfig } from '@/domain/randomizer/config';
import { TIERS } from '@/domain/tiers';
import type {
  BattleResult,
  BtbFixture,
  CanonicalState,
  Match,
  Player,
  Session,
  SharedSettings,
} from '@/domain/types';
import { EMPTY_FILTERS } from '@/domain/types';
import type { EventType, SharedEvent } from '@/domain/events/types';

export type RejectionReason =
  | 'stale-revision'
  | 'not-your-turn'
  | 'already-taken'
  | 'wrong-phase'
  | 'unknown-target'
  | 'invalid';

export type Rejection = {
  eventId: string;
  actorDeviceId: string;
  type: EventType;
  reason: RejectionReason;
  message: string;
};

export type ReduceResult = {
  state: CanonicalState;
  rejections: Rejection[];
  appliedIds: Set<string>;
};

/** The single message the spec asks a losing device to show. */
export const RACE_LOST_MESSAGE = 'Another action reached the board first.';

export function defaultSettings(): SharedSettings {
  return {
    defaultTeamSize: 3,
    defaultAlgorithm: 'balanced',
    defaultScoring: 'total-points',
    rankedAssistsEnabled: true,
    rivalryMinimum: 5,
    comeback: cloneComebackConfig(COMEBACK_DEFAULTS),
    fighterOverrides: {},
    disabledOwnership: [],
  };
}

export function initialState(): CanonicalState {
  return {
    settings: defaultSettings(),
    players: {},
    activeSessionId: null,
    sessions: {},
    matches: {},
    revisions: {},
  };
}

// ── small helpers ───────────────────────────────────────────────────────────

const powerOfTier = (t: keyof typeof TIERS) => TIERS[t].power;

function emptyLuck(): Record<number, number> {
  return { 1: 0, 3: 0, 5: 0 };
}

function aggregateKey(ev: SharedEvent): string {
  return `${ev.aggregateType}:${ev.aggregateId}`;
}

function bumpRevision(state: CanonicalState, ev: SharedEvent): void {
  const key = aggregateKey(ev);
  state.revisions[key] = (state.revisions[key] ?? 0) + 1;
}

/** Ranked ban turn order: A – B – B – A – A – B, rooted at whoever went first. */
export function banOrderFrom(firstSide: 'a' | 'b'): ('a' | 'b')[] {
  const other = firstSide === 'a' ? 'b' : 'a';
  return [firstSide, other, other, firstSide, firstSide, other];
}

/** Draft snake order: A – B – B – A – A – B. Same shape, different phase. */
export function draftOrderFrom(firstSide: 'a' | 'b'): ('a' | 'b')[] {
  return banOrderFrom(firstSide);
}

export function newSession(
  id: string,
  patch: Partial<Session> & Pick<Session, 'mode'>,
): Session {
  return {
    id,
    createdAt: patch.createdAt ?? '',
    phase: 'setup',
    algorithm: 'balanced',
    scoring: 'total-points',
    teamSize: 3,
    filters: { ...EMPTY_FILTERS },
    playerAId: null,
    playerBId: null,
    tierSnapshot: { ...DEFAULT_TIERS },
    lockedA: [],
    lockedB: [],
    orderCommittedA: false,
    orderCommittedB: false,
    battles: [],
    scoreA: 0,
    scoreB: 0,
    log: [],
    ...patch,
  };
}

// ── scoring ─────────────────────────────────────────────────────────────────

export type ScoreSummary = {
  scoreA: number;
  scoreB: number;
  decided: boolean;
  winnerSide?: 'a' | 'b';
  /** Knockout only — the chronological chain of eliminations. */
  eliminated: { side: 'a' | 'b'; fighterId?: string }[];
  survivorsA: number;
  survivorsB: number;
};

/**
 * Score a session from its battle list. Both real ASBR Team Battle structures
 * are supported:
 *
 *  • Total Points — three fixed slot-vs-slot matchups, one point each, so the
 *    final line is 3–0 or 2–1.
 *  • Knockout — the loser of each battle is eliminated and the winner stays on;
 *    it ends when one side has lost every fighter.
 */
export function scoreSession(session: Session): ScoreSummary {
  const live = session.battles.filter((b) => !b.voided);
  const teamSize = session.teamSize;

  let scoreA = 0;
  let scoreB = 0;
  const eliminated: { side: 'a' | 'b'; fighterId?: string }[] = [];

  for (const b of live) {
    if (b.winnerSide === 'a') {
      scoreA += 1;
      eliminated.push({ side: 'b', ...(b.loserFighterId ? { fighterId: b.loserFighterId } : {}) });
    } else if (b.winnerSide === 'b') {
      scoreB += 1;
      eliminated.push({ side: 'a', ...(b.loserFighterId ? { fighterId: b.loserFighterId } : {}) });
    }
    // A draw / double KO advances neither score.
  }

  const lostA = eliminated.filter((e) => e.side === 'a').length;
  const lostB = eliminated.filter((e) => e.side === 'b').length;

  if (session.mode === 'ranked') {
    // Best-of-5, first to three battle wins.
    const decided = scoreA >= 3 || scoreB >= 3;
    return {
      scoreA,
      scoreB,
      decided,
      ...(decided ? { winnerSide: scoreA >= 3 ? ('a' as const) : ('b' as const) } : {}),
      eliminated,
      survivorsA: teamSize,
      survivorsB: teamSize,
    };
  }

  if (session.scoring === 'knockout') {
    const decided = lostA >= teamSize || lostB >= teamSize;
    return {
      scoreA,
      scoreB,
      decided,
      ...(decided ? { winnerSide: lostB >= teamSize ? ('a' as const) : ('b' as const) } : {}),
      eliminated,
      survivorsA: Math.max(0, teamSize - lostA),
      survivorsB: Math.max(0, teamSize - lostB),
    };
  }

  // Total Points — ALL slot pairings are played, always.
  //
  // Deliberately not decided the moment one side is mathematically safe: ASBR
  // plays slot 3 even at 2–0, that third fight is what makes a 3–0 possible,
  // and the spec requires all three matchup results to be displayed. Ending
  // early here would have made a 3–0 unreachable.
  const played = live.length;
  const decided = played >= teamSize;
  const winnerSide = scoreA === scoreB ? undefined : scoreA > scoreB ? ('a' as const) : ('b' as const);
  return {
    scoreA,
    scoreB,
    decided,
    ...(decided && winnerSide ? { winnerSide } : {}),
    eliminated,
    survivorsA: Math.max(0, teamSize - lostA),
    survivorsB: Math.max(0, teamSize - lostB),
  };
}

/** Best-of-3 fixture: first to two battle wins takes the team point. */
export function scoreFixture(fixture: BtbFixture): {
  winsA: number;
  winsB: number;
  decided: boolean;
  winnerSide?: 'a' | 'b';
} {
  const live = fixture.battles.filter((b) => !b.voided);
  let winsA = 0;
  let winsB = 0;
  for (const b of live) {
    if (b.winnerSide === 'a') winsA += 1;
    else if (b.winnerSide === 'b') winsB += 1;
  }
  const decided = winsA >= 2 || winsB >= 2;
  return {
    winsA,
    winsB,
    decided,
    ...(decided ? { winnerSide: winsA >= 2 ? ('a' as const) : ('b' as const) } : {}),
  };
}

function refreshSession(session: Session): void {
  const s = scoreSession(session);
  session.scoreA = s.scoreA;
  session.scoreB = s.scoreB;
  if (s.decided && s.winnerSide) session.winnerSide = s.winnerSide;
  else delete session.winnerSide;
}

function refreshBtb(session: Session): void {
  if (!session.btb) return;
  let pointsA = 0;
  let pointsB = 0;
  for (const fx of session.btb.fixtures) {
    const r = scoreFixture(fx);
    fx.winsA = r.winsA;
    fx.winsB = r.winsB;
    if (fx.status === 'complete' && fx.winnerSide) {
      if (fx.winnerSide === 'a') pointsA += 1;
      else pointsB += 1;
    }
  }
  session.btb.pointsA = pointsA;
  session.btb.pointsB = pointsB;
  session.scoreA = pointsA;
  session.scoreB = pointsB;
}

// ── match materialisation ───────────────────────────────────────────────────

/**
 * Ranked has no drawn team — each game has its own Main pick — so the "team"
 * recorded for statistics is the set of distinct Mains that player actually
 * used across the set.
 */
function rankedTeams(session: Session): { a: string[]; b: string[] } {
  const a = new Set<string>();
  const b = new Set<string>();
  for (const sel of session.ranked?.selections ?? []) {
    if (sel.a.mainId) a.add(sel.a.mainId);
    if (sel.b.mainId) b.add(sel.b.mainId);
  }
  return { a: [...a], b: [...b] };
}

function matchFromSession(session: Session, matchId: string, playedAt: string): Match | null {
  if (!session.playerAId || !session.playerBId) return null;
  const ranked = session.mode === 'ranked' ? rankedTeams(session) : null;
  const winnerPlayerId =
    session.winnerSide === 'a'
      ? session.playerAId
      : session.winnerSide === 'b'
        ? session.playerBId
        : null;
  return {
    id: matchId,
    sessionId: session.id,
    mode: session.mode,
    algorithm: session.algorithm,
    scoring: session.scoring,
    playedAt,
    playerAId: session.playerAId,
    playerBId: session.playerBId,
    teamA: ranked?.a ?? session.orderA ?? session.draw?.teamA ?? [],
    teamB: ranked?.b ?? session.orderB ?? session.draw?.teamB ?? [],
    scoreA: session.scoreA,
    scoreB: session.scoreB,
    winnerPlayerId,
    battles: session.battles.map((b) => ({ ...b })),
    bans: session.ranked?.bans.map((b) => b.fighterId) ?? [],
    draftPool: session.draft?.pool ?? [],
    voided: false,
    ...(session.mode === 'ranked'
      ? { ranked: { outcome: session.ranked?.outcome ?? ('normal' as const) } }
      : {}),
  };
}

function matchFromFixture(
  session: Session,
  fixture: BtbFixture,
  playedAt: string,
): Match | null {
  const winnerPlayerId =
    fixture.winnerSide === 'a'
      ? fixture.playerAId
      : fixture.winnerSide === 'b'
        ? fixture.playerBId
        : null;
  return {
    id: `ma_fx_${fixture.id}`,
    sessionId: session.id,
    mode: 'btb',
    algorithm: session.algorithm,
    scoring: session.scoring,
    playedAt,
    playerAId: fixture.playerAId,
    playerBId: fixture.playerBId,
    teamA: fixture.draw?.teamA ?? [],
    teamB: fixture.draw?.teamB ?? [],
    scoreA: fixture.winsA,
    scoreB: fixture.winsB,
    winnerPlayerId,
    battles: fixture.battles.map((b) => ({ ...b })),
    bans: [],
    draftPool: [],
    voided: false,
    btbEventId: session.id,
  };
}

/** Winner resets to zero, loser's streak grows. Only accepted results count. */
function applyStreaks(
  state: CanonicalState,
  winnerPlayerId: string | null,
  loserPlayerId: string | null,
): void {
  if (winnerPlayerId) {
    const w = state.players[winnerPlayerId];
    if (w) w.lossStreak = 0;
  }
  if (loserPlayerId) {
    const l = state.players[loserPlayerId];
    if (l) l.lossStreak = (l.lossStreak ?? 0) + 1;
  }
}

// ── the reducer ─────────────────────────────────────────────────────────────

export function reduce(events: SharedEvent[]): ReduceResult {
  const state = initialState();
  const rejections: Rejection[] = [];
  const appliedIds = new Set<string>();

  // Pass 1 — everything a compensating event neutralises.
  const neutralised = new Set<string>();
  const voidedBattleEvents = new Set<string>();
  const correctedBattleEvents = new Set<string>();
  const voidedMatches = new Set<string>();
  const restoredMatches = new Set<string>();

  for (const ev of events) {
    switch (ev.type) {
      case 'undo.committed':
        neutralised.add((ev.payload as { undoesEventId: string }).undoesEventId);
        break;
      case 'ranked.ban-undone':
        neutralised.add((ev.payload as { undoesEventId: string }).undoesEventId);
        break;
      case 'battle.corrected': {
        const p = ev.payload as { correctsEventId: string };
        neutralised.add(p.correctsEventId);
        correctedBattleEvents.add(p.correctsEventId);
        break;
      }
      case 'battle.voided':
        voidedBattleEvents.add((ev.payload as { voidsEventId: string }).voidsEventId);
        break;
      case 'match.voided':
        voidedMatches.add((ev.payload as { matchId: string }).matchId);
        break;
      case 'match.restored':
        restoredMatches.add((ev.payload as { matchId: string }).matchId);
        break;
      default:
        break;
    }
  }
  for (const id of restoredMatches) voidedMatches.delete(id);

  const reject = (ev: SharedEvent, reason: RejectionReason, message = RACE_LOST_MESSAGE) => {
    rejections.push({
      eventId: ev.id,
      actorDeviceId: ev.actorDeviceId,
      type: ev.type,
      reason,
      message,
    });
  };

  const sessionOf = (ev: SharedEvent, id: string): Session | null => {
    const s = state.sessions[id];
    if (!s) {
      reject(ev, 'unknown-target', 'That session no longer exists.');
      return null;
    }
    return s;
  };

  // Pass 2 — apply.
  for (const ev of events) {
    if (neutralised.has(ev.id)) continue;

    // Optimistic concurrency: a stale expectation means someone else's event
    // already landed on this aggregate. Drop ours rather than clobbering.
    if (typeof ev.expectedRevision === 'number') {
      const current = state.revisions[aggregateKey(ev)] ?? 0;
      if (current !== ev.expectedRevision) {
        reject(ev, 'stale-revision');
        continue;
      }
    }

    const at = ev.serverAt ?? ev.clientCreatedAt;
    let applied = true;

    switch (ev.type) {
      // ── system ──────────────────────────────────────────────────────────
      case 'system.initialized':
        break;

      // ── players ─────────────────────────────────────────────────────────
      case 'player.created': {
        const p = ev.payload as { playerId: string; name: string; color: string };
        if (state.players[p.playerId]) {
          applied = false;
          reject(ev, 'already-taken');
          break;
        }
        const player: Player = {
          id: p.playerId,
          name: p.name,
          color: p.color,
          createdAt: at,
          archived: false,
          luck: emptyLuck(),
          lossStreak: 0,
          pulls: {},
        };
        state.players[p.playerId] = player;
        break;
      }
      case 'player.renamed': {
        const p = ev.payload as { playerId: string; name: string };
        const player = state.players[p.playerId];
        if (!player) {
          applied = false;
          reject(ev, 'unknown-target', 'That player no longer exists.');
          break;
        }
        player.name = p.name;
        break;
      }
      case 'player.recolored': {
        const p = ev.payload as { playerId: string; color: string };
        const player = state.players[p.playerId];
        if (!player) {
          applied = false;
          reject(ev, 'unknown-target', 'That player no longer exists.');
          break;
        }
        player.color = p.color;
        break;
      }
      case 'player.archived':
      case 'player.restored': {
        const p = ev.payload as { playerId: string };
        const player = state.players[p.playerId];
        if (!player) {
          applied = false;
          reject(ev, 'unknown-target', 'That player no longer exists.');
          break;
        }
        player.archived = ev.type === 'player.archived';
        break;
      }

      // ── settings & roster ───────────────────────────────────────────────
      case 'settings.changed': {
        const p = ev.payload as { patch: Partial<SharedSettings> };
        state.settings = {
          ...state.settings,
          ...p.patch,
          comeback: p.patch.comeback
            ? cloneComebackConfig(p.patch.comeback)
            : state.settings.comeback,
          fighterOverrides: p.patch.fighterOverrides ?? state.settings.fighterOverrides,
        };
        break;
      }
      case 'fighter.tier-changed': {
        const p = ev.payload as { fighterId: string; tierValue: 1 | 3 | 5 | 7 | 9 | 10 };
        const prev = state.settings.fighterOverrides[p.fighterId] ?? {};
        state.settings.fighterOverrides = {
          ...state.settings.fighterOverrides,
          [p.fighterId]: { ...prev, tierValue: p.tierValue },
        };
        break;
      }
      case 'fighter.tiers-restored': {
        const next = { ...state.settings.fighterOverrides };
        for (const f of FIGHTERS) {
          const prev = next[f.id];
          if (!prev) continue;
          const { tierValue: _drop, ...rest } = prev;
          if (Object.keys(rest).length === 0) delete next[f.id];
          else next[f.id] = rest;
        }
        // Explicitly restore the historical defaults so the intent is recorded.
        for (const f of FIGHTERS) {
          const dflt = DEFAULT_TIERS[f.id];
          if (dflt === undefined) continue;
          const prev = next[f.id];
          if (prev) next[f.id] = { ...prev, tierValue: dflt };
        }
        state.settings.fighterOverrides = next;
        break;
      }
      case 'fighter.alignment-changed': {
        const p = ev.payload as { fighterId: string; alignment: 'hero' | 'villain' | 'neutral' };
        const prev = state.settings.fighterOverrides[p.fighterId] ?? {};
        state.settings.fighterOverrides = {
          ...state.settings.fighterOverrides,
          [p.fighterId]: { ...prev, alignment: p.alignment },
        };
        break;
      }
      case 'fighter.enabled-changed': {
        const p = ev.payload as { fighterId: string; enabled: boolean };
        const prev = state.settings.fighterOverrides[p.fighterId] ?? {};
        state.settings.fighterOverrides = {
          ...state.settings.fighterOverrides,
          [p.fighterId]: { ...prev, enabled: p.enabled },
        };
        break;
      }
      case 'fighter.ownership-toggled': {
        const p = ev.payload as { group: 'base' | 'free-update' | 'dlc'; disabled: boolean };
        const set = new Set(state.settings.disabledOwnership);
        if (p.disabled) set.add(p.group);
        else set.delete(p.group);
        state.settings.disabledOwnership = [...set];
        break;
      }

      // ── session lifecycle ───────────────────────────────────────────────
      case 'session.created': {
        const p = ev.payload as {
          sessionId: string;
          mode: Session['mode'];
          algorithm: Session['algorithm'];
          scoring: Session['scoring'];
          teamSize: number;
          filters: Session['filters'];
          tierSnapshot: Record<string, 1 | 3 | 5 | 7 | 9 | 10>;
        };
        if (state.sessions[p.sessionId]) {
          applied = false;
          reject(ev, 'already-taken');
          break;
        }
        state.sessions[p.sessionId] = newSession(p.sessionId, {
          mode: p.mode,
          createdAt: at,
          algorithm: p.algorithm,
          scoring: p.scoring,
          teamSize: p.teamSize,
          filters: p.filters,
          tierSnapshot: p.tierSnapshot,
        });
        state.activeSessionId = p.sessionId;
        break;
      }
      case 'session.activated': {
        const p = ev.payload as { sessionId: string };
        if (!state.sessions[p.sessionId]) {
          applied = false;
          reject(ev, 'unknown-target', 'That session no longer exists.');
          break;
        }
        state.activeSessionId = p.sessionId;
        break;
      }
      case 'session.phase-changed': {
        const p = ev.payload as { sessionId: string; phase: Session['phase'] };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        s.phase = p.phase;
        break;
      }
      case 'session.cancelled': {
        const p = ev.payload as { sessionId: string };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        s.phase = 'cancelled';
        if (state.activeSessionId === s.id) state.activeSessionId = null;
        break;
      }
      case 'session.reopened': {
        const p = ev.payload as { sessionId: string };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        s.phase = 'scoring';
        delete s.completedAt;
        state.activeSessionId = s.id;
        // The materialised match is withdrawn until it completes again.
        for (const m of Object.values(state.matches)) {
          if (m.sessionId === s.id && !m.btbEventId) delete state.matches[m.id];
        }
        break;
      }
      case 'session.completed': {
        const p = ev.payload as { sessionId: string; winnerSide: 'a' | 'b' | null };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        if (s.phase === 'complete') {
          applied = false;
          reject(ev, 'already-taken');
          break;
        }
        refreshSession(s);
        if (p.winnerSide) s.winnerSide = p.winnerSide;
        s.phase = 'complete';
        s.completedAt = at;
        if (state.activeSessionId === s.id) state.activeSessionId = null;

        if (s.mode !== 'btb') {
          const match = matchFromSession(s, `ma_${s.id}`, at);
          if (match) {
            state.matches[match.id] = match;
            const loserId =
              match.winnerPlayerId === match.playerAId
                ? match.playerBId
                : match.winnerPlayerId === match.playerBId
                  ? match.playerAId
                  : null;
            applyStreaks(state, match.winnerPlayerId, loserId);
          }
        } else {
          refreshBtb(s);
        }
        break;
      }
      case 'session.participants-selected': {
        const p = ev.payload as {
          sessionId: string;
          playerAId: string | null;
          playerBId: string | null;
        };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        if (p.playerAId && p.playerAId === p.playerBId) {
          applied = false;
          reject(ev, 'invalid', 'A player cannot face themselves.');
          break;
        }
        s.playerAId = p.playerAId;
        s.playerBId = p.playerBId;
        break;
      }
      case 'session.settings-changed': {
        const p = ev.payload as {
          sessionId: string;
          patch: Partial<Pick<Session, 'algorithm' | 'scoring' | 'teamSize' | 'filters'>>;
        };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        if (s.battles.length > 0) {
          applied = false;
          reject(ev, 'wrong-phase', 'Scoring has started — reset the session to change its rules.');
          break;
        }
        Object.assign(s, p.patch);
        break;
      }

      // ── draws ───────────────────────────────────────────────────────────
      case 'draw.generated':
      case 'draw.slot-rerolled': {
        const p = ev.payload as { sessionId: string; draw: Session['draw'] };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        if (s.battles.length > 0) {
          applied = false;
          reject(ev, 'wrong-phase', 'Scoring has started — reset the session before rerolling.');
          break;
        }
        s.draw = p.draw;
        s.phase = 'reveal';
        if (s.mode === 'mirror' && p.draw?.shared) {
          s.mirror = {
            shared: p.draw.shared,
            scrambledOrder: s.mirror?.scrambledOrder ?? false,
          };
        }
        if (ev.animation) s.animation = { ...ev.animation };
        break;
      }
      case 'draw.fighter-locked': {
        const p = ev.payload as {
          sessionId: string;
          side: 'a' | 'b';
          fighterId: string;
          locked: boolean;
        };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        const list = p.side === 'a' ? s.lockedA : s.lockedB;
        const idx = list.indexOf(p.fighterId);
        if (p.locked && idx === -1) list.push(p.fighterId);
        if (!p.locked && idx !== -1) list.splice(idx, 1);
        break;
      }
      case 'draw.accepted': {
        const p = ev.payload as { sessionId: string; draw: NonNullable<Session['draw']> };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        s.draw = p.draw;
        s.phase = s.mode === 'draft' ? 'draft' : 'scoring';

        // ONLY an accepted Comeback draw moves pity and the collection. Previews,
        // rerolls and refreshes deliberately leave both untouched.
        if (p.draw.algorithm === 'comeback' && p.draw.comeback) {
          const sides = [
            { d: p.draw.comeback.a, team: p.draw.teamA },
            { d: p.draw.comeback.b, team: p.draw.teamB },
          ];
          for (const { d, team } of sides) {
            const player = d.playerId ? state.players[d.playerId] : undefined;
            if (!player) continue;
            player.luck = { ...d.luckAfter };
            const pulls = { ...player.pulls };
            for (const fid of team) pulls[fid] = (pulls[fid] ?? 0) + 1;
            player.pulls = pulls;
          }
        }
        break;
      }
      case 'draw.reset': {
        const p = ev.payload as { sessionId: string };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        delete s.draw;
        delete s.orderA;
        delete s.orderB;
        s.orderCommittedA = false;
        s.orderCommittedB = false;
        s.lockedA = [];
        s.lockedB = [];
        s.battles = [];
        s.phase = 'setup';
        refreshSession(s);
        break;
      }

      // ── ordering ────────────────────────────────────────────────────────
      case 'order.committed': {
        const p = ev.payload as { sessionId: string; side: 'a' | 'b'; order: string[] };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        if (p.side === 'a') {
          s.orderA = p.order;
          s.orderCommittedA = true;
        } else {
          s.orderB = p.order;
          s.orderCommittedB = true;
        }
        if (s.orderCommittedA && s.orderCommittedB && s.phase === 'order') s.phase = 'scoring';
        break;
      }
      case 'order.cleared': {
        const p = ev.payload as { sessionId: string; side: 'a' | 'b' };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        if (p.side === 'a') {
          delete s.orderA;
          s.orderCommittedA = false;
        } else {
          delete s.orderB;
          s.orderCommittedB = false;
        }
        break;
      }

      // ── ranked ──────────────────────────────────────────────────────────
      case 'ranked.initialized': {
        const p = ev.payload as {
          sessionId: string;
          firstBanSide: 'a' | 'b';
          assistsEnabled: boolean;
        };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        if (s.ranked && s.ranked.bans.length > 0) {
          applied = false;
          reject(ev, 'wrong-phase', 'The ban phase has already started.');
          break;
        }
        s.ranked = {
          bans: [],
          banOrder: banOrderFrom(p.firstBanSide),
          firstBanSide: p.firstBanSide,
          selections: [],
          assistsEnabled: p.assistsEnabled,
          eloApplied: false,
        };
        s.phase = 'ban';
        break;
      }
      case 'ranked.ban-committed': {
        const p = ev.payload as {
          sessionId: string;
          side: 'a' | 'b';
          fighterId: string;
          index: number;
        };
        const s = sessionOf(ev, p.sessionId);
        if (!s || !s.ranked) {
          applied = false;
          if (s) reject(ev, 'wrong-phase', 'This session has no ban phase.');
          break;
        }
        if (s.battles.length > 0) {
          applied = false;
          reject(ev, 'wrong-phase', 'Battles have already been scored — bans are locked.');
          break;
        }
        const next = s.ranked.bans.length;
        if (p.index !== next) {
          applied = false;
          reject(ev, 'already-taken');
          break;
        }
        if (s.ranked.banOrder[next] !== p.side) {
          applied = false;
          reject(ev, 'not-your-turn');
          break;
        }
        if (s.ranked.bans.some((b) => b.fighterId === p.fighterId)) {
          applied = false;
          reject(ev, 'already-taken');
          break;
        }
        s.ranked.bans.push({ fighterId: p.fighterId, bySide: p.side, index: next });
        if (s.ranked.bans.length >= 6) s.phase = 'select';
        break;
      }
      case 'ranked.selection-set': {
        const p = ev.payload as {
          sessionId: string;
          gameIndex: number;
          side: 'a' | 'b';
          mainId: string | null;
          assistId: string | null;
          locked: boolean;
        };
        const s = sessionOf(ev, p.sessionId);
        if (!s || !s.ranked) {
          applied = false;
          break;
        }
        const banned = new Set(s.ranked.bans.map((b) => b.fighterId));
        if ((p.mainId && banned.has(p.mainId)) || (p.assistId && banned.has(p.assistId))) {
          applied = false;
          reject(ev, 'invalid', 'That fighter is banned for this set.');
          break;
        }
        let sel = s.ranked.selections.find((x) => x.gameIndex === p.gameIndex);
        if (!sel) {
          sel = {
            gameIndex: p.gameIndex,
            a: { mainId: null, assistId: null, locked: false },
            b: { mainId: null, assistId: null, locked: false },
            revealed: false,
          };
          s.ranked.selections.push(sel);
        }
        if (sel[p.side].locked && p.locked) {
          applied = false;
          reject(ev, 'already-taken');
          break;
        }
        sel[p.side] = { mainId: p.mainId, assistId: p.assistId, locked: p.locked };
        if (sel.a.locked && sel.b.locked) sel.revealed = true;
        break;
      }
      case 'ranked.selection-revealed': {
        const p = ev.payload as { sessionId: string; gameIndex: number };
        const s = sessionOf(ev, p.sessionId);
        if (!s || !s.ranked) {
          applied = false;
          break;
        }
        const sel = s.ranked.selections.find((x) => x.gameIndex === p.gameIndex);
        if (sel) sel.revealed = true;
        break;
      }
      case 'ranked.set-completed': {
        const p = ev.payload as {
          sessionId: string;
          winnerSide: 'a' | 'b';
          outcome: 'normal' | 'forfeit' | 'no-contest';
        };
        const s = sessionOf(ev, p.sessionId);
        if (!s || !s.ranked) {
          applied = false;
          break;
        }
        s.ranked.outcome = p.outcome;
        s.winnerSide = p.winnerSide;
        break;
      }

      // ── draft ───────────────────────────────────────────────────────────
      case 'draft.pool-generated': {
        const p = ev.payload as {
          sessionId: string;
          draw: NonNullable<Session['draw']>;
          firstSide: 'a' | 'b';
        };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        if (s.draft?.locked) {
          applied = false;
          reject(ev, 'wrong-phase', 'The pool is locked — reset the draft to reroll it.');
          break;
        }
        s.draw = p.draw;
        s.draft = {
          pool: p.draw.pool ?? [],
          picks: [],
          order: draftOrderFrom(p.firstSide),
          firstSide: p.firstSide,
          locked: false,
        };
        s.phase = 'draft';
        if (ev.animation) s.animation = { ...ev.animation };
        break;
      }
      case 'draft.first-side-set': {
        const p = ev.payload as { sessionId: string; firstSide: 'a' | 'b' };
        const s = sessionOf(ev, p.sessionId);
        if (!s || !s.draft) {
          applied = false;
          break;
        }
        if (s.draft.picks.length > 0) {
          applied = false;
          reject(ev, 'wrong-phase', 'Drafting has begun — the starter can no longer change.');
          break;
        }
        s.draft.firstSide = p.firstSide;
        s.draft.order = draftOrderFrom(p.firstSide);
        break;
      }
      case 'draft.pick-committed': {
        const p = ev.payload as {
          sessionId: string;
          side: 'a' | 'b';
          fighterId: string;
          index: number;
        };
        const s = sessionOf(ev, p.sessionId);
        if (!s || !s.draft) {
          applied = false;
          break;
        }
        const next = s.draft.picks.length;
        // Three independent guards against the same race: right slot, right
        // side's turn, fighter still on the table.
        if (p.index !== next) {
          applied = false;
          reject(ev, 'already-taken');
          break;
        }
        if (s.draft.order[next] !== p.side) {
          applied = false;
          reject(ev, 'not-your-turn');
          break;
        }
        if (!s.draft.pool.includes(p.fighterId)) {
          applied = false;
          reject(ev, 'invalid', 'That fighter is not in the pool.');
          break;
        }
        if (s.draft.picks.some((x) => x.fighterId === p.fighterId)) {
          applied = false;
          reject(ev, 'already-taken');
          break;
        }
        s.draft.picks.push({ fighterId: p.fighterId, side: p.side, index: next });
        s.draft.locked = true;
        if (s.draft.picks.length >= s.teamSize * 2) {
          const teamA = s.draft.picks.filter((x) => x.side === 'a').map((x) => x.fighterId);
          const teamB = s.draft.picks.filter((x) => x.side === 'b').map((x) => x.fighterId);
          if (s.draw) {
            s.draw = { ...s.draw, teamA, teamB };
          }
          s.phase = 'order';
        }
        break;
      }
      case 'draft.reset': {
        const p = ev.payload as { sessionId: string };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        delete s.draft;
        delete s.draw;
        delete s.orderA;
        delete s.orderB;
        s.orderCommittedA = false;
        s.orderCommittedB = false;
        s.battles = [];
        s.phase = 'setup';
        refreshSession(s);
        break;
      }

      // ── mode configuration ──────────────────────────────────────────────
      case 'partwar.sources-set': {
        const p = ev.payload as {
          sessionId: string;
          sourceA: Session['partWar'] extends undefined ? never : NonNullable<Session['partWar']>['sourceA'];
          sourceB: NonNullable<Session['partWar']>['sourceB'];
        };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        if (p.sourceA !== null && p.sourceA === p.sourceB) {
          applied = false;
          reject(ev, 'invalid', 'Part War needs two different Parts.');
          break;
        }
        s.partWar = { sourceA: p.sourceA, sourceB: p.sourceB };
        break;
      }
      case 'herovillain.sides-set': {
        const p = ev.payload as {
          sessionId: string;
          sideAAlignment: 'hero' | 'villain' | 'neutral';
          sideBAlignment: 'hero' | 'villain' | 'neutral';
        };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        s.heroVillain = { sideAAlignment: p.sideAAlignment, sideBAlignment: p.sideBAlignment };
        break;
      }
      case 'mirror.settings-changed': {
        const p = ev.payload as { sessionId: string; scrambledOrder: boolean };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        s.mirror = { shared: s.mirror?.shared ?? [], scrambledOrder: p.scrambledOrder };
        break;
      }

      // ── better team battle ──────────────────────────────────────────────
      case 'btb.configured': {
        const p = ev.payload as {
          sessionId: string;
          size: 2 | 3 | 4;
          fullTracker: boolean;
          regenerateEachBattle: boolean;
        };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        s.btb = {
          size: p.size,
          teamA: s.btb?.teamA ?? { name: 'Team A', color: '#FFC02E', playerIds: [], captainId: null },
          teamB: s.btb?.teamB ?? { name: 'Team B', color: '#B36BFF', playerIds: [], captainId: null },
          fixtures: s.btb?.fixtures ?? [],
          pointsA: 0,
          pointsB: 0,
          fullTracker: p.fullTracker,
          regenerateEachBattle: p.regenerateEachBattle,
        };
        refreshBtb(s);
        break;
      }
      case 'btb.teams-assigned': {
        const p = ev.payload as {
          sessionId: string;
          teamA: NonNullable<Session['btb']>['teamA'];
          teamB: NonNullable<Session['btb']>['teamB'];
        };
        const s = sessionOf(ev, p.sessionId);
        if (!s || !s.btb) {
          applied = false;
          break;
        }
        if (p.teamA.playerIds.length !== p.teamB.playerIds.length) {
          applied = false;
          reject(ev, 'invalid', 'Both human teams must have the same number of players.');
          break;
        }
        const all = [...p.teamA.playerIds, ...p.teamB.playerIds];
        if (new Set(all).size !== all.length) {
          applied = false;
          reject(ev, 'invalid', 'A player cannot appear on both teams.');
          break;
        }
        s.btb.teamA = p.teamA;
        s.btb.teamB = p.teamB;
        break;
      }
      case 'btb.fixtures-set': {
        const p = ev.payload as {
          sessionId: string;
          fixtures: { id: string; playerAId: string; playerBId: string }[];
        };
        const s = sessionOf(ev, p.sessionId);
        if (!s || !s.btb) {
          applied = false;
          break;
        }
        if (s.btb.fixtures.some((f) => f.started)) {
          applied = false;
          reject(ev, 'wrong-phase', 'A fixture has already started — pairings are locked.');
          break;
        }
        s.btb.fixtures = p.fixtures.map((f, i) => ({
          id: f.id,
          index: i,
          playerAId: f.playerAId,
          playerBId: f.playerBId,
          status: 'ready' as const,
          winsA: 0,
          winsB: 0,
          battles: [],
          started: false,
        }));
        s.phase = 'scoring';
        refreshBtb(s);
        break;
      }
      case 'btb.fixture-started': {
        const p = ev.payload as { sessionId: string; fixtureId: string };
        const s = sessionOf(ev, p.sessionId);
        const fx = s?.btb?.fixtures.find((f) => f.id === p.fixtureId);
        if (!s || !fx) {
          applied = false;
          break;
        }
        fx.started = true;
        fx.status = 'playing';
        break;
      }
      case 'btb.substitution': {
        const p = ev.payload as {
          sessionId: string;
          fixtureId: string;
          side: 'a' | 'b';
          playerId: string;
        };
        const s = sessionOf(ev, p.sessionId);
        const fx = s?.btb?.fixtures.find((f) => f.id === p.fixtureId);
        if (!s || !fx) {
          applied = false;
          break;
        }
        if (fx.started) {
          applied = false;
          reject(ev, 'wrong-phase', 'That fixture has already begun — no substitutions.');
          break;
        }
        if (p.side === 'a') fx.playerAId = p.playerId;
        else fx.playerBId = p.playerId;
        break;
      }
      case 'btb.fixture-draw-generated': {
        const p = ev.payload as {
          sessionId: string;
          fixtureId: string;
          draw: NonNullable<Session['draw']>;
        };
        const s = sessionOf(ev, p.sessionId);
        const fx = s?.btb?.fixtures.find((f) => f.id === p.fixtureId);
        if (!s || !fx) {
          applied = false;
          break;
        }
        fx.draw = p.draw;
        if (ev.animation) s.animation = { ...ev.animation };
        break;
      }
      case 'btb.fixture-battle-recorded': {
        const p = ev.payload as {
          sessionId: string;
          fixtureId: string;
          battleId: string;
          winnerSide: 'a' | 'b';
          winnerFighterId?: string;
          loserFighterId?: string;
          finish?: BattleResult['finish'];
        };
        const s = sessionOf(ev, p.sessionId);
        const fx = s?.btb?.fixtures.find((f) => f.id === p.fixtureId);
        if (!s || !fx) {
          applied = false;
          break;
        }
        if (fx.status === 'complete') {
          applied = false;
          reject(ev, 'wrong-phase', 'That fixture is finished — reopen it first.');
          break;
        }
        if (fx.battles.some((b) => b.id === p.battleId)) {
          applied = false;
          reject(ev, 'already-taken');
          break;
        }
        const before = scoreFixture(fx);
        if (before.decided) {
          applied = false;
          reject(ev, 'wrong-phase', 'That fixture is already decided at 2 wins.');
          break;
        }
        fx.started = true;
        fx.battles.push({
          id: p.battleId,
          index: fx.battles.length,
          slot: fx.battles.length,
          winnerSide: p.winnerSide,
          ...(p.winnerFighterId ? { winnerFighterId: p.winnerFighterId } : {}),
          ...(p.loserFighterId ? { loserFighterId: p.loserFighterId } : {}),
          ...(p.finish ? { finish: p.finish } : {}),
          voided: false,
          recordedAt: at,
        });
        const after = scoreFixture(fx);
        fx.winsA = after.winsA;
        fx.winsB = after.winsB;
        fx.status = after.decided ? 'awaiting-result' : 'playing';
        refreshBtb(s);
        break;
      }
      case 'btb.fixture-completed': {
        const p = ev.payload as { sessionId: string; fixtureId: string; winnerSide: 'a' | 'b' };
        const s = sessionOf(ev, p.sessionId);
        const fx = s?.btb?.fixtures.find((f) => f.id === p.fixtureId);
        if (!s || !fx) {
          applied = false;
          break;
        }
        if (fx.status === 'complete') {
          applied = false;
          reject(ev, 'already-taken');
          break;
        }
        fx.status = 'complete';
        fx.winnerSide = p.winnerSide;
        refreshBtb(s);
        const match = matchFromFixture(s, fx, at);
        if (match) {
          state.matches[match.id] = match;
          const loserId =
            match.winnerPlayerId === match.playerAId ? match.playerBId : match.playerAId;
          applyStreaks(state, match.winnerPlayerId, loserId);
        }
        break;
      }
      case 'btb.fixture-reopened': {
        const p = ev.payload as { sessionId: string; fixtureId: string };
        const s = sessionOf(ev, p.sessionId);
        const fx = s?.btb?.fixtures.find((f) => f.id === p.fixtureId);
        if (!s || !fx) {
          applied = false;
          break;
        }
        fx.status = 'playing';
        delete fx.winnerSide;
        delete state.matches[`ma_fx_${fx.id}`];
        refreshBtb(s);
        break;
      }
      case 'btb.tiebreak-resolved': {
        const p = ev.payload as {
          sessionId: string;
          method: 'battle-wins' | 'captain-duel';
          winnerSide: 'a' | 'b';
        };
        const s = sessionOf(ev, p.sessionId);
        if (!s || !s.btb) {
          applied = false;
          break;
        }
        s.btb.tiebreak = p.method;
        s.winnerSide = p.winnerSide;
        break;
      }

      // ── battles ─────────────────────────────────────────────────────────
      case 'battle.recorded':
      case 'battle.corrected': {
        const p = ev.payload as {
          sessionId: string;
          battleId: string;
          slot?: number;
          winnerSide: 'a' | 'b' | 'draw';
          winnerFighterId?: string;
          loserFighterId?: string;
          finish?: BattleResult['finish'];
          note?: string;
          stage?: string;
        };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        const existingIdx = s.battles.findIndex((b) => b.id === p.battleId);
        if (ev.type === 'battle.recorded') {
          if (existingIdx !== -1) {
            applied = false;
            reject(ev, 'already-taken');
            break;
          }
          const before = scoreSession(s);
          if (before.decided) {
            applied = false;
            reject(ev, 'wrong-phase', 'This battle is already decided.');
            break;
          }
        }
        const entry: BattleResult = {
          id: p.battleId,
          index: existingIdx === -1 ? s.battles.length : (s.battles[existingIdx]?.index ?? 0),
          slot: p.slot ?? (existingIdx === -1 ? s.battles.length : (s.battles[existingIdx]?.slot ?? 0)),
          winnerSide: p.winnerSide,
          ...(p.winnerFighterId ? { winnerFighterId: p.winnerFighterId } : {}),
          ...(p.loserFighterId ? { loserFighterId: p.loserFighterId } : {}),
          ...(p.finish ? { finish: p.finish } : {}),
          ...(p.note ? { note: p.note } : {}),
          ...(p.stage ? { stage: p.stage } : {}),
          voided: false,
          recordedAt: at,
        };
        if (existingIdx === -1) s.battles.push(entry);
        else s.battles[existingIdx] = entry;
        if (s.phase !== 'scoring' && s.phase !== 'complete') s.phase = 'scoring';
        refreshSession(s);
        break;
      }
      case 'battle.voided': {
        const p = ev.payload as { sessionId: string; battleId: string };
        const s = sessionOf(ev, p.sessionId);
        if (!s) {
          applied = false;
          break;
        }
        const b = s.battles.find((x) => x.id === p.battleId);
        if (!b) {
          applied = false;
          reject(ev, 'unknown-target', 'That battle is no longer on the board.');
          break;
        }
        b.voided = true;
        refreshSession(s);
        break;
      }

      // ── match corrections ───────────────────────────────────────────────
      case 'match.voided':
      case 'match.restored':
        // Handled by the pass-1 sets, applied below after the loop.
        break;

      case 'undo.committed':
      case 'ranked.ban-undone':
        // Pure compensating markers; their effect is the pass-1 neutralisation.
        break;

      default:
        applied = false;
        reject(ev, 'invalid', 'Unrecognised action.');
        break;
    }

    if (applied) {
      appliedIds.add(ev.id);
      bumpRevision(state, ev);
    }
  }

  for (const id of voidedMatches) {
    const m = state.matches[id];
    if (m) m.voided = true;
  }
  for (const evId of voidedBattleEvents) {
    void evId; // battle voiding is applied via `battle.voided` above
  }

  // Final pass: keep every session's derived score consistent with its battles.
  for (const s of Object.values(state.sessions)) {
    if (s.mode === 'btb') refreshBtb(s);
    else refreshSession(s);
  }

  return { state, rejections, appliedIds };
}

export { powerOfTier };
