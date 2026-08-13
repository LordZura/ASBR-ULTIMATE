// Shared test fixtures. Deliberately tiny and explicit — the point of these
// tests is that the domain is a pure function of its inputs, so the inputs are
// written out by hand rather than generated.

import { FIGHTERS } from '@/data/fighters';
import { COMEBACK_DEFAULTS, cloneComebackConfig } from '@/domain/randomizer/config';
import { defaultSettings } from '@/domain/reducers';
import type { EventPayloadMap, EventType, SharedEvent } from '@/domain/events/types';
import type { DrawContext } from '@/domain/randomizer';
import type {
  ComebackConfig,
  Fighter,
  Player,
  RandomizerFilters,
  SharedSettings,
  TierValue,
} from '@/domain/types';
import { EMPTY_FILTERS } from '@/domain/types';

export const CONFIG: ComebackConfig = cloneComebackConfig(COMEBACK_DEFAULTS);

export function settings(): SharedSettings {
  return defaultSettings();
}

export function player(id: string, patch: Partial<Player> = {}): Player {
  return {
    id,
    name: id,
    color: '#FFC02E',
    createdAt: '2026-01-01T00:00:00.000Z',
    archived: false,
    luck: { 1: 0, 3: 0, 5: 0 },
    lossStreak: 0,
    pulls: {},
    ...patch,
  };
}

/** Build a synthetic roster with an exact tier distribution. */
export function roster(spec: Partial<Record<TierValue, number>>): Fighter[] {
  const out: Fighter[] = [];
  let n = 0;
  for (const [tier, count] of Object.entries(spec)) {
    for (let i = 0; i < (count ?? 0); i += 1) {
      n += 1;
      out.push({
        id: `f${tier}_${i}`,
        name: `Fighter ${tier}-${i}`,
        aliases: [],
        source: 3,
        sourceTitle: 'Stardust Crusaders',
        tierValue: Number(tier) as TierValue,
        alignment: n % 2 === 0 ? 'hero' : 'villain',
        enabled: true,
        ownershipGroup: 'base',
      });
    }
  }
  return out;
}

export const REAL_ROSTER: Fighter[] = FIGHTERS.map((f) => ({ ...f }));

export function filters(patch: Partial<RandomizerFilters> = {}): RandomizerFilters {
  return { ...EMPTY_FILTERS, ...patch };
}

export function ctx(patch: Partial<DrawContext> = {}): DrawContext {
  return {
    algorithm: 'balanced',
    seed: 'seed-1',
    teamSize: 3,
    roster: REAL_ROSTER,
    filters: filters(),
    config: CONFIG,
    playerA: player('a'),
    playerB: player('b'),
    now: '2026-01-01T00:00:00.000Z',
    ...patch,
  };
}

// ── event helpers ───────────────────────────────────────────────────────────

let seq = 0;

/** Reset between tests so ids and timestamps stay predictable. */
export function resetEventClock(): void {
  seq = 0;
}

export function ev<T extends EventType>(
  type: T,
  payload: EventPayloadMap[T],
  patch: Partial<SharedEvent<T>> = {},
): SharedEvent<T> {
  seq += 1;
  const at = new Date(Date.UTC(2026, 0, 1, 0, 0, seq)).toISOString();
  const id = patch.id ?? `ev${String(seq).padStart(4, '0')}`;
  return {
    schemaVersion: 2,
    id,
    roomId: 'main',
    aggregateType: 'session',
    aggregateId: 'S1',
    type,
    actorDeviceId: 'dev1',
    clientCreatedAt: at,
    serverAt: at,
    key: `asbr:v2:event:main:${id}`,
    payload,
    ...patch,
  } as SharedEvent<T>;
}

export const TIER_SNAPSHOT: Record<string, TierValue> = Object.fromEntries(
  FIGHTERS.map((f) => [f.id, f.tierValue]),
);

/** A standard two-player session, ready for draws. */
export function baseSessionEvents(
  sessionId = 'S1',
  opts: {
    mode?: 'standard' | 'ranked' | 'draft' | 'mirror' | 'btb';
    scoring?: 'total-points' | 'knockout';
    teamSize?: number;
  } = {},
): SharedEvent[] {
  return [
    ev('player.created', { playerId: 'P1', name: 'Alice', color: '#FFC02E' }, {
      aggregateType: 'player',
      aggregateId: 'P1',
    }),
    ev('player.created', { playerId: 'P2', name: 'Bruno', color: '#8B47D6' }, {
      aggregateType: 'player',
      aggregateId: 'P2',
    }),
    ev(
      'session.created',
      {
        sessionId,
        mode: opts.mode ?? 'standard',
        algorithm: 'balanced',
        scoring: opts.scoring ?? 'total-points',
        teamSize: opts.teamSize ?? 3,
        filters: filters(),
        tierSnapshot: TIER_SNAPSHOT,
      },
      { aggregateId: sessionId },
    ),
    ev(
      'session.participants-selected',
      { sessionId, playerAId: 'P1', playerBId: 'P2' },
      { aggregateId: sessionId },
    ),
  ];
}

/** Deterministic shuffle of an array, for permutation-convergence tests. */
export function permute<T>(items: T[], seedNumber: number): T[] {
  const out = items.slice();
  let s = seedNumber >>> 0 || 1;
  const rand = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const a = out[i] as T;
    out[i] = out[j] as T;
    out[j] = a;
  }
  return out;
}
