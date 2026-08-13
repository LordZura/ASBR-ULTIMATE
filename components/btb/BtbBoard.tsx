'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { createRng, newSeed, shuffle } from '@/domain/rng';
import { btbStanding, fixtureStatusLabel, validateBtbTeams } from '@/domain/rules';
import { scoreFixture } from '@/domain/reducers';
import type { BtbFixture, BtbTeam, Player, Session } from '@/domain/types';
import { cn, readableOn } from '@/lib/cn';
import { useCanonical, useFighterMap, useMotion, usePlayers } from '@/lib/hooks';
import { usePrefs, toast } from '@/lib/store';
import { play } from '@/lib/audio';
import {
  assignBtbTeams,
  cancelSession,
  completeFixture,
  completeSession,
  configureBtb,
  generateFixtureDraw,
  recordFixtureBattle,
  reopenFixture,
  resolveBtbTiebreak,
  setBtbFixtures,
  startFixture,
  substituteFixturePlayer,
} from '@/lib/actions';
import { ModeHeader } from '@/components/battle/StandardBoard';
import { AlgorithmPicker, FiltersPanel, PlayerChip } from '@/components/battle/SetupPanel';
import { FighterPortrait } from '@/components/fighters/FighterPortrait';
import {
  Button,
  Field,
  Panel,
  PanelHeader,
  ScoreNumber,
  Segmented,
  TextInput,
  Toggle,
} from '@/components/ui/primitives';
import { ImpactRays, PaperFragments } from '@/components/ui/decor';

const TEAM_COLORS = ['#FFC02E', '#2F6FB5', '#FF3DA5', '#17A67A', '#C8102E', '#8B47D6'];

/**
 * BETTER TEAM BATTLE — real people on real teams.
 *
 * Each pairing plays a best-of-3 fixture worth one team point. BTB never
 * touches Ranked Elo, whatever happens. Even team sizes can end level, so the
 * tiebreak ladder is total individual battle wins, then a captain duel.
 */
export function BtbBoard({ session }: { session: Session }) {
  const tvMode = usePrefs((s) => s.tvMode);
  if (!session.btb || session.btb.fixtures.length === 0) {
    return <BtbSetup session={session} />;
  }
  if (tvMode) return <BtbTvView session={session} />;
  return <BtbRunning session={session} />;
}

// ── setup ───────────────────────────────────────────────────────────────────

