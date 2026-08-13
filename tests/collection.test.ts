import { beforeEach, describe, expect, it } from 'vitest';
import { draw } from '@/domain/randomizer';
import { reduce } from '@/domain/reducers';
import { computePlayerStats, pullTierRates, selectMatches } from '@/domain/stats';
import type { SharedEvent } from '@/domain/events/types';
import type { DrawRecord, Session } from '@/domain/types';
import { baseSessionEvents, ctx, ev, player, REAL_ROSTER, resetEventClock } from './helpers';

beforeEach(resetEventClock);

function comebackDraw(seed: string): DrawRecord {
  const out = draw(
    ctx({
      algorithm: 'comeback',
      seed,
      playerA: player('P1'),
      playerB: player('P2'),
    }),
  );
  if (!out.ok) throw new Error('draw failed');
  // The reducer keys pity and pulls off the diagnostics' playerId.
  return out.record;
}

describe('collection & pity only move on an accepted draw', () => {
  it('generating a draw changes nothing', () => {
    const record = comebackDraw('gen');
    const { state } = reduce([
      ...baseSessionEvents('S1'),
      ev('draw.generated', { sessionId: 'S1', draw: record }),
    ]);
    expect(state.players.P1?.pulls).toEqual({});
    expect(state.players.P1?.luck).toEqual({ 1: 0, 3: 0, 5: 0 });
  });

  it('rerolling repeatedly still changes nothing', () => {
    const events: SharedEvent[] = [...baseSessionEvents('S1')];
    for (let i = 0; i < 12; i += 1) {
      events.push(ev('draw.generated', { sessionId: 'S1', draw: comebackDraw(`reroll-${i}`) }));
    }
    const { state } = reduce(events);
    expect(state.players.P1?.pulls).toEqual({});
    expect(state.players.P2?.pulls).toEqual({});
    expect(state.players.P1?.luck).toEqual({ 1: 0, 3: 0, 5: 0 });
  });

  it('accepting records the pulls and advances the meters', () => {
    const record = comebackDraw('accept');
    const { state } = reduce([
      ...baseSessionEvents('S1'),
      ev('draw.generated', { sessionId: 'S1', draw: record }),
      ev('draw.accepted', { sessionId: 'S1', draw: record }),
    ]);
    const p1 = state.players.P1;
    expect(Object.keys(p1?.pulls ?? {})).toHaveLength(3);
    for (const id of record.teamA) expect(p1?.pulls[id]).toBe(1);
    expect(p1?.luck).toEqual(record.comeback?.a.luckAfter);
  });

  it('counts duplicates across accepted draws', () => {
    const record = comebackDraw('dupe');
    const { state } = reduce([
      ...baseSessionEvents('S1'),
      ev('draw.accepted', { sessionId: 'S1', draw: record }),
      ev('draw.accepted', { sessionId: 'S1', draw: record }),
      ev('draw.accepted', { sessionId: 'S1', draw: record }),
    ]);
    for (const id of record.teamA) expect(state.players.P1?.pulls[id]).toBe(3);
  });

  it('a preview-then-reroll-then-accept only counts the accepted team', () => {
    const previewed = comebackDraw('preview');
    const accepted = comebackDraw('final');
    const { state } = reduce([
      ...baseSessionEvents('S1'),
      ev('draw.generated', { sessionId: 'S1', draw: previewed }),
      ev('draw.slot-rerolled', { sessionId: 'S1', side: 'a', slot: 0, draw: accepted }),
      ev('draw.accepted', { sessionId: 'S1', draw: accepted }),
    ]);
    const pulls = state.players.P1?.pulls ?? {};
    const totalPulled = Object.values(pulls).reduce((s, n) => s + n, 0);
    expect(totalPulled).toBe(3);
    for (const id of accepted.teamA) expect(pulls[id]).toBe(1);
  });

  it('a Balanced or Chaos draw never touches the collection', () => {
    const balanced = draw(ctx({ algorithm: 'balanced', seed: 'bal' }));
    expect(balanced.ok).toBe(true);
    if (!balanced.ok) return;
    const { state } = reduce([
      ...baseSessionEvents('S1'),
      ev('draw.accepted', { sessionId: 'S1', draw: balanced.record }),
    ]);
    expect(state.players.P1?.pulls).toEqual({});
    expect(state.players.P1?.luck).toEqual({ 1: 0, 3: 0, 5: 0 });
  });

  it('derives actual pull rates per tier', () => {
    const record = comebackDraw('rates');
    const { state } = reduce([
      ...baseSessionEvents('S1'),
      ev('draw.accepted', { sessionId: 'S1', draw: record }),
    ]);
    const tierOf = (id: string) => REAL_ROSTER.find((f) => f.id === id)?.tierValue;
    const rates = pullTierRates(state.players.P1?.pulls ?? {}, tierOf);
    expect(rates.total).toBe(3);
    const sum = Object.values(rates.rates).reduce((s, n) => s + n, 0);
    expect(sum).toBeCloseTo(1, 6);
  });
});

