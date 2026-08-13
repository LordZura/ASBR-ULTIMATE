// ─────────────────────────────────────────────────────────────────────────────
// The shared event log.
//
// Every meaningful action is ONE immutable row. Nothing is ever rewritten or
// deleted: corrections and undos are compensating events that reference the
// original. That is what lets any device rebuild identical state from scratch,
// and what makes "who tapped first" answerable rather than a guess.
// ─────────────────────────────────────────────────────────────────────────────

import type {
  Alignment,
  AlgorithmId,
  BtbTeam,
  DrawRecord,
  FighterSource,
  FinishMethod,
  ModeId,
  OwnershipGroup,
  RandomizerFilters,
  ScoringMode,
  SessionPhase,
  SharedSettings,
  TierValue,
} from '@/domain/types';

export type AggregateType = 'system' | 'settings' | 'player' | 'session' | 'match';

export type AnimationDescriptor = {
  id: string;
  kind: string;
  seed: string;
  startsAt: string;
  durationMs: number;
};

/** Payload shape per event type. The reducer switches exhaustively over these. */
export type EventPayloadMap = {
  // ── system ────────────────────────────────────────────────────────────────
  'system.initialized': { note?: string };

  // ── players ───────────────────────────────────────────────────────────────
  'player.created': { playerId: string; name: string; color: string };
  'player.renamed': { playerId: string; name: string };
  'player.recolored': { playerId: string; color: string };
  'player.archived': { playerId: string };
  'player.restored': { playerId: string };

  // ── shared settings & roster ──────────────────────────────────────────────
  'settings.changed': { patch: Partial<SharedSettings> };
  'fighter.tier-changed': { fighterId: string; tierValue: TierValue };
  'fighter.tiers-restored': { scope: 'all' };
  'fighter.alignment-changed': { fighterId: string; alignment: Alignment };
  'fighter.enabled-changed': { fighterId: string; enabled: boolean };
  'fighter.ownership-toggled': { group: OwnershipGroup; disabled: boolean };

  // ── session lifecycle ─────────────────────────────────────────────────────
  'session.created': {
    sessionId: string;
    mode: ModeId;
    algorithm: AlgorithmId;
    scoring: ScoringMode;
    teamSize: number;
    filters: RandomizerFilters;
    tierSnapshot: Record<string, TierValue>;
  };
  'session.activated': { sessionId: string };
  'session.phase-changed': { sessionId: string; phase: SessionPhase };
  'session.cancelled': { sessionId: string };
  'session.completed': { sessionId: string; winnerSide: 'a' | 'b' | null };
  'session.reopened': { sessionId: string };
  'session.participants-selected': {
    sessionId: string;
    playerAId: string | null;
    playerBId: string | null;
  };
  'session.settings-changed': {
    sessionId: string;
    patch: Partial<{
      algorithm: AlgorithmId;
      scoring: ScoringMode;
      teamSize: number;
      filters: RandomizerFilters;
    }>;
  };

  // ── draws ─────────────────────────────────────────────────────────────────
  'draw.generated': { sessionId: string; draw: DrawRecord };
  'draw.fighter-locked': { sessionId: string; side: 'a' | 'b'; fighterId: string; locked: boolean };
  'draw.slot-rerolled': { sessionId: string; side: 'a' | 'b'; slot: number; draw: DrawRecord };
  'draw.accepted': { sessionId: string; draw: DrawRecord };
  'draw.reset': { sessionId: string };

  // ── ordering ──────────────────────────────────────────────────────────────
  'order.committed': { sessionId: string; side: 'a' | 'b'; order: string[] };
  'order.cleared': { sessionId: string; side: 'a' | 'b' };

  // ── ranked ────────────────────────────────────────────────────────────────
  /** Seeds the ban order. The first side is randomized ONCE, here, by the
   *  initiating device — the reducer itself must stay pure. */
  'ranked.initialized': { sessionId: string; firstBanSide: 'a' | 'b'; assistsEnabled: boolean };
  'ranked.ban-committed': { sessionId: string; side: 'a' | 'b'; fighterId: string; index: number };
  'ranked.ban-undone': { sessionId: string; undoesEventId: string };
  'ranked.selection-set': {
    sessionId: string;
    gameIndex: number;
    side: 'a' | 'b';
    mainId: string | null;
    assistId: string | null;
    locked: boolean;
  };
  'ranked.selection-revealed': { sessionId: string; gameIndex: number };
  'ranked.set-completed': {
    sessionId: string;
    winnerSide: 'a' | 'b';
    outcome: 'normal' | 'forfeit' | 'no-contest';
  };

  // ── draft ─────────────────────────────────────────────────────────────────
  'draft.pool-generated': { sessionId: string; draw: DrawRecord; firstSide: 'a' | 'b' };
  'draft.first-side-set': { sessionId: string; firstSide: 'a' | 'b' };
  'draft.pick-committed': { sessionId: string; side: 'a' | 'b'; fighterId: string; index: number };
  'draft.reset': { sessionId: string };

  // ── part war / hero-villain / mirror ──────────────────────────────────────
  'partwar.sources-set': {
    sessionId: string;
    sourceA: FighterSource | null;
    sourceB: FighterSource | null;
  };
  'herovillain.sides-set': { sessionId: string; sideAAlignment: Alignment; sideBAlignment: Alignment };
  'mirror.settings-changed': { sessionId: string; scrambledOrder: boolean };

  // ── better team battle ────────────────────────────────────────────────────
  'btb.configured': {
    sessionId: string;
    size: 2 | 3 | 4;
    fullTracker: boolean;
    regenerateEachBattle: boolean;
  };
  'btb.teams-assigned': { sessionId: string; teamA: BtbTeam; teamB: BtbTeam };
  'btb.fixtures-set': {
    sessionId: string;
    fixtures: { id: string; playerAId: string; playerBId: string }[];
  };
  'btb.fixture-started': { sessionId: string; fixtureId: string };
  'btb.fixture-battle-recorded': {
    sessionId: string;
    fixtureId: string;
    battleId: string;
    winnerSide: 'a' | 'b';
    winnerFighterId?: string;
    loserFighterId?: string;
    finish?: FinishMethod;
  };
  'btb.fixture-draw-generated': { sessionId: string; fixtureId: string; draw: DrawRecord };
  'btb.fixture-completed': { sessionId: string; fixtureId: string; winnerSide: 'a' | 'b' };
  'btb.fixture-reopened': { sessionId: string; fixtureId: string };
  'btb.substitution': {
    sessionId: string;
    fixtureId: string;
    side: 'a' | 'b';
    playerId: string;
  };
  'btb.tiebreak-resolved': {
    sessionId: string;
    method: 'battle-wins' | 'captain-duel';
    winnerSide: 'a' | 'b';
  };

  // ── battles & corrections ─────────────────────────────────────────────────
  'battle.recorded': {
    sessionId: string;
    battleId: string;
    slot: number;
    winnerSide: 'a' | 'b' | 'draw';
    winnerFighterId?: string;
    loserFighterId?: string;
    finish?: FinishMethod;
    note?: string;
    stage?: string;
  };
  'battle.corrected': {
    sessionId: string;
    battleId: string;
    correctsEventId: string;
    winnerSide: 'a' | 'b' | 'draw';
    winnerFighterId?: string;
    loserFighterId?: string;
    finish?: FinishMethod;
    note?: string;
  };
  'battle.voided': { sessionId: string; battleId: string; voidsEventId: string };

  // ── match-level corrections ───────────────────────────────────────────────
  'match.voided': { matchId: string; voidsEventId: string; reason?: string };
  'match.restored': { matchId: string };

  // ── shared undo ───────────────────────────────────────────────────────────
  'undo.committed': { undoesEventId: string; sessionId?: string; description: string };
};

