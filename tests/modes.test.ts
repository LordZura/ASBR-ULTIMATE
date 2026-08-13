import { beforeEach, describe, expect, it } from 'vitest';
import { FIGHTERS } from '@/data/fighters';
import { banOrderFrom, draftOrderFrom, reduce } from '@/domain/reducers';
import {
  availablePartWarSources,
  bannedFighterIds,
  currentBanSide,
  currentDraftSide,
  draftTeam,
  partWarAvailability,
  rankedCanChange,
  remainingDraftPool,
  validateBtbTeams,
} from '@/domain/rules';
import { createRng } from '@/domain/rng';
import { pickTwoParts } from '@/domain/rules';
import type { Session } from '@/domain/types';
import { baseSessionEvents, ev, resetEventClock, REAL_ROSTER } from './helpers';

beforeEach(resetEventClock);

// ── roster integrity ────────────────────────────────────────────────────────

describe('roster', () => {
  it('has all 60 fighters', () => {
    expect(FIGHTERS).toHaveLength(60);
  });

  it('includes Baoh, who the old tracker was missing', () => {
    const baoh = FIGHTERS.find((f) => f.id === 'baoh');
    expect(baoh).toBeDefined();
    expect(baoh?.name).toBe('Baoh');
  });

  it('assigns Baoh to no JoJo Part', () => {
    expect(FIGHTERS.find((f) => f.id === 'baoh')?.source).toBe('baoh');
  });

  it('has unique ids', () => {
    expect(new Set(FIGHTERS.map((f) => f.id)).size).toBe(FIGHTERS.length);
  });

  it('restores the group’s previous tier distribution exactly', () => {
    const counts = FIGHTERS.reduce<Record<number, number>>((acc, f) => {
      acc[f.tierValue] = (acc[f.tierValue] ?? 0) + 1;
      return acc;
    }, {});
    expect(counts[1]).toBe(6); // Overpowered
    expect(counts[3]).toBe(23); // Very Strong
    expect(counts[5]).toBe(17); // Strong
    expect(counts[7]).toBe(10); // Normal — 9 originals + Baoh
    expect(counts[9]).toBe(2); // Bad
    expect(counts[10]).toBe(2); // Very Bad
  });

  it('keeps the named Overpowered six', () => {
    const op = FIGHTERS.filter((f) => f.tierValue === 1).map((f) => f.id).sort();
    expect(op).toEqual(
      ['stroheim', 'vanilla-ice', 'weather-report', 'wonder-of-u', 'yoshikage-kira', 'yukako'].sort(),
    );
  });

  it('leaves both Hero vs Villain pools able to field a team', () => {
    expect(FIGHTERS.filter((f) => f.alignment === 'hero').length).toBeGreaterThanOrEqual(3);
    expect(FIGHTERS.filter((f) => f.alignment === 'villain').length).toBeGreaterThanOrEqual(3);
  });
});

// ── Part War ────────────────────────────────────────────────────────────────

