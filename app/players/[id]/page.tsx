'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { PROTECTED_TIERS, TIERS, TIER_ORDER } from '@/domain/tiers';
import {
  computeFighterStats,
  computeHeadToHead,
  computePlayerStats,
  outcomeFor,
  pullTierRates,
  selectMatches,
  tierDistribution,
} from '@/domain/stats';
import { COMEBACK_DEFAULTS } from '@/domain/randomizer/config';
import { MODE_META } from '@/components/battle/modeMeta';
import { FighterPortrait } from '@/components/fighters/FighterPortrait';
import { TierBadge } from '@/components/fighters/TierBadge';
import { Halftone } from '@/components/ui/decor';
import { EmptyState, MeterBar, Panel, PanelHeader, ScoreNumber } from '@/components/ui/primitives';
import { cn, pct, relativeTime } from '@/lib/cn';
import { useCanonical, useEloLedger, useFighterMap, useRoster } from '@/lib/hooks';

export default function PlayerProfilePage() {
  const params = useParams<{ id: string }>();
  const playerId = params?.id ?? '';
  const state = useCanonical();
  const ledger = useEloLedger();
  const fighters = useFighterMap();
  const roster = useRoster();

  const player = state.players[playerId];
  const matches = React.useMemo(() => selectMatches(state, { playerId }), [state, playerId]);
  const stats = React.useMemo(
    () => computePlayerStats(state, playerId, ledger),
    [state, playerId, ledger],
  );
  const fighterStats = React.useMemo(() => computeFighterStats(matches), [matches]);
  const h2h = React.useMemo(() => computeHeadToHead(matches), [matches]);
  const tierOf = React.useCallback(
    (id: string) => roster.find((f) => f.id === id)?.tierValue,
    [roster],
  );
  const pulls = React.useMemo(
    () => pullTierRates(player?.pulls ?? {}, tierOf),
    [player?.pulls, tierOf],
  );

  if (!player) {
    return (
      <Panel>
        <EmptyState
          glyph="人"
          title="Player not found"
          body="They may have been removed."
          action={
            <Link href="/players" className="btn btn-accent">
              Back to players
            </Link>
          }
        />
      </Panel>
    );
  }

  // Fighters this player actually used, split by how they performed.
  const used = Object.values(fighterStats)
    .filter((s) => {
      const inTheirTeams = matches.some((m) => {
        const team = m.playerAId === playerId ? m.teamA : m.teamB;
        return team.includes(s.fighterId);
      });
      return inTheirTeams;
    })
    .map((s) => {
      let picks = 0;
      let wins = 0;
      for (const m of matches) {
        const team = m.playerAId === playerId ? m.teamA : m.teamB;
        if (!team.includes(s.fighterId)) continue;
        picks += 1;
        if (m.winnerPlayerId === playerId) wins += 1;
      }
      return { fighterId: s.fighterId, picks, wins, winRate: picks > 0 ? wins / picks : 0 };
    })
    .sort((a, b) => b.picks - a.picks);

  const best = used.filter((u) => u.picks >= 3).sort((a, b) => b.winRate - a.winRate).slice(0, 5);
  const worst = used.filter((u) => u.picks >= 3).sort((a, b) => a.winRate - b.winRate).slice(0, 5);
  const mostReceived = used.slice(0, 8);

  const distribution = tierDistribution(
    matches.flatMap((m) => (m.playerAId === playerId ? m.teamA : m.teamB)),
    tierOf,
  );

  return (
    <div className="space-y-4">
      <header
        className="relative overflow-hidden border-2 border-ink px-4 py-5 cut-both"
        style={{ background: `linear-gradient(145deg, ${player.color}2E, #1A1714 60%)` }}
      >
        <Halftone color={player.color} opacity={0.12} />
        <div className="relative flex flex-wrap items-end gap-3">
          <div className="min-w-0">
            <Link href="/players" className="font-ui text-[0.62rem] uppercase tracking-mega text-paper/45 hover:text-paper">
              ← Players
            </Link>
            <h1
              className="font-display uppercase leading-[0.88] stroke-ink"
              style={{ color: player.color, fontSize: 'clamp(2.2rem,7vw,4.5rem)' }}
            >
              {player.name}
            </h1>
          </div>
          <div className="ml-auto text-right">
            <p className="font-ui text-[0.6rem] uppercase tracking-mega text-paper/45">
              Community Ranked
            </p>
            <ScoreNumber value={stats.elo} size="lg" color={player.color} />
            <p className="font-ui text-[0.66rem] text-paper/45">{stats.rankedSets} rated sets</p>
          </div>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <RecordCard title="Casual" record={stats.casual} color={player.color} />
        <RecordCard title="Ranked" record={stats.ranked} color={player.color} />
        <RecordCard title="BTB" record={stats.btb} color={player.color} />
        <Panel>
          <PanelHeader kicker="Form" title="Streaks" />
          <div className="space-y-1.5 p-3 font-ui text-sm">
            <Row label="Current">
              {stats.currentStreak.kind === 'none'
                ? '—'
                : `${stats.currentStreak.length} ${stats.currentStreak.kind === 'win' ? 'wins' : 'losses'}`}
            </Row>
            <Row label="Best win run">{stats.bestWinStreak}</Row>
            <Row label="Worst loss run">{stats.worstLossStreak}</Row>
            <Row label="Individual battles">
              {stats.battleWins}W / {stats.battleLosses}L
            </Row>
          </div>
        </Panel>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel>
          <PanelHeader kicker="Comeback" title="Luck meters" />
          <div className="space-y-2.5 p-3 sm:p-4">
            {PROTECTED_TIERS.slice()
              .reverse()
              .map((tier) => (
                <MeterBar
                  key={tier}
                  value={player.luck[tier] ?? 0}
                  max={COMEBACK_DEFAULTS.luckCap}
                  color={TIERS[tier].color}
                  label={
                    <>
                      <span>{TIERS[tier].label}</span>
                      <span className="tabular-nums">
                        {(player.luck[tier] ?? 0).toFixed(1)} / {COMEBACK_DEFAULTS.luckCap}
                      </span>
                    </>
                  }
                />
              ))}
            <p className="font-ui text-[0.7rem] text-paper/45">
              The Very Strong meter arms a guarantee at {COMEBACK_DEFAULTS.guaranteeThreshold}. Loss
              streak: {player.lossStreak === 0 ? 'none' : `${player.lossStreak} in a row`}.
            </p>
            <p className="font-ui text-[0.7rem] text-paper/35">
              Meters only move on an accepted Comeback draw — rerolls and previews never count.
            </p>
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            kicker="Collection"
            title="Fighters pulled"
            right={
              <span className="font-ui text-[0.66rem] text-paper/45">{pulls.total} total pulls</span>
            }
          />
          <div className="space-y-1.5 p-3 sm:p-4">
            {pulls.total === 0 ? (
              <p className="py-4 text-center font-ui text-sm text-paper/45">
                Nothing pulled yet — play a Comeback draw to start a collection.
              </p>
            ) : (
              TIER_ORDER.map((tier) => {
                const expected = COMEBACK_DEFAULTS.baseTierProbability[tier] ?? 0;
                const actual = pulls.rates[tier] ?? 0;
                return (
                  <div key={tier} className="flex items-center gap-2">
                    <span
                      className="w-[5.6rem] shrink-0 font-display text-[0.66rem] uppercase"
                      style={{ color: TIERS[tier].color }}
                    >
                      {TIERS[tier].label}
                    </span>
                    <div className="h-2 flex-1 border-2 border-ink bg-ink">
                      <div
                        className="h-full"
                        style={{ width: `${actual * 100}%`, background: TIERS[tier].color }}
                      />
                    </div>
                    <span className="w-24 shrink-0 text-right font-ui text-[0.66rem] tabular-nums text-paper/60">
                      {pulls.counts[tier] ?? 0} · {pct(actual)}
                    </span>
                    <span
                      className="w-16 shrink-0 text-right font-ui text-[0.62rem] tabular-nums text-paper/30"
                      title="Baseline odds"
                    >
                      exp {pct(expected)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </Panel>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <FighterList title="Most received" rows={mostReceived} fighters={fighters} showRate={false} />
        <FighterList title="Best with" rows={best} fighters={fighters} note="3+ matches" />
        <FighterList title="Worst with" rows={worst} fighters={fighters} note="3+ matches" />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel>
          <PanelHeader kicker="Head to head" title="Against everyone" />
          {Object.keys(h2h).length === 0 ? (
            <EmptyState glyph="対" title="No meetings yet" />
          ) : (
            <ul className="divide-y-2 divide-ink/50">
              {Object.values(h2h).map((h) => {
                const otherId = h.aId === playerId ? h.bId : h.aId;
                const other = state.players[otherId];
                const mine = h.aId === playerId ? h.aWins : h.bWins;
                const theirs = h.aId === playerId ? h.bWins : h.aWins;
                return (
                  <li key={`${h.aId}-${h.bId}`} className="flex items-center gap-2 px-3 py-2">
                    <span aria-hidden className="h-3.5 w-3.5 border-2 border-ink" style={{ background: other?.color }} />
                    <Link href={`/players/${otherId}`} className="min-w-0 flex-1 truncate font-display text-sm uppercase hover:underline">
                      {other?.name ?? 'Unknown'}
                    </Link>
                    <span className={cn('font-display text-base', mine > theirs ? 'text-emerald' : mine < theirs ? 'text-blood' : 'text-paper/60')}>
                      {mine}–{theirs}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel>
          <PanelHeader kicker="Tiers received" title="What they get drawn" />
          <div className="space-y-1.5 p-3 sm:p-4">
            {distribution.map((d) => (
              <div key={d.tier} className="flex items-center gap-2">
                <TierBadge tier={d.tier} size="xs" className="w-[7.5rem] shrink-0" />
                <div className="h-2 flex-1 border-2 border-ink bg-ink">
                  <div className="h-full" style={{ width: `${d.share * 100}%`, background: TIERS[d.tier].color }} />
                </div>
                <span className="w-16 shrink-0 text-right font-ui text-[0.66rem] tabular-nums text-paper/55">
                  {d.count} · {pct(d.share, 0)}
                </span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <Panel>
        <PanelHeader kicker="Everything they've played" title="Match history" />
        {matches.length === 0 ? (
          <EmptyState glyph="記" title="No matches yet" />
        ) : (
          <ul className="divide-y-2 divide-ink/50">
            {matches.slice(0, 40).map((m) => {
              const outcome = outcomeFor(m, playerId);
              const otherId = m.playerAId === playerId ? m.playerBId : m.playerAId;
              const other = state.players[otherId];
              const mine = m.playerAId === playerId ? m.scoreA : m.scoreB;
              const theirs = m.playerAId === playerId ? m.scoreB : m.scoreA;
              return (
                <li key={m.id} className={cn('flex flex-wrap items-center gap-2 px-3 py-2', m.voided && 'opacity-45')}>
                  <span
                    className="w-16 shrink-0 border-2 border-ink px-1 text-center font-display text-[0.58rem] uppercase"
                    style={{
                      background: outcome === 'win' ? '#8CE05C' : outcome === 'loss' ? '#C8102E' : '#5A544C',
                      color: outcome === 'win' ? '#0A0908' : '#F4EFE2',
                    }}
                  >
                    {outcome === 'draw' ? 'Draw' : outcome}
                  </span>
                  <span className="font-ui text-[0.62rem] uppercase tracking-shout text-paper/40">
                    {MODE_META[m.mode].name}
                  </span>
                  <span className="font-display text-sm uppercase">vs {other?.name ?? '?'}</span>
                  <span className="font-display text-base">
                    {mine}–{theirs}
                  </span>
                  <span className="ml-auto font-ui text-[0.62rem] text-paper/30">
                    {relativeTime(m.playedAt)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <div className="p-3">
          <Link href="/history" className="btn btn-ghost">
            Open full history
          </Link>
        </div>
      </Panel>
    </div>
  );
}

function RecordCard({
  title,
  record,
  color,
}: {
  title: string;
  record: { played: number; wins: number; losses: number; winRate: number };
  color: string;
}) {
  return (
    <Panel>
      <PanelHeader kicker={`${record.played} played`} title={title} />
      <div className="flex items-center gap-3 p-3">
        <ScoreNumber value={record.wins} size="md" color={color} />
        <span className="font-display text-2xl text-paper/25">–</span>
        <ScoreNumber value={record.losses} size="md" color="#5A544C" />
        <span className="ml-auto text-right">
          <span className="block font-ui text-[0.58rem] uppercase tracking-mega text-paper/40">
            Win rate
          </span>
          <span className="font-display text-xl">{record.played > 0 ? pct(record.winRate, 0) : '—'}</span>
        </span>
      </div>
    </Panel>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-2">
      <span className="text-paper/45">{label}</span>
      <span className="text-paper/85">{children}</span>
    </div>
  );
}

function FighterList({
  title,
  rows,
  fighters,
  note,
  showRate = true,
}: {
  title: string;
  rows: { fighterId: string; picks: number; wins: number; winRate: number }[];
  fighters: Record<string, { id: string; name: string; tierValue: 1 | 3 | 5 | 7 | 9 | 10 } | undefined>;
  note?: string;
  showRate?: boolean;
}) {
  return (
    <Panel>
      <PanelHeader kicker={note ?? 'By appearances'} title={title} />
      {rows.length === 0 ? (
        <EmptyState glyph="選" title="Not enough data" body={note ? `Needs ${note}.` : undefined} />
      ) : (
        <ul className="divide-y-2 divide-ink/50">
          {rows.map((r) => {
            const f = fighters[r.fighterId];
            if (!f) return null;
            return (
              <li key={r.fighterId} className="flex items-center gap-2 px-2.5 py-1.5">
                <span className="relative h-11 w-8 shrink-0 overflow-hidden border-2 border-ink">
                  <FighterPortrait fighter={f as never} showFallbackText={false} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-[0.8rem] uppercase">{f.name}</span>
                  <TierBadge tier={f.tierValue} size="xs" />
                </span>
                <span className="shrink-0 text-right font-ui text-[0.68rem] tabular-nums text-paper/60">
                  {showRate ? `${pct(r.winRate, 0)} · ` : ''}
                  {r.picks}×
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