export type EventType = keyof EventPayloadMap;

export type SharedEvent<T extends EventType = EventType> = {
  schemaVersion: 2;
  id: string;
  roomId: 'main';
  aggregateType: AggregateType;
  aggregateId: string;
  type: T;
  actorDeviceId: string;
  clientCreatedAt: string;
  expectedRevision?: number;
  payload: EventPayloadMap[T];
  animation?: AnimationDescriptor;
  /** Authoritative server time, filled in from the row's `updated_at`. */
  serverAt?: string;
  /** The row key this event was stored under. Used as the sort tiebreaker. */
  key?: string;
};

export type AnyEvent = { [K in EventType]: SharedEvent<K> }[EventType];

export const EVENT_KEY_PREFIX = 'asbr:v2:event:main:';

export function eventKey(id: string): string {
  return `${EVENT_KEY_PREFIX}${id}`;
}

/**
 * Canonical ordering: server time first, then key. Realtime delivery order is
 * never trusted — two devices that received the same rows in different orders
 * must still reduce to the same state.
 */
export function compareEvents(a: SharedEvent, b: SharedEvent): number {
  const ta = a.serverAt ?? a.clientCreatedAt;
  const tb = b.serverAt ?? b.clientCreatedAt;
  if (ta !== tb) return ta < tb ? -1 : 1;
  const ka = a.key ?? eventKey(a.id);
  const kb = b.key ?? eventKey(b.id);
  if (ka === kb) return 0;
  return ka < kb ? -1 : 1;
}

export function sortEvents(events: SharedEvent[]): SharedEvent[] {
  return events.slice().sort(compareEvents);
}

/** Merge two event lists, de-duplicating by id and keeping canonical order. */
export function mergeEvents(...lists: SharedEvent[][]): SharedEvent[] {
  const byId = new Map<string, SharedEvent>();
  for (const list of lists) {
    for (const ev of list) {
      const existing = byId.get(ev.id);
      // A row that arrived with a server timestamp always beats the optimistic
      // local copy of the same event.
      if (!existing || (!existing.serverAt && ev.serverAt)) byId.set(ev.id, ev);
    }
  }
  return sortEvents([...byId.values()]);
}

export function isSharedEvent(value: unknown): value is SharedEvent {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<SharedEvent>;
  return (
    v.schemaVersion === 2 &&
    typeof v.id === 'string' &&
    typeof v.type === 'string' &&
    typeof v.aggregateId === 'string' &&
    typeof v.actorDeviceId === 'string' &&
    !!v.payload &&
    typeof v.payload === 'object'
  );
}
