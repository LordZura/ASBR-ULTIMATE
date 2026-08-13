// ─────────────────────────────────────────────────────────────────────────────
// COMEBACK — the successor to the old tracker's "Resonance" weighted draw.
//
// Three deliberate changes from the original:
//
//  1. TIER-FIRST. The old version weighted every individual fighter, so the tier
//     odds silently moved whenever a fighter was reclassified or filtered out.
//     Here we pick a TIER by weight and then pick uniformly inside it, so the
//     advertised odds are the odds you actually get.
//  2. TRANSPARENT. Every number that shaped the draw is recorded in the
//     diagnostics and shown in the odds panel.
//  3. FAIR ORDER. Draws interleave between players with a randomized first
//     pick, so player 1 can't systematically eat the scarce fighters.
//
// Pity only ever moves on an ACCEPTED draw. Previews, rerolls and refreshes
// compute `luckAfter` but never commit it — that's the reducer's job.
// ─────────────────────────────────────────────────────────────────────────────

import { PROTECTED_THRESHOLD, PROTECTED_TIERS, TIER_ORDER, TIERS } from '@/domain/tiers';
import type {
  ComebackConfig,
  ComebackSideDiagnostics,
  Fighter,
  LuckMeters,
  Player,
  TierValue,
} from '@/domain/types';
import {
  buildPools,
  interleavedFill,
  makeRecord,
  partitionLocked,
  powerOfFighter,
  teamPower,
  validatePools,
  weightedIndex,
  type DrawContext,
  type DrawOutcome,
  type Rng,
  type Side,
} from './core';

export function emptyLuck(): LuckMeters {
  return { 1: 0, 3: 0, 5: 0 };
}

function luckAt(luck: LuckMeters | undefined, tier: number): number {
  const v = luck?.[tier];
  return Number.isFinite(v) ? Math.max(0, v as number) : 0;
}

/**
 * The odds actually used for one player's next pick.
 *
 *   adjustedWeight = baseTierProbability × luckMultiplier × lossStreakMultiplier
 *
 * ...normalized across only those tiers that still hold at least one eligible
 * fighter, so an empty or filtered-out tier redistributes rather than wasting
 * probability mass.
 */
export function tierOdds(
  config: ComebackConfig,
  luck: LuckMeters,
  lossStreak: number,
  availableTiers: Iterable<TierValue>,
): Record<number, number> {
  const available = new Set(availableTiers);
  const L = Math.min(Math.max(0, lossStreak), config.lossStreakCap);

  const raw: Record<number, number> = {};
  let total = 0;
  for (const tier of TIER_ORDER) {
    if (!available.has(tier)) continue;
    const base = config.baseTierProbability[tier] ?? 0;
    if (base <= 0) continue;
    const boost = config.luckBoost[tier] ?? 0;
    const streakRate = config.lossStreakMultiplier[tier] ?? 0;
    const luckMultiplier = 1 + luckAt(luck, tier) * boost;
    const lossMultiplier = 1 + streakRate * L;
    const w = base * luckMultiplier * lossMultiplier;
    raw[tier] = w;
    total += w;
  }

  const out: Record<number, number> = {};
  if (total <= 0) {
    // Degenerate config — fall back to uniform over what's available so a draw
    // is still possible rather than throwing in the user's face.
    const tiers = [...available];
    for (const t of tiers) out[t] = 1 / tiers.length;
    return out;
  }
  for (const [tier, w] of Object.entries(raw)) out[Number(tier)] = w / total;
  return out;
}

/**
 * Advance one player's meters after an accepted team.
 *
 *   bestPower = strongest fighter in the team
 *   severity  = max(0.35, 1 + (3 - bestPower) × 0.5)
 *
 * Hitting a protected tier discharges its meter down to `hitRetainFraction`;
 * missing it charges by `luckGain × severity`, capped at `luckCap`.
 */
