import { describe, expect, it } from 'vitest';
import { draw } from '@/domain/randomizer';
import {
  emptyLuck,
  guaranteeArmed,
  luckAfterDraw,
  tierOdds,
} from '@/domain/randomizer/comeback';
import { COMEBACK_DEFAULTS } from '@/domain/randomizer/config';
import { TIERS } from '@/domain/tiers';
import type { Fighter, TierValue } from '@/domain/types';
import { CONFIG, ctx, player, REAL_ROSTER, roster } from './helpers';

const ALL_TIERS: TierValue[] = [1, 3, 5, 7, 9, 10];

describe('Comeback — tier odds', () => {
  it('reproduces the documented baseline with no luck and no losses', () => {
    const odds = tierOdds(CONFIG, emptyLuck(), 0, ALL_TIERS);
    expect(odds[1]).toBeCloseTo(0.01079, 5);
    expect(odds[3]).toBeCloseTo(0.08273, 5);
    expect(odds[5]).toBeCloseTo(0.21403, 5);
    expect(odds[7]).toBeCloseTo(0.40468, 5);
    expect(odds[9]).toBeCloseTo(0.16187, 5);
    expect(odds[10]).toBeCloseTo(0.1259, 5);
  });

  it('always normalizes to 1', () => {
    const odds = tierOdds(CONFIG, { 1: 20, 3: 30, 5: 10 }, 2, ALL_TIERS);
    const sum = ALL_TIERS.reduce((s, t) => s + (odds[t] ?? 0), 0);
    expect(sum).toBeCloseTo(1, 10);
  });

  it('renormalizes over the tiers that still have eligible fighters', () => {
    // Only Normal and Bad remain — their odds must redistribute to sum to 1
    // instead of leaving probability mass stranded on empty tiers.
    const odds = tierOdds(CONFIG, emptyLuck(), 0, [7, 9]);
    expect(odds[1]).toBeUndefined();
    expect(odds[3]).toBeUndefined();
    expect((odds[7] ?? 0) + (odds[9] ?? 0)).toBeCloseTo(1, 10);
    // And the ratio between the survivors is preserved.
    expect((odds[7] ?? 0) / (odds[9] ?? 1)).toBeCloseTo(0.40468 / 0.16187, 4);
  });

  it('raises protected-tier odds as the meters charge', () => {
    const cold = tierOdds(CONFIG, emptyLuck(), 0, ALL_TIERS);
    const hot = tierOdds(CONFIG, { 1: 40, 3: 40, 5: 40 }, 0, ALL_TIERS);
    expect(hot[3] ?? 0).toBeGreaterThan(cold[3] ?? 0);
    expect(hot[5] ?? 0).toBeGreaterThan(cold[5] ?? 0);
    expect(hot[1] ?? 0).toBeGreaterThan(cold[1] ?? 0);
    // Unprotected tiers give ground rather than growing.
    expect(hot[7] ?? 0).toBeLessThan(cold[7] ?? 0);
  });

  it('applies the loss-streak bonus and caps it', () => {
    const none = tierOdds(CONFIG, emptyLuck(), 0, ALL_TIERS);
    const two = tierOdds(CONFIG, emptyLuck(), 2, ALL_TIERS);
    const three = tierOdds(CONFIG, emptyLuck(), 3, ALL_TIERS);
    const ten = tierOdds(CONFIG, emptyLuck(), 10, ALL_TIERS);

    expect(two[5] ?? 0).toBeGreaterThan(none[5] ?? 0);
    expect(three[5] ?? 0).toBeGreaterThan(two[5] ?? 0);
    // Capped at 3 — a tenth straight loss is worth no more than a third.
    expect(ten).toEqual(three);
  });
});

