// ─────────────────────────────────────────────────────────────────────────────
// ASBR ULTIMATE — canonical domain vocabulary.
//
// Terminology is deliberate and used everywhere (code, DB payloads, UI copy):
//   Player  — a real human in the friend group.
//   Fighter — a playable ASBR character.
//   Battle  — one result produced by actually playing the game.
//   Set     — several battles between two players.
//   Fighter Team — the (normally three) fighters assigned to one player.
//   Fixture — one paired human matchup inside a Better Team Battle.
//   Session — the currently active mode workflow.
//   Event   — one immutable synchronized application action.
//
// "player" and "fighter" are never interchangeable.
// ─────────────────────────────────────────────────────────────────────────────

export const ROOM_ID = 'main' as const;
export type RoomId = typeof ROOM_ID;

// ── Fighters ────────────────────────────────────────────────────────────────

/** Stored tier value. Lower is stronger. Inherited from the group's old sheet. */
export type TierValue = 1 | 3 | 5 | 7 | 9 | 10;

/** JoJo Part, or `baoh` for the guest fighter who belongs to no Part. */
export type FighterSource = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 'baoh';

export type Alignment = 'hero' | 'villain' | 'neutral';

export type OwnershipGroup = 'base' | 'free-update' | 'dlc';

export type AssistMetadata = {
  available: boolean;
  assaultUses?: number;
  reversalUses?: number;
};

export type Fighter = {
  id: string;
  name: string;
  aliases: string[];
  source: FighterSource;
  sourceTitle: string;
  tierValue: TierValue;
  alignment: Alignment;
  imageUrl?: string;
  localImagePath?: string;
  enabled: boolean;
  ownershipGroup: OwnershipGroup;
  assistMetadata?: AssistMetadata;
  /**
   * Portrait focal point as a CSS `object-position` percentage pair. Keeps the
   * face on screen across phone / desktop / ultrawide / TV crops.
   */
  focal?: { x: number; y: number };
};

/** Per-fighter overrides that live in shared state, layered over the static data. */
export type FighterOverride = {
  tierValue?: TierValue;
  alignment?: Alignment;
  enabled?: boolean;
};

// ── Players ─────────────────────────────────────────────────────────────────

export type Player = {
  id: string;
  name: string;
  color: string;
  createdAt: string;
  archived: boolean;
  /** Per-tier Comeback luck meters, keyed by the protected tier value (5/3/1). */
  luck: LuckMeters;
  /** Consecutive accepted battle losses, used by the Comeback loss-streak bonus. */
  lossStreak: number;
  /** fighterId → times this fighter appeared in an ACCEPTED Comeback team. */
  pulls: Record<string, number>;
};

/** Luck accumulators for the three protected tiers: 5 Strong, 3 Very Strong, 1 OP. */
export type LuckMeters = Record<number, number>;

// ── Modes ───────────────────────────────────────────────────────────────────

export type ModeId =
  | 'standard'
  | 'btb'
  | 'ranked'
  | 'part-war'
  | 'hero-villain'
  | 'draft'
  | 'mirror';

export type AlgorithmId = 'balanced' | 'chaos' | 'comeback';

export type ScoringMode = 'total-points' | 'knockout';

export type FinishMethod =
  | 'normal'
  | 'hha'
  | 'gha'
  | 'time-up'
  | 'perfect'
  | 'double-ko';

export type PresentationPreset = 'quick' | 'showtime';

// ── Randomizer contracts ────────────────────────────────────────────────────

export type RandomizerFilters = {
  /** Restrict to these sources; empty means "any enabled source". */
  sources: FighterSource[];
  /** Restrict to these tier values; empty means "any tier". */
  tiers: TierValue[];
  /** Fighters excluded from the whole draw. */
  excluded: string[];
  /** Fighters excluded from side A / side B only. */
  excludedA: string[];
  excludedB: string[];
  /** Restrict to these ownership groups; empty means all. */
  ownership: OwnershipGroup[];
  alignmentA?: Alignment;
  alignmentB?: Alignment;
};

export const EMPTY_FILTERS: RandomizerFilters = {
  sources: [],
  tiers: [],
  excluded: [],
  excludedA: [],
  excludedB: [],
  ownership: [],
};

