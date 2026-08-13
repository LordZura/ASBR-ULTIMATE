'use client';

import * as React from 'react';
import Link from 'next/link';
import { MODE_META, MODE_ORDER } from '@/components/battle/modeMeta';
import { TIERS } from '@/domain/tiers';
import {
  banRate,
  btbLeaderboard,
  casualLeaderboard,
  computeFighterMatchups,
  computeFighterStats,
  computeGlobalSummary,
  computeHeadToHead,
  computeRivalries,
  hasEnoughSamples,
  pickRate,
  rankedLeaderboard,
  selectMatches,
  tierDistribution,
} from '@/domain/stats';
import type { ModeId } from '@/domain/types';
import { cn, pct } from '@/lib/cn';
import { useCanonical, useEloLedger, useFighterMap, usePlayers, useRoster } from '@/lib/hooks';
import { FighterPortrait } from '@/components/fighters/FighterPortrait';
import { TierBadge } from '@/components/fighters/TierBadge';
import { Halftone } from '@/components/ui/decor';
import { EmptyState, Panel, PanelHeader, ScoreNumber, Segmented } from '@/components/ui/primitives';

type Board = 'ranked' | 'casual' | 'btb';
type FighterSort = 'picks' | 'winRate' | 'bans' | 'draft';

const DAY = 86_400_000;

