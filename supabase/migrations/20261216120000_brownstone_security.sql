-- Brownstone Kitchen: security hardening (Logan 2026-12-16: "extremely strong security", "beyond outlandish security
-- protocols"). Runs after the core, lots and pickup-day migrations. Safe to run again.
--
-- 1. Kitchen powers need two-step sign-in. bk_is_staff() is true only when the account is staff or owner AND the
--    session was verified with an authenticator code (JWT claim aal = aal2). A stolen kitchen password alone can read
--    and change nothing. The switch lives in bk_security_settings, which no API role can read or write: turning it off
--    is a SQL statement the database owner runs in the Supabase dashboard.
-- 2. Roles: only the owner (with two-step sign-in) changes a role, nobody changes their own, and the owner role is
--    given or taken only in SQL by the database owner. Staff cannot edit the owner's profile.
-- 3. A profile's email is the sign-in email. Customers cannot point their order emails at another address; a change
--    of sign-in email (confirmed by Supabase Auth) is copied in by a trigger.
-- 4. Orders: a bag cannot list the same item twice to get round the per-person limit, an order holds at most 20 lines,
--    and one account can place at most 5 orders in 10 minutes.
-- 5. Product media: 50 MB a file, pictures and video only (no SVG, HTML or scripts in the public bucket).
-- 6. Least privilege: API roles lose TRUNCATE, TRIGGER and REFERENCES everywhere, and anon loses every grant on tables
--    that only signed-in people or staff use.
-- 7. bk_security_log: role changes and switch changes, insert only, readable by the owner alone.

-- ── 1. Two-step sign-in for kitchen powers ─────────────────────────────────────────────────────────────────
create table if not exists public.bk_security_settings (
  key        text primary key check (key ~ '^[a-z0-9_]{2,40}$'),
  enabled    boolean not null,
  updated_at timestamptz not null default now()
);
alter table public.bk_security_settings enable row level security;          -- and no policies: API roles see nothing
revoke all on public.bk_security_settings from public, anon, authenticated;
insert into public.bk_security_settings (key, enabled) values ('staff_mfa', true) on conflict (key) do nothing;

-- true when the current session was verified with a second factor, or the owner switched the requirement off in SQL
create or replace function public.bk_mfa_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select not enabled from public.bk_security_settings where key = 'staff_mfa'), false)
      or coalesce(auth.jwt()->>'aal', '') = 'aal2';
$$;

create or replace function public.bk_is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bk_profiles p where p.id = auth.uid() and p.role in ('staff','owner'))
     and public.bk_mfa_ok();
$$;

create or replace function public.bk_is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bk_profiles p where p.id = auth.uid() and p.role = 'owner')
     and public.bk_mfa_ok();
$$;

-- for the website: does this signed-in account need to finish two-step sign-in before the Kitchen pages work?
create or replace function public.bk_staff_needs_mfa() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bk_profiles p where p.id = auth.uid() and p.role in ('staff','owner'))
     and not public.bk_mfa_ok();
$$;

revoke all on function public.bk_mfa_ok(), public.bk_is_owner(), public.bk_staff_needs_mfa() from public;
grant execute on function public.bk_mfa_ok(), public.bk_is_staff(), public.bk_is_owner() to anon, authenticated;
grant execute on function public.bk_staff_needs_mfa() to authenticated;

-- ── 7. Security log (created before the triggers that write to it) ─────────────────────────────────────────
create table if not exists public.bk_security_log (
  id        bigserial primary key,
  at        timestamptz not null default now(),
  actor     uuid,                       -- auth.uid() of the person, null for the database owner
  db_role   text not null default current_user,
  action    text not null,
  target    uuid,
  detail    jsonb not null default '{}'::jsonb
);
alter table public.bk_security_log enable row level security;
revoke all on public.bk_security_log from public, anon, authenticated;
grant select on public.bk_security_log to authenticated;
drop policy if exists bk_security_log_owner on public.bk_security_log;
create policy bk_security_log_owner on public.bk_security_log for select to authenticated using (public.bk_is_owner());

create or replace function public.bk_security_log_setting() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.bk_security_log (actor, action, detail)
  values (auth.uid(), 'setting.' || new.key, jsonb_build_object('enabled', new.enabled));
  return new;
end $$;
revoke all on function public.bk_security_log_setting() from public, anon, authenticated;
drop trigger if exists bk_security_settings_log on public.bk_security_settings;
create trigger bk_security_settings_log after insert or update on public.bk_security_settings
  for each row execute function public.bk_security_log_setting();