/**
 * A frozen, fully reproducible record of one generated result. Everything the
 * draw depended on is captured here so the result can be re-derived, audited and
 * replayed on a device that joined later — and so later tier edits never rewrite
 * history.
 */
export type DrawRecord = {
  algorithm: AlgorithmId;
  algorithmVersion: number;
  seed: string;
  eligibleFighterIds: string[];
  tierSnapshot: Record<string, TierValue>;
  settingsSnapshot: ComebackConfig;
  teamA: string[];
  teamB: string[];
  generatedAt: string;
  /** Balanced only — the two power totals, shown after the reveal. */
  powerA?: number;
  powerB?: number;
  /** Comeback only — per-side pity diagnostics. */
  comeback?: ComebackDiagnostics;
  /** Draft only — the shared face-up pool. */
  pool?: string[];
  /** Mirror only — the single shared lineup. */
  shared?: string[];
};

export type ComebackDiagnostics = {
  a: ComebackSideDiagnostics;
  b: ComebackSideDiagnostics;
};

export type ComebackSideDiagnostics = {
  playerId: string;
  /** Tier odds actually used for this draw, keyed by tier value. */
  odds: Record<number, number>;
  luckBefore: LuckMeters;
  luckAfter: LuckMeters;
  lossStreak: number;
  guaranteeArmed: boolean;
  guaranteeHonored: boolean;
  guaranteeNote?: string;
};

export type ComebackConfig = {
  /** Whole-tier baseline probabilities, keyed by tier value. Normalized on use. */
  baseTierProbability: Record<number, number>;
  luckBoost: Record<number, number>;
  luckGain: Record<number, number>;
  luckCap: number;
  guaranteeThreshold: number;
  hitRetainFraction: number;
  lossStreakMultiplier: Record<number, number>;
  lossStreakCap: number;
};

// ── Sessions ────────────────────────────────────────────────────────────────

export type SessionPhase =
  | 'setup'
  | 'ban'
  | 'select'
  | 'draft'
  | 'order'
  | 'reveal'
  | 'scoring'
  | 'complete'
  | 'cancelled';

/** One recorded battle inside a session (a single game of ASBR). */
export type BattleResult = {
  id: string;
  index: number;
  /** Total Points: which slot pairing this was. Knockout: sequence number. */
  slot: number;
  winnerSide: 'a' | 'b' | 'draw';
  winnerFighterId?: string;
  loserFighterId?: string;
  finish?: FinishMethod;
  note?: string;
  stage?: string;
  voided: boolean;
  recordedAt: string;
};

export type FixtureStatus = 'ready' | 'playing' | 'awaiting-result' | 'complete';

export type BtbFixture = {
  id: string;
  index: number;
  playerAId: string;
  playerBId: string;
  status: FixtureStatus;
  /** Battle wins inside this best-of-3 fixture. */
  winsA: number;
  winsB: number;
  /** Optional per-battle fighter records when the full tracker is used. */
  battles: BattleResult[];
  draw?: DrawRecord;
  winnerSide?: 'a' | 'b';
  /** Locked once the fixture starts, so substitutions are rejected afterwards. */
  started: boolean;
};

export type BtbTeam = {
  name: string;
  color: string;
  playerIds: string[];
  captainId: string | null;
};

export type RankedBan = {
  fighterId: string;
  bySide: 'a' | 'b';
  index: number;
};

export type RankedGameSelection = {
  gameIndex: number;
  a: { mainId: string | null; assistId: string | null; locked: boolean };
  b: { mainId: string | null; assistId: string | null; locked: boolean };
  revealed: boolean;
};

export type DraftPick = {
  fighterId: string;
  side: 'a' | 'b';
  index: number;
};

export type AnimationCue = {
  id: string;
  kind: string;
  seed: string;
  /** ISO time on the *server* clock at which every device should start. */
  startsAt: string;
  durationMs: number;
};

