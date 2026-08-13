import { beforeEach, describe, expect, it } from 'vitest';
import { reduce, scoreFixture, scoreSession } from '@/domain/reducers';
import { btbStanding, knockoutChain, knockoutFrontline, totalPointsPairings } from '@/domain/rules';
import type { Session } from '@/domain/types';
import { baseSessionEvents, ev, resetEventClock } from './helpers';

beforeEach(resetEventClock);

const TEAM_A = ['jotaro-kujo', 'dio', 'kakyoin'];
const TEAM_B = ['giorno', 'diavolo', 'mista'];

function sessionWith(
  battles: { slot: number; winnerSide: 'a' | 'b' | 'draw'; winner?: string; loser?: string }[],
  opts: { scoring?: 'total-points' | 'knockout'; mode?: Session['mode'] } = {},
): Session {
  const events = [
    ...baseSessionEvents('S1', { scoring: opts.scoring ?? 'total-points' }),
    ev('draw.accepted', {
      sessionId: 'S1',
      draw: {
        algorithm: 'balanced',
        algorithmVersion: 2,
        seed: 's',
        eligibleFighterIds: [...TEAM_A, ...TEAM_B],
        tierSnapshot: {},
        settingsSnapshot: {} as never,
        teamA: TEAM_A,
        teamB: TEAM_B,
        generatedAt: '2026-01-01T00:00:00.000Z',
      },
    }),
    ev('order.committed', { sessionId: 'S1', side: 'a', order: TEAM_A }),
    ev('order.committed', { sessionId: 'S1', side: 'b', order: TEAM_B }),
    ...battles.map((b, i) =>
      ev('battle.recorded', {
        sessionId: 'S1',
        battleId: `B${i}`,
        slot: b.slot,
        winnerSide: b.winnerSide,
        ...(b.winner ? { winnerFighterId: b.winner } : {}),
        ...(b.loser ? { loserFighterId: b.loser } : {}),
      }),
    ),
  ];
  const { state } = reduce(events);
  const session = state.sessions.S1 as Session;
  if (opts.mode) session.mode = opts.mode;
  return session;
}

