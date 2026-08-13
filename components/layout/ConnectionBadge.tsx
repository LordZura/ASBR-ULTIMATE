'use client';

import { motion } from 'framer-motion';
import type { ConnectionStatus } from '@/domain/types';
import { cn } from '@/lib/cn';
import { useConnection, useMotion } from '@/lib/hooks';

const LOOK: Record<ConnectionStatus, { label: string; color: string; glyph: string; note: string }> = {
  CONNECTING: { label: 'Connecting', color: '#8A8A96', glyph: '◐', note: 'Reaching the shared board…' },
  LIVE: { label: 'Live', color: '#8CE05C', glyph: '●', note: 'Every device is in sync.' },
  SAVING: { label: 'Saving', color: '#FFC02E', glyph: '◑', note: 'Writing to the shared board…' },
  RESYNCING: { label: 'Resyncing', color: '#3FC8E4', glyph: '◒', note: 'Catching up on missed events…' },
  OFFLINE: { label: 'Offline', color: '#FF8A3D', glyph: '▲', note: 'Showing the last known board. Changes are paused.' },
  ERROR: { label: 'Error', color: '#C8102E', glyph: '✖', note: 'Something is wrong with the connection.' },
};

export function ConnectionBadge({ compact = false }: { compact?: boolean }) {
  const { status, errorMessage } = useConnection();
  const { enabled } = useMotion();
  const look = LOOK[status];
  const busy = status === 'CONNECTING' || status === 'SAVING' || status === 'RESYNCING';

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 border-2 border-ink px-2 py-1 font-display text-[0.6rem] uppercase tracking-shout',
        'bg-ink-soft',
      )}
      style={{ color: look.color }}
      title={errorMessage ?? look.note}
      role="status"
      aria-live="polite"
    >
      <motion.span
        aria-hidden
        animate={busy && enabled ? { rotate: 360 } : undefined}
        transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }}
        className="inline-block leading-none"
      >
        {look.glyph}
      </motion.span>
      {compact ? <span className="sr-only">{look.label}</span> : look.label}
    </span>
  );
}
