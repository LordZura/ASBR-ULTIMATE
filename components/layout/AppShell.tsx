'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '@/lib/cn';
import { useActiveSession, useConnection, useSyncBoot } from '@/lib/hooks';
import { usePrefs, useToasts } from '@/lib/store';
import { unlockAudio } from '@/lib/audio';
import { Halftone, GlyphSwarm } from '@/components/ui/decor';
import { Button } from '@/components/ui/primitives';
import { ConnectionBadge } from './ConnectionBadge';
import { Wordmark } from './Wordmark';
import { SetupNotice } from './SetupNotice';
import { LiveStrip } from './LiveStrip';
import { PresentationControls } from './PresentationControls';

const NAV = [
  { href: '/', label: 'Home', glyph: '家' },
  { href: '/play', label: 'Play', glyph: '闘' },
  { href: '/players', label: 'Players', glyph: '人' },
  { href: '/history', label: 'History', glyph: '記' },
  { href: '/stats', label: 'Stats', glyph: '数' },
  { href: '/roster', label: 'Roster', glyph: '選' },
  { href: '/settings', label: 'Settings', glyph: '設' },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  useSyncBoot();
  const pathname = usePathname();
  const prefs = usePrefs();
  const session = useActiveSession();
  const { setupSql } = useConnection();

  // Device-local presentation flags live on <body> so plain CSS can react to
  // them without every component subscribing to the store.
  React.useEffect(() => {
    const body = document.body;
    body.dataset.mode = session?.mode ?? 'standard';
    body.dataset.reducedMotion = String(prefs.reducedMotion);
    body.dataset.shake = String(prefs.screenShake);
    body.dataset.contrast = prefs.highContrast ? 'high' : 'normal';
    body.dataset.tv = String(prefs.tvMode);
    body.style.setProperty('--motion', String(prefs.reducedMotion ? 0 : prefs.motionIntensity));
  }, [session?.mode, prefs.reducedMotion, prefs.screenShake, prefs.highContrast, prefs.tvMode, prefs.motionIntensity]);

  return (
    <div className="relative min-h-svh">
      <AmbientBackdrop />

      <header className="sticky top-0 z-40 border-b-2 border-ink bg-ink/95 backdrop-blur-sm hide-on-tv">
        <div className="mx-auto flex max-w-[1700px] items-center gap-3 px-3 py-2 sm:px-5">
          <Link href="/" className="shrink-0" aria-label="ASBR Ultimate home">
            <Wordmark />
          </Link>

          <nav className="hidden flex-1 items-stretch gap-0 lg:flex" aria-label="Primary">
            {NAV.map((item) => {
              const active =
                item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative flex items-center gap-1.5 px-3.5 py-2 font-display text-sm uppercase tracking-shout tab-cut',
                    active ? 'text-ink' : 'text-paper/60 hover:text-paper',
                  )}
                  style={active ? { background: 'var(--accent)' } : undefined}
                >
                  <span aria-hidden className="font-jp text-[0.7rem] opacity-60">
                    {item.glyph}
                  </span>
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <ConnectionBadge compact />
            <PresentationControls />
          </div>
        </div>
        <LiveStrip />
      </header>

      {setupSql ? <SetupNotice /> : null}
      <SoundGate />

      <main className="relative z-10 mx-auto w-full max-w-[1700px] px-3 pb-28 pt-4 sm:px-5 lg:pb-10">
        {/*
          Keyed on the pathname so React swaps the node on navigation and the
          CSS entrance replays.

          Deliberately NOT a <motion.div initial={{opacity: 0}}> inside an
          AnimatePresence, which is what this was. That wrapper is around EVERY
          page, and a JS entrance can only begin once React has hydrated — so
          the server-rendered `opacity: 0` painted immediately and then sat
          there, fully laid out and completely invisible, for the whole
          hydration gap. On the heavy routes (stats, roster, history) that gap
          is long enough to look like the page simply never appeared; on a
          stalled bundle it never appeared at all. See globals.css → .enter.
        */}
        <div key={pathname} className="enter">
          {children}
        </div>
      </main>

      <MobileNav pathname={pathname} />
      <Toaster />
    </div>
  );
}

function AmbientBackdrop() {
  return (
    <div aria-hidden className="decor pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <Halftone drift color="var(--accent)" opacity={0.055} size={7} />
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(120% 80% at 8% -10%, color-mix(in srgb, var(--accent-2) 26%, transparent) 0%, transparent 55%), radial-gradient(90% 70% at 105% 104%, color-mix(in srgb, var(--accent-3) 20%, transparent) 0%, transparent 58%)',
          opacity: 0.5,
        }}
      />
      <GlyphSwarm seed="shell" count={6} />
      <div
        className="absolute inset-x-0 bottom-0 h-[38vh]"
        style={{ background: 'linear-gradient(to top, #0A0908 4%, transparent)' }}
      />
    </div>
  );
}

function MobileNav({ pathname }: { pathname: string }) {
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-ink bg-ink/97 backdrop-blur safe-b lg:hidden hide-on-tv"
    >
      {/* All seven fit across the narrowest supported screen, so this never
          becomes a horizontal scroller with two items hidden off the edge.
          Each target is still ~53 × 58px, comfortably above the 44px minimum. */}
      <ul className="flex items-stretch">
        {NAV.map((item) => {
          const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
          return (
            <li key={item.href} className="min-w-0 flex-1">
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-[58px] flex-col items-center justify-center gap-0.5 px-0.5 py-1.5',
                  active ? 'text-ink' : 'text-paper/55',
                )}
                style={active ? { background: 'var(--accent)' } : undefined}
              >
                <span aria-hidden className="font-jp text-sm leading-none">
                  {item.glyph}
                </span>
                <span className="max-w-full truncate font-display text-[0.55rem] uppercase tracking-tight">
                  {item.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Browsers block audio until a gesture; this is that one gesture. */
function SoundGate() {
  const unlocked = usePrefs((s) => s.soundUnlocked);
  const muted = usePrefs((s) => s.muted);
  const [dismissed, setDismissed] = React.useState(false);
  if (unlocked || muted || dismissed) return null;
  return (
    <div className="relative z-30 mx-auto max-w-[1700px] px-3 pt-3 sm:px-5 hide-on-tv">
      <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-ink bg-ink-panel px-4 py-2.5 cut-both">
        <p className="font-ui text-sm text-paper/75">
          Sound is off until you allow it — browsers require one tap first.
        </p>
        <div className="flex gap-2">
          <Button size="sm" variant="accent" onClick={() => void unlockAudio()}>
            Enable sound
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setDismissed(true)}>
            Not now
          </Button>
        </div>
      </div>
    </div>
  );
}

function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  const dismiss = useToasts((s) => s.dismiss);
  const tone: Record<string, string> = {
    info: '#3FC8E4',
    success: '#8CE05C',
    warn: '#FFC02E',
    error: '#C8102E',
  };
  return (
    <div
      className="pointer-events-none fixed bottom-20 left-1/2 z-50 flex w-[min(92vw,30rem)] -translate-x-1/2 flex-col gap-2 lg:bottom-6"
      aria-live="assertive"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            className="pointer-events-auto border-2 border-ink bg-ink-panel px-4 py-2.5 cut-both"
            style={{ boxShadow: `inset 5px 0 0 0 ${tone[t.kind] ?? '#3FC8E4'}` }}
          >
            <div className="flex items-start justify-between gap-3">
              <p className="font-ui text-sm text-paper">{t.message}</p>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="shrink-0 font-display text-xs text-paper/50 hover:text-paper"
                aria-label="Dismiss"
              >
                ✕
              </button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