describe('Total Points scoring', () => {
  it('pairs slot against slot', () => {
    const pairs = totalPointsPairings(TEAM_A, TEAM_B);
    expect(pairs).toEqual([
      { slot: 0, aId: 'jotaro-kujo', bId: 'giorno' },
      { slot: 1, aId: 'dio', bId: 'diavolo' },
      { slot: 2, aId: 'kakyoin', bId: 'mista' },
    ]);
  });

  it('awards one point per matchup and finishes 3–0', () => {
    const s = sessionWith([
      { slot: 0, winnerSide: 'a' },
      { slot: 1, winnerSide: 'a' },
      { slot: 2, winnerSide: 'a' },
    ]);
    const r = scoreSession(s);
    expect(r.scoreA).toBe(3);
    expect(r.scoreB).toBe(0);
    expect(r.decided).toBe(true);
    expect(r.winnerSide).toBe('a');
  });

  it('finishes 2–1', () => {
    const r = scoreSession(
      sessionWith([
        { slot: 0, winnerSide: 'a' },
        { slot: 1, winnerSide: 'b' },
        { slot: 2, winnerSide: 'a' },
      ]),
    );
    expect([r.scoreA, r.scoreB]).toEqual([2, 1]);
    expect(r.winnerSide).toBe('a');
  });

  it('still plays slot 3 at 2–0 — that is what makes a 3–0 possible', () => {
    const twoNil = sessionWith([
      { slot: 0, winnerSide: 'b' },
      { slot: 1, winnerSide: 'b' },
    ]);
    expect(scoreSession(twoNil).decided).toBe(false);

    const threeNil = sessionWith([
      { slot: 0, winnerSide: 'b' },
      { slot: 1, winnerSide: 'b' },
      { slot: 2, winnerSide: 'b' },
    ]);
    const r = scoreSession(threeNil);
    expect(r.decided).toBe(true);
    expect(r.winnerSide).toBe('b');
    expect(r.scoreB).toBe(3);
    // All three matchups are on the record, as the mode requires.
    expect(threeNil.battles).toHaveLength(3);
  });

  it('rejects a fourth matchup once every slot has been played', () => {
    const s = sessionWith([
      { slot: 0, winnerSide: 'a' },
      { slot: 1, winnerSide: 'b' },
      { slot: 2, winnerSide: 'a' },
      { slot: 0, winnerSide: 'b' },
    ]);
    expect(s.battles).toHaveLength(3);
  });

  it('can end level when matchups are drawn', () => {
    const r = scoreSession(
      sessionWith([
        { slot: 0, winnerSide: 'a' },
        { slot: 1, winnerSide: 'b' },
        { slot: 2, winnerSide: 'draw' },
      ]),
    );
    expect(r.decided).toBe(true);
    expect(r.winnerSide).toBeUndefined();
  });

  it('is undecided at 1–1 with a slot left', () => {
    const r = scoreSession(
      sessionWith([
        { slot: 0, winnerSide: 'a' },
        { slot: 1, winnerSide: 'b' },
      ]),
    );
    expect(r.decided).toBe(false);
  });

  it('records exactly which fighter beat which', () => {
    const s = sessionWith([
      { slot: 0, winnerSide: 'a', winner: 'jotaro-kujo', loser: 'giorno' },
    ]);
    expect(s.battles[0]?.winnerFighterId).toBe('jotaro-kujo');
    expect(s.battles[0]?.loserFighterId).toBe('giorno');
  });

  it('a draw advances neither score', () => {
    const r = scoreSession(sessionWith([{ slot: 0, winnerSide: 'draw' }]));
    expect(r.scoreA).toBe(0);
    expect(r.scoreB).toBe(0);
  });

  it('excludes voided battles from the score', () => {
    const events = [
      ...baseSessionEvents('S1'),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B1', slot: 0, winnerSide: 'a' }),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B2', slot: 1, winnerSide: 'a' }),
      ev('battle.voided', { sessionId: 'S1', battleId: 'B2', voidsEventId: 'x' }),
    ];
    const { state } = reduce(events);
    const s = state.sessions.S1 as Session;
    expect(s.scoreA).toBe(1);
    expect(s.battles.find((b) => b.id === 'B2')?.voided).toBe(true);
  });
});

describe('Knockout scoring', () => {
  it('eliminates the loser and keeps the winner on', () => {
    const s = sessionWith(
      [{ slot: 0, winnerSide: 'a', winner: 'jotaro-kujo', loser: 'giorno' }],
      { scoring: 'knockout' },
    );
    const front = knockoutFrontline(s);
    expect(front.aId).toBe('jotaro-kujo'); // stayed on
    expect(front.bId).toBe('diavolo'); // next up
  });

  it('ends when one side has lost every fighter', () => {
    const r = scoreSession(
      sessionWith(
        [
          { slot: 0, winnerSide: 'a', winner: 'jotaro-kujo', loser: 'giorno' },
          { slot: 1, winnerSide: 'a', winner: 'jotaro-kujo', loser: 'diavolo' },
          { slot: 2, winnerSide: 'a', winner: 'jotaro-kujo', loser: 'mista' },
        ],
        { scoring: 'knockout' },
      ),
    );
    expect(r.decided).toBe(true);
    expect(r.winnerSide).toBe('a');
    expect(r.survivorsA).toBe(3);
    expect(r.survivorsB).toBe(0);
  });

  it('records the chronological defeat chain', () => {
    const s = sessionWith(
      [
        { slot: 0, winnerSide: 'a', winner: 'jotaro-kujo', loser: 'giorno' },
        { slot: 1, winnerSide: 'b', winner: 'diavolo', loser: 'jotaro-kujo' },
        { slot: 2, winnerSide: 'b', winner: 'diavolo', loser: 'dio' },
      ],
      { scoring: 'knockout' },
    );
    expect(knockoutChain(s)).toEqual([
      { side: 'b', fighterId: 'giorno' },
      { side: 'a', fighterId: 'jotaro-kujo' },
      { side: 'a', fighterId: 'dio' },
    ]);
    const r = scoreSession(s);
    expect(r.survivorsA).toBe(1);
    expect(r.survivorsB).toBe(2);
    expect(r.decided).toBe(false);
  });

  it('counts total KOs as the score', () => {
    const r = scoreSession(
      sessionWith(
        [
          { slot: 0, winnerSide: 'a' },
          { slot: 1, winnerSide: 'b' },
          { slot: 2, winnerSide: 'b' },
        ],
        { scoring: 'knockout' },
      ),
    );
    expect(r.scoreA).toBe(1);
    expect(r.scoreB).toBe(2);
  });
});

