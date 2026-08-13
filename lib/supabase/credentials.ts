// The shared friend-group project, baked in on purpose.
//
// This app has no accounts, no roles and no protected data — anyone with the
// link is meant to be able to read and write the board. The anon key is
// designed to be public and ships in the browser bundle either way, so
// requiring a .env.local would add a setup step that protects nothing.
//
// Environment variables still win when present, so pointing a fork at a
// different project is a one-line change. A service-role key is never used.

const FALLBACK_SUPABASE_URL = 'https://tfkxnoburevcefehhvka.supabase.co';
const FALLBACK_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRma3hub2J1cmV2Y2VmZWhodmthIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY1NDUxMzMsImV4cCI6MjEwMjEyMTEzM30.4ns3nYuTWaYxslSh2fMS1BOteMtjjtx75-WunDaGSnM';

export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? FALLBACK_SUPABASE_URL;

export const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? FALLBACK_SUPABASE_ANON_KEY;

export const SHARED_TABLE = 'shared_state';
