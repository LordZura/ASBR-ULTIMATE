'use client';

import * as React from 'react';
import Link from 'next/link';
import { MODE_META, MODE_ORDER } from '@/components/battle/modeMeta';
import { selectMatches } from '@/domain/stats';
import type { Match, ModeId } from '@/domain/types';
import { cn, formatDateTime, readableOn } from '@/lib/cn';
import { useCanonical, useFighterMap } from '@/lib/hooks';
import { reopenSession, restoreMatch, voidMatch } from '@/lib/actions';
import { FighterPortrait } from '@/components/fighters/FighterPortrait';
import { Halftone } from '@/components/ui/decor';
import { Button, EmptyState, Panel, PanelHeader } from '@/components/ui/primitives';

export default function HistoryPage() {
  const state = useCanonical();
  const [mode, setMode] = React.useState<ModeId | 'all'>('all');
  const [showVoided, setShowVoided] = React.useState(false);
  const [open, setOpen] = React.useState<string | null>(null);

  const matches = React.useMemo(
    () =>
      selectMatches(state, {
        includeVoided: true,
        ...(mode !== 'all' ? { modes: [mode] } : {}),
      }).filter((m) => showVoided || !m.voided),
    [state, mode, showVoided],
  );

  return (
    <div className="space-y-4">
      <header className="relative overflow-hidden border-2 border-ink bg-ink-panel px-4 py-4 cut-slant-r">
        <Halftone color="var(--accent)" opacity={0.08} />
        <span aria-hidden className="decor absolute -right-3 -top-7 font-jp text-[6rem] font-black leading-none text-paper/[0.06]">
          記
        </span>
        <p className="relative font-ui text-[0.62rem] uppercase tracking-mega text-paper/45">
          Every result, exactly as it was recorded
        </p>
        <h1 className="relative text-3xl sm:text-4xl">History</h1>
      </header>

      <Panel>
        <PanelHeader
          kicker={`${matches.length} results`}
          title="Filter"
          right={
            <Button size="sm" variant="ghost" onClick={() => setShowVoided((v) => !v)}>
              {showVoided ? 'Hide voided' : 'Show voided'}
            </Button>
          }
        />
        <div className="scroll-x flex gap-1.5 p-3">
          <FilterButton active={mode === 'all'} onClick={() => setMode('all')}>
            All modes
          </FilterButton>
          {MODE_ORDER.map((m) => (
            <FilterButton key={m} active={mode === m} onClick={() => setMode(m)} color={MODE_META[m].accent}>
              {MODE_META[m].name}
            </FilterButton>
          ))}
        </div>
      </Panel>

      {matches.length === 0 ? (
        <Panel>
          <EmptyState
            glyph="記"
            title="Nothing here yet"
            body="Completed battles show up here with everything that happened in them."
            action={
              <Link href="/play" className="btn btn-accent">
                Play something
              </Link>
            }
          />
        </Panel>
      ) : (
        <div className="space-y-2">
          {matches.map((m) => (
            <MatchRow
              key={m.id}
              match={m}
              open={open === m.id}
              onToggle={() => setOpen((c) => (c === m.id ? null : m.id))}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function FilterButton({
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
        'min-h-[36px] shrink-0 whitespace-nowrap border-2 border-ink px-2.5 font-display text-[0.66rem] uppercase tracking-shout',
        active ? 'text-ink' : 'bg-ink-soft text-paper/55 hover:text-paper',
      )}
      style={active ? { background: color ?? 'var(--accent)' } : undefined}
    >
      {children}
    </button>
  );
}

function MatchRow({ match, open, onToggle }: { match: Match; open: boolean; onToggle: () => void }) {
  const state = useCanonical();
  const fighters = useFighterMap();
  const a = state.players[match.playerAId];
  const b = state.players[match.playerBId];
  const aWon = match.winnerPlayerId === match.playerAId;
  const meta = MODE_META[match.mode];
  const session = state.sessions[match.sessionId];

  return (
    <Panel cut="tl" className={cn(match.voided && 'opacity-55')}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full flex-wrap items-center gap-2 px-3 py-2.5 text-left"
      >
        <span
          className="shrink-0 border-2 border-ink px-1.5 py-0.5 font-display text-[0.56rem] uppercase tracking-shout"
          style={{ background: meta.accent, color: readableOn(meta.accent) }}
        >
          {meta.name}
        </span>
        <span
          className={cn('truncate font-display text-base uppercase', aWon && 'underline decoration-2 underline-offset-4')}
          style={{ color: a?.color }}
        >
          {a?.name ?? '?'}
        </span>
        <span className="font-display text-lg">
          {match.scoreA}–{match.scoreB}
        </span>
        <span
          className={cn('truncate font-display text-base uppercase', !aWon && match.winnerPlayerId && 'underline decoration-2 underline-offset-4')}
          style={{ color: b?.color }}
        >
          {b?.name ?? '?'}
        </span>
        {match.voided ? (
          <span className="border-2 border-blood px-1 font-display text-[0.56rem] uppercase text-blood">
            Voided
          </span>
        ) : null}
        <span className="ml-auto shrink-0 font-ui text-[0.62rem] text-paper/35">
          {formatDateTime(match.playedAt)}
        </span>
      </button>

      {open ? (
        <div className="space-y-3 border-t-2 border-ink/60 p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            {([
              { label: a?.name ?? 'Player 1', color: a?.color ?? '#FFC02E', ids: match.teamA, won: aWon },
              { label: b?.name ?? 'Player 2', color: b?.color ?? '#8B47D6', ids: match.teamB, won: !aWon && !!match.winnerPlayerId },
            ]).map((side) => (
              <div key={side.label} className="border-2 border-ink bg-ink-soft">
                <p
                  className="px-2 py-1 font-display text-[0.66rem] uppercase"
                  style={{ background: side.color, color: readableOn(side.color) }}
                >
                  {side.label}
                  {side.won ? ' — winner' : ''}
                </p>
                <div className="grid grid-cols-3 gap-1 p-1.5">
                  {side.ids.map((id) => {
                    const f = fighters[id];
                    return f ? (
                      <div key={id} className="relative aspect-[3/4] overflow-hidden border-2 border-ink">
                        <FighterPortrait fighter={f} showFallbackText={false} />
                        <span className="absolute inset-x-0 bottom-0 bg-ink/85 px-0.5 py-0.5 font-display text-[0.45rem] uppercase leading-tight text-paper">
                          {f.name}
                        </span>
                      </div>
                    ) : null;
                  })}
                  {side.ids.length === 0 ? (
                    <p className="col-span-3 py-3 text-center font-ui text-[0.7rem] text-paper/40">
                      No fighters recorded for this side.
                    </p>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          {match.battles.length > 0 ? (
            <div>
              <p className="mb-1.5 font-ui text-[0.62rem] uppercase tracking-mega text-paper/45">
                Battle by battle
              </p>
              <ul className="space-y-1">
                {match.battles.map((btl, i) => {
                  const w = btl.winnerFighterId ? fighters[btl.winnerFighterId] : undefined;
                  const l = btl.loserFighterId ? fighters[btl.loserFighterId] : undefined;
                  return (
                    <li
                      key={btl.id}
                      className={cn(
                        'flex flex-wrap items-center gap-2 border-2 border-ink bg-ink-soft px-2 py-1 font-ui text-xs',
                        btl.voided && 'opacity-45 line-through',
                      )}
                    >
                      <span className="font-display text-[0.62rem] text-paper/40">#{i + 1}</span>
                      <span
                        className="font-display text-[0.68rem] uppercase"
                        style={{ color: btl.winnerSide === 'a' ? a?.color : btl.winnerSide === 'b' ? b?.color : '#8A8A96' }}
                      >
                        {btl.winnerSide === 'draw' ? 'Draw' : btl.winnerSide === 'a' ? (a?.name ?? 'P1') : (b?.name ?? 'P2')}
                      </span>
                      {w ? <span className="text-paper/70">{w.name}</span> : null}
                      {l ? <span className="text-paper/40">defeated {l.name}</span> : null}
                      {btl.finish && btl.finish !== 'normal' ? (
                        <span className="border border-paper/25 px-1 text-[0.58rem] uppercase text-paper/55">
                          {btl.finish}
                        </span>
                      ) : null}
                      {btl.stage ? <span className="text-paper/35">{btl.stage}</span> : null}
                      {btl.note ? <span className="w-full text-paper/45">“{btl.note}”</span> : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          {match.bans.length > 0 ? (
            <p className="font-ui text-xs text-paper/45">
              <span className="uppercase tracking-shout text-paper/35">Bans:</span>{' '}
              {match.bans.map((id) => fighters[id]?.name ?? id).join(', ')}
            </p>
          ) : null}

          {match.draftPool.length > 0 ? (
            <p className="font-ui text-xs text-paper/45">
              <span className="uppercase tracking-shout text-paper/35">Draft pool:</span>{' '}
              {match.draftPool.map((id) => fighters[id]?.name ?? id).join(', ')}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-2">
            {session && session.mode !== 'btb' ? (
              <Button size="sm" variant="ghost" onClick={() => void reopenSession(session.id)}>
                Reopen &amp; correct
              </Button>
            ) : null}
            {match.voided ? (
              <Button size="sm" variant="ghost" onClick={() => void restoreMatch(match.id)}>
                Restore result
              </Button>
            ) : (
              <Button size="sm" variant="danger" onClick={() => void voidMatch(match.id)}>
                Void result
              </Button>
            )}
          </div>

          <p className="font-ui text-[0.66rem] text-paper/35">
            Voiding never deletes anything — it records a compensating entry, so every statistic and
            every Elo rating after it is recalculated from scratch.
          </p>
        </div>
      ) : null}
    </Panel>
  );
}
