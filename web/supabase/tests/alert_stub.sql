-- Stand-ins for Supabase Vault and pg_net, so the alert trigger runs on plain Postgres: requests land in net.sent.
create schema if not exists vault;
create table if not exists vault.decrypted_secrets (name text primary key, decrypted_secret text);
create schema if not exists net;
create table if not exists net.sent (id bigserial primary key, url text, body jsonb, headers jsonb);
create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}',
  timeout_milliseconds integer default 5000) returns bigint language sql as
  $$ insert into net.sent (url, body, headers) values (url, body, headers) returning id $$;
grant usage on schema net to anon, authenticated;
