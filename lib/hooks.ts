'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { resolveRoster } from '@/domain/randomizer';
import { computeElo } from '@/domain/elo';
import type { AnimationCue, CanonicalState, Fighter, Player, Session } from '@/domain/types';
import { cueHasEnded, cueProgress, msUntil } from '@/lib/sync/clock';
import { motionScale, usePrefs, useSyncStore } from '@/lib/store';

/** Boot the sync engine exactly once, from the shell. */
export function useSyncBoot(): void {
  const start = useSyncStore((s) => s.start);
  useEffect(() => {
    start();
  }, [start]);
}

export function useCanonical(): CanonicalState {
  return useSyncStore((s) => s.state);
}

export function useConnection() {
  const status = useSyncStore((s) => s.status);
  const hydrated = useSyncStore((s) => s.hydrated);
  const setupSql = useSyncStore((s) => s.setupSql);
  const errorMessage = useSyncStore((s) => s.errorMessage);
  return { status, hydrated, setupSql, errorMessage };
}

export function useRoster(): Fighter[] {
  const settings = useSyncStore((s) => s.state.settings);
  return useMemo(() => resolveRoster(settings), [settings]);
}

export function useFighterMap(): Record<string, Fighter> {
  const roster = useRoster();
  return useMemo(() => Object.fromEntries(roster.map((f) => [f.id, f])), [roster]);
}

export function usePlayers(includeArchived = false): Player[] {
  const players = useSyncStore((s) => s.state.players);
  return useMemo(
    () =>
      Object.values(players)
        .filter((p) => includeArchived || !p.archived)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [players, includeArchived],
  );
}

export function useActiveSession(): Session | null {
  const state = useSyncStore((s) => s.state);
  return state.activeSessionId ? (state.sessions[state.activeSessionId] ?? null) : null;
}

export function useSession(sessionId: string | null | undefined): Session | null {
  const sessions = useSyncStore((s) => s.state.sessions);
  return sessionId ? (sessions[sessionId] ?? null) : null;
}

export function useEloLedger() {
  const matches = useSyncStore((s) => s.state.matches);
  return useMemo(() => computeElo(Object.values(matches)), [matches]);
}

// ── motion ──────────────────────────────────────────────────────────────────

export function useMotion() {
  const prefs = usePrefs();
  const scale = motionScale(prefs);
  return {
    scale,
    enabled: scale > 0,
    showtime: prefs.presentation === 'showtime' && scale > 0,
    shake: prefs.screenShake && scale > 0,
    /** Duration helper: collapses to near-zero in Quick / Reduced Motion. */
    ms: (full: number, quick = 140) =>
      scale === 0 ? 0 : prefs.presentation === 'quick' ? quick : full,
  };
}

export type CuePhase = 'idle' | 'pending' | 'playing' | 'done';

export type CueState = {
  phase: CuePhase;
  progress: number;
  /** Seconds until the shared start moment. Negative once it has begun. */
  countdownMs: number;
  seed: string;
  skip: () => void;
};

/**
 * Drive a shared animation from the cue stored on the session.
 *
 * The important behaviours, all required by the spec:
 *  • the timeline comes from the SHARED clock, not this device's clock;
 *  • a device that joins late computes it has missed the window and jumps
 *    straight to the finished state instead of replaying the reveal;
 *  • skipping is purely local — it never writes anything, so one person
 *    skipping does not fast-forward everyone else's screen.
 */
export function useCue(cue: AnimationCue | undefined, active: boolean): CueState {
  const { showtime } = useMotion();
  const [, force] = useState(0);
  const skipped = useRef<string | null>(null);
  const raf = useRef<number | null>(null);

  useEffect(() => {
    if (!cue || !active) return;
    if (!showtime) return;
    if (skipped.current === cue.id) return;

    const tick = () => {
      force((n) => n + 1);
      if (!cueHasEnded(cue.startsAt, cue.durationMs)) {
        raf.current = requestAnimationFrame(tick);
      }
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
      raf.current = null;
    };
  }, [cue, active, showtime]);

  if (!cue || !active) {
    return { phase: 'idle', progress: 1, countdownMs: 0, seed: cue?.seed ?? '', skip: () => {} };
  }

  const skip = () => {
    skipped.current = cue.id;
    force((n) => n + 1);
  };

  // Quick preset, Reduced Motion, or an explicit skip: show the outcome now.
  if (!showtime || skipped.current === cue.id) {
    return { phase: 'done', progress: 1, countdownMs: 0, seed: cue.seed, skip };
  }

  const countdownMs = msUntil(cue.startsAt);
  if (countdownMs > 0) {
    return { phase: 'pending', progress: 0, countdownMs, seed: cue.seed, skip };
  }
  if (cueHasEnded(cue.startsAt, cue.durationMs)) {
    return { phase: 'done', progress: 1, countdownMs, seed: cue.seed, skip };
  }
  return {
    phase: 'playing',
    progress: cueProgress(cue.startsAt, cue.durationMs),
    countdownMs,
    seed: cue.seed,
    skip,
  };
}

/** Re-render on an interval — used for "live" relative timestamps only. */
export function useTicker(intervalMs = 30_000): void {
  const [, force] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => force((n) => n + 1), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setMatches(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return matches;
}
