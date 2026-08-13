// A read-only warm start.
//
// Cached events let the board paint instantly on a cold load instead of showing
// a spinner while the log downloads. It is deliberately NOT a writable fallback:
// if Supabase is unreachable we show the cached state and mark ourselves
// OFFLINE rather than inventing local results that would disagree with everyone
// else's screen the moment the connection came back.

import { isSharedEvent, sortEvents, type SharedEvent } from '@/domain/events/types';

const CACHE_KEY = 'asbr:v2:eventCache';
const MAX_CACHED = 4000;

export function loadCachedEvents(): SharedEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortEvents(parsed.filter(isSharedEvent));
  } catch {
    return [];
  }
}

export function saveCachedEvents(events: SharedEvent[]): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = events.slice(-MAX_CACHED);
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // Quota or private-mode failures are not worth surfacing — the cache is
    // only ever an optimisation.
  }
}

export function clearCachedEvents(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CACHE_KEY);
  } catch {
    /* ignore */
  }
}