describe('Comeback — luck meters', () => {
  const fighterOfTier = (tier: TierValue): Fighter =>
    REAL_ROSTER.find((f) => f.tierValue === tier) as Fighter;

  it('discharges a meter to the retain fraction on a hit', () => {
    const before = { 1: 30, 3: 30, 5: 30 };
    const team = [fighterOfTier(3), fighterOfTier(7), fighterOfTier(9)];
    const after = luckAfterDraw(before, team, CONFIG);
    // Best power is 5 (Very Strong): Strong and Very Strong both "hit".
    expect(after[5]).toBeCloseTo(30 * CONFIG.hitRetainFraction, 6);
    expect(after[3]).toBeCloseTo(30 * CONFIG.hitRetainFraction, 6);
    // Overpowered was missed, so it charges instead.
    expect(after[1] ?? 0).toBeGreaterThan(30);
  });

  it('charges harder the worse the draw was', () => {
    const before = emptyLuck();
    const mediocre = luckAfterDraw(before, [fighterOfTier(7), fighterOfTier(7), fighterOfTier(9)], CONFIG);
    const dreadful = luckAfterDraw(before, [fighterOfTier(10), fighterOfTier(10), fighterOfTier(9)], CONFIG);
    expect(dreadful[3] ?? 0).toBeGreaterThan(mediocre[3] ?? 0);
  });

  it('uses the documented severity floor', () => {
    // bestPower 6 → severity would be max(0.35, 1 + (3-6)*0.5) = 0.35, but an
    // Overpowered draw hits everything, so nothing charges at all.
    const after = luckAfterDraw({ 1: 10, 3: 10, 5: 10 }, [fighterOfTier(1)], CONFIG);
    expect(after[1]).toBeCloseTo(10 * CONFIG.hitRetainFraction, 6);
    expect(after[3]).toBeCloseTo(10 * CONFIG.hitRetainFraction, 6);
    expect(after[5]).toBeCloseTo(10 * CONFIG.hitRetainFraction, 6);
  });

  it('clamps at the cap', () => {
    let luck = emptyLuck();
    const bad = [fighterOfTier(10), fighterOfTier(10), fighterOfTier(10)];
    for (let i = 0; i < 200; i += 1) luck = luckAfterDraw(luck, bad, CONFIG);
    for (const tier of [1, 3, 5]) {
      expect(luck[tier]).toBeLessThanOrEqual(CONFIG.luckCap);
    }
    expect(luck[3]).toBe(CONFIG.luckCap);
  });

  it('never goes negative and tolerates a missing meter map', () => {
    const after = luckAfterDraw({}, [fighterOfTier(7)], CONFIG);
    for (const tier of [1, 3, 5]) expect(after[tier]).toBeGreaterThanOrEqual(0);
  });

  it('arms the guarantee exactly at the threshold', () => {
    expect(guaranteeArmed({ 3: COMEBACK_DEFAULTS.guaranteeThreshold - 0.01 }, CONFIG)).toBe(false);
    expect(guaranteeArmed({ 3: COMEBACK_DEFAULTS.guaranteeThreshold }, CONFIG)).toBe(true);
  });
});

