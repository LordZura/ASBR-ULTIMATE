'use client';

import * as React from 'react';
import { Button } from '@/components/ui/primitives';
import { SUPABASE_URL } from '@/lib/supabase/credentials';
import { syncEngine } from '@/lib/sync/engine';
import { toast } from '@/lib/store';

const SQL_PATH = 'supabase/schema.sql';

/**
 * The one manual step that exists in this whole app.
 *
 * An anon browser key genuinely cannot create tables, policies or Realtime
 * publications — that is a Postgres permission boundary, not a design choice —
 * so if `shared_state` is missing we say so once, concisely, with the exact
 * thing to paste. Everything else is zero-setup.
 */
export function SetupNotice() {
  const projectRef = React.useMemo(() => {
    try {
      return new URL(SUPABASE_URL).hostname.split('.')[0] ?? '';
    } catch {
      return '';
    }
  }, []);

  const sqlEditorUrl = projectRef
    ? `https://supabase.com/dashboard/project/${projectRef}/sql/new`
    : 'https://supabase.com/dashboard';

  return (
    <div className="relative z-30 mx-auto max-w-[1700px] px-3 pt-3 sm:px-5">
      <div className="border-2 border-blood bg-ink-panel px-4 py-3 cut-both">
        <h2 className="text-base text-blood">One-time database setup needed</h2>
        <p className="mt-1 font-ui text-sm text-paper/80">
          This Supabase project doesn’t have the <code className="text-paper">shared_state</code>{' '}
          table yet. Open the SQL editor, paste the contents of{' '}
          <code className="text-paper">{SQL_PATH}</code>, and run it once. The browser key this app
          uses is not permitted to create tables, so this step can’t be automated.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href={sqlEditorUrl} target="_blank" rel="noreferrer" className="btn btn-accent">
            Open Supabase SQL editor
          </a>
          <Button
            variant="ghost"
            onClick={() => {
              void syncEngine()
                .resync()
                .then(() => toast('info', 'Rechecked the connection.'));
            }}
          >
            I’ve run it — recheck
          </Button>
        </div>
      </div>
    </div>
  );
}
