// Recognising "the table isn't there" is worth its own module because Supabase
// reports it two different ways depending on which layer answers first:
//
//   • 42P01   — Postgres itself: relation does not exist.
//   • PGRST205 — PostgREST's schema cache hasn't got it (what you actually get
//                on a project where the table was never created).
//
// This is the ONE failure an anon browser key cannot fix on its own, so getting
// the detection right is the difference between a clear one-step instruction
// and a baffling generic error.

export type SupabaseErrorLike = { code?: string | null; message?: string | null } | null | undefined;

export function isMissingTableError(error: SupabaseErrorLike): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  if (code === '42P01' || code === 'PGRST205') return true;
  const message = error.message ?? '';
  return (
    /relation .*shared_state.* does not exist/i.test(message) ||
    /could not find the table .*shared_state/i.test(message)
  );
}

export const MISSING_TABLE_MESSAGE =
  'The shared_state table has not been created in this Supabase project yet.';