describe('Part War validation', () => {
  it('excludes Part 8 at a team size of three — it only has two fighters', () => {
    const availability = partWarAvailability(REAL_ROSTER, 3);
    const part8 = availability.find((p) => p.source === 8);
    expect(part8?.count).toBe(2);
    expect(part8?.available).toBe(false);
    expect(part8?.reason).toMatch(/only 2 playable fighters/i);
    expect(part8?.reason).toMatch(/Duplicating a fighter is not allowed/i);
  });

  it('allows Part 8 at a team size of two', () => {
    const availability = partWarAvailability(REAL_ROSTER, 2);
    expect(availability.find((p) => p.source === 8)?.available).toBe(true);
  });

  it('never offers Baoh as a Part', () => {
    for (const size of [1, 2, 3]) {
      const sources = availablePartWarSources(REAL_ROSTER, size);
      expect(sources).not.toContain('baoh');
    }
  });

  it('offers every full Part at the usual team size', () => {
    const sources = availablePartWarSources(REAL_ROSTER, 3);
    expect(sources).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('reports a Part that has been disabled down below the team size', () => {
    const thinned = REAL_ROSTER.map((f) => ({
      ...f,
      enabled: f.source === 1 ? false : f.enabled,
    }));
    const part1 = partWarAvailability(thinned, 3).find((p) => p.source === 1);
    expect(part1?.available).toBe(false);
    expect(part1?.reason).toMatch(/Only 0 enabled fighters/i);
  });

  it('picks two DIFFERENT Parts, uniformly by Part', () => {
    const sources = availablePartWarSources(REAL_ROSTER, 3);
    const counts = new Map<string, number>();
    const trials = 12_000;
    for (let i = 0; i < trials; i += 1) {
      const pair = pickTwoParts(sources, createRng(`pw-${i}`));
      expect(pair).not.toBeNull();
      if (!pair) continue;
      expect(pair[0]).not.toBe(pair[1]);
      counts.set(String(pair[0]), (counts.get(String(pair[0])) ?? 0) + 1);
    }
    // Uniform BY PART: Part 4 (12 fighters) must not beat Part 1 (4 fighters).
    const expected = trials / sources.length;
    for (const s of sources) {
      const c = counts.get(String(s)) ?? 0;
      expect(Math.abs(c - expected) / expected).toBeLessThan(0.1);
    }
  });

  it('refuses to pick when fewer than two Parts qualify', () => {
    expect(pickTwoParts([1], createRng('x'))).toBeNull();
    expect(pickTwoParts([], createRng('x'))).toBeNull();
  });

  it('the reducer rejects two identical Parts', () => {
    const { rejections } = reduce([
      ...baseSessionEvents('S1'),
      ev('partwar.sources-set', { sessionId: 'S1', sourceA: 3, sourceB: 3 }),
    ]);
    expect(rejections.some((r) => r.message.includes('two different Parts'))).toBe(true);
  });
});

// ── Ranked ──────────────────────────────────────────────────────────────────

describe('Ranked ban phase', () => {
  const rankedBase = (firstBanSide: 'a' | 'b' = 'a') => [
    ...baseSessionEvents('S1', { mode: 'ranked' }),
    ev('ranked.initialized', { sessionId: 'S1', firstBanSide, assistsEnabled: true }),
  ];

  it('uses the A–B–B–A–A–B order', () => {
    expect(banOrderFrom('a')).toEqual(['a', 'b', 'b', 'a', 'a', 'b']);
    expect(banOrderFrom('b')).toEqual(['b', 'a', 'a', 'b', 'b', 'a']);
  });

  it('gives each side exactly three bans', () => {
    for (const first of ['a', 'b'] as const) {
      const order = banOrderFrom(first);
      expect(order.filter((s) => s === 'a')).toHaveLength(3);
      expect(order.filter((s) => s === 'b')).toHaveLength(3);
    }
  });

  it('rejects a ban taken out of turn', () => {
    const { state, rejections } = reduce([
      ...rankedBase('a'),
      ev('ranked.ban-committed', { sessionId: 'S1', side: 'b', fighterId: 'dio', index: 0 }),
    ]);
    expect((state.sessions.S1 as Session).ranked?.bans).toHaveLength(0);
    expect(rejections.some((r) => r.reason === 'not-your-turn')).toBe(true);
  });

  it('rejects banning the same fighter twice', () => {
    const { state, rejections } = reduce([
      ...rankedBase('a'),
      ev('ranked.ban-committed', { sessionId: 'S1', side: 'a', fighterId: 'dio', index: 0 }),
      ev('ranked.ban-committed', { sessionId: 'S1', side: 'b', fighterId: 'dio', index: 1 }),
    ]);
    expect((state.sessions.S1 as Session).ranked?.bans).toHaveLength(1);
    expect(rejections.some((r) => r.reason === 'already-taken')).toBe(true);
  });

  it('moves to selection after six bans', () => {
    const order = banOrderFrom('a');
    const picks = ['dio', 'jotaro-kujo', 'giorno', 'kars', 'rohan', 'jolyne'];
    const { state } = reduce([
      ...rankedBase('a'),
      ...order.map((side, i) =>
        ev('ranked.ban-committed', {
          sessionId: 'S1',
          side,
          fighterId: picks[i] as string,
          index: i,
        }),
      ),
    ]);
    const s = state.sessions.S1 as Session;
    expect(s.ranked?.bans).toHaveLength(6);
    expect(new Set(bannedFighterIds(s)).size).toBe(6);
    expect(s.phase).toBe('select');
    expect(currentBanSide(s)).toBeNull();
  });

  it('undoing a ban gives the turn back', () => {
    const ban = ev('ranked.ban-committed', {
      sessionId: 'S1',
      side: 'a',
      fighterId: 'dio',
      index: 0,
    });
    const { state } = reduce([
      ...rankedBase('a'),
      ban,
      ev('ranked.ban-undone', { sessionId: 'S1', undoesEventId: ban.id }),
    ]);
    const s = state.sessions.S1 as Session;
    expect(s.ranked?.bans).toHaveLength(0);
    expect(currentBanSide(s)).toBe('a');
  });

  it('refuses a ban once battles have been scored', () => {
    const { rejections } = reduce([
      ...rankedBase('a'),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B1', slot: 0, winnerSide: 'a' }),
      ev('ranked.ban-committed', { sessionId: 'S1', side: 'a', fighterId: 'dio', index: 0 }),
    ]);
    expect(rejections.some((r) => r.message.match(/bans are locked/i))).toBe(true);
  });

  it('refuses to select a banned fighter as Main or Assist', () => {
    const { rejections } = reduce([
      ...rankedBase('a'),
      ev('ranked.ban-committed', { sessionId: 'S1', side: 'a', fighterId: 'dio', index: 0 }),
      ev('ranked.selection-set', {
        sessionId: 'S1',
        gameIndex: 0,
        side: 'b',
        mainId: 'dio',
        assistId: null,
        locked: true,
      }),
    ]);
    expect(rejections.some((r) => r.message.includes('banned'))).toBe(true);
  });

  it('reveals both selections only once both are locked', () => {
    const { state } = reduce([
      ...rankedBase('a'),
      ev('ranked.selection-set', {
        sessionId: 'S1',
        gameIndex: 0,
        side: 'a',
        mainId: 'jotaro-kujo',
        assistId: null,
        locked: true,
      }),
    ]);
    let s = state.sessions.S1 as Session;
    expect(s.ranked?.selections[0]?.revealed).toBe(false);

    const both = reduce([
      ...rankedBase('a'),
      ev('ranked.selection-set', {
        sessionId: 'S1',
        gameIndex: 0,
        side: 'a',
        mainId: 'jotaro-kujo',
        assistId: null,
        locked: true,
      }),
      ev('ranked.selection-set', {
        sessionId: 'S1',
        gameIndex: 0,
        side: 'b',
        mainId: 'dio',
        assistId: null,
        locked: true,
      }),
    ]);
    s = both.state.sessions.S1 as Session;
    expect(s.ranked?.selections[0]?.revealed).toBe(true);
  });

  it('locks the winner and frees the loser after a game', () => {
    const { state } = reduce([
      ...rankedBase('a'),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B1', slot: 0, winnerSide: 'a' }),
    ]);
    const s = state.sessions.S1 as Session;
    expect(rankedCanChange(s, 1, 'a')).toBe(false); // winner is locked in
    expect(rankedCanChange(s, 1, 'b')).toBe(true); // loser may change
    expect(rankedCanChange(s, 0, 'a')).toBe(true); // game 1 is always open
  });

  it('ends the set at three wins and ignores a seventh game', () => {
    const events = [
      ...rankedBase('a'),
      ...['a', 'b', 'a', 'b', 'a'].map((side, i) =>
        ev('battle.recorded', {
          sessionId: 'S1',
          battleId: `B${i}`,
          slot: i,
          winnerSide: side as 'a' | 'b',
        }),
      ),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'BX', slot: 5, winnerSide: 'b' }),
    ];
    const { state, rejections } = reduce(events);
    const s = state.sessions.S1 as Session;
    expect(s.scoreA).toBe(3);
    expect(s.scoreB).toBe(2);
    expect(s.winnerSide).toBe('a');
    expect(s.battles).toHaveLength(5);
    expect(rejections.some((r) => r.message.match(/already decided/i))).toBe(true);
  });

  it('records the distinct Mains used as the ranked "team"', () => {
    const { state } = reduce([
      ...rankedBase('a'),
      ev('ranked.selection-set', {
        sessionId: 'S1',
        gameIndex: 0,
        side: 'a',
        mainId: 'jotaro-kujo',
        assistId: null,
        locked: true,
      }),
      ev('ranked.selection-set', {
        sessionId: 'S1',
        gameIndex: 0,
        side: 'b',
        mainId: 'dio',
        assistId: null,
        locked: true,
      }),
      ...['a', 'a', 'a'].map((side, i) =>
        ev('battle.recorded', {
          sessionId: 'S1',
          battleId: `B${i}`,
          slot: i,
          winnerSide: side as 'a',
        }),
      ),
      ev('ranked.set-completed', { sessionId: 'S1', winnerSide: 'a', outcome: 'normal' }),
      ev('session.completed', { sessionId: 'S1', winnerSide: 'a' }),
    ]);
    const match = state.matches.ma_S1;
    expect(match?.teamA).toEqual(['jotaro-kujo']);
    expect(match?.teamB).toEqual(['dio']);
    expect(match?.mode).toBe('ranked');
  });
});