describe('Comeback — draws', () => {
  it('selects tier-first, so a lone fighter inherits its whole tier probability', () => {
    // One Overpowered fighter, forty Normal ones.
    //
    // Tier-first: the tier is chosen first, so that single OP fighter carries
    // the ENTIRE Overpowered share (renormalized over the two live tiers).
    // The old per-fighter weighting would have given him weight 2 against
    // 40 × 50 = 2000, i.e. ~0.1% per pick — about fifteen times rarer. This
    // test is what separates the two schemes.
    const custom = roster({ 1: 1, 7: 40 });

    const perPick = tierOdds(CONFIG, emptyLuck(), 0, [1, 7])[1] ?? 0;
    expect(perPick).toBeCloseTo(0.01079 / (0.01079 + 0.40468), 6);

    const slots = 6;
    const expectedRate = 1 - (1 - perPick) ** slots;

    let opHits = 0;
    const trials = 4000;
    for (let i = 0; i < trials; i += 1) {
      const out = draw(ctx({ algorithm: 'comeback', roster: custom, seed: `tf-${i}` }));
      if (!out.ok) continue;
      if ([...out.record.teamA, ...out.record.teamB].includes('f1_0')) opHits += 1;
    }
    const rate = opHits / trials;

    // ±4 standard errors — wide enough never to flake, far too tight for the
    // old per-fighter scheme (which would land near 0.6%) to sneak through.
    const stderr = Math.sqrt((expectedRate * (1 - expectedRate)) / trials);
    expect(Math.abs(rate - expectedRate)).toBeLessThan(4 * stderr);
  });

  it('records full diagnostics for both sides', () => {
    const out = draw(ctx({ algorithm: 'comeback', seed: 'diag' }));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const d = out.record.comeback;
    expect(d).toBeDefined();
    expect(d?.a.playerId).toBe('a');
    expect(d?.b.playerId).toBe('b');
    expect(Object.keys(d?.a.odds ?? {}).length).toBeGreaterThan(0);
    expect(d?.a.luckBefore).toBeDefined();
    expect(d?.a.luckAfter).toBeDefined();
  });

  it('honours a charged Very Strong guarantee', () => {
    const armed = player('a', { luck: { 1: 0, 3: 50, 5: 0 } });
    for (let i = 0; i < 40; i += 1) {
      const out = draw(ctx({ algorithm: 'comeback', seed: `g-${i}`, playerA: armed }));
      expect(out.ok).toBe(true);
      if (!out.ok) return;
      const teamTiers = out.record.teamA.map(
        (id) => (REAL_ROSTER.find((f) => f.id === id) as Fighter).tierValue,
      );
      expect(teamTiers.some((t) => t === 3 || t === 1)).toBe(true);
      expect(out.record.comeback?.a.guaranteeArmed).toBe(true);
      expect(out.record.comeback?.a.guaranteeHonored).toBe(true);
    }
  });

  it('reserves a qualifying fighter for BOTH players when both are charged', () => {
    const armedA = player('a', { luck: { 3: 50 } });
    const armedB = player('b', { luck: { 3: 50 } });
    for (let i = 0; i < 40; i += 1) {
      const out = draw(
        ctx({ algorithm: 'comeback', seed: `gg-${i}`, playerA: armedA, playerB: armedB }),
      );
      expect(out.ok).toBe(true);
      if (!out.ok) return;
      const qualifies = (ids: string[]) =>
        ids.some((id) => {
          const t = (REAL_ROSTER.find((f) => f.id === id) as Fighter).tierValue;
          return t === 3 || t === 1;
        });
      expect(qualifies(out.record.teamA)).toBe(true);
      expect(qualifies(out.record.teamB)).toBe(true);
      // ...and the six are still globally unique.
      expect(new Set([...out.record.teamA, ...out.record.teamB]).size).toBe(6);
    }
  });

  it('reserves for both even when qualifying fighters are scarce', () => {
    // Exactly two Very Strong fighters exist — one must go to each armed player.
    const scarce = roster({ 3: 2, 7: 20 });
    const armedA = player('a', { luck: { 3: 50 } });
    const armedB = player('b', { luck: { 3: 50 } });
    for (let i = 0; i < 30; i += 1) {
      const out = draw(
        ctx({ algorithm: 'comeback', roster: scarce, seed: `sc-${i}`, playerA: armedA, playerB: armedB }),
      );
      expect(out.ok).toBe(true);
      if (!out.ok) return;
      const vsInA = out.record.teamA.filter((id) => id.startsWith('f3_')).length;
      const vsInB = out.record.teamB.filter((id) => id.startsWith('f3_')).length;
      expect(vsInA).toBe(1);
      expect(vsInB).toBe(1);
    }
  });

  it('keeps the meter and explains itself when the guarantee cannot discharge', () => {
    // No Very Strong or Overpowered fighter exists at all.
    const noneQualify = roster({ 7: 20 });
    const armed = player('a', { luck: { 3: 55 } });
    const out = draw(
      ctx({ algorithm: 'comeback', roster: noneQualify, seed: 'nog', playerA: armed }),
    );
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const d = out.record.comeback?.a;
    expect(d?.guaranteeArmed).toBe(true);
    expect(d?.guaranteeHonored).toBe(false);
    expect(d?.guaranteeNote).toMatch(/could not discharge|nowhere to go/i);
    // The meter must not be spent — it charges further instead.
    expect(d?.luckAfter[3] ?? 0).toBeGreaterThanOrEqual(d?.luckBefore[3] ?? 0);
  });

  it('never breaks a filter to satisfy a guarantee', () => {
    const armed = player('a', { luck: { 3: 55 } });
    const out = draw(
      ctx({
        algorithm: 'comeback',
        seed: 'filter-guarantee',
        playerA: armed,
        filters: { ...ctx().filters, tiers: [7, 9, 10] },
      }),
    );
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    for (const id of [...out.record.teamA, ...out.record.teamB]) {
      const t = (REAL_ROSTER.find((f) => f.id === id) as Fighter).tierValue;
      expect([7, 9, 10]).toContain(t);
    }
  });

  it('gives a losing player better odds than a winning one', () => {
    const onALoser = player('a', { lossStreak: 3 });
    const fresh = player('b', { lossStreak: 0 });
    const withStreak = tierOdds(CONFIG, emptyLuck(), onALoser.lossStreak, ALL_TIERS);
    const without = tierOdds(CONFIG, emptyLuck(), fresh.lossStreak, ALL_TIERS);
    expect(withStreak[5] ?? 0).toBeGreaterThan(without[5] ?? 0);
    expect(withStreak[3] ?? 0).toBeGreaterThan(without[3] ?? 0);
    expect(withStreak[1] ?? 0).toBeGreaterThan(without[1] ?? 0);
  });

  it('interleaves so player 1 does not always take the scarce fighter first', () => {
    // Exactly one Very Strong fighter and both players want it. Over many seeds
    // it should land on either side roughly evenly.
    const scarce = roster({ 3: 1, 7: 20 });
    let toA = 0;
    let toB = 0;
    for (let i = 0; i < 600; i += 1) {
      const out = draw(ctx({ algorithm: 'comeback', roster: scarce, seed: `il-${i}` }));
      if (!out.ok) continue;
      if (out.record.teamA.includes('f3_0')) toA += 1;
      if (out.record.teamB.includes('f3_0')) toB += 1;
    }
    const total = toA + toB;
    expect(total).toBeGreaterThan(20);
    expect(toA / total).toBeGreaterThan(0.3);
    expect(toA / total).toBeLessThan(0.7);
  });

  it('sanity: tier power mapping matches the published table', () => {
    expect(TIERS[1].power).toBe(6);
    expect(TIERS[3].power).toBe(5);
    expect(TIERS[5].power).toBe(4);
    expect(TIERS[7].power).toBe(3);
    expect(TIERS[9].power).toBe(2);
    expect(TIERS[10].power).toBe(1);
  });
});
