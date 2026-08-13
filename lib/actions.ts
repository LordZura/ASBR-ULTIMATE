'use client';

// ─────────────────────────────────────────────────────────────────────────────
// Every shared mutation in the app goes through here.
//
// The pattern is always the same: compute the outcome LOCALLY with the pure
// domain code, then persist it as ONE event. The result — including anything
// random — is decided once, by the device that pressed the button, and every
// other device replays it. Nothing re-rolls on arrival.
// ─────────────────────────────────────────────────────────────────────────────

import { FIGHTERS, fighterById } from '@/data/fighters';
import { createRng, newSeed } from '@/domain/rng';
import {
  newBattleId,
  newFixtureId,
  newPlayerId,
  newSessionId,
} from '@/domain/ids';
import {
  draw as runDraw,
  drawDraftPool,
  drawMirror,
  resolveRoster,
  type DrawContext,
  type DrawOutcome,
} from '@/domain/randomizer';
import { cloneComebackConfig } from '@/domain/randomizer/config';
import { partWarAvailability, pickTwoParts, buildFixturePairs } from '@/domain/rules';
import type {
  Alignment,
  AlgorithmId,
  BtbTeam,
  CanonicalState,
  DrawRecord,
  Fighter,
  FighterSource,
  FinishMethod,
  ModeId,
  OwnershipGroup,
  RandomizerFilters,
  ScoringMode,
  Session,
  SharedSettings,
  TierValue,
} from '@/domain/types';
import { EMPTY_FILTERS } from '@/domain/types';
import { REVEAL_LEAD_MS, scheduleAt, serverNowIso } from '@/lib/sync/clock';
import { syncEngine, type AppendResult } from '@/lib/sync/engine';
import { toast } from '@/lib/store';

const engine = () => syncEngine();

/** Player colours — distinct hues that survive the halftone/ink treatment. */
export const PLAYER_COLORS = [
  '#FFC02E',
  '#3FC8E4',
  '#FF4D6D',
  '#8CE05C',
  '#B36BFF',
  '#FF8A3D',
  '#4DD6B0',
  '#F45BD1',
];

function report(result: AppendResult): boolean {
  if (result.ok) return true;
  toast(result.conflict ? 'warn' : 'error', result.message);
  return false;
}

// ── roster helpers ──────────────────────────────────────────────────────────

export function currentRoster(state: CanonicalState): Fighter[] {
  return resolveRoster(state.settings);
}

/**
 * The roster AS THIS SESSION SAW IT. Tier edits made mid-session must not
 * retroactively change a draw that already happened, so every session carries a
 * frozen tier map and we re-apply it here.
 */
export function sessionRoster(state: CanonicalState, session: Session): Fighter[] {
  const base = resolveRoster(state.settings);
  return base.map((f) => ({
    ...f,
    tierValue: session.tierSnapshot[f.id] ?? f.tierValue,
  }));
}

function revision(aggregateId: string): number {
  return engine().revisionOf('session', aggregateId);
}

// ── system / players ────────────────────────────────────────────────────────

export async function createPlayer(name: string): Promise<string | null> {
  const trimmed = name.trim();
  if (!trimmed) {
    toast('warn', 'Give the player a name first.');
    return null;
  }
  const state = engine().snapshot().state;
  const taken = Object.values(state.players).filter((p) => !p.archived).length;
  const playerId = newPlayerId();
  const color = PLAYER_COLORS[taken % PLAYER_COLORS.length] as string;
  const ok = report(
    await engine().append(
      'player.created',
      { playerId, name: trimmed, color },
      { aggregateType: 'player', aggregateId: playerId },
    ),
  );
  return ok ? playerId : null;
}

export async function renamePlayer(playerId: string, name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) return;
  report(
    await engine().append(
      'player.renamed',
      { playerId, name: trimmed },
      { aggregateType: 'player', aggregateId: playerId },
    ),
  );
}

export async function recolorPlayer(playerId: string, color: string): Promise<void> {
  report(
    await engine().append(
      'player.recolored',
      { playerId, color },
      { aggregateType: 'player', aggregateId: playerId },
    ),
  );
}

export async function archivePlayer(playerId: string): Promise<void> {
  report(
    await engine().append(
      'player.archived',
      { playerId },
      { aggregateType: 'player', aggregateId: playerId },
    ),
  );
}

