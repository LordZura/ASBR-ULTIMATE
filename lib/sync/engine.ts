// ─────────────────────────────────────────────────────────────────────────────
// The sync engine.
//
// Start-up is gap-free ON PURPOSE, and the order matters:
//
//   1. open the Realtime channel FIRST and buffer anything it delivers,
//   2. wait until the subscription is genuinely active,
//   3. only then read the existing log (paginated — never assume one page),
//   4. merge the buffer into the fetch, de-duplicate, sort canonically,
//   5. reduce, and go LIVE.
//
// Doing it the other way round (fetch, then subscribe) drops every event that
// lands in the gap between the two, and those are exactly the events that
// happen when two people tap at the same moment.
// ─────────────────────────────────────────────────────────────────────────────

import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  EVENT_KEY_PREFIX,
  eventKey,
  isSharedEvent,
  mergeEvents,
  sortEvents,
  type EventPayloadMap,
  type EventType,
  type SharedEvent,
} from '@/domain/events/types';
import { reduce, type ReduceResult } from '@/domain/reducers';
import type { CanonicalState, ConnectionStatus } from '@/domain/types';
import { deviceId, newEventId } from '@/domain/ids';
import { supabase, type SharedStateRow } from '@/lib/supabase/client';
import { isMissingTableError, MISSING_TABLE_MESSAGE } from '@/lib/supabase/errors';
import { calibrateClock, refineFromWrite, serverNowIso } from './clock';
import { loadCachedEvents, saveCachedEvents } from './localCache';

const PAGE_SIZE = 1000;

export type EngineSnapshot = {
  status: ConnectionStatus;
  state: CanonicalState;
  events: SharedEvent[];
  rejections: ReduceResult['rejections'];
  /** Set when the table itself is absent — the one thing the user must fix. */
  setupSql: boolean;
  errorMessage: string | null;
  hydrated: boolean;
};

export type AppendResult =
  | { ok: true; event: SharedEvent }
  | { ok: false; message: string; conflict: boolean };

type Listener = (snapshot: EngineSnapshot) => void;

export class SyncEngine {
  private events: SharedEvent[] = [];
  private buffer: SharedEvent[] = [];
  private hydrated = false;
  private status: ConnectionStatus = 'CONNECTING';
  private errorMessage: string | null = null;
  private setupSql = false;
  private channel: RealtimeChannel | null = null;
  private listeners = new Set<Listener>();
  private reduced: ReduceResult = reduce([]);
  private started = false;
  private resyncing = false;
  private readonly device = deviceId();
  private detach: (() => void)[] = [];
  /** Ids this device wrote, so it knows which rejections are its own to report. */
  private ownEventIds = new Set<string>();

  get deviceId(): string {
    return this.device;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => this.listeners.delete(listener);
  }

  snapshot(): EngineSnapshot {
    return {
      status: this.status,
      state: this.reduced.state,
      events: this.events,
      rejections: this.reduced.rejections,
      setupSql: this.setupSql,
      errorMessage: this.errorMessage,
      hydrated: this.hydrated,
    };
  }

  private emit(): void {
    const snap = this.snapshot();
    for (const l of this.listeners) l(snap);
  }

  private setStatus(status: ConnectionStatus, message: string | null = null): void {
    this.status = status;
    this.errorMessage = message;
    this.emit();
  }

  private recompute(persist = true): void {
    this.events = sortEvents(this.events);
    this.reduced = reduce(this.events);
    if (persist) saveCachedEvents(this.events);
    this.emit();
  }

  // ── lifecycle ─────────────────────────────────────────────────────────────

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;

    // Warm start from cache so the board is readable immediately. This is
    // display-only until the real log lands.
    const cached = loadCachedEvents();
    if (cached.length > 0) {
      this.events = cached;
      this.reduced = reduce(this.events);
    }
    this.setStatus('CONNECTING');

    void calibrateClock();
    this.attachLifecycleHandlers();

