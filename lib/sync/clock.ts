// ─────────────────────────────────────────────────────────────────────────────
// Shared clock.
//
// A synchronized reveal is only synchronized if every device agrees on what
// "now" means. Phones drift, so instead of trusting the local clock we estimate
// the offset to Supabase's and schedule reveals against that.
//
// The estimator keeps the sample with the LOWEST round-trip time rather than an
// average: on a flaky connection one fast exchange tells you far more about the
// true offset than the mean of a dozen slow ones.
// ─────────────────────────────────────────────────────────────────────────────

import { SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase/credentials';

/** How far ahead a shared reveal is scheduled, so every device can preload. */
export const REVEAL_LEAD_MS = 1500;

type Sample = { offsetMs: number; rttMs: number };

let best: Sample | null = null;

export function clockOffsetMs(): number {
  return best?.offsetMs ?? 0;
}

export function clockConfidenceMs(): number {
  return best?.rttMs ?? Infinity;
}

/** Server "now" as this device best understands it. */
export function serverNow(): number {
  return Date.now() + clockOffsetMs();
}

export function serverNowIso(): string {
  return new Date(serverNow()).toISOString();
}

/** An ISO instant `leadMs` in the future on the shared clock. */
export function scheduleAt(leadMs: number = REVEAL_LEAD_MS): string {
  return new Date(serverNow() + leadMs).toISOString();
}

/** Milliseconds until a shared instant, from this device's point of view. */
export function msUntil(iso: string): number {
  return new Date(iso).getTime() - serverNow();
}

/**
 * How far into a cue we are, 0..1. A device that joins late gets a value near 1
 * (or beyond) and can jump straight to the finished state instead of replaying
 * an animation everyone else already watched.
 */
export function cueProgress(startsAt: string, durationMs: number): number {
  if (durationMs <= 0) return 1;
  const elapsed = serverNow() - new Date(startsAt).getTime();
  return Math.max(0, Math.min(1, elapsed / durationMs));
}

export function cueHasEnded(startsAt: string, durationMs: number): boolean {
  return serverNow() - new Date(startsAt).getTime() >= durationMs;
}

function applySample(sample: Sample): void {
  if (!best || sample.rttMs < best.rttMs) best = sample;
}

/**
 * One offset probe. PostgREST answers every request with a `Date` header, so a
 * tiny HEAD request is enough — no extra table, no writes, no cost.
 */
async function probeOnce(signal?: AbortSignal): Promise<Sample | null> {
  const url = `${SUPABASE_URL}/rest/v1/shared_state?select=key&limit=1`;
  const t0 = Date.now();
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      cache: 'no-store',
      ...(signal ? { signal } : {}),
    });
    const t1 = Date.now();
    const dateHeader = res.headers.get('date');
    if (!dateHeader) return null;
    const serverMs = new Date(dateHeader).getTime();
    if (!Number.isFinite(serverMs)) return null;
    const rttMs = t1 - t0;
    // The header has 1s resolution, so aim at the middle of the second.
    const midpoint = t0 + rttMs / 2;
    return { offsetMs: serverMs + 500 - midpoint, rttMs };
  } catch {
    return null;
  }
}

/** Take a few samples and keep the sharpest. Cheap; safe to re-run on reconnect. */
export async function calibrateClock(samples = 3): Promise<number> {
  for (let i = 0; i < samples; i += 1) {
    const sample = await probeOnce();
    if (sample) applySample(sample);
  }
  return clockOffsetMs();
}

/**
 * Refine the offset for free using a write we were making anyway: the row's
 * `updated_at` is authoritative server time, and we know when we sent it.
 */
export function refineFromWrite(sentAtMs: number, serverIso: string): void {
  const receivedAtMs = Date.now();
  const serverMs = new Date(serverIso).getTime();
  if (!Number.isFinite(serverMs)) return;
  const rttMs = receivedAtMs - sentAtMs;
  if (rttMs < 0 || rttMs > 10_000) return;
  applySample({ offsetMs: serverMs - (sentAtMs + rttMs / 2), rttMs });
}

/** Test seam — lets the unit tests pin a known offset. */
export function __setClockOffsetForTests(offsetMs: number | null): void {
  best = offsetMs === null ? null : { offsetMs, rttMs: 0 };
}
