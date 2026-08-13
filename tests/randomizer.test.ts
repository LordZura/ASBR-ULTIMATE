import { describe, expect, it } from 'vitest';
import { draw, drawDraftPool, drawMirror } from '@/domain/randomizer';
import { TIERS } from '@/domain/tiers';
import type { Fighter } from '@/domain/types';
import { CONFIG, ctx, filters, player, REAL_ROSTER, roster } from './helpers';

const powerOf = (roster: Fighter[], id: string) =>
  TIERS[(roster.find((f) => f.id === id) as Fighter).tierValue].power;

const totalPower = (roster: Fighter[], ids: string[]) =>
  ids.reduce((sum, id) => sum + powerOf(roster, id), 0);

describe('draw contract (all algorithms)', () => {
  for (const algorithm of ['balanced', 'chaos', 'comeback'] as const) {
    describe(algorithm, () => {
      it('returns six globally unique fighters', () => {
        for (let i = 0; i < 60; i += 1) {
          const out = draw(ctx({ algorithm, seed: `s${i}` }));
          expect(out.ok).toBe(true);
          if (!out.ok) return;
          const all = [...out.record.teamA, ...out.record.teamB];
          expect(all).toHaveLength(6);
          expect(new Set(all).size).toBe(6);
        }
      });

      it('is fully reproducible from its seed', () => {
        const a = draw(ctx({ algorithm, seed: 'repro' }));
        const b = draw(ctx({ algorithm, seed: 'repro' }));
        expect(a.ok && b.ok).toBe(true);
        if (!a.ok || !b.ok) return;
        expect(a.record.teamA).toEqual(b.record.teamA);
        expect(a.record.teamB).toEqual(b.record.teamB);
      });

      it('freezes everything needed to audit the result', () => {
        const out = draw(ctx({ algorithm, seed: 'audit' }));
        expect(out.ok).toBe(true);
        if (!out.ok) return;
        const r = out.record;
        expect(r.algorithm).toBe(algorithm);
        expect(r.algorithmVersion).toBe(2);
        expect(r.seed).toBe('audit');
        expect(r.eligibleFighterIds.length).toBeGreaterThan(0);
        expect(Object.keys(r.tierSnapshot).length).toBe(REAL_ROSTER.length);
        expect(r.settingsSnapshot).toEqual(CONFIG);
        expect(r.generatedAt).toBeTruthy();
      });

      it('never draws a disabled fighter', () => {
        const disabled = REAL_ROSTER.map((f, i) => ({ ...f, enabled: i >= 10 }));
        for (let i = 0; i < 30; i += 1) {
          const out = draw(ctx({ algorithm, seed: `d${i}`, roster: disabled }));
          if (!out.ok) continue;
          const off = new Set(disabled.filter((f) => !f.enabled).map((f) => f.id));
          for (const id of [...out.record.teamA, ...out.record.teamB]) {
            expect(off.has(id)).toBe(false);
          }
        }
      });

      it('honours global exclusions', () => {
        const banned = REAL_ROSTER.slice(0, 12).map((f) => f.id);
        for (let i = 0; i < 30; i += 1) {
          const out = draw(
            ctx({ algorithm, seed: `x${i}`, filters: filters({ excluded: banned }) }),
          );
          if (!out.ok) continue;
          for (const id of [...out.record.teamA, ...out.record.teamB]) {
            expect(banned).not.toContain(id);
          }
        }
      });

      it('keeps locked fighters on their own side through a reroll', () => {
        const held = REAL_ROSTER[0] as Fighter;
        for (let i = 0; i < 25; i += 1) {
          const out = draw(ctx({ algorithm, seed: `l${i}`, lockedA: [held.id] }));
          expect(out.ok).toBe(true);
          if (!out.ok) return;
          expect(out.record.teamA).toContain(held.id);
          expect(out.record.teamB).not.toContain(held.id);
        }
      });
    });
  }
});