// ── Better Team Battle ──────────────────────────────────────────────────────

function btbEvents(size: 2 | 3 | 4) {
  const players = Array.from({ length: size * 2 }, (_, i) => `P${i + 1}`);
  return [
    ...players.map((id, i) =>
      ev('player.created', { playerId: id, name: `Player ${i + 1}`, color: '#FFC02E' }, {
        aggregateType: 'player',
        aggregateId: id,
      }),
    ),
    ev('session.created', {
      sessionId: 'S1',
      mode: 'btb',
      algorithm: 'balanced',
      scoring: 'total-points',
      teamSize: 3,
      filters: { sources: [], tiers: [], excluded: [], excludedA: [], excludedB: [], ownership: [] },
      tierSnapshot: {},
    }),
    ev('btb.configured', {
      sessionId: 'S1',
      size,
      fullTracker: false,
      regenerateEachBattle: false,
    }),
    ev('btb.teams-assigned', {
      sessionId: 'S1',
      teamA: {
        name: 'Alpha',
        color: '#FFC02E',
        playerIds: players.slice(0, size),
        captainId: players[0] as string,
      },
      teamB: {
        name: 'Beta',
        color: '#2F6FB5',
        playerIds: players.slice(size),
        captainId: players[size] as string,
      },
    }),
    ev('btb.fixtures-set', {
      sessionId: 'S1',
      fixtures: Array.from({ length: size }, (_, i) => ({
        id: `F${i}`,
        playerAId: players[i] as string,
        playerBId: players[size + i] as string,
      })),
    }),
  ];
}

function fixtureWins(fixtureId: string, pattern: ('a' | 'b')[], offset: number) {
  return pattern.map((side, i) =>
    ev('btb.fixture-battle-recorded', {
      sessionId: 'S1',
      fixtureId,
      battleId: `FB${offset}_${i}`,
      winnerSide: side,
    }),
  );
}

