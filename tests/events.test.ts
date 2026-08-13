import { beforeEach, describe, expect, it } from 'vitest';
import { compareEvents, mergeEvents, sortEvents } from '@/domain/events/types';
import type { SharedEvent } from '@/domain/events/types';
import { RACE_LOST_MESSAGE, reduce } from '@/domain/reducers';
import type { Session } from '@/domain/types';
import { baseSessionEvents, ev, permute, resetEventClock } from './helpers';

beforeEach(resetEventClock);

describe('event ordering', () => {
  it('sorts by server time, then key', () => {
    const a = ev('system.initialized', {}, { id: 'z', serverAt: '2026-01-01T00:00:01.000Z' });
    const b = ev('system.initialized', {}, { id: 'a', serverAt: '2026-01-01T00:00:01.000Z' });
    const c = ev('system.initialized', {}, { id: 'm', serverAt: '2026-01-01T00:00:00.000Z' });
    const sorted = sortEvents([a, b, c]);
    expect(sorted.map((e) => e.id)).toEqual(['m', 'a', 'z']);
  });

  it('falls back to the client time when a server time is missing', () => {
    const a = ev('system.initialized', {}, { id: 'x', clientCreatedAt: '2026-01-01T00:00:05.000Z' });
    delete (a as Partial<SharedEvent>).serverAt;
    const b = ev('system.initialized', {}, { id: 'y', serverAt: '2026-01-01T00:00:01.000Z' });
    expect(compareEvents(a, b)).toBeGreaterThan(0);
  });

  it('never trusts arrival order — any permutation reduces identically', () => {
    const events = [
      ...baseSessionEvents('S1'),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B1', slot: 0, winnerSide: 'a' }),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B2', slot: 1, winnerSide: 'b' }),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B3', slot: 2, winnerSide: 'a' }),
      ev('session.completed', { sessionId: 'S1', winnerSide: 'a' }),
    ];
    const canonical = JSON.stringify(reduce(sortEvents(events)).state);
    for (let i = 1; i <= 25; i += 1) {
      const scrambled = permute(events, i);
      const result = JSON.stringify(reduce(sortEvents(scrambled)).state);
      expect(result).toBe(canonical);
    }
  });
});

describe('event deduplication', () => {
  it('drops duplicate ids', () => {
    const one = ev('system.initialized', {}, { id: 'dup' });
    const merged = mergeEvents([one], [one], [one]);
    expect(merged).toHaveLength(1);
  });

  it('prefers the server-stamped copy over an optimistic local one', () => {
    const optimistic = ev('system.initialized', {}, { id: 'e1' });
    delete (optimistic as Partial<SharedEvent>).serverAt;
    const stamped = ev('system.initialized', {}, { id: 'e1', serverAt: '2026-06-01T00:00:00.000Z' });
    const merged = mergeEvents([optimistic], [stamped]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.serverAt).toBe('2026-06-01T00:00:00.000Z');
  });

  it('does not let a later local echo overwrite the stamped copy', () => {
    const stamped = ev('system.initialized', {}, { id: 'e1', serverAt: '2026-06-01T00:00:00.000Z' });
    const optimistic = ev('system.initialized', {}, { id: 'e1' });
    delete (optimistic as Partial<SharedEvent>).serverAt;
    const merged = mergeEvents([stamped], [optimistic]);
    expect(merged[0]?.serverAt).toBe('2026-06-01T00:00:00.000Z');
  });

  it('a replayed log produces the same state as the original', () => {
    const events = [
      ...baseSessionEvents('S1'),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B1', slot: 0, winnerSide: 'a' }),
    ];
    const once = reduce(events);
    const twice = reduce(mergeEvents(events, events));
    expect(JSON.stringify(twice.state)).toBe(JSON.stringify(once.state));
  });
});