describe('BALANCED', () => {
  it('picks the fairest possible split of the six sampled fighters', () => {
    for (let i = 0; i < 40; i += 1) {
      const out = draw(ctx({ algorithm: 'balanced', seed: `b${i}` }));
      expect(out.ok).toBe(true);
      if (!out.ok) return;

      const six = [...out.record.teamA, ...out.record.teamB];
      const chosenGap = Math.abs(
        totalPower(REAL_ROSTER, out.record.teamA) - totalPower(REAL_ROSTER, out.record.teamB),
      );

      // Brute-force every 3/3 split of those same six and confirm none is fairer.
      let bestGap = Infinity;
      for (let mask = 0; mask < 64; mask += 1) {
        const a: string[] = [];
        const b: string[] = [];
        for (let bit = 0; bit < 6; bit += 1) {
          if (mask & (1 << bit)) a.push(six[bit] as string);
          else b.push(six[bit] as string);
        }
        if (a.length !== 3) continue;
        bestGap = Math.min(
          bestGap,
          Math.abs(totalPower(REAL_ROSTER, a) - totalPower(REAL_ROSTER, b)),
        );
      }
      expect(chosenGap).toBe(bestGap);
    }
  });

  it('reports both team powers', () => {
    const out = draw(ctx({ algorithm: 'balanced', seed: 'power' }));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.record.powerA).toBe(totalPower(REAL_ROSTER, out.record.teamA));
    expect(out.record.powerB).toBe(totalPower(REAL_ROSTER, out.record.teamB));
  });

  it('does NOT make strong fighters rarer — sampling stays uniform', () => {
    // The whole promise of Balanced: tiers change how the six are DIVIDED, not
    // who is drawn. Overpowered fighters must appear at their population share.
    const appearances = new Map<string, number>();
    const trials = 4000;
    for (let i = 0; i < trials; i += 1) {
      const out = draw(ctx({ algorithm: 'balanced', seed: `uniform-${i}` }));
      if (!out.ok) continue;
      for (const id of [...out.record.teamA, ...out.record.teamB]) {
        appearances.set(id, (appearances.get(id) ?? 0) + 1);
      }
    }
    const enabled = REAL_ROSTER.filter((f) => f.enabled);
    const expectedShare = 6 / enabled.length;

    const opIds = enabled.filter((f) => f.tierValue === 1).map((f) => f.id);
    const normalIds = enabled.filter((f) => f.tierValue === 7).map((f) => f.id);
    const rate = (ids: string[]) =>
      ids.reduce((sum, id) => sum + (appearances.get(id) ?? 0), 0) / (trials * ids.length);

    expect(Math.abs(rate(opIds) - expectedShare) / expectedShare).toBeLessThan(0.12);
    expect(Math.abs(rate(normalIds) - expectedShare) / expectedShare).toBeLessThan(0.12);
  });

  it('balances across two separate pools without repeating a fighter', () => {
    const out = draw(
      ctx({
        algorithm: 'balanced',
        seed: 'separate',
        separatePools: { a: { alignment: 'hero' }, b: { alignment: 'villain' } },
      }),
    );
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const heroes = new Set(REAL_ROSTER.filter((f) => f.alignment === 'hero').map((f) => f.id));
    const villains = new Set(REAL_ROSTER.filter((f) => f.alignment === 'villain').map((f) => f.id));
    for (const id of out.record.teamA) expect(heroes.has(id)).toBe(true);
    for (const id of out.record.teamB) expect(villains.has(id)).toBe(true);
    expect(new Set([...out.record.teamA, ...out.record.teamB]).size).toBe(6);
  });
});

describe('CHAOS', () => {
  it('ignores tiers entirely — every fighter appears at the same rate', () => {
    const appearances = new Map<string, number>();
    const trials = 4000;
    for (let i = 0; i < trials; i += 1) {
      const out = draw(ctx({ algorithm: 'chaos', seed: `c-${i}` }));
      if (!out.ok) continue;
      for (const id of [...out.record.teamA, ...out.record.teamB]) {
        appearances.set(id, (appearances.get(id) ?? 0) + 1);
      }
    }
    const enabled = REAL_ROSTER.filter((f) => f.enabled);
    const expectedShare = 6 / enabled.length;
    for (const tier of [1, 3, 5, 7, 9, 10] as const) {
      const ids = enabled.filter((f) => f.tierValue === tier).map((f) => f.id);
      if (ids.length === 0) continue;
      const rate = ids.reduce((s, id) => s + (appearances.get(id) ?? 0), 0) / (trials * ids.length);
      expect(Math.abs(rate - expectedShare) / expectedShare).toBeLessThan(0.14);
    }
  });

  it('produces lopsided teams sometimes — no hidden balancing', () => {
    let sawGap = false;
    for (let i = 0; i < 400; i += 1) {
      const out = draw(ctx({ algorithm: 'chaos', seed: `gap-${i}` }));
      if (!out.ok) continue;
      const gap = Math.abs(
        totalPower(REAL_ROSTER, out.record.teamA) - totalPower(REAL_ROSTER, out.record.teamB),
      );
      if (gap >= 4) sawGap = true;
    }
    expect(sawGap).toBe(true);
  });

  it('ignores player luck completely', () => {
    const lucky = player('a', { luck: { 1: 60, 3: 60, 5: 60 }, lossStreak: 3 });
    const plain = draw(ctx({ algorithm: 'chaos', seed: 'luck-free' }));
    const boosted = draw(ctx({ algorithm: 'chaos', seed: 'luck-free', playerA: lucky }));
    expect(plain.ok && boosted.ok).toBe(true);
    if (!plain.ok || !boosted.ok) return;
    expect(boosted.record.teamA).toEqual(plain.record.teamA);
    expect(boosted.record.teamB).toEqual(plain.record.teamB);
  });
});