describe('BTB fixture scoring', () => {
  it('a fixture is best-of-3: first to two battle wins', () => {
    const { state } = reduce([...btbEvents(2), ...fixtureWins('F0', ['a', 'a'], 0)]);
    const fx = state.sessions.S1?.btb?.fixtures.find((f) => f.id === 'F0');
    const r = scoreFixture(fx!);
    expect(r.winsA).toBe(2);
    expect(r.decided).toBe(true);
    expect(r.winnerSide).toBe('a');
    expect(fx?.status).toBe('awaiting-result');
  });

  it('rejects a third battle once the fixture is already decided', () => {
    const { state, rejections } = reduce([
      ...btbEvents(2),
      ...fixtureWins('F0', ['a', 'a', 'b'], 0),
    ]);
    const fx = state.sessions.S1?.btb?.fixtures.find((f) => f.id === 'F0');
    expect(fx?.battles).toHaveLength(2);
    expect(rejections.some((r) => r.reason === 'wrong-phase')).toBe(true);
  });

  it('awards one team point per completed fixture', () => {
    const { state } = reduce([
      ...btbEvents(2),
      ...fixtureWins('F0', ['a', 'a'], 0),
      ev('btb.fixture-completed', { sessionId: 'S1', fixtureId: 'F0', winnerSide: 'a' }),
      ...fixtureWins('F1', ['b', 'b'], 1),
      ev('btb.fixture-completed', { sessionId: 'S1', fixtureId: 'F1', winnerSide: 'b' }),
    ]);
    const s = state.sessions.S1 as Session;
    expect(s.btb?.pointsA).toBe(1);
    expect(s.btb?.pointsB).toBe(1);
  });

  it('materialises one match per completed fixture', () => {
    const { state } = reduce([
      ...btbEvents(2),
      ...fixtureWins('F0', ['a', 'a'], 0),
      ev('btb.fixture-completed', { sessionId: 'S1', fixtureId: 'F0', winnerSide: 'a' }),
    ]);
    const matches = Object.values(state.matches);
    expect(matches).toHaveLength(1);
    expect(matches[0]?.mode).toBe('btb');
    expect(matches[0]?.winnerPlayerId).toBe('P1');
  });

  it('refuses a substitution after the fixture has begun', () => {
    const { state, rejections } = reduce([
      ...btbEvents(2),
      ev('btb.fixture-started', { sessionId: 'S1', fixtureId: 'F0' }),
      ev('btb.substitution', { sessionId: 'S1', fixtureId: 'F0', side: 'a', playerId: 'P2' }),
    ]);
    const fx = state.sessions.S1?.btb?.fixtures.find((f) => f.id === 'F0');
    expect(fx?.playerAId).toBe('P1');
    expect(rejections.some((r) => r.type === 'btb.substitution')).toBe(true);
  });

  it('allows a substitution before the fixture begins', () => {
    const { state } = reduce([
      ...btbEvents(2),
      ev('btb.substitution', { sessionId: 'S1', fixtureId: 'F0', side: 'a', playerId: 'P2' }),
    ]);
    const fx = state.sessions.S1?.btb?.fixtures.find((f) => f.id === 'F0');
    expect(fx?.playerAId).toBe('P2');
  });

  it('rejects unequal team sizes', () => {
    const { rejections } = reduce([
      ...btbEvents(2),
      ev('btb.teams-assigned', {
        sessionId: 'S1',
        teamA: { name: 'A', color: '#fff', playerIds: ['P1'], captainId: 'P1' },
        teamB: { name: 'B', color: '#000', playerIds: ['P3', 'P4'], captainId: 'P3' },
      }),
    ]);
    expect(rejections.some((r) => r.message.includes('same number of players'))).toBe(true);
  });

  it('rejects a player appearing on both teams', () => {
    const { rejections } = reduce([
      ...btbEvents(2),
      ev('btb.teams-assigned', {
        sessionId: 'S1',
        teamA: { name: 'A', color: '#fff', playerIds: ['P1', 'P2'], captainId: 'P1' },
        teamB: { name: 'B', color: '#000', playerIds: ['P2', 'P4'], captainId: 'P2' },
      }),
    ]);
    expect(rejections.some((r) => r.message.includes('both teams'))).toBe(true);
  });

  it('never touches Elo', () => {
    const { state } = reduce([
      ...btbEvents(2),
      ...fixtureWins('F0', ['a', 'a'], 0),
      ev('btb.fixture-completed', { sessionId: 'S1', fixtureId: 'F0', winnerSide: 'a' }),
    ]);
    // Elo is derived from ranked matches only; a BTB match must not qualify.
    const ranked = Object.values(state.matches).filter((m) => m.mode === 'ranked');
    expect(ranked).toHaveLength(0);
  });
});

