'use client';

import Link from 'next/link';
import { MODE_META } from '@/components/battle/modeMeta';
import { useActiveSession, useCanonical } from '@/lib/hooks';

const PHASE_LABEL: Record<string, string> = {
  setup: 'Setting up',
  ban: 'Ban phase',
  select: 'Choosing fighters',
  draft: 'Drafting',
  order: 'Setting order',
  reveal: 'Revealing',
  scoring: 'Scoring',
  complete: 'Complete',
  cancelled: 'Cancelled',
};

/** Persistent "something is happening right now" bar. */
export function LiveStrip() {
  const session = useActiveSession();
  const state = useCanonical();
  if (!session || session.phase === 'complete' || session.phase === 'cancelled') return null;

  const meta = MODE_META[session.mode];
  const a = session.playerAId ? state.players[session.playerAId]?.name : null;
  const b = session.playerBId ? state.players[session.playerBId]?.name : null;

  return (
    <Link
      href="/play"
      className="relative flex items-center gap-2 overflow-hidden border-t-2 border-ink px-3 py-1.5 sm:px-5"
      style={{ background: 'var(--accent)' }}
    >
      <span className="flex items-center gap-1.5 font-display text-[0.62rem] uppercase tracking-mega text-ink">
        <span className="inline-block h-2 w-2 animate-pulse bg-ink" aria-hidden />
        Live now
      </span>
      <span className="truncate font-display text-sm uppercase text-ink">
        {meta.name}
        {a && b ? ` · ${a} vs ${b}` : ''}
      </span>
      <span className="ml-auto shrink-0 font-ui text-[0.66rem] font-bold uppercase tracking-shout text-ink/70">
        {PHASE_LABEL[session.phase] ?? session.phase}
        {session.mode !== 'btb' ? ` · ${session.scoreA}–${session.scoreB}` : ''}
      </span>
    </Link>
  );
}