// ── Draft Arena ─────────────────────────────────────────────────────────────

describe('Draft Arena', () => {
  const POOL = ['dio', 'jotaro-kujo', 'giorno', 'kars', 'rohan', 'jolyne'];

  const draftBase = (firstSide: 'a' | 'b' = 'a') => [
    ...baseSessionEvents('S1', { mode: 'draft' }),
    ev('draft.pool-generated', {
      sessionId: 'S1',
      firstSide,
      draw: {
        algorithm: 'balanced',
        algorithmVersion: 2,
        seed: 'd',
        eligibleFighterIds: POOL,
        tierSnapshot: {},
        settingsSnapshot: {} as never,
        teamA: [],
        teamB: [],
        pool: POOL,
        generatedAt: '2026-01-01T00:00:00.000Z',
      },
    }),
  ];

  it('uses the A–B–B–A–A–B snake order', () => {
    expect(draftOrderFrom('a')).toEqual(['a', 'b', 'b', 'a', 'a', 'b']);
    expect(draftOrderFrom('b')).toEqual(['b', 'a', 'a', 'b', 'b', 'a']);
  });

  it('gives each side exactly three picks', () => {
    const order = draftOrderFrom('a');
    expect(order.filter((s) => s === 'a')).toHaveLength(3);
    expect(order.filter((s) => s === 'b')).toHaveLength(3);
  });

  it('rejects a pick taken out of turn', () => {
    const { state, rejections } = reduce([
      ...draftBase('a'),
      ev('draft.pick-committed', { sessionId: 'S1', side: 'b', fighterId: 'dio', index: 0 }),
    ]);
    expect((state.sessions.S1 as Session).draft?.picks).toHaveLength(0);
    expect(rejections.some((r) => r.reason === 'not-your-turn')).toBe(true);
  });

  it('resolves a simultaneous claim in favour of the first event', () => {
    const { state, rejections } = reduce([
      ...draftBase('a'),
      ev('draft.pick-committed', { sessionId: 'S1', side: 'a', fighterId: 'dio', index: 0 }),
      // Second device tried to claim the same slot at the same moment.
      ev('draft.pick-committed', { sessionId: 'S1', side: 'a', fighterId: 'kars', index: 0 }, {
        actorDeviceId: 'dev2',
      }),
    ]);
    const s = state.sessions.S1 as Session;
    expect(s.draft?.picks).toHaveLength(1);
    expect(s.draft?.picks[0]?.fighterId).toBe('dio');
    expect(rejections[0]?.actorDeviceId).toBe('dev2');
    expect(rejections[0]?.reason).toBe('already-taken');
  });

  it('rejects claiming a fighter that has already gone', () => {
    const { state, rejections } = reduce([
      ...draftBase('a'),
      ev('draft.pick-committed', { sessionId: 'S1', side: 'a', fighterId: 'dio', index: 0 }),
      ev('draft.pick-committed', { sessionId: 'S1', side: 'b', fighterId: 'dio', index: 1 }),
    ]);
    expect((state.sessions.S1 as Session).draft?.picks).toHaveLength(1);
    expect(rejections.some((r) => r.reason === 'already-taken')).toBe(true);
  });

  it('rejects a fighter that was never in the pool', () => {
    const { rejections } = reduce([
      ...draftBase('a'),
      ev('draft.pick-committed', { sessionId: 'S1', side: 'a', fighterId: 'baoh', index: 0 }),
    ]);
    expect(rejections.some((r) => r.message.includes('not in the pool'))).toBe(true);
  });

  it('locks the pool on the first pick', () => {
    const { state, rejections } = reduce([
      ...draftBase('a'),
      ev('draft.pick-committed', { sessionId: 'S1', side: 'a', fighterId: 'dio', index: 0 }),
      ev('draft.first-side-set', { sessionId: 'S1', firstSide: 'b' }),
    ]);
    expect((state.sessions.S1 as Session).draft?.locked).toBe(true);
    expect(rejections.some((r) => r.message.match(/starter can no longer change/i))).toBe(true);
  });

  it('splits the pool three and three, then moves to ordering', () => {
    const order = draftOrderFrom('a');
    const { state } = reduce([
      ...draftBase('a'),
      ...order.map((side, i) =>
        ev('draft.pick-committed', {
          sessionId: 'S1',
          side,
          fighterId: POOL[i] as string,
          index: i,
        }),
      ),
    ]);
    const s = state.sessions.S1 as Session;
    expect(draftTeam(s, 'a')).toHaveLength(3);
    expect(draftTeam(s, 'b')).toHaveLength(3);
    expect(remainingDraftPool(s)).toHaveLength(0);
    expect(currentDraftSide(s)).toBeNull();
    expect(s.phase).toBe('order');
    expect(new Set([...draftTeam(s, 'a'), ...draftTeam(s, 'b')]).size).toBe(6);
  });

  it('resetting clears the pool so it can be rerolled', () => {
    const { state } = reduce([
      ...draftBase('a'),
      ev('draft.pick-committed', { sessionId: 'S1', side: 'a', fighterId: 'dio', index: 0 }),
      ev('draft.reset', { sessionId: 'S1' }),
    ]);
    const s = state.sessions.S1 as Session;
    expect(s.draft).toBeUndefined();
    expect(s.draw).toBeUndefined();
    expect(s.phase).toBe('setup');
  });
});