export function luckAfterDraw(
  luck: LuckMeters,
  team: Fighter[],
  config: ComebackConfig,
): LuckMeters {
  const next: LuckMeters = { ...emptyLuck(), ...luck };
  if (team.length === 0) return clampLuck(next, config);

  const bestPower = team.reduce((m, f) => Math.max(m, powerOfFighter(f)), 0);
  const severity = Math.max(0.35, 1 + (3 - bestPower) * 0.5);

  for (const tier of PROTECTED_TIERS) {
    const threshold = PROTECTED_THRESHOLD[tier] ?? Infinity;
    if (bestPower >= threshold) {
      next[tier] = luckAt(next, tier) * config.hitRetainFraction;
    } else {
      next[tier] = luckAt(next, tier) + (config.luckGain[tier] ?? 0) * severity;
    }
  }
  return clampLuck(next, config);
}

function clampLuck(luck: LuckMeters, config: ComebackConfig): LuckMeters {
  const out: LuckMeters = {};
  for (const tier of PROTECTED_TIERS) {
    out[tier] = Math.max(0, Math.min(config.luckCap, luckAt(luck, tier)));
  }
  return out;
}

export function guaranteeArmed(luck: LuckMeters, config: ComebackConfig): boolean {
  return luckAt(luck, 3) >= config.guaranteeThreshold;
}

/** Tier values that satisfy the "Very Strong or better" guarantee. */
const QUALIFYING_TIERS: TierValue[] = [3, 1];

function isQualifying(f: Fighter): boolean {
  return QUALIFYING_TIERS.includes(f.tierValue);
}

function availableTiersOf(candidates: Fighter[]): Set<TierValue> {
  const set = new Set<TierValue>();
  for (const f of candidates) set.add(f.tierValue);
  return set;
}

type SidePlan = {
  player: Player | null;
  luckBefore: LuckMeters;
  lossStreak: number;
  armed: boolean;
  reserved: Fighter | null;
  note?: string;
  oddsUsed: Record<number, number>;
};

