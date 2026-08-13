// Shared plumbing for the three draw algorithms: the request/result contract,
// pool preparation, and the interleaved fill that guarantees the six fighters
// stay globally unique without letting side A always eat the scarce ones.

import { createRng, shuffle, weightedIndex, type Rng } from '@/domain/rng';
import { TIERS } from '@/domain/tiers';
import type {
  Alignment,
  AlgorithmId,
  ComebackConfig,
  DrawRecord,
  Fighter,
  FighterSource,
  Player,
  RandomizerFilters,
  TierValue,
} from '@/domain/types';
import { diagnoseShortage, eligibleFighters, type Shortage, type Side } from './eligibility';

export type SidePoolSpec = {
  sources?: FighterSource[];
  alignment?: Alignment;
};

export type DrawContext = {
  algorithm: AlgorithmId;
  seed: string;
  teamSize: number;
  roster: Fighter[];
  filters: RandomizerFilters;
  bans?: string[];
  config: ComebackConfig;
  playerA: Player | null;
  playerB: Player | null;
  lockedA?: string[];
  lockedB?: string[];
  /** Part War / Hero vs Villain draw each side from its own pool. */
  separatePools?: { a: SidePoolSpec; b: SidePoolSpec };
  /**
   * Generation timestamp, supplied by the caller rather than read from the
   * clock so a draw is a pure function of its inputs and stays reproducible
   * inside tests and on replaying devices.
   */
  now?: string;
};

export type DrawOutcome =
  | { ok: true; record: DrawRecord }
  | { ok: false; shortage: Shortage };

export function powerOfFighter(f: Fighter): number {
  return TIERS[f.tierValue].power;
}

export function teamPower(team: Fighter[]): number {
  return team.reduce((sum, f) => sum + powerOfFighter(f), 0);
}

export type Pools = {
  a: Fighter[];
  b: Fighter[];
  /** Union used for the frozen `eligibleFighterIds` audit trail. */
  union: Fighter[];
  shared: boolean;
};

/** Build the per-side eligible pools, honouring bans, filters and side exclusions. */
export function buildPools(ctx: DrawContext): Pools {
  const common = { roster: ctx.roster, filters: ctx.filters, bans: ctx.bans ?? [] };
  const a = eligibleFighters({
    ...common,
    side: 'a',
    ...(ctx.separatePools?.a.sources ? { sources: ctx.separatePools.a.sources } : {}),
    ...(ctx.separatePools?.a.alignment ? { alignment: ctx.separatePools.a.alignment } : {}),
  });
  const b = eligibleFighters({
    ...common,
    side: 'b',
    ...(ctx.separatePools?.b.sources ? { sources: ctx.separatePools.b.sources } : {}),
    ...(ctx.separatePools?.b.alignment ? { alignment: ctx.separatePools.b.alignment } : {}),
  });
  const seen = new Set<string>();
  const union: Fighter[] = [];
  for (const f of [...a, ...b]) {
    if (seen.has(f.id)) continue;
    seen.add(f.id);
    union.push(f);
  }
  return { a, b, union, shared: !ctx.separatePools };
}

/** Validate both pools can supply a full team; produce a specific message if not. */
export function validatePools(ctx: DrawContext, pools: Pools): Shortage | null {
  const n = ctx.teamSize;
  const bans = ctx.bans ?? [];

  if (pools.shared) {
    if (pools.union.length < n * 2) {
      return diagnoseShortage(
        { roster: ctx.roster, filters: ctx.filters, bans },
        n * 2,
        pools.union.length,
      );
    }
    return null;
  }

  for (const side of ['a', 'b'] as Side[]) {
    const pool = side === 'a' ? pools.a : pools.b;
    if (pool.length < n) {
      const spec = side === 'a' ? ctx.separatePools?.a : ctx.separatePools?.b;
      const base = diagnoseShortage(
        {
          roster: ctx.roster,
          filters: ctx.filters,
          bans,
          side,
          ...(spec?.sources ? { sources: spec.sources } : {}),
          ...(spec?.alignment ? { alignment: spec.alignment } : {}),
        },
        n,
        pool.length,
      );
      return {
        ...base,
        message: `Side ${side.toUpperCase()}: ${base.message}`,
      };
    }
  }
  return null;
}