export default function StatsPage() {
  const state = useCanonical();
  const ledger = useEloLedger();
  const players = usePlayers();
  const roster = useRoster();
  const fighters = useFighterMap();

  const [board, setBoard] = React.useState<Board>('ranked');
  const [modeFilter, setModeFilter] = React.useState<ModeId | 'all'>('all');
  const [range, setRange] = React.useState<'all' | '30' | '90'>('all');
  const [sort, setSort] = React.useState<FighterSort>('picks');

  const filter = React.useMemo(
    () => ({
      ...(modeFilter !== 'all' ? { modes: [modeFilter] } : {}),
      ...(range !== 'all' ? { from: new Date(Date.now() - Number(range) * DAY).toISOString() } : {}),
    }),
    [modeFilter, range],
  );

  const matches = React.useMemo(() => selectMatches(state, filter), [state, filter]);
  const summary = React.useMemo(() => computeGlobalSummary(state, filter), [state, filter]);
  const fighterStats = React.useMemo(() => computeFighterStats(matches), [matches]);
  const rankedCount = matches.filter((m) => m.mode === 'ranked').length;
  const h2h = React.useMemo(() => computeHeadToHead(matches), [matches]);
  const rivalries = React.useMemo(
    () => computeRivalries(matches, state.settings.rivalryMinimum),
    [matches, state.settings.rivalryMinimum],
  );
  const matchups = React.useMemo(() => computeFighterMatchups(matches).slice(0, 10), [matches]);

  const rows = React.useMemo(() => {
    const base =
      board === 'ranked'
        ? rankedLeaderboard(state, ledger)
        : board === 'casual'
          ? casualLeaderboard(state)
          : btbLeaderboard(state);
    return base.filter((r) => r.record.played > 0 || board === 'ranked');
  }, [board, state, ledger]);

  const fighterRows = React.useMemo(() => {
    const list = roster.map((f) => {
      const s = fighterStats[f.id];
      return {
        fighter: f,
        picks: s?.picks ?? 0,
        wins: s?.wins ?? 0,
        losses: s?.losses ?? 0,
        winRate: s?.winRate ?? 0,
        bans: s?.bans ?? 0,
        draftPickRate: s?.draftPickRate ?? 0,
        draftAppearances: s?.draftPoolAppearances ?? 0,
        knockouts: s?.knockouts ?? 0,
        defeats: s?.defeats ?? 0,
      };
    });
    const sorted = list.slice().sort((a, b) => {
      if (sort === 'picks') return b.picks - a.picks;
      if (sort === 'bans') return b.bans - a.bans;
      if (sort === 'draft') return b.draftPickRate - a.draftPickRate;
      // Win rate needs a sample-size guard or one lucky game tops the table.
      const aOk = hasEnoughSamples(a.picks) ? a.winRate : -1;
      const bOk = hasEnoughSamples(b.picks) ? b.winRate : -1;
      return bOk - aOk;
    });
    return sorted;
  }, [roster, fighterStats, sort]);

  const tierRates = React.useMemo(
    () =>
      tierDistribution(
        matches.flatMap((m) => [...m.teamA, ...m.teamB]),
        (id) => roster.find((f) => f.id === id)?.tierValue,
      ),
    [matches, roster],
  );

  return (
    <div className="space-y-4">
      <header className="relative overflow-hidden border-2 border-ink bg-ink-panel px-4 py-4 cut-slant-r">
        <Halftone color="var(--accent)" opacity={0.08} />
        <span aria-hidden className="decor absolute -right-3 -top-7 font-jp text-[6rem] font-black leading-none text-paper/[0.06]">
          数
        </span>
        <p className="relative font-ui text-[0.62rem] uppercase tracking-mega text-paper/45">
          Everything derived from the real recorded history
        </p>
        <h1 className="relative text-3xl sm:text-4xl">Statistics</h1>
      </header>

      <Panel>
        <PanelHeader kicker="Scope" title="Filters" />
        <div className="grid gap-2.5 p-3 sm:grid-cols-2 sm:p-4">
          <div>
            <span className="mb-1 block font-ui text-[0.62rem] uppercase tracking-mega text-paper/45">
              Mode
            </span>
            <div className="scroll-x flex gap-1.5">
              <Chip active={modeFilter === 'all'} onClick={() => setModeFilter('all')}>
                All
              </Chip>
              {MODE_ORDER.map((m) => (
                <Chip
                  key={m}
                  active={modeFilter === m}
                  onClick={() => setModeFilter(m)}
                  color={MODE_META[m].accent}
                >
                  {MODE_META[m].name}
                </Chip>
              ))}
            </div>
          </div>
          <div>
            <span className="mb-1 block font-ui text-[0.62rem] uppercase tracking-mega text-paper/45">
              Date range
            </span>
            <Segmented
              size="sm"
              value={range}
              onChange={setRange}
              options={[
                { value: 'all', label: 'All time' },
                { value: '90', label: 'Last 90 days' },
                { value: '30', label: 'Last 30 days' },
              ]}
            />
          </div>
        </div>
      </Panel>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <BigStat label="Matches" value={summary.totalMatches} />
        <BigStat label="Battles" value={summary.totalBattles} />
        <BigStat label="Total Points" value={summary.byScoring['total-points']} />
        <BigStat label="Knockout" value={summary.byScoring.knockout} />
      </div>

      <Panel>
        <PanelHeader
          kicker={board === 'ranked' ? 'Elo — Community Ranked only' : 'Win rate'}
          title="Leaderboard"
          right={
            <Segmented
              size="sm"
              value={board}
              onChange={setBoard}
              options={[
                { value: 'ranked', label: 'Ranked' },
                { value: 'casual', label: 'Casual' },
                { value: 'btb', label: 'BTB' },
              ]}
            />
          }
        />
        {players.length === 0 ? (
          <EmptyState glyph="人" title="No players yet" />
        ) : (
          <ol className="divide-y-2 divide-ink/50">
            {rows.map((r, i) => {
              const p = state.players[r.playerId];
              if (!p) return null;
              return (
                <li key={r.playerId} className="flex items-center gap-2.5 px-3 py-2">
                  <span className="w-6 shrink-0 font-display text-sm text-paper/35">{i + 1}</span>
                  <span aria-hidden className="h-4 w-4 shrink-0 border-2 border-ink" style={{ background: p.color }} />
                  <Link href={`/players/${p.id}`} className="min-w-0 flex-1 truncate font-display text-sm uppercase hover:underline">
                    {p.name}
                  </Link>
                  <span className="font-ui text-[0.66rem] text-paper/40">
                    {r.record.wins}W {r.record.losses}L
                  </span>
                  {board === 'ranked' ? (
                    <ScoreNumber value={r.value} size="sm" color={p.color} className="!text-xl" />
                  ) : (
                    <span className="w-14 text-right font-display text-lg">
                      {r.record.played > 0 ? pct(r.value, 0) : '—'}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {board !== 'ranked' ? (
          <p className="px-3 pb-3 font-ui text-[0.66rem] text-paper/35">
            Casual and BTB win rates are kept completely separate from the Ranked ladder.
          </p>
        ) : null}
      </Panel>

      <Panel>
        <PanelHeader
          kicker={`${roster.length} fighters`}
          title="Fighter statistics"
          right={
            <Segmented
              size="sm"
              value={sort}
              onChange={setSort}
              options={[
                { value: 'picks', label: 'Picks' },
                { value: 'winRate', label: 'Win rate' },
                { value: 'bans', label: 'Bans' },
                { value: 'draft', label: 'Draft' },
              ]}
            />
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[42rem] border-collapse text-left">
            <thead>
              <tr className="border-b-2 border-ink bg-ink/50 font-ui text-[0.6rem] uppercase tracking-mega text-paper/45">
                <th className="px-3 py-2">Fighter</th>
                <th className="px-2 py-2 text-right">Picks</th>
                <th className="px-2 py-2 text-right">Pick rate</th>
                <th className="px-2 py-2 text-right">W–L</th>
                <th className="px-2 py-2 text-right">Win rate</th>
                <th className="px-2 py-2 text-right">Ban rate</th>
                <th className="px-2 py-2 text-right">Draft rate</th>
                <th className="px-3 py-2 text-right">KO / Lost</th>
              </tr>
            </thead>
            <tbody>
              {fighterRows.map((r) => {
                const enough = hasEnoughSamples(r.picks);
                return (
                  <tr key={r.fighter.id} className="border-b border-ink/40">
                    <td className="px-3 py-1.5">
                      <div className="flex items-center gap-2">
                        <span className="relative h-9 w-7 shrink-0 overflow-hidden border-2 border-ink">
                          <FighterPortrait fighter={r.fighter} showFallbackText={false} />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-display text-[0.78rem] uppercase">
                            {r.fighter.name}
                          </span>
                          <TierBadge tier={r.fighter.tierValue} size="xs" />
                        </span>
                      </div>
                    </td>
                    <td className="px-2 py-1.5 text-right font-ui text-sm tabular-nums">{r.picks}</td>
                    <td className="px-2 py-1.5 text-right font-ui text-sm tabular-nums text-paper/60">
                      {pct(pickRate(fighterStats, r.fighter.id, matches.length), 1)}
                    </td>
                    <td className="px-2 py-1.5 text-right font-ui text-sm tabular-nums text-paper/60">
                      {r.wins}–{r.losses}
                    </td>
                    <td
                      className={cn(
                        'px-2 py-1.5 text-right font-ui text-sm tabular-nums',
                        !enough && 'text-paper/25',
                      )}
                      title={enough ? undefined : 'Fewer than 5 appearances — too small to mean much'}
                    >
                      {r.picks === 0 ? '—' : enough ? pct(r.winRate, 0) : `${pct(r.winRate, 0)}*`}
                    </td>
                    <td className="px-2 py-1.5 text-right font-ui text-sm tabular-nums text-paper/60">
                      {rankedCount > 0 ? pct(banRate(fighterStats, r.fighter.id, rankedCount), 0) : '—'}
                    </td>
                    <td className="px-2 py-1.5 text-right font-ui text-sm tabular-nums text-paper/60">
                      {r.draftAppearances > 0 ? pct(r.draftPickRate, 0) : '—'}
                    </td>
                    <td className="px-3 py-1.5 text-right font-ui text-sm tabular-nums text-paper/60">
                      {r.knockouts} / {r.defeats}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="px-3 py-2 font-ui text-[0.66rem] text-paper/35">
          * Fewer than 5 appearances. Rates below that sample size are shown greyed out rather than
          hidden, so you can still see them without being misled by them.
        </p>
      </Panel>

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel>
          <PanelHeader kicker="Who plays who" title="Head-to-head matrix" />
          {players.length < 2 ? (
            <EmptyState glyph="対" title="Need at least two players" />
          ) : (
            <div className="overflow-x-auto p-2">
              <table className="w-full border-collapse text-center text-[0.7rem]">
                <thead>
                  <tr>
                    <th className="p-1" />
                    {players.map((p) => (
                      <th key={p.id} className="p-1">
                        <span
                          className="mx-auto block h-3 w-3 border-2 border-ink"
                          style={{ background: p.color }}
                          title={p.name}
                        />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {players.map((row) => (
                    <tr key={row.id}>
                      <th className="p-1 text-right font-display text-[0.66rem] uppercase" style={{ color: row.color }}>
                        {row.name}
                      </th>
                      {players.map((col) => {
                        if (row.id === col.id) {
                          return (
                            <td key={col.id} className="border border-ink/40 bg-ink/60 p-1 text-paper/15">
                              —
                            </td>
                          );
                        }
                        const key = row.id < col.id ? `${row.id}|${col.id}` : `${col.id}|${row.id}`;
                        const rec = h2h[key];
                        if (!rec) {
                          return (
                            <td key={col.id} className="border border-ink/40 p-1 text-paper/20">
                              ·
                            </td>
                          );
                        }
                        const mine = rec.aId === row.id ? rec.aWins : rec.bWins;
                        const theirs = rec.aId === row.id ? rec.bWins : rec.aWins;
                        return (
                          <td
                            key={col.id}
                            className="border border-ink/40 p-1 font-ui tabular-nums"
                            style={{
                              background:
                                mine === theirs
                                  ? 'transparent'
                                  : mine > theirs
                                    ? `${row.color}33`
                                    : `${col.color}33`,
                            }}
                            title={`${row.name} ${mine}–${theirs} ${col.name}`}
                          >
                            {mine}–{theirs}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <div className="space-y-3">
          <Panel>
            <PanelHeader kicker={`${state.settings.rivalryMinimum}+ meetings`} title="Rivalries" />
            {rivalries.length === 0 ? (
              <EmptyState glyph="宿" title="No rivalries yet" body="Keep playing the same people." />
            ) : (
              <ul className="divide-y-2 divide-ink/50">
                {rivalries.slice(0, 6).map((r) => {
                  const a = state.players[r.aId];
                  const b = state.players[r.bId];
                  return (
                    <li key={`${r.aId}-${r.bId}`} className="flex items-center gap-2 px-3 py-2">
                      <span className="min-w-0 flex-1 truncate font-display text-sm uppercase">
                        <span style={{ color: a?.color }}>{a?.name ?? '?'}</span>
                        <span className="text-paper/30"> vs </span>
                        <span style={{ color: b?.color }}>{b?.name ?? '?'}</span>
                      </span>
                      <span className="font-display text-sm">
                        {r.aWins}–{r.bWins}
                      </span>
                      <span className="w-20 text-right font-ui text-[0.62rem] text-paper/35">
                        {Math.round(r.closeness * 100)}% even
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <Panel>
            <PanelHeader kicker="Most common" title="Fighter matchups" />
            {matchups.length === 0 ? (
              <EmptyState glyph="闘" title="No recorded fighter matchups" body="Record who beat whom to fill this in." />
            ) : (
              <ul className="divide-y-2 divide-ink/50">
                {matchups.map((m) => (
                  <li key={`${m.aId}-${m.bId}`} className="flex items-center gap-2 px-3 py-1.5 font-ui text-sm">
                    <span className="min-w-0 flex-1 truncate">
                      {fighters[m.aId]?.name ?? m.aId}{' '}
                      <span className="text-paper/30">vs</span> {fighters[m.bId]?.name ?? m.bId}
                    </span>
                    <span className="tabular-nums text-paper/60">
                      {m.aWins}–{m.bWins}
                    </span>
                    <span className="w-10 text-right text-[0.66rem] text-paper/30">{m.count}×</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <Panel>
        <PanelHeader kicker="Across every recorded team" title="Tier appearance rates" />
        <div className="space-y-1.5 p-3 sm:p-4">
          {tierRates.map((t) => (
            <div key={t.tier} className="flex items-center gap-2">
              <TierBadge tier={t.tier} size="sm" className="w-[8.5rem] shrink-0" />
              <div className="h-2.5 flex-1 border-2 border-ink bg-ink">
                <div className="h-full" style={{ width: `${t.share * 100}%`, background: TIERS[t.tier].color }} />
              </div>
              <span className="w-20 shrink-0 text-right font-ui text-[0.68rem] tabular-nums text-paper/60">
                {t.count} · {pct(t.share, 1)}
              </span>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function BigStat({ label, value }: { label: string; value: number }) {
  return (
    <Panel>
      <div className="p-3 text-center">
        <p className="font-ui text-[0.6rem] uppercase tracking-mega text-paper/40">{label}</p>
        <ScoreNumber value={value} size="md" />
      </div>
    </Panel>
  );
}

function Chip({
  active,
  onClick,
  children,
  color,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  color?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'min-h-[34px] shrink-0 whitespace-nowrap border-2 border-ink px-2 font-display text-[0.64rem] uppercase tracking-shout',
        active ? 'text-ink' : 'bg-ink-soft text-paper/55 hover:text-paper',
      )}
      style={active ? { background: color ?? 'var(--accent)' } : undefined}
    >
      {children}
    </button>
  );
}