    try {
      await this.openChannel();
      await this.hydrate();
    } catch (err) {
      this.setStatus('OFFLINE', err instanceof Error ? err.message : 'Could not reach Supabase.');
    }
  }

  stop(): void {
    for (const off of this.detach) off();
    this.detach = [];
    if (this.channel) {
      void supabase().removeChannel(this.channel);
      this.channel = null;
    }
    this.started = false;
  }

  private attachLifecycleHandlers(): void {
    if (typeof window === 'undefined') return;
    const onWake = () => void this.resync();
    const onOffline = () => this.setStatus('OFFLINE', 'This device is offline.');
    const onVisible = () => {
      if (document.visibilityState === 'visible') void this.resync();
    };
    window.addEventListener('focus', onWake);
    window.addEventListener('online', onWake);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisible);
    this.detach.push(() => window.removeEventListener('focus', onWake));
    this.detach.push(() => window.removeEventListener('online', onWake));
    this.detach.push(() => window.removeEventListener('offline', onOffline));
    this.detach.push(() => document.removeEventListener('visibilitychange', onVisible));
  }

  /** Step 1-2: open the channel and wait for it to actually be live. */
  private openChannel(): Promise<void> {
    return new Promise((resolve, reject) => {
      const client = supabase();
      if (this.channel) {
        void client.removeChannel(this.channel);
        this.channel = null;
      }
      let settled = false;
      const channel = client
        .channel('asbr-v2-events')
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'shared_state' },
          (payload) => this.onRow(payload.new as SharedStateRow),
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED' && !settled) {
            settled = true;
            resolve();
          } else if (
            (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') &&
            !settled
          ) {
            settled = true;
            reject(new Error('Realtime channel could not be opened.'));
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            // Lost mid-session: fall back to a full resync rather than trusting
            // a channel that may have missed rows.
            this.setStatus('RESYNCING');
            void this.resync();
          }
        });
      this.channel = channel;

      // Don't hang forever on a dead network — hydrate anyway and let the
      // lifecycle handlers retry.
      setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve();
        }
      }, 8000);
    });
  }

  private onRow(row: SharedStateRow | null | undefined): void {
    if (!row?.key?.startsWith(EVENT_KEY_PREFIX)) return;
    const ev = rowToEvent(row);
    if (!ev) return;
    if (!this.hydrated) {
      // Step 3: buffer until the historical fetch has been merged in.
      this.buffer.push(ev);
      return;
    }
    this.events = mergeEvents(this.events, [ev]);
    this.recompute();
  }

  /** Steps 4-8: read everything, merge the buffer, reduce, go LIVE. */
  private async hydrate(): Promise<void> {
    const fetched = await this.fetchAllEvents();
    this.events = mergeEvents(this.events, fetched, this.buffer);
    this.buffer = [];
    this.hydrated = true;
    this.recompute(false);
    saveCachedEvents(this.events);
    this.setStatus('LIVE');
  }

  /**
   * Page through the whole log. The naive `.limit(1000)` version silently
   * truncates history the moment the group plays enough games, which then shows
   * up as mysteriously missing statistics.
   */
  private async fetchAllEvents(): Promise<SharedEvent[]> {
    const client = supabase();
    const out: SharedEvent[] = [];
    for (let page = 0; ; page += 1) {
      const from = page * PAGE_SIZE;
      const { data, error } = await client
        .from('shared_state')
        .select('key,value,updated_at')
        .like('key', `${EVENT_KEY_PREFIX}%`)
        .order('updated_at', { ascending: true })
        .order('key', { ascending: true })
        .range(from, from + PAGE_SIZE - 1);

      if (error) {
        const missing = isMissingTableError(error);
        this.setupSql = missing;
        throw new Error(missing ? MISSING_TABLE_MESSAGE : (error.message ?? 'Could not read the shared log.'));
      }

      const rows = (data ?? []) as SharedStateRow[];
      for (const row of rows) {
        const ev = rowToEvent(row);
        if (ev) out.push(ev);
      }
      if (rows.length < PAGE_SIZE) break;
    }
    return out;
  }

  /** Reload and recalibrate after a reconnect, focus, or visibility change. */
  async resync(): Promise<void> {
    if (!this.started || this.resyncing) return;
    this.resyncing = true;
    const previous = this.status;
    this.setStatus('RESYNCING');
    try {
      if (!this.channel) await this.openChannel();
      void calibrateClock(2);
      const fetched = await this.fetchAllEvents();
      this.events = mergeEvents(this.events, fetched, this.buffer);
      this.buffer = [];
      this.hydrated = true;
      this.recompute();
      this.setStatus('LIVE');
    } catch (err) {
      this.setStatus(
        'OFFLINE',
        err instanceof Error ? err.message : 'Could not reach Supabase.',
      );
      void previous;
    } finally {
      this.resyncing = false;
    }
  }

  // ── writes ────────────────────────────────────────────────────────────────

  /**
   * Persist one event, then treat it as canonical. The optimistic copy is shown
   * immediately so the interface feels instant, but it carries no server
   * timestamp until the insert returns — so if the write fails it is removed
   * cleanly rather than leaving a phantom result on this screen only.
   */
  async append<T extends EventType>(
    type: T,
    payload: EventPayloadMap[T],
    options: {
      aggregateType: SharedEvent['aggregateType'];
      aggregateId: string;
      expectedRevision?: number;
      animation?: SharedEvent['animation'];
    },
  ): Promise<AppendResult> {
    if (this.status === 'OFFLINE') {
      return {
        ok: false,
        conflict: false,
        message: 'This device is offline — shared changes are paused until it reconnects.',
      };
    }

    const id = newEventId();
    const event: SharedEvent<T> = {
      schemaVersion: 2,
      id,
      roomId: 'main',
      aggregateType: options.aggregateType,
      aggregateId: options.aggregateId,
      type,
      actorDeviceId: this.device,
      clientCreatedAt: serverNowIso(),
      payload,
      key: eventKey(id),
      ...(typeof options.expectedRevision === 'number'
        ? { expectedRevision: options.expectedRevision }
        : {}),
      ...(options.animation ? { animation: options.animation } : {}),
    };

    this.ownEventIds.add(id);
    this.events = mergeEvents(this.events, [event as SharedEvent]);
    this.setStatus('SAVING');
    this.recompute(false);

    const sentAt = Date.now();
    try {
      const { data, error } = await supabase()
        .from('shared_state')
        .insert({ key: eventKey(id), value: event })
        .select('key,value,updated_at')
        .single();

      if (error) {
        this.events = this.events.filter((e) => e.id !== id);
        this.recompute();
        const missing = isMissingTableError(error);
        this.setupSql = missing;
        this.setStatus(missing ? 'ERROR' : 'OFFLINE', error.message ?? 'Could not save.');
        return {
          ok: false,
          conflict: false,
          message: missing
            ? 'The shared table is missing — run supabase/schema.sql once.'
            : 'That change could not be saved. Check the connection and try again.',
        };
      }

      const row = data as SharedStateRow;
      refineFromWrite(sentAt, row.updated_at);
      const stamped = rowToEvent(row);
      if (stamped) {
        this.events = mergeEvents(
          this.events.filter((e) => e.id !== id),
          [stamped],
        );
      }
      this.recompute();
      this.setStatus('LIVE');

      // The reducer is the referee: an event can be persisted and still lose the
      // race, in which case the board simply doesn't reflect it.
      const rejection = this.reduced.rejections.find((r) => r.eventId === id);
      if (rejection) {
        return { ok: false, conflict: true, message: rejection.message };
      }
      return { ok: true, event: (stamped ?? event) as SharedEvent };
    } catch (err) {
      this.events = this.events.filter((e) => e.id !== id);
      this.recompute();
      this.setStatus('OFFLINE', err instanceof Error ? err.message : 'Could not save.');
      return {
        ok: false,
        conflict: false,
        message: 'That change could not be saved. Check the connection and try again.',
      };
    }
  }

  /** Current revision of an aggregate, for optimistic concurrency on writes. */
  revisionOf(aggregateType: SharedEvent['aggregateType'], aggregateId: string): number {
    return this.reduced.state.revisions[`${aggregateType}:${aggregateId}`] ?? 0;
  }

  ownRejections(): ReduceResult['rejections'] {
    return this.reduced.rejections.filter((r) => this.ownEventIds.has(r.eventId));
  }
}

export function rowToEvent(row: SharedStateRow | null | undefined): SharedEvent | null {
  if (!row) return null;
  const value = row.value;
  if (!isSharedEvent(value)) return null;
  return { ...value, serverAt: row.updated_at, key: row.key };
}

let engine: SyncEngine | null = null;

export function syncEngine(): SyncEngine {
  if (!engine) engine = new SyncEngine();
  return engine;
}
