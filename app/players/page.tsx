'use client';

import * as React from 'react';
import Link from 'next/link';
import { computePlayerStats } from '@/domain/stats';
import { cn, readableOn } from '@/lib/cn';
import { useCanonical, useEloLedger, usePlayers } from '@/lib/hooks';
import {
  archivePlayer,
  createPlayer,
  PLAYER_COLORS,
  recolorPlayer,
  renamePlayer,
  restorePlayer,
} from '@/lib/actions';
import {
  Button,
  EmptyState,
  Panel,
  PanelHeader,
  ScoreNumber,
  TextInput,
} from '@/components/ui/primitives';
import { Halftone } from '@/components/ui/decor';

export default function PlayersPage() {
  const active = usePlayers();
  const archived = usePlayers(true).filter((p) => p.archived);
  const state = useCanonical();
  const ledger = useEloLedger();
  const [name, setName] = React.useState('');
  const [editing, setEditing] = React.useState<string | null>(null);
  const [draftName, setDraftName] = React.useState('');

  return (
    <div className="space-y-4">
      <header className="relative overflow-hidden border-2 border-ink bg-ink-panel px-4 py-4 cut-slant-r">
        <Halftone color="var(--accent)" opacity={0.08} />
        <span aria-hidden className="decor absolute -right-3 -top-7 font-jp text-[6rem] font-black leading-none text-paper/[0.06]">
          人
        </span>
        <p className="relative font-ui text-[0.62rem] uppercase tracking-mega text-paper/45">
          Everyone who plays — shared across every device
        </p>
        <h1 className="relative text-3xl sm:text-4xl">Players</h1>
      </header>

      <Panel>
        <PanelHeader kicker="New" title="Add a player" />
        <div className="flex flex-wrap gap-2 p-3 sm:p-4">
          <TextInput
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name"
            className="min-w-0 flex-1"
            onKeyDown={(e) => {
              if (e.key === 'Enter') void createPlayer(name).then(() => setName(''));
            }}
          />
          <Button variant="accent" disabled={!name.trim()} onClick={() => void createPlayer(name).then(() => setName(''))}>
            Add player
          </Button>
        </div>
      </Panel>

      {active.length === 0 ? (
        <Panel>
          <EmptyState glyph="人" title="No players yet" body="Add everyone in the group — it only takes a moment." />
        </Panel>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {active.map((p) => {
            const stats = computePlayerStats(state, p.id, ledger);
            const isEditing = editing === p.id;
            return (
              <Panel key={p.id} className="relative overflow-hidden">
                <div
                  aria-hidden
                  className="decor absolute inset-0"
                  style={{ background: `linear-gradient(150deg, ${p.color}22, transparent 55%)` }}
                />
                <div
                  className="relative flex items-center gap-2 px-3 py-2"
                  style={{ background: p.color, color: readableOn(p.color) }}
                >
                  {isEditing ? (
                    <input
                      autoFocus
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          void renamePlayer(p.id, draftName);
                          setEditing(null);
                        }
                        if (e.key === 'Escape') setEditing(null);
                      }}
                      className="min-w-0 flex-1 border-2 border-ink bg-ink px-2 py-1 font-display text-lg uppercase text-paper"
                    />
                  ) : (
                    <Link href={`/players/${p.id}`} className="min-w-0 flex-1 truncate font-display text-lg uppercase hover:underline">
                      {p.name}
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (isEditing) {
                        void renamePlayer(p.id, draftName);
                        setEditing(null);
                      } else {
                        setDraftName(p.name);
                        setEditing(p.id);
                      }
                    }}
                    className="shrink-0 border-2 border-ink bg-ink px-1.5 py-0.5 font-display text-[0.58rem] uppercase text-paper"
                  >
                    {isEditing ? 'Save' : 'Rename'}
                  </button>
                </div>

                <div className="relative grid grid-cols-3 divide-x-2 divide-ink/50 border-b-2 border-ink/50">
                  <Stat label="Elo" value={stats.elo} color={p.color} />
                  <Stat label="Casual" value={`${stats.casual.wins}-${stats.casual.losses}`} />
                  <Stat label="Ranked" value={`${stats.ranked.wins}-${stats.ranked.losses}`} />
                </div>

                <div className="relative flex flex-wrap items-center gap-1.5 p-3">
                  {PLAYER_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Set ${p.name}'s colour`}
                      onClick={() => void recolorPlayer(p.id, c)}
                      className={cn('h-7 w-7 border-2 border-ink', p.color === c && 'ring-2 ring-paper')}
                      style={{ background: c }}
                    />
                  ))}
                  <div className="ml-auto flex gap-1.5">
                    <Link href={`/players/${p.id}`} className="btn btn-ghost min-h-[34px] px-2 text-[0.66rem]">
                      Profile
                    </Link>
                    <Button size="sm" variant="ghost" onClick={() => void archivePlayer(p.id)}>
                      Archive
                    </Button>
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      )}

      {archived.length > 0 ? (
        <Panel>
          <PanelHeader kicker="Kept, not deleted" title="Archived players" />
          <ul className="divide-y-2 divide-ink/50">
            {archived.map((p) => (
              <li key={p.id} className="flex items-center gap-2 px-3 py-2">
                <span aria-hidden className="h-4 w-4 border-2 border-ink opacity-50" style={{ background: p.color }} />
                <span className="min-w-0 flex-1 truncate font-display text-sm uppercase text-paper/55">{p.name}</span>
                <Button size="sm" variant="ghost" onClick={() => void restorePlayer(p.id)}>
                  Restore
                </Button>
              </li>
            ))}
          </ul>
          <p className="px-3 pb-3 font-ui text-[0.7rem] text-paper/40">
            Archiving hides a player from pickers but keeps every result they were part of, so the
            history and statistics stay truthful.
          </p>
        </Panel>
      ) : null}
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: React.ReactNode; color?: string }) {
  return (
    <div className="px-2 py-2 text-center">
      <p className="font-ui text-[0.56rem] uppercase tracking-mega text-paper/40">{label}</p>
      {typeof value === 'number' ? (
        <ScoreNumber value={value} size="sm" color={color} className="!text-xl" />
      ) : (
        <p className="font-display text-lg leading-none">{value}</p>
      )}
    </div>
  );
}
