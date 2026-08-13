// ─────────────────────────────────────────────────────────────────────────────
// Comeback defaults.
//
// The old tracker weighted every INDIVIDUAL fighter by tier (OP 2, VS 4, S 14,
// N 50, Bad 90, VBad 70). Against the 59-fighter roster of the time that gave
// these whole-tier odds:
//
//   OP  12/1112 = 1.079%     N   450/1112 = 40.468%
//   VS  92/1112 = 8.273%     Bad 180/1112 = 16.187%
//   S  238/1112 = 21.403%    VBad 140/1112 = 12.590%
//
// Those percentages are preserved verbatim as the new baseline, but they are now
// applied TIER-FIRST: pick a tier by weight, then pick uniformly inside it. The
// old scheme's odds silently drifted whenever a fighter was reclassified or
// filtered out; this one doesn't.
// ─────────────────────────────────────────────────────────────────────────────

import type { ComebackConfig } from '@/domain/types';

export const COMEBACK_DEFAULTS: ComebackConfig = {
  baseTierProbability: {
    1: 0.01079, // Overpowered
    3: 0.08273, // Very Strong
    5: 0.21403, // Strong
    7: 0.40468, // Normal
    9: 0.16187, // Bad
    10: 0.1259, // Very Bad
  },
  // Luck-meter boost applied per accumulated point, per protected tier.
  luckBoost: {
    5: 0.06, // Strong
    3: 0.1, // Very Strong
    1: 0.05, // Overpowered — deliberately the gentlest
  },
  // Meter charge added when a draw MISSES that tier (scaled by severity).
  luckGain: {
    5: 2.0,
    3: 3.0,
    1: 1.6,
  },
  luckCap: 60,
  /** Very Strong meter at/above this arms the Very-Strong-or-better guarantee. */
  guaranteeThreshold: 42,
  /** On a hit, the meter keeps this fraction of its value. */
  hitRetainFraction: 0.15,
  /** Extra multiplier per consecutive accepted loss, per protected tier. */
  lossStreakMultiplier: {
    5: 0.1,
    3: 0.07,
    1: 0.03,
  },
  lossStreakCap: 3,
};

export const ALGORITHM_VERSION = 2;

export function cloneComebackConfig(c: ComebackConfig): ComebackConfig {
  return {
    baseTierProbability: { ...c.baseTierProbability },
    luckBoost: { ...c.luckBoost },
    luckGain: { ...c.luckGain },
    luckCap: c.luckCap,
    guaranteeThreshold: c.guaranteeThreshold,
    hitRetainFraction: c.hitRetainFraction,
    lossStreakMultiplier: { ...c.lossStreakMultiplier },
    lossStreakCap: c.lossStreakCap,
  };
}

export const ALGORITHM_BLURB: Record<string, string> = {
  balanced:
    'BALANCED — Everyone is equally likely to appear; the six results are divided into the fairest possible teams.',
  chaos: 'CHAOS — Pure randomness. Tiers are displayed but do not affect the draw.',
  comeback:
    'COMEBACK — The original rarity-and-luck excitement, improved with transparent odds, pity protection, and gentle help after losses.',
};

export const ALGORITHM_LABEL: Record<string, string> = {
  balanced: 'Balanced',
  chaos: 'Chaos',
  comeback: 'Comeback',
};
