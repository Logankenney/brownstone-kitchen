-- Brownstone Kitchen analytics: two fixes found while putting analytics on the live project (2026-12-19).
-- 1. On Supabase, pgcrypto lives in the extensions schema, so bk_track's digest() failed with search_path = public and
--    no visit was counted. It now looks in extensions too.
-- 2. The feed function can read its two secrets (the scheduler's secret and the feed file's token) from Supabase Vault,
--    where the schedule already keeps bk_cron_secret, so nobody has to copy random strings into the dashboard.
--    Vault names: bk_cron_secret, bk_feed_token. Only the service role (the edge function) may call this.
-- Safe to run again.
alter function public.bk_track(text, text, text, jsonb, text) set search_path = public, extensions;

create or replace function public.bk_feed_secrets() returns table (cron_secret text, feed_token text)
language plpgsql stable security definer set search_path = public as $$
begin
  return query
  select (select decrypted_secret from vault.decrypted_secrets where name = 'bk_cron_secret'),
         (select decrypted_secret from vault.decrypted_secrets where name = 'bk_feed_token');
end $$;
revoke all on function public.bk_feed_secrets() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.bk_feed_secrets() to service_role;
  end if;
end $$;
