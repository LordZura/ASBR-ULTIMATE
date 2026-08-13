'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createRng, newSeed, shuffle } from '@/domain/rng';
import { computeRivalries, computePlayerStats, selectMatches } from '@/domain/stats';
import { MODE_META, MODE_ORDER } from '@/components/battle/modeMeta';
import { ModeChooser } from '@/components/battle/ModeChooser';
import { FighterPortrait } from '@/components/fighters/FighterPortrait';
import { GlyphSwarm, Halftone, ImpactRays, SpeedLines } from '@/components/ui/decor';
import { Button, EmptyState, Panel, PanelHeader, ScoreNumber } from '@/components/ui/primitives';
import { Wordmark } from '@/components/layout/Wordmark';
import { relativeTime } from '@/lib/cn';
import {
  useActiveSession,
  useCanonical,
  useEloLedger,
  useFighterMap,
  useMotion,
  usePlayers,
} from '@/lib/hooks';
import { createSession, generateDraw, setParticipants } from '@/lib/actions';
import { toast } from '@/lib/store';

export default function HomePage() {
  const router = useRouter();
  const session = useActiveSession();
  const state = useCanonical();
  const players = usePlayers();
  const ledger = useEloLedger();
  const fighters = useFighterMap();
  const { enabled } = useMotion();

  const recent = React.useMemo(() => selectMatches(state).slice(0, 6), [state]);
  const rivalries = React.useMemo(
    () => computeRivalries(selectMatches(state), state.settings.rivalryMinimum).slice(0, 3),
    [state],
  );

  const standings = React.useMemo(
    () =>
      players
        .map((p) => ({ player: p, stats: computePlayerStats(state, p.id, ledger) }))
        .filter((r) => r.stats.ranked.played > 0)
        .sort((a, b) => b.stats.elo - a.stats.elo)
        .slice(0, 5),
    [players, state, ledger],
  );

  const streaks = React.useMemo(
    () =>
      players
        .map((p) => ({ player: p, stats: computePlayerStats(state, p.id, ledger) }))
        .filter((r) => r.stats.currentStreak.length >= 2)
        .sort((a, b) => b.stats.currentStreak.length - a.stats.currentStreak.length)
        .slice(0, 4),
    [players, state, ledger],
  );

  const lastMatch = recent[0];

  const randomBattle = async () => {
    if (players.length < 2) {
      toast('warn', 'Add at least two players first.');
      return;
    }
    const picked = shuffle(players, createRng(newSeed())).slice(0, 2);
    const id = await createSession('standard');
    if (!id) return;
    await setParticipants(id, picked[0]?.id ?? null, picked[1]?.id ?? null);
    await generateDraw(id);
    router.push('/play');
  };

  const rematch = async () => {
    if (!lastMatch) return;
    const id = await createSession(lastMatch.mode === 'btb' ? 'standard' : lastMatch.mode);
    if (!id) return;
    await setParticipants(id, lastMatch.playerAId, lastMatch.playerBId);
    router.push('/play');
  };

  return (
    <div className="space-y-4">
      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden border-2 border-ink bg-ink-panel cut-both">
        <Halftone drift color="var(--accent)" opacity={0.1} size={7} />
        <ImpactRays color="var(--accent)" opacity={0.1} spin={enabled} />
        <GlyphSwarm seed="home-hero" count={7} />
        <div
          aria-hidden
          className="decor absolute inset-0"
          style={{
            background:
              'linear-gradient(128deg, color-mix(in srgb, var(--accent) 16%, transparent) 0%, transparent 42%, color-mix(in srgb, var(--accent-2) 30%, transparent) 100%)',
          }}
        />

        <div className="relative grid gap-4 p-4 sm:p-6 lg:grid-cols-[1.25fr_1fr] lg:items-center">
          <div>
            <Wordmark size="lg" className="mb-3" />
            <h1
              className="enter font-display uppercase leading-[0.84] stroke-ink"
              style={{
                fontSize: 'clamp(2.6rem, 8.5vw, 6.2rem)',
                ['--enter-x' as string]: '-24px',
                ['--enter-y' as string]: '0px',
                ['--enter-duration' as string]: '500ms',
              }}
            >
              <span className="block text-paper">Battle</span>
              <span className="block chromatic" style={{ color: 'var(--accent)' }}>
                Control Room
              </span>
            </h1>
            <p className="mt-3 max-w-xl font-ui text-sm leading-relaxed text-paper/60 sm:text-base">
              Set up the fight, keep score, and settle arguments — while everyone in the room watches
              the same board update live. Runs beside the real game; it doesn’t simulate anything.
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {session && session.phase !== 'complete' && session.phase !== 'cancelled' ? (
                <Link href="/play" className="btn btn-hero btn-accent">
                  Resume live battle
                </Link>
              ) : (
                <Link href="/play" className="btn btn-hero btn-accent">
                  Start battle
                </Link>
              )}
              <Button variant="solid" onClick={() => void randomBattle()} sfx="slash">
                Random battle
              </Button>
              {lastMatch ? (
                <Button variant="ghost" onClick={() => void rematch()}>
                  Rematch last
                </Button>
              ) : null}
            </div>

            <p className="mt-3 font-ui text-[0.66rem] uppercase tracking-mega text-paper/30">
              Unofficial friend-group companion · not affiliated with Bandai Namco
            </p>
          </div>

          <LiveOrIdlePanel />
        </div>
      </section>

      {/* ── Modes ────────────────────────────────────────────────────────── */}
      <section>
        <SectionTitle kicker="Seven ways to argue" title="Modes" />
        <ModeChooser />
      </section>

      {/* ── Standings, streaks, rivalries ────────────────────────────────── */}
      <div className="grid gap-3 lg:grid-cols-3">
        <Panel>
          <PanelHeader
            kicker="Community Ranked"
            title="Standings"
            right={
              <Link href="/stats" className="font-display text-[0.66rem] uppercase text-paper/50 hover:text-paper">
                All stats
              </Link>
            }
          />
          {standings.length === 0 ? (
            <EmptyState glyph="位" title="No ranked sets yet" body="Play a Community Ranked set to start the ladder." />
          ) : (
            <ol className="divide-y-2 divide-ink/50">
              {standings.map((row, i) => (
                <li key={row.player.id} className="flex items-center gap-2.5 px-3 py-2">
                  <span className="w-5 shrink-0 font-display text-sm text-paper/35">{i + 1}</span>
                  <span
                    aria-hidden
                    className="h-4 w-4 shrink-0 border-2 border-ink"
                    style={{ background: row.player.color }}
                  />
                  <Link
                    href={`/players/${row.player.id}`}
                    className="min-w-0 flex-1 truncate font-display text-sm uppercase hover:underline"
                  >
                    {row.player.name}
                  </Link>
                  <span className="font-ui text-[0.66rem] text-paper/35">
                    {row.stats.ranked.wins}W {row.stats.ranked.losses}L
                  </span>
                  <ScoreNumber value={row.stats.elo} size="sm" color={row.player.color} className="!text-xl" />
                </li>
              ))}
            </ol>
          )}
        </Panel>

        <Panel>
          <PanelHeader kicker="On a run" title="Streaks" />
          {streaks.length === 0 ? (
            <EmptyState glyph="炎" title="Nobody’s on a run" body="Two results in a row starts a streak." />
          ) : (
            <ul className="divide-y-2 divide-ink/50">
              {streaks.map((row) => {
                const winning = row.stats.currentStreak.kind === 'win';
                return (
                  <li key={row.player.id} className="flex items-center gap-2.5 px-3 py-2">
                    <span
                      aria-hidden
                      className="h-4 w-4 shrink-0 border-2 border-ink"
                      style={{ background: row.player.color }}
                    />
                    <span className="min-w-0 flex-1 truncate font-display text-sm uppercase">
                      {row.player.name}
                    </span>
                    <span
                      className="border-2 border-ink px-1.5 py-0.5 font-display text-[0.62rem] uppercase"
                      style={{
                        background: winning ? '#8CE05C' : '#C8102E',
                        color: winning ? '#0A0908' : '#F4EFE2',
                      }}
                    >
                      {row.stats.currentStreak.length} {winning ? 'wins' : 'losses'}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel>
          <PanelHeader kicker={`${state.settings.rivalryMinimum}+ meetings`} title="Rivalries" />
          {rivalries.length === 0 ? (
            <EmptyState
              glyph="宿"
              title="No rivalries yet"
              body={`Two players need ${state.settings.rivalryMinimum} completed meetings before one appears.`}
            />
          ) : (
            <ul className="divide-y-2 divide-ink/50">
              {rivalries.map((r) => {
                const a = state.players[r.aId];
                const b = state.players[r.bId];
                return (
                  <li key={`${r.aId}-${r.bId}`} className="px-3 py-2">
                    <div className="flex items-center gap-2 font-display text-sm uppercase">
                      <span className="truncate" style={{ color: a?.color }}>
                        {a?.name ?? '?'}
                      </span>
                      <span className="text-paper/70">
                        {r.aWins}–{r.bWins}
                      </span>
                      <span className="truncate" style={{ color: b?.color }}>
                        {b?.name ?? '?'}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full border-2 border-ink bg-ink">
                      <div
                        className="h-full"
                        style={{
                          width: `${r.total > 0 ? (r.aWins / Math.max(1, r.aWins + r.bWins)) * 100 : 50}%`,
                          background: a?.color ?? 'var(--accent)',
                        }}
                      />
                    </div>
                    <p className="mt-0.5 font-ui text-[0.62rem] text-paper/35">
                      {r.total} meetings · {Math.round(r.closeness * 100)}% even
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      {/* ── Recent battles as manga strips ───────────────────────────────── */}
      <section>
        <SectionTitle
          kicker="What just happened"
          title="Recent battles"
          right={
            <Link href="/history" className="font-display text-[0.68rem] uppercase text-paper/50 hover:text-paper">
              Full history
            </Link>
          }
        />
        {recent.length === 0 ? (
          <Panel>
            <EmptyState
              glyph="記"
              title="Nothing recorded yet"
              body="Finish a battle and it lands here as a strip."
              action={
                <Link href="/play" className="btn btn-accent">
                  Start one
                </Link>
              }
            />
          </Panel>
        ) : (
          <div className="scroll-x flex gap-3 pb-2">
            {recent.map((m, i) => {
              const a = state.players[m.playerAId];
              const b = state.players[m.playerBId];
              const aWon = m.winnerPlayerId === m.playerAId;
              const winnerTeam = (aWon ? m.teamA : m.teamB).map((id) => fighters[id]).filter(Boolean);
              return (
                <article
                  key={m.id}
                  style={{ ['--enter-delay' as string]: `${i * 50}ms` }}
                  className="enter relative w-[16rem] shrink-0 overflow-hidden border-2 border-ink bg-ink-panel cut-tl"
                >
                  <SpeedLines color={aWon ? (a?.color ?? '#fff') : (b?.color ?? '#fff')} opacity={0.1} />
                  <div className="relative flex items-center gap-1.5 px-2.5 py-1.5">
                    <span className="font-ui text-[0.56rem] uppercase tracking-mega text-paper/40">
                      {MODE_META[m.mode].name}
                    </span>
                    <span className="ml-auto font-ui text-[0.56rem] text-paper/30">
                      {relativeTime(m.playedAt)}
                    </span>
                  </div>
                  <div className="relative grid grid-cols-3 gap-0.5 px-1">
                    {winnerTeam.slice(0, 3).map((f) =>
                      f ? (
                        <div key={f.id} className="relative aspect-[3/4] overflow-hidden border-2 border-ink">
                          <FighterPortrait fighter={f} showFallbackText={false} />
                        </div>
                      ) : null,
                    )}
                  </div>
                  <div className="relative flex items-center gap-2 p-2.5">
                    <span
                      className="truncate font-display text-sm uppercase"
                      style={{ color: aWon ? a?.color : b?.color }}
                    >
                      {aWon ? (a?.name ?? '?') : (b?.name ?? '?')}
                    </span>
                    <span className="ml-auto font-display text-lg">
                      {Math.max(m.scoreA, m.scoreB)}–{Math.min(m.scoreA, m.scoreB)}
                    </span>
                  </div>
                  <div
                    aria-hidden
                    className="decor absolute inset-x-0 bottom-0 h-[5px]"
                    style={{ background: aWon ? a?.color : b?.color }}
                  />
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

function SectionTitle({
  kicker,
  title,
  right,
}: {
  kicker: string;
  title: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="mb-2 flex items-end justify-between gap-3">
      <div>
        <p className="font-ui text-[0.6rem] font-bold uppercase tracking-mega text-paper/40">{kicker}</p>
        <h2 className="text-2xl">{title}</h2>
      </div>
      {right}
    </div>
  );
}

/** The hero's right-hand panel: live session state, or an invitation. */
function LiveOrIdlePanel() {
  const session = useActiveSession();
  const state = useCanonical();
  const fighters = useFighterMap();

  if (!session || session.phase === 'complete' || session.phase === 'cancelled') {
    return (
      <div className="relative overflow-hidden border-2 border-ink bg-ink/60 p-4 cut-both">
        <Halftone color="var(--accent-2)" opacity={0.12} />
        <p className="relative font-ui text-[0.62rem] uppercase tracking-mega text-paper/45">
          Nothing running
        </p>
        <p className="relative mt-1 font-display text-2xl uppercase leading-tight">
          The board is clear
        </p>
        <p className="relative mt-2 font-ui text-sm text-paper/55">
          Anyone can start — phone, laptop or the TV. There is no host and no login; whoever taps
          first begins the session and everyone else follows along.
        </p>
        <div className="relative mt-3 flex flex-wrap gap-1.5">
          {MODE_ORDER.slice(0, 4).map((m) => (
            <span
              key={m}
              className="border border-paper/20 px-1.5 py-0.5 font-ui text-[0.6rem] uppercase tracking-shout text-paper/45"
            >
              {MODE_META[m].name}
            </span>
          ))}
        </div>
      </div>
    );
  }

  const a = session.playerAId ? state.players[session.playerAId] : null;
  const b = session.playerBId ? state.players[session.playerBId] : null;
  const teamA = (session.draw?.teamA ?? []).map((id) => fighters[id]).filter(Boolean);
  const teamB = (session.draw?.teamB ?? []).map((id) => fighters[id]).filter(Boolean);

  return (
    <div className="relative overflow-hidden border-2 border-ink bg-ink/70 p-4 cut-both">
      <SpeedLines color="var(--accent)" opacity={0.14} />
      <p className="relative flex items-center gap-1.5 font-ui text-[0.62rem] uppercase tracking-mega text-paper/50">
        <span className="inline-block h-2 w-2 animate-pulse" style={{ background: 'var(--accent)' }} />
        Live now · {MODE_META[session.mode].name}
      </p>
      <div className="relative mt-2 flex items-center gap-2 font-display text-2xl uppercase">
        <span className="truncate" style={{ color: a?.color }}>
          {a?.name ?? 'Player 1'}
        </span>
        <span className="text-paper/30">vs</span>
        <span className="truncate" style={{ color: b?.color }}>
          {b?.name ?? 'Player 2'}
        </span>
      </div>
      {session.mode !== 'btb' ? (
        <div className="relative mt-1 flex items-center gap-2">
          <ScoreNumber value={session.scoreA} size="sm" color={a?.color ?? 'var(--accent)'} />
          <span className="font-display text-lg text-paper/30">–</span>
          <ScoreNumber value={session.scoreB} size="sm" color={b?.color ?? 'var(--accent-2)'} />
        </div>
      ) : null}

      {teamA.length > 0 ? (
        <div className="relative mt-3 grid grid-cols-2 gap-2">
          {[teamA, teamB].map((team, idx) => (
            <div key={idx} className="grid grid-cols-3 gap-0.5">
              {team.slice(0, 3).map((f) =>
                f ? (
                  <div key={f.id} className="relative aspect-[3/4] overflow-hidden border border-ink">
                    <FighterPortrait fighter={f} showFallbackText={false} />
                  </div>
                ) : null,
              )}
            </div>
          ))}
        </div>
      ) : null}

      <Link href="/play" className="btn btn-accent relative mt-3 w-full">
        Open the board
      </Link>
    </div>
  );
}