describe('concurrency resolution', () => {
  it('the first valid event in canonical order wins a double tap', () => {
    const events = [
      ...baseSessionEvents('S1'),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B1', slot: 0, winnerSide: 'a' }),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B1', slot: 0, winnerSide: 'b' }, {
        actorDeviceId: 'dev2',
      }),
    ];
    const { state, rejections } = reduce(events);
    const s = state.sessions.S1 as Session;
    expect(s.battles).toHaveLength(1);
    expect(s.battles[0]?.winnerSide).toBe('a');
    expect(rejections).toHaveLength(1);
    expect(rejections[0]?.actorDeviceId).toBe('dev2');
    expect(rejections[0]?.message).toBe(RACE_LOST_MESSAGE);
  });

  it('drops an event whose expected revision is stale', () => {
    const base = baseSessionEvents('S1');
    const { state: mid } = reduce(base);
    const rev = mid.revisions['session:S1'] ?? 0;

    const events = [
      ...base,
      // Two devices both believed they were at revision `rev`.
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B1', slot: 0, winnerSide: 'a' }, {
        expectedRevision: rev,
      }),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B2', slot: 1, winnerSide: 'b' }, {
        expectedRevision: rev,
        actorDeviceId: 'dev2',
      }),
    ];
    const { state, rejections } = reduce(events);
    expect((state.sessions.S1 as Session).battles).toHaveLength(1);
    expect(rejections.some((r) => r.reason === 'stale-revision')).toBe(true);
  });

  it('accepts a correctly-sequenced follow-up', () => {
    const base = baseSessionEvents('S1');
    const first = ev('battle.recorded', { sessionId: 'S1', battleId: 'B1', slot: 0, winnerSide: 'a' });
    const { state: afterFirst } = reduce([...base, first]);
    const rev = afterFirst.revisions['session:S1'] ?? 0;
    const second = ev(
      'battle.recorded',
      { sessionId: 'S1', battleId: 'B2', slot: 1, winnerSide: 'b' },
      { expectedRevision: rev },
    );
    const { state, rejections } = reduce([...base, first, second]);
    expect((state.sessions.S1 as Session).battles).toHaveLength(2);
    expect(rejections).toHaveLength(0);
  });

  it('rejects a duplicate player creation rather than clobbering', () => {
    const { state, rejections } = reduce([
      ev('player.created', { playerId: 'P1', name: 'Alice', color: '#fff' }, {
        aggregateType: 'player',
        aggregateId: 'P1',
      }),
      ev('player.created', { playerId: 'P1', name: 'Impostor', color: '#000' }, {
        aggregateType: 'player',
        aggregateId: 'P1',
        actorDeviceId: 'dev2',
      }),
    ]);
    expect(state.players.P1?.name).toBe('Alice');
    expect(rejections).toHaveLength(1);
  });
});

