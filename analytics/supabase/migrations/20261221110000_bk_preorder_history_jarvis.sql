-- Brownstone Kitchen: pre-order history on the Waiting list page, and filing it to Jarvis (Logan 2026-12-21: "i
-- immediately want to fix the no order history, it should be publishing to a jarvis database and make an admin page
-- button within the existing admin waitlist page"). Runs after 20261221090000 (bk_preorder_events). Safe to run again.
--
-- Jarvis runs on Logan's own computer and is never reachable from the internet, so the site can't send to it. The
-- Brownstone Kitchen desktop app already signs in to the store as the kitchen and talks to Jarvis on the same computer
-- (CRM and Document Control, apps/desktop/brownstone/sync.py). So:
--   - the Waiting list page's "Send to Jarvis" button puts a request in bk_jarvis_requests;
--   - the desktop app, on its next sync (every 3 minutes by default) and once a day by itself, reads the new events
--     through bk_preorder_export, files them to Jarvis Document Control (projects/Brownstone Kitchen/Pre-orders) with
--     the day's totals, and marks the request filed with Jarvis's record number, which the page then shows.
-- What goes to Jarvis carries no name, email or phone: each member is a short code (P143 §4, §6). The page itself is
-- kitchen-only and shows names, like the rest of the Waiting list.

create table if not exists public.bk_jarvis_requests (
  id           bigserial primary key,
  kind         text not null default 'preorder_history' check (kind in ('preorder_history')),
  requested_by uuid,
  requested_at timestamptz not null default now(),
  status       text not null default 'pending' check (status in ('pending','filed','failed')),
  done_at      timestamptz,
  record_ref   text check (record_ref is null or char_length(record_ref) <= 80),
  note         text check (note is null or char_length(note) <= 300)
);
alter table public.bk_jarvis_requests enable row level security;
revoke all on public.bk_jarvis_requests from anon, authenticated;

create or replace function public.bk_staff_only() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.bk_is_staff() then
    raise exception 'this is for the kitchen team' using errcode = '42501';
  end if;
end $$;
revoke all on function public.bk_staff_only() from public, anon;
grant execute on function public.bk_staff_only() to authenticated, service_role;

-- the page: the newest changes first, with the member's name and current place (kitchen only)
create or replace function public.bk_preorder_history(p_limit integer default 300)
returns table (id bigint, at timestamptz, place integer, full_name text, on_list boolean, product text,
               old_qty integer, new_qty integer, kind text, via text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.bk_staff_only();
  return query
  with places as (
    select p.id as pid, row_number() over (order by p.waitlist_at, p.created_at, p.id)::integer as pl
    from public.bk_profiles p where p.email_opt_in and p.waitlist_at is not null
  )
  select e.id, e.at, pl.pl, coalesce(nullif(pf.full_name, ''), case when e.profile_id is null then '(account deleted)' else '(no name given)' end),
         coalesce(pf.email_opt_in, false), coalesce(pr.name, '(removed item)'), e.old_qty, e.new_qty, e.kind, e.via
  from public.bk_preorder_events e
  left join public.bk_profiles pf on pf.id = e.profile_id
  left join public.bk_products pr on pr.id = e.product_id
  left join places pl on pl.pid = e.profile_id
  order by e.id desc
  limit least(greatest(coalesce(p_limit, 300), 1), 5000);
end $$;
revoke all on function public.bk_preorder_history(integer) from public, anon;
grant execute on function public.bk_preorder_history(integer) to authenticated, service_role;

-- the Jarvis copy: every event after p_after, each member as a short code instead of a name
create or replace function public.bk_preorder_export(p_after bigint default 0, p_limit integer default 5000)
returns table (id bigint, at timestamptz, day date, member text, product_slug text, product text,
               old_qty integer, new_qty integer, kind text, via text)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.bk_staff_only();
  return query
  select e.id, e.at, e.day, case when e.profile_id is null then 'M-deleted' else 'M-' || left(md5('bk-member:' || e.profile_id::text), 8) end,
         pr.slug, coalesce(pr.name, '(removed item)'), e.old_qty, e.new_qty, e.kind, e.via
  from public.bk_preorder_events e left join public.bk_products pr on pr.id = e.product_id
  where e.id > coalesce(p_after, 0)
  order by e.id
  limit least(greatest(coalesce(p_limit, 5000), 1), 20000);
end $$;
revoke all on function public.bk_preorder_export(bigint, integer) from public, anon;
grant execute on function public.bk_preorder_export(bigint, integer) to authenticated, service_role;

-- the page's button: one open request at a time
create or replace function public.bk_request_jarvis_filing() returns bigint
language plpgsql security definer set search_path = public as $$
declare rid bigint;
begin
  if not public.bk_is_staff() then raise exception 'this is for the kitchen team' using errcode = '42501'; end if;
  select id into rid from public.bk_jarvis_requests where status = 'pending' and kind = 'preorder_history' order by id limit 1;
  if rid is null then
    insert into public.bk_jarvis_requests (requested_by) values (auth.uid()) returning id into rid;
  end if;
  return rid;
end $$;
revoke all on function public.bk_request_jarvis_filing() from public, anon;
grant execute on function public.bk_request_jarvis_filing() to authenticated;

create or replace function public.bk_jarvis_requests_list(p_limit integer default 10)
returns setof public.bk_jarvis_requests
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.bk_staff_only();
  return query select * from public.bk_jarvis_requests order by id desc limit least(greatest(coalesce(p_limit, 10), 1), 100);
end $$;
revoke all on function public.bk_jarvis_requests_list(integer) from public, anon;
grant execute on function public.bk_jarvis_requests_list(integer) to authenticated, service_role;

-- the desktop app closes every open request once Jarvis has the filing
create or replace function public.bk_jarvis_mark(p_status text, p_ref text default null, p_note text default null) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  perform public.bk_staff_only();
  if p_status not in ('filed','failed') then raise exception 'status is filed or failed' using errcode = '22023'; end if;
  update public.bk_jarvis_requests set status = p_status, done_at = now(), record_ref = left(p_ref, 80), note = left(p_note, 300)
   where status = 'pending';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.bk_jarvis_mark(text, text, text) from public, anon;
grant execute on function public.bk_jarvis_mark(text, text, text) to authenticated, service_role;
