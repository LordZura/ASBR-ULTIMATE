// Public randomizer surface. One entry point, one frozen record out.

import { createRng, shuffle } from '@/domain/rng';
import type { DrawRecord, Fighter } from '@/domain/types';
import { drawBalanced } from './balanced';
import { drawChaos } from './chaos';
import { drawComeback } from './comeback';
import {
  buildPools,
  makeRecord,
  teamPower,
  validatePools,
  type DrawContext,
  type DrawOutcome,
} from './core';

export * from './config';
export * from './eligibility';
export { drawBalanced } from './balanced';
export { drawChaos } from './chaos';
export {
  describeOdds,
  drawComeback,
  emptyLuck,
  guaranteeArmed,
  luckAfterDraw,
  tierOdds,
} from './comeback';
export { buildPools, powerOfFighter, teamPower, validatePools } from './core';
export type { DrawContext, DrawOutcome, Pools, SidePoolSpec } from './core';

/**
 * Generate one shared result. Called exactly once, on the device that pressed
 * the button; every other device replays the returned record.
 */
export function draw(ctx: DrawContext): DrawOutcome {
  const rng = createRng(`${ctx.seed}|${ctx.algorithm}|v2`);
  switch (ctx.algorithm) {
    case 'balanced':
      return drawBalanced(ctx, rng);
    case 'chaos':
      return drawChaos(ctx, rng);
    case 'comeback':
      return drawComeback(ctx, rng);
    default:
      return drawBalanced(ctx, rng);
  }
}

/**
 * MIRROR — one lineup, handed to both players. Uniform and unweighted: Comeback
 * is meaningless here because both sides receive exactly the same fighters, so
 * no player-specific luck could favour anyone. Opposing duplicates are the
 * entire point of the mode; duplicates WITHIN the lineup are still forbidden.
 */
export function drawMirror(ctx: DrawContext): DrawOutcome {
  const rng = createRng(`${ctx.seed}|mirror|v2`);
  const pools = buildPools(ctx);
  if (pools.union.length < ctx.teamSize) {
    const shortage = validatePools({ ...ctx, teamSize: ctx.teamSize }, {
      ...pools,
      // Mirror needs teamSize, not teamSize × 2 — report against the real need.
      union: pools.union,
    });
    return {
      ok: false,
      shortage: shortage ?? {
        reason: 'combined',
        message: `Only ${pools.union.length} fighters available but ${ctx.teamSize} are needed for a shared lineup.`,
        available: pools.union.length,
        required: ctx.teamSize,
      },
    };
  }
  const shared: Fighter[] = shuffle(pools.union, rng).slice(0, ctx.teamSize);
  return {
    ok: true,
    record: makeRecord(ctx, pools, shared, shared, {
      shared: shared.map((f) => f.id),
      powerA: teamPower(shared),
      powerB: teamPower(shared),
    }),
  };
}

/**
 * DRAFT ARENA — one shared face-up pool of six.
 *
 * Deliberately uniform: both players choose from the SAME pool, so per-player
 * Comeback weighting would be meaningless at best and unfair at worst.
 */
export function drawDraftPool(ctx: DrawContext): DrawOutcome {
  const rng = createRng(`${ctx.seed}|draft|v2`);
  const pools = buildPools(ctx);
  const need = ctx.teamSize * 2;
  if (pools.union.length < need) {
    const shortage = validatePools(ctx, pools);
    return {
      ok: false,
      shortage: shortage ?? {
        reason: 'combined',
        message: `Only ${pools.union.length} fighters available but ${need} are needed for the draft pool.`,
        available: pools.union.length,
        required: need,
      },
    };
  }
  const pool = shuffle(pools.union, rng).slice(0, need);
  return {
    ok: true,
    record: makeRecord(ctx, pools, [], [], { pool: pool.map((f) => f.id) }),
  };
}

/** Uniform-by-Part selection for Part War — never weighted by roster size. */
export function pickTwoDistinctSources<T>(sources: readonly T[], seed: string): [T, T] | null {
  if (sources.length < 2) return null;
  const rng = createRng(`${seed}|parts|v2`);
  const shuffled = shuffle(sources, rng);
  return [shuffled[0] as T, shuffled[1] as T];
}

export type { DrawRecord };