describe('BTB tiebreakers', () => {
  it('decides on fixture points when they differ', () => {
    const { state } = reduce([
      ...btbEvents(2),
      ...fixtureWins('F0', ['a', 'a'], 0),
      ev('btb.fixture-completed', { sessionId: 'S1', fixtureId: 'F0', winnerSide: 'a' }),
      ...fixtureWins('F1', ['a', 'a'], 1),
      ev('btb.fixture-completed', { sessionId: 'S1', fixtureId: 'F1', winnerSide: 'a' }),
    ]);
    const st = btbStanding(state.sessions.S1 as Session);
    expect(st.complete).toBe(true);
    expect(st.winnerSide).toBe('a');
    expect(st.tiebreakNeeded).toBe(null);
  });

  it('falls back to total individual battle wins when points are level', () => {
    // A wins 2–0, B wins 2–1 → points 1–1, battle wins 3–2 to A.
    const { state } = reduce([
      ...btbEvents(2),
      ...fixtureWins('F0', ['a', 'a'], 0),
      ev('btb.fixture-completed', { sessionId: 'S1', fixtureId: 'F0', winnerSide: 'a' }),
      ...fixtureWins('F1', ['a', 'b', 'b'], 1),
      ev('btb.fixture-completed', { sessionId: 'S1', fixtureId: 'F1', winnerSide: 'b' }),
    ]);
    const st = btbStanding(state.sessions.S1 as Session);
    expect(st.pointsA).toBe(1);
    expect(st.pointsB).toBe(1);
    expect(st.battleWinsA).toBe(3);
    expect(st.battleWinsB).toBe(2);
    expect(st.tiebreakNeeded).toBe('battle-wins');
    expect(st.winnerSide).toBe('a');
  });

  it('calls for a captain duel when battle wins are level too', () => {
    // Both fixtures go 2–0 to opposite sides: points 1–1, battle wins 2–2.
    const { state } = reduce([
      ...btbEvents(2),
      ...fixtureWins('F0', ['a', 'a'], 0),
      ev('btb.fixture-completed', { sessionId: 'S1', fixtureId: 'F0', winnerSide: 'a' }),
      ...fixtureWins('F1', ['b', 'b'], 1),
      ev('btb.fixture-completed', { sessionId: 'S1', fixtureId: 'F1', winnerSide: 'b' }),
    ]);
    const st = btbStanding(state.sessions.S1 as Session);
    expect(st.battleWinsA).toBe(2);
    expect(st.battleWinsB).toBe(2);
    expect(st.tiebreakNeeded).toBe('captain-duel');
    expect(st.winnerSide).toBe(null);
  });

  it('records the captain duel result', () => {
    const { state } = reduce([
      ...btbEvents(2),
      ...fixtureWins('F0', ['a', 'a'], 0),
      ev('btb.fixture-completed', { sessionId: 'S1', fixtureId: 'F0', winnerSide: 'a' }),
      ...fixtureWins('F1', ['b', 'b'], 1),
      ev('btb.fixture-completed', { sessionId: 'S1', fixtureId: 'F1', winnerSide: 'b' }),
      ev('btb.tiebreak-resolved', { sessionId: 'S1', method: 'captain-duel', winnerSide: 'b' }),
    ]);
    const s = state.sessions.S1 as Session;
    expect(s.winnerSide).toBe('b');
    expect(s.btb?.tiebreak).toBe('captain-duel');
  });

  it('3v3 cannot tie on fixture points', () => {
    const { state } = reduce([
      ...btbEvents(3),
      ...fixtureWins('F0', ['a', 'a'], 0),
      ev('btb.fixture-completed', { sessionId: 'S1', fixtureId: 'F0', winnerSide: 'a' }),
      ...fixtureWins('F1', ['b', 'b'], 1),
      ev('btb.fixture-completed', { sessionId: 'S1', fixtureId: 'F1', winnerSide: 'b' }),
      ...fixtureWins('F2', ['a', 'a'], 2),
      ev('btb.fixture-completed', { sessionId: 'S1', fixtureId: 'F2', winnerSide: 'a' }),
    ]);
    const st = btbStanding(state.sessions.S1 as Session);
    expect(st.pointsA).toBe(2);
    expect(st.pointsB).toBe(1);
    expect(st.tiebreakNeeded).toBe(null);
  });

  it('reopening a fixture withdraws its point and its match', () => {
    const { state } = reduce([
      ...btbEvents(2),
      ...fixtureWins('F0', ['a', 'a'], 0),
      ev('btb.fixture-completed', { sessionId: 'S1', fixtureId: 'F0', winnerSide: 'a' }),
      ev('btb.fixture-reopened', { sessionId: 'S1', fixtureId: 'F0' }),
    ]);
    const s = state.sessions.S1 as Session;
    expect(s.btb?.pointsA).toBe(0);
    expect(Object.keys(state.matches)).toHaveLength(0);
  });
});