export function drawComeback(ctx: DrawContext, rng: Rng): DrawOutcome {
  const pools = buildPools(ctx);
  const shortage = validatePools(ctx, pools);
  if (shortage) return { ok: false, shortage };

  const locked = partitionLocked(ctx, pools);
  if (!('lockedA' in locked)) return { ok: false, shortage: locked };

  const config = ctx.config;
  const size = ctx.teamSize;

  const planFor = (player: Player | null): SidePlan => {
    const luckBefore = clampLuck({ ...emptyLuck(), ...(player?.luck ?? {}) }, config);
    return {
      player,
      luckBefore,
      lossStreak: Math.max(0, player?.lossStreak ?? 0),
      armed: guaranteeArmed(luckBefore, config),
      reserved: null,
      oddsUsed: {},
    };
  };

  const plans: Record<Side, SidePlan> = {
    a: planFor(ctx.playerA),
    b: planFor(ctx.playerB),
  };

  // ── Guarantee reservation ────────────────────────────────────────────────
  // Reserve a qualifying fighter for EVERY armed side before any ordinary slot
  // is filled, so two simultaneously-charged players can't starve each other.
  // The scarcer side is served first for the same reason.
  const takenByReservation = new Set<string>([
    ...locked.lockedA.map((f) => f.id),
    ...locked.lockedB.map((f) => f.id),
  ]);

  const alreadyQualifies = (side: Side): boolean =>
    (side === 'a' ? locked.lockedA : locked.lockedB).some(isQualifying);

  const armedSides = (['a', 'b'] as Side[]).filter(
    (s) => plans[s].armed && !alreadyQualifies(s),
  );

  const qualifyingPool = (side: Side): Fighter[] =>
    (side === 'a' ? pools.a : pools.b).filter(
      (f) => isQualifying(f) && !takenByReservation.has(f.id),
    );

  armedSides.sort((x, y) => qualifyingPool(x).length - qualifyingPool(y).length);

  for (const side of armedSides) {
    const plan = plans[side];
    if ((side === 'a' ? locked.lockedA : locked.lockedB).length >= size) {
      plan.note =
        'Every slot on this side is locked, so the guarantee had nowhere to go. Your meter is kept.';
      continue;
    }
    const candidates = qualifyingPool(side);
    if (candidates.length === 0) {
      plan.note =
        'No Very Strong or Overpowered fighter is available under the current filters, so the guarantee could not discharge. Your meter is kept for next time.';
      continue;
    }
    const chosen = candidates[rng.int(candidates.length)] as Fighter;
    plan.reserved = chosen;
    takenByReservation.add(chosen.id);
  }

  // ── Interleaved tier-first fill ──────────────────────────────────────────
  const seedA = [...locked.lockedA, ...(plans.a.reserved ? [plans.a.reserved] : [])].slice(0, size);
  const seedB = [...locked.lockedB, ...(plans.b.reserved ? [plans.b.reserved] : [])].slice(0, size);

  const pickNext = (candidates: Fighter[], side: Side): Fighter | null => {
    if (candidates.length === 0) return null;
    const plan = plans[side];
    const odds = tierOdds(config, plan.luckBefore, plan.lossStreak, availableTiersOf(candidates));
    plan.oddsUsed = odds;

    const tiers = Object.keys(odds).map(Number) as TierValue[];
    const weights = tiers.map((t) => odds[t] ?? 0);
    const idx = weightedIndex(weights, rng);
    const tier = tiers[idx >= 0 ? idx : 0];
    if (tier === undefined) return candidates[rng.int(candidates.length)] ?? null;

    const inTier = candidates.filter((f) => f.tierValue === tier);
    const bucket = inTier.length > 0 ? inTier : candidates;
    return bucket[rng.int(bucket.length)] ?? null;
  };

  const filled = interleavedFill({
    rng,
    teamSize: size,
    poolA: pools.a,
    poolB: pools.b,
    seedA,
    seedB,
    pickNext,
  });

  if (!filled) {
    return {
      ok: false,
      shortage: {
        reason: 'combined',
        message:
          'Not enough distinct fighters remain to fill both teams under the current locks and filters.',
        available: pools.union.length,
        required: size * 2,
      },
    };
  }

  const diagnosticsFor = (side: Side, team: Fighter[]): ComebackSideDiagnostics => {
    const plan = plans[side];
    const honored = plan.armed ? team.some(isQualifying) : false;
    const odds =
      Object.keys(plan.oddsUsed).length > 0
        ? plan.oddsUsed
        : tierOdds(config, plan.luckBefore, plan.lossStreak, new Set(TIER_ORDER));
    return {
      playerId: plan.player?.id ?? '',
      odds,
      luckBefore: plan.luckBefore,
      luckAfter: luckAfterDraw(plan.luckBefore, team, config),
      lossStreak: plan.lossStreak,
      guaranteeArmed: plan.armed,
      guaranteeHonored: honored,
      ...(plan.note ? { guaranteeNote: plan.note } : {}),
    };
  };

  return {
    ok: true,
    record: makeRecord(ctx, pools, filled.a, filled.b, {
      powerA: teamPower(filled.a),
      powerB: teamPower(filled.b),
      comeback: {
        a: diagnosticsFor('a', filled.a),
        b: diagnosticsFor('b', filled.b),
      },
    }),
  };
}

/** Human-readable odds for the transparency panel, strongest tier first. */
export function describeOdds(odds: Record<number, number>): {
  tier: TierValue;
  label: string;
  pct: number;
}[] {
  return TIER_ORDER.filter((t) => (odds[t] ?? 0) > 0).map((t) => ({
    tier: t,
    label: TIERS[t].label,
    pct: (odds[t] ?? 0) * 100,
  }));
}