function BtbSetup({ session }: { session: Session }) {
  const players = usePlayers();
  const btb = session.btb;
  const [size, setSize] = React.useState<2 | 3 | 4>(btb?.size ?? 3);
  const [teamA, setTeamA] = React.useState<BtbTeam>(
    btb?.teamA ?? { name: 'Team A', color: TEAM_COLORS[0] as string, playerIds: [], captainId: null },
  );
  const [teamB, setTeamB] = React.useState<BtbTeam>(
    btb?.teamB ?? { name: 'Team B', color: TEAM_COLORS[1] as string, playerIds: [], captainId: null },
  );
  const [fullTracker, setFullTracker] = React.useState(btb?.fullTracker ?? false);
  const [regenerate, setRegenerate] = React.useState(btb?.regenerateEachBattle ?? false);
  const [randomPairs, setRandomPairs] = React.useState(true);

  const assigned = new Set([...teamA.playerIds, ...teamB.playerIds]);
  const validation = validateBtbTeams(teamA, teamB, size);

  const addTo = (side: 'a' | 'b', playerId: string) => {
    const set = side === 'a' ? teamA : teamB;
    const other = side === 'a' ? teamB : teamA;
    if (other.playerIds.includes(playerId)) return;
    const has = set.playerIds.includes(playerId);
    const nextIds = has
      ? set.playerIds.filter((x) => x !== playerId)
      : set.playerIds.length < size
        ? [...set.playerIds, playerId]
        : set.playerIds;
    const next: BtbTeam = {
      ...set,
      playerIds: nextIds,
      captainId: nextIds.includes(set.captainId ?? '') ? set.captainId : (nextIds[0] ?? null),
    };
    if (side === 'a') setTeamA(next);
    else setTeamB(next);
  };

  const randomiseTeams = () => {
    const pool = shuffle(
      players.map((p) => p.id),
      createRng(newSeed()),
    ).slice(0, size * 2);
    if (pool.length < size * 2) {
      toast('warn', `You need ${size * 2} players for a ${size}v${size}. Add more first.`);
      return;
    }
    const a = pool.slice(0, size);
    const b = pool.slice(size);
    setTeamA({ ...teamA, playerIds: a, captainId: a[0] ?? null });
    setTeamB({ ...teamB, playerIds: b, captainId: b[0] ?? null });
  };

  const start = async () => {
    if (!validation.ok) {
      toast('warn', validation.message);
      return;
    }
    await configureBtb(session.id, size, fullTracker, regenerate);
    await assignBtbTeams(session.id, teamA, teamB);
    await setBtbFixtures(session.id, randomPairs);
  };

  return (
    <div className="space-y-3">
      <ModeHeader session={session} onCancel={() => void cancelSession(session.id)} />

      <Panel>
        <PanelHeader kicker="Event size" title="How many a side?" />
        <div className="p-3 sm:p-4">
          <Segmented
            value={String(size)}
            onChange={(v) => setSize(Number(v) as 2 | 3 | 4)}
            options={[
              { value: '2', label: '2 v 2' },
              { value: '3', label: '3 v 3' },
              { value: '4', label: '4 v 4' },
            ]}
          />
          <p className="mt-2 font-ui text-[0.7rem] text-paper/40">
            You need {size * 2} different players. Each pairing plays a best-of-3 worth one team point.
          </p>
        </div>
      </Panel>

      <div className="grid gap-3 lg:grid-cols-2">
        {([
          { side: 'a' as const, team: teamA, setTeam: setTeamA },
          { side: 'b' as const, team: teamB, setTeam: setTeamB },
        ]).map(({ side, team, setTeam }) => (
          <Panel key={side}>
            <PanelHeader
              kicker={`Team ${side.toUpperCase()} · ${team.playerIds.length}/${size}`}
              title={
                <span style={{ color: team.color }}>{team.name || `Team ${side.toUpperCase()}`}</span>
              }
            />
            <div className="space-y-3 p-3 sm:p-4">
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="Team name">
                  <TextInput
                    value={team.name}
                    onChange={(e) => setTeam({ ...team, name: e.target.value })}
                    maxLength={24}
                  />
                </Field>
                <Field label="Colour">
                  <div className="flex flex-wrap gap-1.5">
                    {TEAM_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Use colour ${c}`}
                        onClick={() => setTeam({ ...team, color: c })}
                        className={cn(
                          'h-10 w-10 border-2 border-ink',
                          team.color === c && 'ring-2 ring-paper',
                        )}
                        style={{ background: c }}
                      />
                    ))}
                  </div>
                </Field>
              </div>

              <div>
                <span className="mb-1.5 block font-ui text-[0.62rem] uppercase tracking-mega text-paper/50">
                  Players
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {players.map((p) => (
                    <PlayerChip
                      key={p.id}
                      player={p}
                      selected={team.playerIds.includes(p.id)}
                      disabled={
                        !team.playerIds.includes(p.id) &&
                        (assigned.has(p.id) || team.playerIds.length >= size)
                      }
                      onClick={() => addTo(side, p.id)}
                    />
                  ))}
                </div>
              </div>

              {team.playerIds.length > 0 ? (
                <Field label="Captain" hint="Plays the sudden-death duel if the event ends level.">
                  <div className="flex flex-wrap gap-1.5">
                    {team.playerIds.map((id) => {
                      const p = players.find((x) => x.id === id);
                      if (!p) return null;
                      return (
                        <PlayerChip
                          key={id}
                          player={p}
                          selected={team.captainId === id}
                          onClick={() => setTeam({ ...team, captainId: id })}
                        />
                      );
                    })}
                  </div>
                </Field>
              ) : null}
            </div>
          </Panel>
        ))}
      </div>

      <Panel>
        <PanelHeader kicker="Fixtures" title="Options" />
        <div className="grid gap-2.5 p-3 sm:grid-cols-2 sm:p-4">
          <Toggle checked={randomPairs} onChange={setRandomPairs} label="Randomize pairings" />
          <Toggle
            checked={fullTracker}
            onChange={setFullTracker}
            label="Use the full fighter tracker"
            hint="Off = fast score-only entry. On = draw fighter teams and record who beat whom."
          />
          <Toggle
            checked={regenerate}
            onChange={setRegenerate}
            label="Fresh fighters each battle"
            hint="Off keeps one fighter team for the whole fixture."
            disabled={!fullTracker}
          />
          <Button variant="ghost" onClick={randomiseTeams}>
            Shuffle players into teams
          </Button>
        </div>
      </Panel>

      {session.btb?.fullTracker || fullTracker ? (
        <div className="grid gap-3 lg:grid-cols-2">
          <AlgorithmPicker session={session} />
          <FiltersPanel session={session} />
        </div>
      ) : null}

      <div className="flex flex-col items-center gap-2">
        <Button size="hero" variant="accent" disabled={!validation.ok} onClick={() => void start()} sfx="riser">
          Build the fixtures
        </Button>
        {!validation.ok ? <p className="font-ui text-xs text-paper/45">{validation.message}</p> : null}
      </div>
    </div>
  );
}

// ── running event ───────────────────────────────────────────────────────────

function BtbRunning({ session }: { session: Session }) {
  const state = useCanonical();
  const btb = session.btb;
  const standing = btbStanding(session);
  const [openFixture, setOpenFixture] = React.useState<string | null>(null);
  if (!btb) return null;

  const name = (id: string) => state.players[id]?.name ?? 'Unknown';

  return (
    <div className="space-y-3">
      <ModeHeader session={session} onCancel={() => void cancelSession(session.id)} />
      <BtbScoreboard session={session} />

      <div className="space-y-2">
        {btb.fixtures.map((fx) => (
          <FixtureStrip
            key={fx.id}
            session={session}
            fixture={fx}
            open={openFixture === fx.id}
            onToggle={() => setOpenFixture((c) => (c === fx.id ? null : fx.id))}
            nameOf={name}
          />
        ))}
      </div>

      {standing.complete ? (
        <BtbFinish session={session} />
      ) : (
        <p className="text-center font-ui text-xs text-paper/45">
          Every fixture is a best-of-3. First to two battle wins takes the team point.
        </p>
      )}
    </div>
  );
}

function BtbScoreboard({ session, huge = false }: { session: Session; huge?: boolean }) {
  const btb = session.btb;
  const standing = btbStanding(session);
  const { enabled } = useMotion();
  if (!btb) return null;

  return (
    <div className="relative overflow-hidden border-2 border-ink bg-ink-panel cut-both">
      <ImpactRays color="var(--accent)" opacity={0.12} spin={enabled} />
      <div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-2 p-3 sm:p-4">
        {([
          { team: btb.teamA, points: standing.pointsA, wins: standing.battleWinsA },
          { team: btb.teamB, points: standing.pointsB, wins: standing.battleWinsB },
        ]).map(({ team, points, wins }, i) => (
          <React.Fragment key={team.name + i}>
            {i === 1 ? (
              <span className="font-display text-2xl text-paper/25 sm:text-4xl" aria-hidden>
                VS
              </span>
            ) : null}
            <div className={cn('min-w-0', i === 1 && 'text-right')}>
              <p
                className={cn(
                  'truncate font-display uppercase leading-none',
                  huge ? 'text-[clamp(1.6rem,5vw,4rem)]' : 'text-xl sm:text-3xl',
                )}
                style={{ color: team.color }}
              >
                {team.name}
              </p>
              <ScoreNumber value={points} size={huge ? 'xl' : 'lg'} color={team.color} />
              <p className="font-ui text-[0.62rem] uppercase tracking-shout text-paper/40">
                {wins} battle win{wins === 1 ? '' : 's'}
              </p>
            </div>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

function FixtureStrip({
  session,
  fixture,
  open,
  onToggle,
  nameOf,
}: {
  session: Session;
  fixture: BtbFixture;
  open: boolean;
  onToggle: () => void;
  nameOf: (id: string) => string;
}) {
  const btb = session.btb;
  const fighters = useFighterMap();
  const players = usePlayers();
  const result = scoreFixture(fixture);
  if (!btb) return null;

  const colorA = btb.teamA.color;
  const colorB = btb.teamB.color;
  const statusTone =
    fixture.status === 'complete'
      ? '#8CE05C'
      : fixture.status === 'awaiting-result'
        ? '#FFC02E'
        : fixture.status === 'playing'
          ? '#3FC8E4'
          : '#8A8A96';

  return (
    <Panel cut="tl">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full flex-wrap items-center gap-2 px-3 py-2.5 text-left"
      >
        <span className="font-display text-[0.62rem] uppercase tracking-mega text-paper/40">
          Fixture {fixture.index + 1}
        </span>
        <span className="font-display text-base uppercase" style={{ color: colorA }}>
          {nameOf(fixture.playerAId)}
        </span>
        <span className="font-display text-lg" style={{ color: colorA }}>
          {result.winsA}
        </span>
        <span className="text-paper/30">–</span>
        <span className="font-display text-lg" style={{ color: colorB }}>
          {result.winsB}
        </span>
        <span className="font-display text-base uppercase" style={{ color: colorB }}>
          {nameOf(fixture.playerBId)}
        </span>
        <span
          className="ml-auto border-2 border-ink px-1.5 py-0.5 font-display text-[0.58rem] uppercase tracking-shout"
          style={{ color: statusTone }}
        >
          {fixtureStatusLabel(fixture)}
        </span>
      </button>

      {open ? (
        <div className="space-y-3 border-t-2 border-ink/60 p-3">
          {!fixture.started ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {(['a', 'b'] as const).map((side) => {
                const team = side === 'a' ? btb.teamA : btb.teamB;
                const currentId = side === 'a' ? fixture.playerAId : fixture.playerBId;
                return (
                  <Field key={side} label={`Substitute ${side === 'a' ? btb.teamA.name : btb.teamB.name}`}>
                    <div className="flex flex-wrap gap-1.5">
                      {team.playerIds.map((id) => {
                        const p = players.find((x) => x.id === id);
                        if (!p) return null;
                        return (
                          <PlayerChip
                            key={id}
                            player={p}
                            selected={currentId === id}
                            onClick={() => void substituteFixturePlayer(session.id, fixture.id, side, id)}
                          />
                        );
                      })}
                    </div>
                  </Field>
                );
              })}
            </div>
          ) : (
            <p className="font-ui text-[0.7rem] text-paper/40">
              This fixture has started — substitutions are closed.
            </p>
          )}

          {btb.fullTracker ? (
            <div className="space-y-2">
              {fixture.draw ? (
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { ids: fixture.draw.teamA, color: colorA, label: nameOf(fixture.playerAId) },
                    { ids: fixture.draw.teamB, color: colorB, label: nameOf(fixture.playerBId) },
                  ]).map((t) => (
                    <div key={t.label} className="border-2 border-ink bg-ink-soft">
                      <p
                        className="px-2 py-0.5 font-display text-[0.6rem] uppercase"
                        style={{ background: t.color, color: readableOn(t.color) }}
                      >
                        {t.label}
                      </p>
                      <div className="grid grid-cols-3 gap-1 p-1">
                        {t.ids.map((id) => {
                          const f = fighters[id];
                          return f ? (
                            <div key={id} className="relative aspect-[3/4] overflow-hidden border border-ink">
                              <FighterPortrait fighter={f} showFallbackText={false} />
                              <span className="absolute inset-x-0 bottom-0 bg-ink/85 px-0.5 font-display text-[0.42rem] uppercase leading-tight text-paper">
                                {f.name}
                              </span>
                            </div>
                          ) : null;
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void generateFixtureDraw(session.id, fixture.id)}
                disabled={fixture.status === 'complete'}
              >
                {fixture.draw ? 'Redraw fighter teams' : 'Draw fighter teams'}
              </Button>
            </div>
          ) : null}

          {fixture.status !== 'complete' ? (
            <div>
              <p className="mb-1.5 font-ui text-[0.62rem] uppercase tracking-mega text-paper/45">
                Record a battle win
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(['a', 'b'] as const).map((side) => {
                  const color = side === 'a' ? colorA : colorB;
                  const label = nameOf(side === 'a' ? fixture.playerAId : fixture.playerBId);
                  return (
                    <button
                      key={side}
                      type="button"
                      disabled={result.decided}
                      onClick={() => {
                        play('boom');
                        void (async () => {
                          if (!fixture.started) await startFixture(session.id, fixture.id);
                          await recordFixtureBattle(session.id, fixture.id, side);
                        })();
                      }}
                      className="min-h-[52px] border-2 border-ink px-2 font-display text-sm uppercase disabled:opacity-40"
                      style={{ background: color, color: readableOn(color) }}
                    >
                      {label} wins
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {fixture.battles.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5">
              {fixture.battles.map((b, i) => (
                <li
                  key={b.id}
                  className="border-2 border-ink px-1.5 py-0.5 font-display text-[0.6rem] uppercase"
                  style={{
                    background: b.winnerSide === 'a' ? colorA : colorB,
                    color: readableOn(b.winnerSide === 'a' ? colorA : colorB),
                  }}
                >
                  G{i + 1}
                </li>
              ))}
            </ul>
          ) : null}

          <div className="flex flex-wrap gap-2">
            {result.decided && fixture.status !== 'complete' ? (
              <Button
                size="sm"
                variant="accent"
                onClick={() =>
                  void completeFixture(session.id, fixture.id, result.winnerSide ?? 'a')
                }
              >
                Confirm fixture result
              </Button>
            ) : null}
            {fixture.status === 'complete' ? (
              <Button size="sm" variant="ghost" onClick={() => void reopenFixture(session.id, fixture.id)}>
                Reopen &amp; correct
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </Panel>
  );
}

function BtbFinish({ session }: { session: Session }) {
  const standing = btbStanding(session);
  const state = useCanonical();
  const btb = session.btb;
  if (!btb) return null;

  const captainA = btb.teamA.captainId ? state.players[btb.teamA.captainId] : null;
  const captainB = btb.teamB.captainId ? state.players[btb.teamB.captainId] : null;

  if (standing.tiebreakNeeded === 'captain-duel' && !session.winnerSide) {
    return (
      <Panel>
        <PanelHeader kicker="Dead level" title="Captain duel" />
        <div className="space-y-3 p-3 sm:p-4">
          <p className="font-ui text-sm text-paper/65">
            Fixture points are tied at {standing.pointsA}–{standing.pointsB} and total battle wins are
            level at {standing.battleWinsA} each. One sudden-death battle between the captains settles
            it.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {([
              { side: 'a' as const, team: btb.teamA, captain: captainA },
              { side: 'b' as const, team: btb.teamB, captain: captainB },
            ]).map(({ side, team, captain }) => (
              <button
                key={side}
                type="button"
                onClick={() => void resolveBtbTiebreak(session.id, 'captain-duel', side)}
                className="min-h-[60px] border-2 border-ink px-2 font-display text-sm uppercase"
                style={{ background: team.color, color: readableOn(team.color) }}
              >
                {captain?.name ?? team.name} wins
              </button>
            ))}
          </div>
        </div>
      </Panel>
    );
  }

  const winnerSide = session.winnerSide ?? standing.winnerSide;
  const winnerTeam = winnerSide === 'a' ? btb.teamA : btb.teamB;

  return (
    <div className="relative overflow-hidden border-2 border-ink bg-ink-panel p-4 text-center cut-both">
      <PaperFragments seed={session.id} count={16} />
      <p className="font-display text-xs uppercase tracking-mega text-paper/45">Event winner</p>
      <motion.h2
        className="font-display leading-none stroke-ink"
        style={{ color: winnerTeam.color, fontSize: 'clamp(2rem,8vw,5rem)' }}
        initial={{ scale: 1.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
      >
        {winnerTeam.name}
      </motion.h2>
      {standing.tiebreakNeeded === 'battle-wins' ? (
        <p className="mt-1 font-ui text-xs text-paper/55">
          Fixture points were level — decided on total individual battle wins,{' '}
          {standing.battleWinsA}–{standing.battleWinsB}.
        </p>
      ) : null}
      <p className="mt-2 font-ui text-xs text-paper/40">
        Better Team Battle results never affect Community Ranked Elo.
      </p>
      <div className="mt-3">
        <Button variant="accent" onClick={() => void completeSession(session.id)} sfx="victory">
          Save the event
        </Button>
      </div>
    </div>
  );
}

// ── TV view ─────────────────────────────────────────────────────────────────

function BtbTvView({ session }: { session: Session }) {
  const state = useCanonical();
  const btb = session.btb;
  if (!btb) return null;
  const name = (id: string) => state.players[id]?.name ?? '—';

  return (
    <div className="space-y-4">
      <BtbScoreboard session={session} huge />
      <div className="grid gap-2 sm:grid-cols-2">
        {btb.fixtures.map((fx) => {
          const r = scoreFixture(fx);
          const live = fx.status === 'playing' || fx.status === 'awaiting-result';
          return (
            <div
              key={fx.id}
              className={cn(
                'relative overflow-hidden border-2 border-ink bg-ink-panel p-3',
                live && 'ring-2',
              )}
              style={live ? { boxShadow: '0 0 0 3px var(--accent)' } : undefined}
            >
              <div className="flex items-center justify-between font-display uppercase">
                <span className="truncate text-[clamp(1rem,2.4vw,1.8rem)]" style={{ color: btb.teamA.color }}>
                  {name(fx.playerAId)}
                </span>
                <span className="px-3 text-[clamp(1.4rem,3vw,2.6rem)]">
                  {r.winsA}–{r.winsB}
                </span>
                <span className="truncate text-right text-[clamp(1rem,2.4vw,1.8rem)]" style={{ color: btb.teamB.color }}>
                  {name(fx.playerBId)}
                </span>
              </div>
              <p className="mt-1 text-center font-ui text-[0.7rem] uppercase tracking-mega text-paper/45">
                {fixtureStatusLabel(fx)}
              </p>
            </div>
          );
        })}
      </div>
      <p className="text-center font-ui text-xs text-paper/40">
        TV mode — scores update live from any phone in the room.
      </p>
    </div>
  );
}

export type { Player };
