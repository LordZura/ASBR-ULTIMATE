'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import type { ModeId } from '@/domain/types';
import { cn } from '@/lib/cn';
import { useMotion } from '@/lib/hooks';
import { createSession } from '@/lib/actions';
import { MODE_META, MODE_ORDER } from './modeMeta';
import { Halftone, SpeedLines } from '@/components/ui/decor';

/** The seven approved modes. No tournaments, no gauntlets, nothing else. */
export function ModeChooser({ compact = false }: { compact?: boolean }) {
  return (
    <div
      className={cn(
        'grid gap-3',
        compact ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-2 xl:grid-cols-3',
      )}
    >
      {MODE_ORDER.map((mode, i) => (
        <ModePanel key={mode} mode={mode} index={i} compact={compact} />
      ))}
    </div>
  );
}

function ModePanel({ mode, index, compact }: { mode: ModeId; index: number; compact: boolean }) {
  const meta = MODE_META[mode];
  const { enabled } = useMotion();
  const [busy, setBusy] = React.useState(false);

  const start = async () => {
    setBusy(true);
    try {
      await createSession(mode);
    } finally {
      setBusy(false);
    }
  };

  // The entrance is CSS (`.enter`) rather than an `initial`/`animate` pair,
  // because these cards are server-rendered: a JS entrance would leave them
  // invisible until hydration. Hover and tap stay in JS — their resting state
  // is already the visible one, so a stalled animation there costs nothing.
  return (
    <motion.button
      type="button"
      onClick={() => void start()}
      disabled={busy}
      whileHover={enabled ? { y: -5, rotate: index % 2 === 0 ? -0.6 : 0.6 } : undefined}
      whileTap={{ scale: 0.985 }}
      className={cn(
        'enter group relative overflow-hidden border-2 border-ink bg-ink-panel p-4 text-left cut-both',
        'focus-visible:outline-none',
        busy && 'opacity-60',
      )}
      style={{
        ['--accent' as string]: meta.accent,
        ['--accent-2' as string]: meta.accent2,
        ['--accent-3' as string]: meta.accent3,
        ['--enter-y' as string]: '18px',
        ['--enter-duration' as string]: '400ms',
        ['--enter-delay' as string]: `${index * 50}ms`,
      }}
      aria-label={`Start ${meta.name}`}
    >
      <div
        aria-hidden
        className="decor absolute inset-0 transition-opacity duration-500 group-hover:opacity-100"
        style={{
          background: `linear-gradient(148deg, ${meta.accent}26 0%, transparent 44%, ${meta.accent2}30 100%)`,
        }}
      />
      <Halftone color={meta.accent} opacity={0.1} size={6} />
      <div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100">
        <SpeedLines color={meta.accent} opacity={0.14} />
      </div>

      <span
        aria-hidden
        className="decor absolute -right-3 -top-6 font-jp text-[6.5rem] font-black leading-none opacity-[0.09]"
        style={{ color: meta.accent }}
      >
        {meta.glyph}
      </span>

      <div className="relative">
        <p className="font-ui text-[0.6rem] font-bold uppercase tracking-mega text-paper/45">
          {meta.tagline}
        </p>
        <h3
          className="mt-0.5 font-display uppercase leading-[0.9]"
          style={{ color: meta.accent, fontSize: compact ? '1.35rem' : '1.85rem' }}
        >
          {meta.name}
        </h3>
        <p className="mt-1.5 font-ui text-sm leading-snug text-paper/60">{meta.blurb}</p>

        {!compact ? (
          <ul className="mt-2.5 space-y-0.5">
            {meta.bullets.map((b) => (
              <li key={b} className="font-ui text-[0.72rem] text-paper/40">
                — {b}
              </li>
            ))}
          </ul>
        ) : null}

        <span
          className="mt-3 inline-block border-2 border-ink px-2.5 py-1 font-display text-[0.68rem] uppercase tracking-shout text-ink"
          style={{ background: meta.accent }}
        >
          {busy ? 'Starting…' : 'Start'}
        </span>
      </div>
    </motion.button>
  );
}
