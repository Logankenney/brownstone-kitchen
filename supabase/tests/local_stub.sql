-- Minimal stand-ins for Supabase's auth and storage schemas, so the migration and its test run on plain Postgres.
create schema if not exists auth;
create schema if not exists storage;
create table if not exists auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table if not exists storage.buckets (id text primary key, name text, public boolean);
create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
-- auth.jwt(): the claims a request carries. aal defaults to aal2 here so older checks run as a fully signed-in kitchen;
-- security_test.sql sets request.jwt.claim.aal = 'aal1' to check what a password-only session can do.
create or replace function auth.jwt() returns jsonb language sql stable as
  $$ select jsonb_build_object('sub', nullif(current_setting('request.jwt.claim.sub', true), ''),
                               'aal', coalesce(nullif(current_setting('request.jwt.claim.aal', true), ''), 'aal2')) $$;
grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid(), auth.jwt() to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