describe('loss streaks', () => {
  function completedSession(id: string, winner: 'a' | 'b'): SharedEvent[] {
    return [
      ev(
        'session.created',
        {
          sessionId: id,
          mode: 'standard',
          algorithm: 'balanced',
          scoring: 'total-points',
          teamSize: 3,
          filters: { sources: [], tiers: [], excluded: [], excludedA: [], excludedB: [], ownership: [] },
          tierSnapshot: {},
        },
        { aggregateId: id },
      ),
      ev(
        'session.participants-selected',
        { sessionId: id, playerAId: 'P1', playerBId: 'P2' },
        { aggregateId: id },
      ),
      ...[0, 1].map((slot) =>
        ev(
          'battle.recorded',
          { sessionId: id, battleId: `${id}-b${slot}`, slot, winnerSide: winner },
          { aggregateId: id },
        ),
      ),
      ev('session.completed', { sessionId: id, winnerSide: winner }, { aggregateId: id }),
    ];
  }

  it('grows on consecutive losses and resets on a win', () => {
    const { state } = reduce([
      ev('player.created', { playerId: 'P1', name: 'Alice', color: '#fff' }, {
        aggregateType: 'player',
        aggregateId: 'P1',
      }),
      ev('player.created', { playerId: 'P2', name: 'Bruno', color: '#000' }, {
        aggregateType: 'player',
        aggregateId: 'P2',
      }),
      ...completedSession('S1', 'b'),
      ...completedSession('S2', 'b'),
      ...completedSession('S3', 'b'),
    ]);
    expect(state.players.P1?.lossStreak).toBe(3);
    expect(state.players.P2?.lossStreak).toBe(0);

    const { state: after } = reduce([
      ev('player.created', { playerId: 'P1', name: 'Alice', color: '#fff' }, {
        aggregateType: 'player',
        aggregateId: 'P1',
      }),
      ev('player.created', { playerId: 'P2', name: 'Bruno', color: '#000' }, {
        aggregateType: 'player',
        aggregateId: 'P2',
      }),
      ...completedSession('S1', 'b'),
      ...completedSession('S2', 'b'),
      ...completedSession('S3', 'a'),
    ]);
    expect(after.players.P1?.lossStreak).toBe(0);
    expect(after.players.P2?.lossStreak).toBe(1);
  });
});

describe('derived player statistics', () => {
  it('keeps ranked, casual and BTB records separate', () => {
    const events: SharedEvent[] = [
      ev('player.created', { playerId: 'P1', name: 'Alice', color: '#fff' }, {
        aggregateType: 'player',
        aggregateId: 'P1',
      }),
      ev('player.created', { playerId: 'P2', name: 'Bruno', color: '#000' }, {
        aggregateType: 'player',
        aggregateId: 'P2',
      }),
    ];

    for (const [i, mode] of (['standard', 'ranked', 'draft'] as const).entries()) {
      const id = `S${i}`;
      events.push(
        ev(
          'session.created',
          {
            sessionId: id,
            mode,
            algorithm: 'balanced',
            scoring: 'total-points',
            teamSize: 3,
            filters: {
              sources: [],
              tiers: [],
              excluded: [],
              excludedA: [],
              excludedB: [],
              ownership: [],
            },
            tierSnapshot: {},
          },
          { aggregateId: id },
        ),
        ev(
          'session.participants-selected',
          { sessionId: id, playerAId: 'P1', playerBId: 'P2' },
          { aggregateId: id },
        ),
        ev(
          'battle.recorded',
          { sessionId: id, battleId: `${id}b0`, slot: 0, winnerSide: 'a' },
          { aggregateId: id },
        ),
        ev(
          'battle.recorded',
          { sessionId: id, battleId: `${id}b1`, slot: 1, winnerSide: 'a' },
          { aggregateId: id },
        ),
        ev('session.completed', { sessionId: id, winnerSide: 'a' }, { aggregateId: id }),
      );
    }

    const { state } = reduce(events);
    const stats = computePlayerStats(state, 'P1');
    expect(stats.casual.wins).toBe(2); // standard + draft
    expect(stats.ranked.wins).toBe(1);
    expect(stats.btb.played).toBe(0);
    expect(stats.overall.wins).toBe(3);
    expect(selectMatches(state)).toHaveLength(3);
  });

  it('a session that is reopened withdraws its match until it completes again', () => {
    const events = [
      ...baseSessionEvents('S1'),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B1', slot: 0, winnerSide: 'a' }),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B2', slot: 1, winnerSide: 'a' }),
      ev('session.completed', { sessionId: 'S1', winnerSide: 'a' }),
    ];
    expect(Object.keys(reduce(events).state.matches)).toHaveLength(1);

    const reopened = reduce([...events, ev('session.reopened', { sessionId: 'S1' })]);
    expect(Object.keys(reopened.state.matches)).toHaveLength(0);
    expect((reopened.state.sessions.S1 as Session).phase).toBe('scoring');
  });
});
