// ─────────────────────────────────────────────────────────────────────────────
// BALANCED — the default.
//
// The key property, and the one that is easy to get wrong: tiers do NOT change
// who appears. Every eligible fighter is equally likely to be among the six
// sampled. Tiers only decide how those six are DIVIDED, so a Balanced draw never
// makes strong fighters rarer — it just stops one player getting all of them.
// ─────────────────────────────────────────────────────────────────────────────

import type { Fighter } from '@/domain/types';
import {
  buildPools,
  makeRecord,
  partitionLocked,
  powerOfFighter,
  sampleTeam,
  shuffle,
  teamPower,
  validatePools,
  type DrawContext,
  type DrawOutcome,
  type Pools,
  type Rng,
} from './core';

/** How many resample attempts before we admit the constraints are unsatisfiable. */
const MAX_ATTEMPTS = 48;
/** Candidate teams generated per side when the two sides draw from separate pools. */
const CANDIDATES_PER_SIDE = 24;

type Assignment = { a: Fighter[]; b: Fighter[]; diff: number };

/**
 * Enumerate every way of splitting `sample` into two teams of `size`, keeping
 * only assignments that respect the locks and the per-side exclusions. Both
 * orientations of each split are enumerated, which is what makes step 7 of the
 * spec — "randomly flip which team becomes Player 1 and Player 2" — fall out of
 * the same uniform tie-break as step 6.
 */
function enumerateAssignments(
  sample: Fighter[],
  size: number,
  lockedA: Set<string>,
  lockedB: Set<string>,
  excludedA: Set<string>,
  excludedB: Set<string>,
): Assignment[] {
  const out: Assignment[] = [];
  const n = sample.length;
  const indices: number[] = [];

  const recurse = (start: number): void => {
    if (indices.length === size) {
      const a: Fighter[] = [];
      const b: Fighter[] = [];
      const inA = new Set(indices);
      for (let i = 0; i < n; i += 1) {
        const f = sample[i] as Fighter;
        if (inA.has(i)) a.push(f);
        else b.push(f);
      }
      if (b.length !== size) return;
      for (const f of a) {
        if (lockedB.has(f.id) || excludedA.has(f.id)) return;
      }
      for (const f of b) {
        if (lockedA.has(f.id) || excludedB.has(f.id)) return;
      }
      out.push({ a, b, diff: Math.abs(teamPower(a) - teamPower(b)) });
      return;
    }
    for (let i = start; i < n; i += 1) {
      indices.push(i);
      recurse(i + 1);
      indices.pop();
    }
  };

  recurse(0);
  return out;
}

function pickBest(rng: Rng, options: Assignment[]): Assignment | null {
  if (options.length === 0) return null;
  let best = Infinity;
  for (const o of options) best = Math.min(best, o.diff);
  const optimal = options.filter((o) => o.diff === best);
  return optimal[rng.int(optimal.length)] ?? null;
}

function balancedShared(ctx: DrawContext, pools: Pools, rng: Rng): DrawOutcome {
  const size = ctx.teamSize;
  const locked = partitionLocked(ctx, pools);
  if (!('lockedA' in locked)) return { ok: false, shortage: locked };

  const lockedA = new Set(locked.lockedA.map((f) => f.id));
  const lockedB = new Set(locked.lockedB.map((f) => f.id));
  const excludedA = new Set(ctx.filters.excludedA);
  const excludedB = new Set(ctx.filters.excludedB);
  const seeded = [...locked.lockedA, ...locked.lockedB];
  const need = size * 2;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    // Step 1-2: uniformly shuffle the WHOLE eligible pool and take the first six
    // that aren't already locked in. No weighting of any kind happens here.
    const shuffled = shuffle(
      pools.union.filter((f) => !seeded.some((s) => s.id === f.id)),
      rng,
    );
    const sample = [...seeded, ...shuffled.slice(0, need - seeded.length)];
    if (sample.length < need) break;

    // Steps 3-7: enumerate, score, take the minimum gap, tie-break uniformly.
    const options = enumerateAssignments(sample, size, lockedA, lockedB, excludedA, excludedB);
    const chosen = pickBest(rng, options);
    if (!chosen) continue;

    return {
      ok: true,
      record: makeRecord(ctx, pools, chosen.a, chosen.b, {
        powerA: teamPower(chosen.a),
        powerB: teamPower(chosen.b),
      }),
    };
  }

  return {
    ok: false,
    shortage: {
      reason: 'combined',
      message:
        'No fair split satisfies the current locks and side exclusions. Clear a lock or a side exclusion and draw again.',
      available: pools.union.length,
      required: need,
    },
  };
}

function balancedSeparate(ctx: DrawContext, pools: Pools, rng: Rng): DrawOutcome {
  const size = ctx.teamSize;
  const locked = partitionLocked(ctx, pools);
  if (!('lockedA' in locked)) return { ok: false, shortage: locked };

  // Bounded, deterministic candidate generation — never a while(true) search.
  const candidatesA: Fighter[][] = [];
  const candidatesB: Fighter[][] = [];
  for (let i = 0; i < CANDIDATES_PER_SIDE; i += 1) {
    const a = sampleTeam(rng, pools.a, size, locked.lockedA, new Set());
    if (a) candidatesA.push(a);
    const b = sampleTeam(rng, pools.b, size, locked.lockedB, new Set());
    if (b) candidatesB.push(b);
  }
  if (candidatesA.length === 0 || candidatesB.length === 0) {
    return {
      ok: false,
      shortage: {
        reason: 'combined',
        message: 'One of the two pools cannot fill a full team under the current locks and filters.',
        available: Math.min(pools.a.length, pools.b.length),
        required: size,
      },
    };
  }

  let best: { a: Fighter[]; b: Fighter[]; diff: number }[] = [];
  let bestDiff = Infinity;
  for (const a of candidatesA) {
    const idsA = new Set(a.map((f) => f.id));
    for (const b of candidatesB) {
      // Six fighters stay globally unique even when the pools happen to overlap.
      if (b.some((f) => idsA.has(f.id))) continue;
      const diff = Math.abs(teamPower(a) - teamPower(b));
      if (diff < bestDiff) {
        bestDiff = diff;
        best = [{ a, b, diff }];
      } else if (diff === bestDiff) {
        best.push({ a, b, diff });
      }
    }
  }

  const chosen = best[rng.int(best.length)];
  if (!chosen) {
    return {
      ok: false,
      shortage: {
        reason: 'combined',
        message:
          'The two pools overlap too much to build two separate teams without repeating a fighter.',
        available: pools.union.length,
        required: size * 2,
      },
    };
  }

  return {
    ok: true,
    record: makeRecord(ctx, pools, chosen.a, chosen.b, {
      powerA: teamPower(chosen.a),
      powerB: teamPower(chosen.b),
    }),
  };
}

export function drawBalanced(ctx: DrawContext, rng: Rng): DrawOutcome {
  const pools = buildPools(ctx);
  const shortage = validatePools(ctx, pools);
  if (shortage) return { ok: false, shortage };
  return pools.shared ? balancedShared(ctx, pools, rng) : balancedSeparate(ctx, pools, rng);
}

export { powerOfFighter, teamPower };