export async function restorePlayer(playerId: string): Promise<void> {
  report(
    await engine().append(
      'player.restored',
      { playerId },
      { aggregateType: 'player', aggregateId: playerId },
    ),
  );
}

// ── settings & roster editing ───────────────────────────────────────────────

export async function updateSettings(patch: Partial<SharedSettings>): Promise<void> {
  report(
    await engine().append(
      'settings.changed',
      { patch },
      { aggregateType: 'settings', aggregateId: 'global' },
    ),
  );
}

export async function setFighterTier(fighterId: string, tierValue: TierValue): Promise<void> {
  report(
    await engine().append(
      'fighter.tier-changed',
      { fighterId, tierValue },
      { aggregateType: 'settings', aggregateId: 'global' },
    ),
  );
}

export async function restoreTierDefaults(): Promise<void> {
  report(
    await engine().append(
      'fighter.tiers-restored',
      { scope: 'all' },
      { aggregateType: 'settings', aggregateId: 'global' },
    ),
  );
}

export async function setFighterAlignment(fighterId: string, alignment: Alignment): Promise<void> {
  report(
    await engine().append(
      'fighter.alignment-changed',
      { fighterId, alignment },
      { aggregateType: 'settings', aggregateId: 'global' },
    ),
  );
}

export async function setFighterEnabled(fighterId: string, enabled: boolean): Promise<void> {
  report(
    await engine().append(
      'fighter.enabled-changed',
      { fighterId, enabled },
      { aggregateType: 'settings', aggregateId: 'global' },
    ),
  );
}

export async function toggleOwnershipGroup(group: OwnershipGroup, disabled: boolean): Promise<void> {
  report(
    await engine().append(
      'fighter.ownership-toggled',
      { group, disabled },
      { aggregateType: 'settings', aggregateId: 'global' },
    ),
  );
}

// ── sessions ────────────────────────────────────────────────────────────────

export type CreateSessionOptions = {
  algorithm?: AlgorithmId;
  scoring?: ScoringMode;
  teamSize?: number;
  filters?: RandomizerFilters;
};