-- ── 2 and 3. Who may change a profile, and how ───────────────────────────────────────────────────────────
-- current_user is the caller's database role: anon and authenticated are the website and the desktop app.
-- service_role (edge functions) and the database owner (setup, the dashboard) are not limited here.
create or replace function public.bk_guard_profile() returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('anon', 'authenticated') then
    if new.id is distinct from old.id then
      raise exception 'a profile id never changes' using errcode = '42501';
    end if;
    if new.role is distinct from old.role then
      if not public.bk_is_owner() then
        raise exception 'role is set by the kitchen' using errcode = '42501';
      end if;
      if new.id = auth.uid() then
        raise exception 'nobody changes their own role' using errcode = '42501';
      end if;
      if 'owner' in (old.role, new.role) then
        raise exception 'the owner role is set in the database only' using errcode = '42501';
      end if;
    end if;
    if new.email is distinct from old.email then
      raise exception 'change your email from your account; it must be confirmed first' using errcode = '42501';
    end if;
    if old.role = 'owner' and old.id <> auth.uid() then
      raise exception 'only the owner edits the owner''s profile' using errcode = '42501';
    end if;
  end if;
  if (new.email_opt_in or new.sms_opt_in) and not (old.email_opt_in or old.sms_opt_in) then new.consent_at := now(); end if;
  return new;
end $$;

create or replace function public.bk_log_role_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role then
    insert into public.bk_security_log (actor, action, target, detail)
    values (auth.uid(), 'profile.role', new.id, jsonb_build_object('from', old.role, 'to', new.role));
  end if;
  return new;
end $$;
revoke all on function public.bk_log_role_change() from public, anon, authenticated;
drop trigger if exists bk_profiles_role_log on public.bk_profiles;
create trigger bk_profiles_role_log after update of role on public.bk_profiles
  for each row execute function public.bk_log_role_change();

-- a confirmed change of sign-in email is copied to the profile (Supabase Auth changes auth.users only once confirmed)
create or replace function public.bk_sync_email() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email is distinct from old.email then
    update public.bk_profiles set email = new.email where id = new.id;
  end if;
  return new;
end $$;
revoke all on function public.bk_sync_email() from public, anon, authenticated;
drop trigger if exists bk_sync_email on auth.users;
create trigger bk_sync_email after update of email on auth.users for each row execute function public.bk_sync_email();

-- ── 4. Order abuse ───────────────────────────────────────────────────────────────────────────────────────
-- bk_place_order adds lines one at a time; each line is checked against everything this person already holds,
-- this order's earlier lines included, so repeating an item in the bag no longer slips past the per-person limit.
create or replace function public.bk_check_order_line() returns trigger
language plpgsql security definer set search_path = public as $$
declare who uuid; lim int; held int; lines int;
begin
  if public.bk_is_staff() then return new; end if;               -- phone orders and fixes by the kitchen
  select o.profile_id into who from public.bk_orders o where o.id = new.order_id;
  select count(*) into lines from public.bk_order_items where order_id = new.order_id;
  if lines >= 20 then raise exception 'one order holds up to 20 lines' using errcode = 'P0001'; end if;
  select per_customer_limit into lim from public.bk_release_items where id = new.release_item_id;
  select coalesce(sum(oi.qty), 0) into held from public.bk_order_items oi join public.bk_orders o on o.id = oi.order_id
   where o.profile_id = who and o.status <> 'cancelled' and oi.release_item_id = new.release_item_id;
  if lim is not null and held + new.qty > lim then
    raise exception '% is limited to % per person this week', new.name, lim using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.bk_check_order_line() from public, anon, authenticated;
drop trigger if exists bk_order_items_limit on public.bk_order_items;
create trigger bk_order_items_limit before insert on public.bk_order_items
  for each row execute function public.bk_check_order_line();

create or replace function public.bk_check_order_rate() returns trigger
language plpgsql security definer set search_path = public as $$
declare recent int;
begin
  if new.profile_id is null or public.bk_is_staff() then return new; end if;
  select count(*) into recent from public.bk_orders
   where profile_id = new.profile_id and created_at > now() - interval '10 minutes';
  if recent >= 5 then
    raise exception 'too many orders in a few minutes; wait a little and try again' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.bk_check_order_rate() from public, anon, authenticated;
drop trigger if exists bk_orders_rate on public.bk_orders;
create trigger bk_orders_rate before insert on public.bk_orders for each row execute function public.bk_check_order_rate();
create index if not exists bk_orders_profile_created on public.bk_orders (profile_id, created_at desc);

-- ── 5. Product media bucket ──────────────────────────────────────────────────────────────────────────────
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets'
             and column_name = 'allowed_mime_types') then
    update storage.buckets set file_size_limit = 52428800,
      allowed_mime_types = array['image/jpeg','image/png','image/webp','image/avif','video/mp4','video/webm']
    where id = 'bk-media';
  end if;
end $$;

-- ── 6. Least privilege ───────────────────────────────────────────────────────────────────────────────────
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'bk\_%' loop
    execute format('revoke truncate, trigger, references on public.%I from public, anon, authenticated', t);
  end loop;
  -- signed-in or staff only: anon (no sign-in) has no business with these at all
  foreach t in array array['bk_profiles','bk_orders','bk_order_items','bk_transactions','bk_events',
                           'bk_lots','bk_batches','bk_batch_lots','bk_incidents','bk_security_log'] loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke all on public.%I from anon', t);
    end if;
  end loop;
end $$;
revoke all on public.bk_product_costs from anon;
