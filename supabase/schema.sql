-- ═══════════════════════════════════════════════════════════════════════════
--  ASBR ULTIMATE — shared database setup (idempotent)
--
--  Run this ONCE in the Supabase SQL editor. It is safe to re-run any number of
--  times: it creates what's missing, reconciles what's drifted, and never
--  destroys anything.
--
--  IMPORTANT: rows written by the previous tracker ('players', 'matches',
--  'collections') are left completely untouched. ASBR ULTIMATE writes only to
--  keys prefixed 'asbr:v2:event:main:' and ignores everything else, so the old
--  data stays readable and recoverable.
--
--  SECURITY, STATED PLAINLY: this app has no accounts by design. The policies
--  below let anyone with the anon key read and write the shared board. That is
--  the intended behaviour for a private friend-group link — do not deploy this
--  schema for anything that needs access control.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1) The table. `create if not exists` on a fresh project; the follow-up
--    `add column if not exists` calls reconcile an older or odd variant without
--    touching existing rows.
create table if not exists public.shared_state (
  key        text primary key,
  value      jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.shared_state
  add column if not exists value jsonb not null default '{}'::jsonb;
alter table public.shared_state
  add column if not exists updated_at timestamptz not null default now();

-- 2) Row-level security: enabled, with deliberately open communal policies.
--    Dropped first so re-runs never fail with "already exists".
alter table public.shared_state enable row level security;

drop policy if exists "shared read"   on public.shared_state;
drop policy if exists "shared insert" on public.shared_state;
drop policy if exists "shared update" on public.shared_state;
drop policy if exists "shared delete" on public.shared_state;

create policy "shared read"   on public.shared_state for select using (true);
create policy "shared insert" on public.shared_state for insert with check (true);
create policy "shared update" on public.shared_state for update using (true) with check (true);
create policy "shared delete" on public.shared_state for delete using (true);

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.shared_state to anon, authenticated;

-- 3) Realtime. Guarded so a re-run doesn't fail with "table is already a
--    member", and so it simply skips on a plain Postgres without the
--    supabase_realtime publication.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'shared_state'
    ) then
      execute 'alter publication supabase_realtime add table public.shared_state';
    end if;
  end if;
end
$$;

-- 4) Keep updated_at authoritative. Events are append-only, so the INSERT
--    default already stamps them; the trigger covers any legacy UPDATE path.
create or replace function public.shared_state_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end
$$;

drop trigger if exists shared_state_touch on public.shared_state;
create trigger shared_state_touch
  before update on public.shared_state
  for each row execute function public.shared_state_touch();

-- 5) Indexes matching how the app actually reads:
--    the event log is paged by (updated_at, key), and located by key prefix.
create index if not exists shared_state_updated_at_key_idx
  on public.shared_state (updated_at asc, key asc);

create index if not exists shared_state_key_prefix_idx
  on public.shared_state (key text_pattern_ops);

-- 6) One marker row so a brand-new project is obviously initialised. Uses
--    `on conflict do nothing`, so existing data is never overwritten.
insert into public.shared_state (key, value)
values ('asbr:v2:meta', jsonb_build_object('schemaVersion', 2, 'app', 'asbr-ultimate'))
on conflict (key) do nothing;