export type Session = {
  id: string;
  mode: ModeId;
  createdAt: string;
  completedAt?: string;
  phase: SessionPhase;
  algorithm: AlgorithmId;
  scoring: ScoringMode;
  teamSize: number;
  filters: RandomizerFilters;

  /** Two-player modes. */
  playerAId: string | null;
  playerBId: string | null;

  /** The frozen tier map this session was created with. */
  tierSnapshot: Record<string, TierValue>;

  draw?: DrawRecord;
  /** Fighters the user pinned before a reroll. */
  lockedA: string[];
  lockedB: string[];
  /** Confirmed fighter order (Knockout / post-draft / scrambled Mirror). */
  orderA?: string[];
  orderB?: string[];
  orderCommittedA: boolean;
  orderCommittedB: boolean;

  battles: BattleResult[];
  winnerSide?: 'a' | 'b';
  scoreA: number;
  scoreB: number;

  /** Mode-specific state. */
  ranked?: {
    bans: RankedBan[];
    banOrder: ('a' | 'b')[];
    firstBanSide: 'a' | 'b';
    selections: RankedGameSelection[];
    assistsEnabled: boolean;
    eloApplied: boolean;
    eloDelta?: { a: number; b: number; beforeA: number; beforeB: number };
    outcome?: 'normal' | 'forfeit' | 'no-contest';
  };
  btb?: {
    size: 2 | 3 | 4;
    teamA: BtbTeam;
    teamB: BtbTeam;
    fixtures: BtbFixture[];
    pointsA: number;
    pointsB: number;
    tiebreak?: 'battle-wins' | 'captain-duel';
    fullTracker: boolean;
    regenerateEachBattle: boolean;
  };
  partWar?: { sourceA: FighterSource | null; sourceB: FighterSource | null };
  heroVillain?: { sideAAlignment: Alignment; sideBAlignment: Alignment };
  draft?: {
    pool: string[];
    picks: DraftPick[];
    order: ('a' | 'b')[];
    firstSide: 'a' | 'b';
    locked: boolean;
  };
  mirror?: { shared: string[]; scrambledOrder: boolean };

  animation?: AnimationCue;
  /** Human-readable trail of what happened, for the history detail view. */
  log: { at: string; text: string }[];
};

// ── Completed matches (the immutable record used by statistics) ─────────────

export type Match = {
  id: string;
  sessionId: string;
  mode: ModeId;
  algorithm: AlgorithmId;
  scoring: ScoringMode;
  playedAt: string;
  playerAId: string;
  playerBId: string;
  teamA: string[];
  teamB: string[];
  scoreA: number;
  scoreB: number;
  winnerPlayerId: string | null;
  battles: BattleResult[];
  bans: string[];
  draftPool: string[];
  voided: boolean;
  /** Ranked only. Elo is recomputed chronologically, never trusted from here. */
  ranked?: { outcome: 'normal' | 'forfeit' | 'no-contest' };
  /** BTB fixtures roll up into one Match per fixture, tagged with the event. */
  btbEventId?: string;
  btbTeamSide?: 'a' | 'b';
  note?: string;
};

// ── Shared settings ─────────────────────────────────────────────────────────

export type SharedSettings = {
  defaultTeamSize: number;
  defaultAlgorithm: AlgorithmId;
  defaultScoring: ScoringMode;
  rankedAssistsEnabled: boolean;
  rivalryMinimum: number;
  comeback: ComebackConfig;
  fighterOverrides: Record<string, FighterOverride>;
  /** Ownership groups excluded from every randomizer (e.g. un-owned DLC). */
  disabledOwnership: OwnershipGroup[];
};

// ── Canonical reduced state ─────────────────────────────────────────────────

export type CanonicalState = {
  settings: SharedSettings;
  players: Record<string, Player>;
  activeSessionId: string | null;
  sessions: Record<string, Session>;
  matches: Record<string, Match>;
  /**
   * Per-aggregate revision counters. An event may carry `expectedRevision`; if
   * it no longer matches, the event lost a race and is dropped. This is a
   * consistency guard for concurrent taps, not a permission system.
   */
  revisions: Record<string, number>;
};

export type ConnectionStatus =
  | 'CONNECTING'
  | 'LIVE'
  | 'SAVING'
  | 'RESYNCING'
  | 'OFFLINE'
  | 'ERROR';