describe('filter shortage', () => {
  it('refuses to draw rather than quietly relaxing a filter', () => {
    const tiny = roster({ 1: 2, 3: 2 });
    const out = draw(ctx({ roster: tiny, seed: 'short' }));
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.shortage.available).toBe(4);
    expect(out.shortage.required).toBe(6);
  });

  it('names the Part filter when that is what starved the pool', () => {
    const out = draw(
      ctx({ seed: 'part-short', filters: filters({ sources: [8] }) }),
    );
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.shortage.reason).toBe('sources');
    expect(out.shortage.message).toMatch(/Part filter/i);
    expect(out.shortage.message).toMatch(/JoJolion/);
  });

  it('names the tier filter when that is what starved the pool', () => {
    const out = draw(ctx({ seed: 'tier-short', filters: filters({ tiers: [10] }) }));
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.shortage.reason).toBe('tiers');
    expect(out.shortage.message).toMatch(/Very Bad/);
  });

  it('reports a combined shortage when no single filter explains it', () => {
    const out = draw(
      ctx({
        seed: 'combo',
        filters: filters({ sources: [1], tiers: [3] }),
      }),
    );
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(['combined', 'sources', 'tiers']).toContain(out.shortage.reason);
  });
});

describe('MIRROR', () => {
  it('hands both players the identical lineup', () => {
    const out = drawMirror(ctx({ seed: 'mirror-1' }));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.record.teamA).toEqual(out.record.teamB);
    expect(out.record.shared).toEqual(out.record.teamA);
  });

  it('never repeats a fighter WITHIN the shared lineup', () => {
    for (let i = 0; i < 100; i += 1) {
      const out = drawMirror(ctx({ seed: `mirror-${i}` }));
      expect(out.ok).toBe(true);
      if (!out.ok) return;
      expect(new Set(out.record.teamA).size).toBe(out.record.teamA.length);
    }
  });

  it('needs only teamSize fighters, not twice that', () => {
    const tiny = roster({ 7: 3 });
    const out = drawMirror(ctx({ roster: tiny, seed: 'mirror-tiny' }));
    expect(out.ok).toBe(true);
  });

  it('fails cleanly when even one lineup cannot be filled', () => {
    const tiny = roster({ 7: 2 });
    const out = drawMirror(ctx({ roster: tiny, seed: 'mirror-fail' }));
    expect(out.ok).toBe(false);
  });
});

describe('DRAFT pool', () => {
  it('turns over exactly teamSize × 2 unique fighters', () => {
    const out = drawDraftPool(ctx({ seed: 'pool-1' }));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.record.pool).toHaveLength(6);
    expect(new Set(out.record.pool).size).toBe(6);
  });

  it('is unbiased — both players draw from the same table', () => {
    const appearances = new Map<string, number>();
    const trials = 3000;
    for (let i = 0; i < trials; i += 1) {
      const out = drawDraftPool(ctx({ seed: `pool-${i}` }));
      if (!out.ok) continue;
      for (const id of out.record.pool ?? []) {
        appearances.set(id, (appearances.get(id) ?? 0) + 1);
      }
    }
    const enabled = REAL_ROSTER.filter((f) => f.enabled);
    const expectedShare = 6 / enabled.length;
    for (const tier of [1, 7, 10] as const) {
      const ids = enabled.filter((f) => f.tierValue === tier).map((f) => f.id);
      const rate = ids.reduce((s, id) => s + (appearances.get(id) ?? 0), 0) / (trials * ids.length);
      expect(Math.abs(rate - expectedShare) / expectedShare).toBeLessThan(0.16);
    }
  });
});