export async function createSession(
  mode: ModeId,
  options: CreateSessionOptions = {},
): Promise<string | null> {
  const state = engine().snapshot().state;
  const roster = currentRoster(state);
  const tierSnapshot: Record<string, TierValue> = {};
  for (const f of roster) tierSnapshot[f.id] = f.tierValue;

  const sessionId = newSessionId();
  const teamSize = options.teamSize ?? state.settings.defaultTeamSize;
  const algorithm =
    mode === 'mirror' && (options.algorithm ?? state.settings.defaultAlgorithm) === 'comeback'
      ? 'balanced' // Comeback is meaningless when both sides get the same lineup.
      : (options.algorithm ?? state.settings.defaultAlgorithm);

  const ok = report(
    await engine().append(
      'session.created',
      {
        sessionId,
        mode,
        algorithm,
        scoring: options.scoring ?? state.settings.defaultScoring,
        teamSize,
        filters: options.filters ?? { ...EMPTY_FILTERS },
        tierSnapshot,
      },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
  return ok ? sessionId : null;
}

export async function setParticipants(
  sessionId: string,
  playerAId: string | null,
  playerBId: string | null,
): Promise<void> {
  report(
    await engine().append(
      'session.participants-selected',
      { sessionId, playerAId, playerBId },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function updateSessionSettings(
  sessionId: string,
  patch: CreateSessionOptions,
): Promise<void> {
  report(
    await engine().append(
      'session.settings-changed',
      { sessionId, patch },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function setPhase(sessionId: string, phase: Session['phase']): Promise<void> {
  report(
    await engine().append(
      'session.phase-changed',
      { sessionId, phase },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function activateSession(sessionId: string): Promise<void> {
  report(
    await engine().append(
      'session.activated',
      { sessionId },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function cancelSession(sessionId: string): Promise<void> {
  report(
    await engine().append(
      'session.cancelled',
      { sessionId },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function reopenSession(sessionId: string): Promise<void> {
  report(
    await engine().append(
      'session.reopened',
      { sessionId },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function completeSession(sessionId: string): Promise<void> {
  const state = engine().snapshot().state;
  const session = state.sessions[sessionId];
  if (!session) return;
  report(
    await engine().append(
      'session.completed',
      { sessionId, winnerSide: session.winnerSide ?? null },
      { aggregateType: 'session', aggregateId: sessionId, expectedRevision: revision(sessionId) },
    ),
  );
}

// ── draws ───────────────────────────────────────────────────────────────────

function buildContext(
  state: CanonicalState,
  session: Session,
  overrides: Partial<DrawContext> = {},
): DrawContext {
  const roster = sessionRoster(state, session);
  const base: DrawContext = {
    algorithm: session.algorithm,
    seed: newSeed(),
    teamSize: session.teamSize,
    roster,
    filters: session.filters,
    config: cloneComebackConfig(state.settings.comeback),
    playerA: session.playerAId ? (state.players[session.playerAId] ?? null) : null,
    playerB: session.playerBId ? (state.players[session.playerBId] ?? null) : null,
    lockedA: session.lockedA,
    lockedB: session.lockedB,
    now: serverNowIso(),
    ...(session.mode === 'ranked' ? { bans: session.ranked?.bans.map((b) => b.fighterId) ?? [] } : {}),
  };

  if (session.mode === 'part-war' && session.partWar?.sourceA && session.partWar?.sourceB) {
    base.separatePools = {
      a: { sources: [session.partWar.sourceA] },
      b: { sources: [session.partWar.sourceB] },
    };
  }
  if (session.mode === 'hero-villain' && session.heroVillain) {
    base.separatePools = {
      a: { alignment: session.heroVillain.sideAAlignment },
      b: { alignment: session.heroVillain.sideBAlignment },
    };
  }
  return { ...base, ...overrides };
}

function animationFor(kind: string, seed: string, durationMs: number) {
  return {
    id: `an_${seed}`,
    kind,
    seed,
    // Scheduled ~1.5s ahead on the SHARED clock so every device has time to
    // receive the event and preload portraits before the reveal fires.
    startsAt: scheduleAt(REVEAL_LEAD_MS),
    durationMs,
  };
}

function handleOutcome(outcome: DrawOutcome): DrawRecord | null {
  if (!outcome.ok) {
    toast('warn', outcome.shortage.message);
    return null;
  }
  return outcome.record;
}

export async function generateDraw(sessionId: string): Promise<boolean> {
  const state = engine().snapshot().state;
  const session = state.sessions[sessionId];
  if (!session) return false;

  const ctx = buildContext(state, session);
  const outcome =
    session.mode === 'mirror'
      ? drawMirror(ctx)
      : session.mode === 'draft'
        ? drawDraftPool(ctx)
        : runDraw(ctx);

  const record = handleOutcome(outcome);
  if (!record) return false;

  if (session.mode === 'draft') {
    const rng = createRng(`${record.seed}|first`);
    const firstSide = rng.next() < 0.5 ? 'a' : 'b';
    return report(
      await engine().append(
        'draft.pool-generated',
        { sessionId, draw: record, firstSide },
        {
          aggregateType: 'session',
          aggregateId: sessionId,
          expectedRevision: revision(sessionId),
          animation: animationFor('draft-pool', record.seed, 2600),
        },
      ),
    );
  }

  return report(
    await engine().append(
      'draw.generated',
      { sessionId, draw: record },
      {
        aggregateType: 'session',
        aggregateId: sessionId,
        expectedRevision: revision(sessionId),
        animation: animationFor(
          session.mode === 'mirror' ? 'mirror-reveal' : 'team-reveal',
          record.seed,
          session.mode === 'mirror' ? 4200 : 5200,
        ),
      },
    ),
  );
}

export async function toggleLock(
  sessionId: string,
  side: 'a' | 'b',
  fighterId: string,
  locked: boolean,
): Promise<void> {
  report(
    await engine().append(
      'draw.fighter-locked',
      { sessionId, side, fighterId, locked },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

/** Reroll ONE slot by locking every other fighter for the duration of the draw. */
export async function rerollSlot(sessionId: string, side: 'a' | 'b', slot: number): Promise<boolean> {
  const state = engine().snapshot().state;
  const session = state.sessions[sessionId];
  if (!session?.draw) return false;

  const teamA = session.draw.teamA;
  const teamB = session.draw.teamB;
  const holdA = side === 'a' ? teamA.filter((_, i) => i !== slot) : teamA;
  const holdB = side === 'b' ? teamB.filter((_, i) => i !== slot) : teamB;

  const ctx = buildContext(state, session, {
    lockedA: holdA,
    lockedB: holdB,
    seed: newSeed(),
  });
  const record = handleOutcome(session.mode === 'mirror' ? drawMirror(ctx) : runDraw(ctx));
  if (!record) return false;

  return report(
    await engine().append(
      'draw.slot-rerolled',
      { sessionId, side, slot, draw: record },
      {
        aggregateType: 'session',
        aggregateId: sessionId,
        expectedRevision: revision(sessionId),
        animation: animationFor('slot-reroll', record.seed, 1400),
      },
    ),
  );
}

export async function acceptDraw(sessionId: string): Promise<boolean> {
  const state = engine().snapshot().state;
  const session = state.sessions[sessionId];
  if (!session?.draw) return false;
  return report(
    await engine().append(
      'draw.accepted',
      { sessionId, draw: session.draw },
      { aggregateType: 'session', aggregateId: sessionId, expectedRevision: revision(sessionId) },
    ),
  );
}

export async function resetDraw(sessionId: string): Promise<void> {
  report(
    await engine().append(
      'draw.reset',
      { sessionId },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function commitOrder(
  sessionId: string,
  side: 'a' | 'b',
  order: string[],
): Promise<void> {
  report(
    await engine().append(
      'order.committed',
      { sessionId, side, order },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function clearOrder(sessionId: string, side: 'a' | 'b'): Promise<void> {
  report(
    await engine().append(
      'order.cleared',
      { sessionId, side },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

// ── battles ─────────────────────────────────────────────────────────────────

export type RecordBattleInput = {
  slot: number;
  winnerSide: 'a' | 'b' | 'draw';
  winnerFighterId?: string;
  loserFighterId?: string;
  finish?: FinishMethod;
  note?: string;
  stage?: string;
};

export async function recordBattle(sessionId: string, input: RecordBattleInput): Promise<boolean> {
  return report(
    await engine().append(
      'battle.recorded',
      { sessionId, battleId: newBattleId(), ...input },
      { aggregateType: 'session', aggregateId: sessionId, expectedRevision: revision(sessionId) },
    ),
  );
}

export async function correctBattle(
  sessionId: string,
  battleId: string,
  correctsEventId: string,
  input: Omit<RecordBattleInput, 'slot'>,
): Promise<void> {
  report(
    await engine().append(
      'battle.corrected',
      { sessionId, battleId, correctsEventId, ...input },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function voidBattle(
  sessionId: string,
  battleId: string,
  voidsEventId: string,
): Promise<void> {
  report(
    await engine().append(
      'battle.voided',
      { sessionId, battleId, voidsEventId },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

/** Shared undo of the most recent reversible action in a session. */
export async function undoLast(sessionId: string): Promise<void> {
  const snap = engine().snapshot();
  const undoable = new Set([
    'battle.recorded',
    'ranked.ban-committed',
    'draft.pick-committed',
    'btb.fixture-battle-recorded',
    'order.committed',
  ]);
  const already = new Set(
    snap.events
      .filter((e) => e.type === 'undo.committed')
      .map((e) => (e.payload as { undoesEventId: string }).undoesEventId),
  );
  const target = [...snap.events]
    .reverse()
    .find(
      (e) =>
        undoable.has(e.type) &&
        !already.has(e.id) &&
        (e.payload as { sessionId?: string }).sessionId === sessionId,
    );

  if (!target) {
    toast('info', 'There is nothing left to undo in this session.');
    return;
  }
  report(
    await engine().append(
      'undo.committed',
      { undoesEventId: target.id, sessionId, description: target.type },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function voidMatch(matchId: string, reason?: string): Promise<void> {
  report(
    await engine().append(
      'match.voided',
      { matchId, voidsEventId: matchId, ...(reason ? { reason } : {}) },
      { aggregateType: 'match', aggregateId: matchId },
    ),
  );
}

export async function restoreMatch(matchId: string): Promise<void> {
  report(
    await engine().append(
      'match.restored',
      { matchId },
      { aggregateType: 'match', aggregateId: matchId },
    ),
  );
}

// ── ranked ──────────────────────────────────────────────────────────────────

export async function initializeRanked(sessionId: string): Promise<boolean> {
  const state = engine().snapshot().state;
  // Who bans first is decided once, here, and shared — not re-rolled per device.
  const firstBanSide = createRng(newSeed()).next() < 0.5 ? 'a' : 'b';
  return report(
    await engine().append(
      'ranked.initialized',
      { sessionId, firstBanSide, assistsEnabled: state.settings.rankedAssistsEnabled },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function commitBan(
  sessionId: string,
  side: 'a' | 'b',
  fighterId: string,
): Promise<boolean> {
  const state = engine().snapshot().state;
  const session = state.sessions[sessionId];
  if (!session?.ranked) return false;
  return report(
    await engine().append(
      'ranked.ban-committed',
      { sessionId, side, fighterId, index: session.ranked.bans.length },
      { aggregateType: 'session', aggregateId: sessionId, expectedRevision: revision(sessionId) },
    ),
  );
}

export async function undoLastBan(sessionId: string): Promise<void> {
  const snap = engine().snapshot();
  const session = snap.state.sessions[sessionId];
  if (!session?.ranked || session.ranked.bans.length === 0) {
    toast('info', 'There are no bans to undo.');
    return;
  }
  if (session.battles.length > 0) {
    toast('warn', 'Battles have been scored — bans can no longer be undone.');
    return;
  }
  const undone = new Set(
    snap.events
      .filter((e) => e.type === 'ranked.ban-undone')
      .map((e) => (e.payload as { undoesEventId: string }).undoesEventId),
  );
  const target = [...snap.events]
    .reverse()
    .find(
      (e) =>
        e.type === 'ranked.ban-committed' &&
        !undone.has(e.id) &&
        (e.payload as { sessionId: string }).sessionId === sessionId,
    );
  if (!target) return;
  report(
    await engine().append(
      'ranked.ban-undone',
      { sessionId, undoesEventId: target.id },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function setRankedSelection(
  sessionId: string,
  gameIndex: number,
  side: 'a' | 'b',
  mainId: string | null,
  assistId: string | null,
  locked: boolean,
): Promise<void> {
  report(
    await engine().append(
      'ranked.selection-set',
      { sessionId, gameIndex, side, mainId, assistId, locked },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function completeRankedSet(
  sessionId: string,
  winnerSide: 'a' | 'b',
  outcome: 'normal' | 'forfeit' | 'no-contest' = 'normal',
): Promise<void> {
  const ok = report(
    await engine().append(
      'ranked.set-completed',
      { sessionId, winnerSide, outcome },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
  if (ok) await completeSession(sessionId);
}

// ── draft ───────────────────────────────────────────────────────────────────

export async function setDraftFirstSide(sessionId: string, firstSide: 'a' | 'b'): Promise<void> {
  report(
    await engine().append(
      'draft.first-side-set',
      { sessionId, firstSide },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function commitDraftPick(
  sessionId: string,
  side: 'a' | 'b',
  fighterId: string,
): Promise<boolean> {
  const state = engine().snapshot().state;
  const session = state.sessions[sessionId];
  if (!session?.draft) return false;
  return report(
    await engine().append(
      'draft.pick-committed',
      { sessionId, side, fighterId, index: session.draft.picks.length },
      { aggregateType: 'session', aggregateId: sessionId, expectedRevision: revision(sessionId) },
    ),
  );
}

export async function resetDraft(sessionId: string): Promise<void> {
  report(
    await engine().append(
      'draft.reset',
      { sessionId },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

// ── part war / hero-villain / mirror ────────────────────────────────────────

export async function setPartWarSources(
  sessionId: string,
  sourceA: FighterSource | null,
  sourceB: FighterSource | null,
): Promise<void> {
  report(
    await engine().append(
      'partwar.sources-set',
      { sessionId, sourceA, sourceB },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function randomizePartWarSources(sessionId: string): Promise<boolean> {
  const state = engine().snapshot().state;
  const session = state.sessions[sessionId];
  if (!session) return false;
  const roster = sessionRoster(state, session);
  const available = partWarAvailability(roster, session.teamSize)
    .filter((p) => p.available)
    .map((p) => p.source);
  const picked = pickTwoParts(available, createRng(newSeed()));
  if (!picked) {
    toast(
      'warn',
      `Only ${available.length} Part${available.length === 1 ? '' : 's'} can field ${session.teamSize} fighters right now. Lower the team size or re-enable some fighters.`,
    );
    return false;
  }
  await setPartWarSources(sessionId, picked[0], picked[1]);
  return true;
}

export async function setHeroVillainSides(
  sessionId: string,
  sideAAlignment: Alignment,
  sideBAlignment: Alignment,
): Promise<void> {
  report(
    await engine().append(
      'herovillain.sides-set',
      { sessionId, sideAAlignment, sideBAlignment },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function setMirrorScrambled(sessionId: string, scrambledOrder: boolean): Promise<void> {
  report(
    await engine().append(
      'mirror.settings-changed',
      { sessionId, scrambledOrder },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

// ── better team battle ──────────────────────────────────────────────────────

export async function configureBtb(
  sessionId: string,
  size: 2 | 3 | 4,
  fullTracker: boolean,
  regenerateEachBattle: boolean,
): Promise<void> {
  report(
    await engine().append(
      'btb.configured',
      { sessionId, size, fullTracker, regenerateEachBattle },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function assignBtbTeams(
  sessionId: string,
  teamA: BtbTeam,
  teamB: BtbTeam,
): Promise<void> {
  report(
    await engine().append(
      'btb.teams-assigned',
      { sessionId, teamA, teamB },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function setBtbFixtures(sessionId: string, randomize: boolean): Promise<boolean> {
  const state = engine().snapshot().state;
  const session = state.sessions[sessionId];
  if (!session?.btb) return false;
  const rng = randomize ? createRng(newSeed()) : null;
  const pairs = buildFixturePairs(session.btb.teamA, session.btb.teamB, rng);
  return report(
    await engine().append(
      'btb.fixtures-set',
      { sessionId, fixtures: pairs.map((p) => ({ id: newFixtureId(), ...p })) },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function startFixture(sessionId: string, fixtureId: string): Promise<void> {
  report(
    await engine().append(
      'btb.fixture-started',
      { sessionId, fixtureId },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function substituteFixturePlayer(
  sessionId: string,
  fixtureId: string,
  side: 'a' | 'b',
  playerId: string,
): Promise<void> {
  report(
    await engine().append(
      'btb.substitution',
      { sessionId, fixtureId, side, playerId },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function generateFixtureDraw(sessionId: string, fixtureId: string): Promise<boolean> {
  const state = engine().snapshot().state;
  const session = state.sessions[sessionId];
  const fixture = session?.btb?.fixtures.find((f) => f.id === fixtureId);
  if (!session || !fixture) return false;

  const ctx = buildContext(state, session, {
    playerA: state.players[fixture.playerAId] ?? null,
    playerB: state.players[fixture.playerBId] ?? null,
    lockedA: [],
    lockedB: [],
    seed: newSeed(),
  });
  const record = handleOutcome(runDraw(ctx));
  if (!record) return false;

  return report(
    await engine().append(
      'btb.fixture-draw-generated',
      { sessionId, fixtureId, draw: record },
      {
        aggregateType: 'session',
        aggregateId: sessionId,
        animation: animationFor('team-reveal', record.seed, 5200),
      },
    ),
  );
}

export async function recordFixtureBattle(
  sessionId: string,
  fixtureId: string,
  winnerSide: 'a' | 'b',
  extra: { winnerFighterId?: string; loserFighterId?: string; finish?: FinishMethod } = {},
): Promise<boolean> {
  return report(
    await engine().append(
      'btb.fixture-battle-recorded',
      { sessionId, fixtureId, battleId: newBattleId(), winnerSide, ...extra },
      { aggregateType: 'session', aggregateId: sessionId, expectedRevision: revision(sessionId) },
    ),
  );
}

export async function completeFixture(
  sessionId: string,
  fixtureId: string,
  winnerSide: 'a' | 'b',
): Promise<void> {
  report(
    await engine().append(
      'btb.fixture-completed',
      { sessionId, fixtureId, winnerSide },
      { aggregateType: 'session', aggregateId: sessionId, expectedRevision: revision(sessionId) },
    ),
  );
}

export async function reopenFixture(sessionId: string, fixtureId: string): Promise<void> {
  report(
    await engine().append(
      'btb.fixture-reopened',
      { sessionId, fixtureId },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export async function resolveBtbTiebreak(
  sessionId: string,
  method: 'battle-wins' | 'captain-duel',
  winnerSide: 'a' | 'b',
): Promise<void> {
  report(
    await engine().append(
      'btb.tiebreak-resolved',
      { sessionId, method, winnerSide },
      { aggregateType: 'session', aggregateId: sessionId },
    ),
  );
}

export { fighterById, FIGHTERS };