/** Locked fighters must survive a reroll and stay on their own side. */
export function partitionLocked(
  ctx: DrawContext,
  pools: Pools,
): { lockedA: Fighter[]; lockedB: Fighter[] } | Shortage {
  const byId = new Map<string, Fighter>();
  for (const f of pools.union) byId.set(f.id, f);

  const take = (ids: string[], side: Side): Fighter[] | Shortage => {
    const out: Fighter[] = [];
    const pool = side === 'a' ? pools.a : pools.b;
    const allowed = new Set(pool.map((f) => f.id));
    for (const id of ids) {
      const f = byId.get(id);
      if (!f || !allowed.has(id)) {
        return {
          reason: 'excluded',
          message: `A locked fighter is no longer eligible on side ${side.toUpperCase()} under the current filters. Unlock it or loosen the filter.`,
          available: pool.length,
          required: ctx.teamSize,
        } satisfies Shortage;
      }
      if (!out.some((x) => x.id === f.id)) out.push(f);
    }
    if (out.length > ctx.teamSize) {
      return {
        reason: 'combined',
        message: `Side ${side.toUpperCase()} has more locked fighters than team slots.`,
        available: out.length,
        required: ctx.teamSize,
      } satisfies Shortage;
    }
    return out;
  };

  const a = take(ctx.lockedA ?? [], 'a');
  if (!Array.isArray(a)) return a;
  const b = take(ctx.lockedB ?? [], 'b');
  if (!Array.isArray(b)) return b;

  // A fighter cannot be locked on both sides at once (Mirror is the exception,
  // and Mirror never uses locks).
  const clash = a.find((f) => b.some((x) => x.id === f.id));
  if (clash) {
    return {
      reason: 'combined',
      message: `${clash.name} is locked on both sides. The same fighter can only be held by one player.`,
      available: 0,
      required: ctx.teamSize,
    } satisfies Shortage;
  }
  return { lockedA: a, lockedB: b };
}

/**
 * Interleaved sequential fill. `pickNext` decides HOW a fighter is chosen; this
 * decides the ORDER, which is what keeps the draw fair when the pool is tight:
 * the side that picks first is randomized and the sides then alternate, so
 * player 1 never systematically consumes scarce fighters before player 2.
 */
export function interleavedFill(args: {
  rng: Rng;
  teamSize: number;
  poolA: Fighter[];
  poolB: Fighter[];
  seedA: Fighter[];
  seedB: Fighter[];
  pickNext: (candidates: Fighter[], side: Side) => Fighter | null;
}): { a: Fighter[]; b: Fighter[]; firstSide: Side } | null {
  const { rng, teamSize, poolA, poolB, pickNext } = args;
  const a = args.seedA.slice();
  const b = args.seedB.slice();
  const used = new Set<string>([...a, ...b].map((f) => f.id));

  const firstSide: Side = rng.next() < 0.5 ? 'a' : 'b';
  const order: Side[] = [];
  for (let i = 0; i < teamSize * 2; i += 1) {
    order.push(i % 2 === 0 ? firstSide : firstSide === 'a' ? 'b' : 'a');
  }

  for (const side of order) {
    const team = side === 'a' ? a : b;
    if (team.length >= teamSize) continue;
    const pool = side === 'a' ? poolA : poolB;
    const candidates = pool.filter((f) => !used.has(f.id));
    if (candidates.length === 0) return null;
    const chosen = pickNext(candidates, side);
    if (!chosen) return null;
    used.add(chosen.id);
    team.push(chosen);
  }

  if (a.length < teamSize || b.length < teamSize) return null;
  return { a, b, firstSide };
}

/** Uniform n-subset of a pool, honouring an already-seeded prefix. */
export function sampleTeam(
  rng: Rng,
  pool: Fighter[],
  size: number,
  seeded: Fighter[],
  used: Set<string>,
): Fighter[] | null {
  const team = seeded.slice();
  const candidates = shuffle(
    pool.filter((f) => !used.has(f.id) && !team.some((t) => t.id === f.id)),
    rng,
  );
  let i = 0;
  while (team.length < size) {
    const next = candidates[i];
    i += 1;
    if (!next) return null;
    team.push(next);
  }
  return team;
}

export function makeRecord(
  ctx: DrawContext,
  pools: Pools,
  teamA: Fighter[],
  teamB: Fighter[],
  extra: Partial<DrawRecord> = {},
): DrawRecord {
  const tierSnapshot: Record<string, TierValue> = {};
  for (const f of ctx.roster) tierSnapshot[f.id] = f.tierValue;
  return {
    algorithm: ctx.algorithm,
    algorithmVersion: 2,
    seed: ctx.seed,
    eligibleFighterIds: pools.union.map((f) => f.id),
    tierSnapshot,
    settingsSnapshot: ctx.config,
    teamA: teamA.map((f) => f.id),
    teamB: teamB.map((f) => f.id),
    generatedAt: ctx.now ?? new Date().toISOString(),
    ...extra,
  };
}

export { createRng, shuffle, weightedIndex };
export type { Rng, Shortage, Side };
