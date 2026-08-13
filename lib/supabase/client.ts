import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './credentials';
import { isMissingTableError, MISSING_TABLE_MESSAGE } from './errors';

export type SharedStateRow = {
  key: string;
  value: unknown;
  updated_at: string;
};

let client: SupabaseClient | null = null;

/**
 * One client per browser tab. Auth is disabled outright: there are no sessions
 * to persist and no tokens to refresh, and leaving it on makes Realtime
 * reconnects noisier than they need to be.
 */
export function supabase(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      realtime: { params: { eventsPerSecond: 20 } },
      global: { headers: { 'x-application-name': 'asbr-ultimate' } },
    });
  }
  return client;
}

export type TableProbe =
  | { ok: true }
  | { ok: false; missing: boolean; message: string };

/**
 * Check the shared table is reachable before we start. PostgREST reports an
 * absent table as 42P01, which is the one failure the user has to fix by hand —
 * an anon browser key cannot create tables, policies or publications.
 */
export async function probeSharedTable(): Promise<TableProbe> {
  try {
    const { error } = await supabase().from('shared_state').select('key').limit(1);
    if (!error) return { ok: true };
    const missing = isMissingTableError(error);
    return {
      ok: false,
      missing,
      message: missing ? MISSING_TABLE_MESSAGE : (error.message ?? 'Could not reach Supabase.'),
    };
  } catch (err) {
    return {
      ok: false,
      missing: false,
      message: err instanceof Error ? err.message : 'Could not reach Supabase.',
    };
  }
}
