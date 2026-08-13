// ─────────────────────────────────────────────────────────────────────────────
// CHAOS — no memory, no mercy.
//
// Shuffle, deal, flip a coin for who gets which half. There is deliberately no
// power balancing, no tier weighting, no pity, no loss-streak help and no player
// history anywhere in this file. Lopsided teams are the point.
// ─────────────────────────────────────────────────────────────────────────────

import type { Fighter } from '@/domain/types';
import {
  buildPools,
  interleavedFill,
  makeRecord,
  partitionLocked,
  shuffle,
  teamPower,
  validatePools,
  type DrawContext,
  type DrawOutcome,
  type Pools,
  type Rng,
} from './core';

const MAX_ATTEMPTS = 48;

function hasSideConstraints(ctx: DrawContext): boolean {
  return (
    (ctx.lockedA?.length ?? 0) > 0 ||
    (ctx.lockedB?.length ?? 0) > 0 ||
    ctx.filters.excludedA.length > 0 ||
    ctx.filters.excludedB.length > 0 ||
    !!ctx.separatePools
  );
}

/** The literal spec path: one shuffle, first n to one side, next n to the other. */
function chaosPlain(ctx: DrawContext, pools: Pools, rng: Rng): DrawOutcome {
  const size = ctx.teamSize;
  const dealt = shuffle(pools.union, rng).slice(0, size * 2);
  const first = dealt.slice(0, size);
  const second = dealt.slice(size);
  // Which generated team belongs to which player is its own coin flip.
  const flip = rng.next() < 0.5;
  const a = flip ? first : second;
  const b = flip ? second : first;
  return {
    ok: true,
    record: makeRecord(ctx, pools, a, b, { powerA: teamPower(a), powerB: teamPower(b) }),
  };
}

/** Constrained path — same uniform picking, but respecting locks and exclusions. */
function chaosConstrained(ctx: DrawContext, pools: Pools, rng: Rng): DrawOutcome {
  const size = ctx.teamSize;
  const locked = partitionLocked(ctx, pools);
  if (!('lockedA' in locked)) return { ok: false, shortage: locked };

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const filled = interleavedFill({
      rng,
      teamSize: size,
      poolA: pools.a,
      poolB: pools.b,
      seedA: locked.lockedA,
      seedB: locked.lockedB,
      pickNext: (candidates: Fighter[]) => candidates[rng.int(candidates.length)] ?? null,
    });
    if (filled) {
      return {
        ok: true,
        record: makeRecord(ctx, pools, filled.a, filled.b, {
          powerA: teamPower(filled.a),
          powerB: teamPower(filled.b),
        }),
      };
    }
  }

  return {
    ok: false,
    shortage: {
      reason: 'combined',
      message:
        'The locks and side exclusions leave one player without enough fighters. Clear one and draw again.',
      available: Math.min(pools.a.length, pools.b.length),
      required: size,
    },
  };
}

export function drawChaos(ctx: DrawContext, rng: Rng): DrawOutcome {
  const pools = buildPools(ctx);
  const shortage = validatePools(ctx, pools);
  if (shortage) return { ok: false, shortage };
  return hasSideConstraints(ctx) ? chaosConstrained(ctx, pools, rng) : chaosPlain(ctx, pools, rng);
}
