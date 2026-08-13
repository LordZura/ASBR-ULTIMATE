// ─────────────────────────────────────────────────────────────────────────────
// The friend group's personal power tiers.
//
// These are OUR ratings, carried over from the old tracker — they are not a
// claim about competitive ASBR balance. Stored values are the historical ones
// (lower = stronger) and power score is the derived 1..6 scale the Balanced
// partitioner and the Comeback pity thresholds work in.
// ─────────────────────────────────────────────────────────────────────────────

import type { TierValue } from './types';

export type TierMeta = {
  value: TierValue;
  label: string;
  /** 6 = Overpowered … 1 = Very Bad. Higher is stronger. */
  power: number;
  /** Distinct hue per tier — never the only carrier of meaning. */
  color: string;
  ink: string;
  /** Non-colour redundant cue: a glyph plus a badge silhouette. */
  glyph: string;
  shape: 'crown' | 'bolt' | 'blade' | 'stamp' | 'crack' | 'crumple';
  /** Reveal intensity 0..1, drives the Showtime tier flourish. */
  intensity: number;
  blurb: string;
};

export const TIERS: Record<TierValue, TierMeta> = {
  1: {
    value: 1,
    label: 'Overpowered',
    power: 6,
    color: '#FFC02E',
    ink: '#2A1400',
    glyph: '★',
    shape: 'crown',
    intensity: 1,
    blurb: 'Board-warping. The room goes quiet.',
  },
  3: {
    value: 3,
    label: 'Very Strong',
    power: 5,
    color: '#B36BFF',
    ink: '#1B0630',
    glyph: '◆',
    shape: 'bolt',
    intensity: 0.78,
    blurb: 'A genuine problem for the other side.',
  },
  5: {
    value: 5,
    label: 'Strong',
    power: 4,
    color: '#3FC8E4',
    ink: '#03202A',
    glyph: '▲',
    shape: 'blade',
    intensity: 0.55,
    blurb: 'Reliable, sharp, no excuses.',
  },
  7: {
    value: 7,
    label: 'Normal',
    power: 3,
    color: '#E8E2D4',
    ink: '#1A1712',
    glyph: '●',
    shape: 'stamp',
    intensity: 0.32,
    blurb: 'Perfectly respectable. Do your best.',
  },
  9: {
    value: 9,
    label: 'Bad',
    power: 2,
    color: '#8A8A96',
    ink: '#14141A',
    glyph: '▼',
    shape: 'crack',
    intensity: 0.18,
    blurb: 'You will need to be clever about this.',
  },
  10: {
    value: 10,
    label: 'Very Bad',
    power: 1,
    color: '#6B5A4A',
    ink: '#120E0A',
    glyph: '✖',
    shape: 'crumple',
    intensity: 0.1,
    blurb: 'Condolences. Make it a good story.',
  },
};

/** Descending strength — the canonical order for lanes, legends and lists. */
export const TIER_ORDER: TierValue[] = [1, 3, 5, 7, 9, 10];

export const ALL_TIER_VALUES = TIER_ORDER;

export function tierMeta(value: TierValue): TierMeta {
  return TIERS[value];
}

export function powerOf(value: TierValue): number {
  return TIERS[value].power;
}

/** Power score → tier value, used when reading pity thresholds back. */
export const POWER_TO_TIER: Record<number, TierValue> = {
  6: 1,
  5: 3,
  4: 5,
  3: 7,
  2: 9,
  1: 10,
};

/** The three tiers that carry Comeback luck meters, weakest-first. */
export const PROTECTED_TIERS: TierValue[] = [5, 3, 1];

/** Power score a draw must reach to "hit" each protected tier. */
export const PROTECTED_THRESHOLD: Record<number, number> = {
  5: 4, // Strong
  3: 5, // Very Strong
  1: 6, // Overpowered
};

export function isTierValue(n: number): n is TierValue {
  return n === 1 || n === 3 || n === 5 || n === 7 || n === 9 || n === 10;
}
