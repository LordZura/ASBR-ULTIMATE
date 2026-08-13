'use client';

import * as React from 'react';
import Link from 'next/link';
import { useActiveSession, useCanonical, useConnection } from '@/lib/hooks';
import { activateSession } from '@/lib/actions';
import { SessionBoard } from '@/components/battle/SessionBoard';
import { ModeChooser } from '@/components/battle/ModeChooser';
import { GutterLoader } from '@/components/ui/decor';
import { Button, EmptyState, Panel, PanelHeader } from '@/components/ui/primitives';
import { relativeTime } from '@/lib/cn';
import { MODE_META } from '@/components/battle/modeMeta';

export default function PlayPage() {
  const session = useActiveSession();
  const state = useCanonical();
  const { hydrated, status } = useConnection();

  if (!hydrated && status === 'CONNECTING') {
    return <GutterLoader label="Joining the shared board" />;
  }

  if (session && session.phase !== 'cancelled') {
    return <SessionBoard session={session} />;
  }

  const resumable = Object.values(state.sessions)
    .filter((s) => s.phase !== 'complete' && s.phase !== 'cancelled')
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 4);

  return (
    <div className="space-y-4">
      <header className="relative overflow-hidden border-2 border-ink bg-ink-panel px-4 py-4 cut-slant-r">
        <span
          aria-hidden
          className="decor absolute -right-4 -top-8 font-jp text-[7rem] font-black leading-none text-paper/[0.06]"
        >
          闘
        </span>
        <p className="font-ui text-[0.62rem] uppercase tracking-mega text-paper/45">
          Pick a mode — everyone in the room joins automatically
        </p>
        <h1 className="text-3xl sm:text-4xl">Start a battle</h1>
      </header>

      <ModeChooser />

      {resumable.length > 0 ? (
        <Panel>
          <PanelHeader kicker="Left running" title="Unfinished sessions" />
          <ul className="divide-y-2 divide-ink/50">
            {resumable.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                <span className="font-display text-sm uppercase" style={{ color: MODE_META[s.mode].accent }}>
                  {MODE_META[s.mode].name}
                </span>
                <span className="font-ui text-xs text-paper/45">
                  {s.playerAId ? (state.players[s.playerAId]?.name ?? '?') : 'Nobody'} vs{' '}
                  {s.playerBId ? (state.players[s.playerBId]?.name ?? '?') : 'nobody'}
                </span>
                <span className="font-ui text-xs text-paper/30">{relativeTime(s.createdAt)}</span>
                <Button size="sm" variant="ghost" className="ml-auto" onClick={() => void activateSession(s.id)}>
                  Resume
                </Button>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      {Object.keys(state.players).length === 0 ? (
        <Panel>
          <EmptyState
            glyph="人"
            title="No players yet"
            body="Add everyone who plays — you only need to do this once, and every device sees the list."
            action={
              <Link href="/players" className="btn btn-accent">
                Add players
              </Link>
            }
          />
        </Panel>
      ) : null}
    </div>
  );
}