describe('compensating events', () => {
  it('undo removes the effect of the referenced event without deleting history', () => {
    const recorded = ev('battle.recorded', {
      sessionId: 'S1',
      battleId: 'B1',
      slot: 0,
      winnerSide: 'a',
    });
    const events = [
      ...baseSessionEvents('S1'),
      recorded,
      ev('undo.committed', {
        undoesEventId: recorded.id,
        sessionId: 'S1',
        description: 'battle.recorded',
      }),
    ];
    const { state } = reduce(events);
    const s = state.sessions.S1 as Session;
    expect(s.battles).toHaveLength(0);
    expect(s.scoreA).toBe(0);
    // The original event is still in the log — it was neutralised, not erased.
    expect(events.some((e) => e.id === recorded.id)).toBe(true);
  });

  it('undo works even when it arrives BEFORE the event it undoes', () => {
    const recorded = ev('battle.recorded', {
      sessionId: 'S1',
      battleId: 'B1',
      slot: 0,
      winnerSide: 'a',
    });
    const undo = ev('undo.committed', {
      undoesEventId: recorded.id,
      sessionId: 'S1',
      description: 'battle.recorded',
    });
    const { state } = reduce([...baseSessionEvents('S1'), undo, recorded]);
    expect((state.sessions.S1 as Session).battles).toHaveLength(0);
  });

  it('a correction replaces the original result', () => {
    const recorded = ev('battle.recorded', {
      sessionId: 'S1',
      battleId: 'B1',
      slot: 0,
      winnerSide: 'a',
      winnerFighterId: 'jotaro-kujo',
    });
    const { state } = reduce([
      ...baseSessionEvents('S1'),
      recorded,
      ev('battle.corrected', {
        sessionId: 'S1',
        battleId: 'B1',
        correctsEventId: recorded.id,
        winnerSide: 'b',
        winnerFighterId: 'giorno',
      }),
    ]);
    const s = state.sessions.S1 as Session;
    expect(s.battles).toHaveLength(1);
    expect(s.battles[0]?.winnerSide).toBe('b');
    expect(s.battles[0]?.winnerFighterId).toBe('giorno');
    expect(s.scoreA).toBe(0);
    expect(s.scoreB).toBe(1);
  });

  it('a void keeps the battle visible but out of the score', () => {
    const { state } = reduce([
      ...baseSessionEvents('S1'),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B1', slot: 0, winnerSide: 'a' }),
      ev('battle.voided', { sessionId: 'S1', battleId: 'B1', voidsEventId: 'x' }),
    ]);
    const s = state.sessions.S1 as Session;
    expect(s.battles).toHaveLength(1);
    expect(s.battles[0]?.voided).toBe(true);
    expect(s.scoreA).toBe(0);
  });

  it('voiding a match excludes it from statistics but keeps the record', () => {
    const { state } = reduce([
      ...baseSessionEvents('S1'),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B1', slot: 0, winnerSide: 'a' }),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B2', slot: 1, winnerSide: 'a' }),
      ev('session.completed', { sessionId: 'S1', winnerSide: 'a' }),
      ev('match.voided', { matchId: 'ma_S1', voidsEventId: 'x' }, {
        aggregateType: 'match',
        aggregateId: 'ma_S1',
      }),
    ]);
    expect(state.matches.ma_S1).toBeDefined();
    expect(state.matches.ma_S1?.voided).toBe(true);
  });

  it('restoring a voided match brings it back', () => {
    const { state } = reduce([
      ...baseSessionEvents('S1'),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B1', slot: 0, winnerSide: 'a' }),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B2', slot: 1, winnerSide: 'a' }),
      ev('session.completed', { sessionId: 'S1', winnerSide: 'a' }),
      ev('match.voided', { matchId: 'ma_S1', voidsEventId: 'x' }, {
        aggregateType: 'match',
        aggregateId: 'ma_S1',
      }),
      ev('match.restored', { matchId: 'ma_S1' }, { aggregateType: 'match', aggregateId: 'ma_S1' }),
    ]);
    expect(state.matches.ma_S1?.voided).toBe(false);
  });

  it('compensating events survive permutation too', () => {
    const recorded = ev('battle.recorded', {
      sessionId: 'S1',
      battleId: 'B1',
      slot: 0,
      winnerSide: 'a',
    });
    const events = [
      ...baseSessionEvents('S1'),
      recorded,
      ev('battle.corrected', {
        sessionId: 'S1',
        battleId: 'B1',
        correctsEventId: recorded.id,
        winnerSide: 'b',
      }),
    ];
    const canonical = JSON.stringify(reduce(sortEvents(events)).state);
    for (let i = 1; i <= 15; i += 1) {
      expect(JSON.stringify(reduce(sortEvents(permute(events, i))).state)).toBe(canonical);
    }
  });
});

describe('reducer determinism', () => {
  it('is a pure function — the same log always gives the same state', () => {
    const events = [
      ...baseSessionEvents('S1'),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B1', slot: 0, winnerSide: 'a' }),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B2', slot: 1, winnerSide: 'a' }),
      ev('session.completed', { sessionId: 'S1', winnerSide: 'a' }),
    ];
    const a = reduce(events);
    const b = reduce(events);
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
  });

  it('two devices holding the same events converge exactly', () => {
    const base = baseSessionEvents('S1');
    const first = ev('battle.recorded', { sessionId: 'S1', battleId: 'B1', slot: 0, winnerSide: 'a' });
    const second = ev('battle.recorded', { sessionId: 'S1', battleId: 'B2', slot: 1, winnerSide: 'b' });
    const all = [...base, first, second];

    // Device 1 received everything in order. Device 2 saw the LATER battle over
    // Realtime first, then back-filled the rest on resync — the exact situation
    // that makes trusting arrival order a bug.
    const device1 = reduce(mergeEvents(all));
    const device2 = reduce(mergeEvents([second], all));
    expect(JSON.stringify(device2.state)).toBe(JSON.stringify(device1.state));
  });

  it('produces no matches from an incomplete session', () => {
    const { state } = reduce([
      ...baseSessionEvents('S1'),
      ev('battle.recorded', { sessionId: 'S1', battleId: 'B1', slot: 0, winnerSide: 'a' }),
    ]);
    expect(Object.keys(state.matches)).toHaveLength(0);
  });

  it('tracks per-aggregate revisions', () => {
    const { state } = reduce(baseSessionEvents('S1'));
    expect(state.revisions['session:S1']).toBe(2); // created + participants
    expect(state.revisions['player:P1']).toBe(1);
  });
});