// ── Mirror ──────────────────────────────────────────────────────────────────

describe('Mirror', () => {
  it('stores the shared lineup on the session', () => {
    const shared = ['dio', 'jotaro-kujo', 'giorno'];
    const { state } = reduce([
      ...baseSessionEvents('S1', { mode: 'mirror' }),
      ev('draw.generated', {
        sessionId: 'S1',
        draw: {
          algorithm: 'balanced',
          algorithmVersion: 2,
          seed: 'm',
          eligibleFighterIds: shared,
          tierSnapshot: {},
          settingsSnapshot: {} as never,
          teamA: shared,
          teamB: shared,
          shared,
          generatedAt: '2026-01-01T00:00:00.000Z',
        },
      }),
    ]);
    const s = state.sessions.S1 as Session;
    expect(s.mirror?.shared).toEqual(shared);
    expect(s.draw?.teamA).toEqual(s.draw?.teamB);
  });
});

// ── BTB validation helper ───────────────────────────────────────────────────

describe('BTB team validation', () => {
  const team = (name: string, ids: string[]) => ({
    name,
    color: '#fff',
    playerIds: ids,
    captainId: ids[0] ?? null,
  });

  it('accepts equal, disjoint teams', () => {
    expect(validateBtbTeams(team('A', ['1', '2']), team('B', ['3', '4']), 2).ok).toBe(true);
  });

  it('rejects the wrong size', () => {
    expect(validateBtbTeams(team('A', ['1']), team('B', ['3', '4']), 2).ok).toBe(false);
  });

  it('rejects a shared player', () => {
    const r = validateBtbTeams(team('A', ['1', '2']), team('B', ['2', '4']), 2);
    expect(r.ok).toBe(false);
  });
});
