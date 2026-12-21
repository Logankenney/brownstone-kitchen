-- Brownstone Kitchen: the daily waitlist and pre-order report (Logan 2026-12-21: "review the waitlist protocol and
-- output, create code for me to have a repeatable report each day that tracks all elements of the waitlist / pre-order").
-- Runs after supabase/migrations (needs bk_preorders from 20261219090000) and the earlier analytics migrations
-- (bk_day_totals, bk_list_changes, bk_attribution). Safe to run again.
--
-- 1. bk_preorder_events: bk_preorders keeps only the latest quantity (a change overwrites it, taking an item off deletes
--    the row), so before this nothing could say what changed on a given day. Every add, raise, cut and removal is now
--    logged here by a trigger. Kitchen-only: no API role can read it; the report function below gives totals.
-- 2. bk_waitlist_report_json(day): one JSON document of totals for the report script
--    (analytics/waitlist-report/bk_waitlist_report.py). No names, email addresses, phone numbers, ZIP codes or order
--    codes appear in it (Jarvis P143 §4 and §6). Staff with two-step sign-in, the service role and the database owner
--    can run it; a signed-in customer and anon cannot.

create table if not exists public.bk_preorder_events (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  day         date not null default (now() at time zone 'America/New_York')::date,
  profile_id  uuid,          -- no foreign key: a cascade delete logs its own removal; cleared when the account goes
  product_id  uuid,          -- no foreign key for the same reason
  old_qty     integer not null default 0 check (old_qty between 0 and 20),
  new_qty     integer not null default 0 check (new_qty between 0 and 20),
  kind        text not null check (kind in ('add','raise','cut','remove')),
  via         text not null default 'site' check (via in ('site','staff','system','backfill','account_deleted','product_deleted'))
);
create index if not exists bk_preorder_events_day on public.bk_preorder_events (day);
create index if not exists bk_preorder_events_profile on public.bk_preorder_events (profile_id, at);
alter table public.bk_preorder_events enable row level security;
revoke all on public.bk_preorder_events from anon, authenticated;

create or replace function public.bk_log_preorder() returns trigger
language plpgsql security definer set search_path = public as $$
declare who uuid; how text; o int; n int; k text;
begin
  o := case when tg_op = 'INSERT' then 0 else old.qty end;
  n := case when tg_op = 'DELETE' then 0 else new.qty end;
  if o = n then return null; end if;                      -- bk_set_preorder with the same number: nothing changed
  k := case when o = 0 then 'add' when n = 0 then 'remove' when n > o then 'raise' else 'cut' end;
  who := case when tg_op = 'DELETE' then old.profile_id else new.profile_id end;
  how := case when auth.uid() is not null and auth.uid() = who then 'site'
              when auth.uid() is not null then 'staff' else 'system' end;
  if tg_op = 'DELETE' and not exists (select 1 from public.bk_profiles where id = old.profile_id) then
    who := null; how := 'account_deleted';                -- the account went; keep the count, not the id
  elsif tg_op = 'DELETE' and not exists (select 1 from public.bk_products where id = old.product_id) then
    how := 'product_deleted';
  end if;
  insert into public.bk_preorder_events (profile_id, product_id, old_qty, new_qty, kind, via)
  values (who, case when tg_op = 'DELETE' then old.product_id else new.product_id end, o, n, k, how);
  return null;
exception when others then return null;                   -- the log never blocks a pre-order
end $$;
revoke all on function public.bk_log_preorder() from public, anon, authenticated;
drop trigger if exists bk_preorders_log on public.bk_preorders;
create trigger bk_preorders_log after insert or update or delete on public.bk_preorders
  for each row execute function public.bk_log_preorder();

-- an account that is deleted leaves no id behind in the log
create or replace function public.bk_forget_preorder_events() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.bk_preorder_events set profile_id = null where profile_id = old.id;
  return null;
end $$;
revoke all on function public.bk_forget_preorder_events() from public, anon, authenticated;
drop trigger if exists bk_profiles_forget_preorders on public.bk_profiles;
create trigger bk_profiles_forget_preorders after delete on public.bk_profiles
  for each row execute function public.bk_forget_preorder_events();

-- pre-orders made before the log existed count as added on the day they were last changed
insert into public.bk_preorder_events (at, day, profile_id, product_id, old_qty, new_qty, kind, via)
select x.updated_at, (x.updated_at at time zone 'America/New_York')::date, x.profile_id, x.product_id, 0, x.qty, 'add', 'backfill'
from public.bk_preorders x
where not exists (select 1 from public.bk_preorder_events e where e.profile_id = x.profile_id and e.product_id = x.product_id);

-- ── The report ────────────────────────────────────────────────────────────────────────────────────────────
-- p_day is the New York day the flows are counted for (default yesterday). "State" numbers (list size, who holds
-- what) are as of the moment the function runs; list size at the end of p_day is worked back from the change log.
create or replace function public.bk_waitlist_report_json(p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  y   date := coalesce(p_day, (now() at time zone 'America/New_York')::date - 1);
  w7  date := y - 6;
  w28 date := y - 27;
  doc jsonb;
begin
  if auth.uid() is not null and not public.bk_is_staff() then
    raise exception 'the waitlist report is for the kitchen team' using errcode = '42501';
  end if;

  with
  cust  as (select p.* from public.bk_profiles p where p.role = 'customer'),
  conf  as (select u.id, (to_jsonb(u)->>'email_confirmed_at') is not null as confirmed,
                   coalesce((to_jsonb(u)->'raw_user_meta_data'->>'bk_join')::boolean, false) as asked_to_join
              from auth.users u),
  lst   as (select c.* from cust c where c.email_opt_in),
  -- price_cents is the price the pre-order was set at once 20261221100000 adds the column, else today's price
  pre   as (select x.profile_id, x.product_id, x.qty, x.updated_at, pr.slug, pr.name, pr.category,
                   coalesce((to_jsonb(x)->>'price_cents')::integer, pr.price_cents) as price_cents,
                   pr.cost_cents, pr.active, pr.needs_licensed_kitchen,
                   (pr.active and (not pr.needs_licensed_kitchen or public.bk_shared_kitchen())) as orderable,
                   coalesce(pf.email_opt_in, false) as on_list
              from public.bk_preorders x
              join public.bk_products pr on pr.id = x.product_id
              left join public.bk_profiles pf on pf.id = x.profile_id),
  per   as (select profile_id, sum(qty) as units, sum(qty * price_cents) as cents, bool_or(on_list) as on_list
              from pre group by profile_id),
  ev    as (select * from public.bk_preorder_events),
  firsts as (select profile_id, min(day) as first_day from ev where profile_id is not null and kind = 'add' group by profile_id),
  sig   as (select a.* from public.bk_attribution a where a.kind = 'signup'),
  lc    as (select * from public.bk_list_changes),
  days  as (select generate_series(w28, y, interval '1 day')::date as d)
  select jsonb_build_object(
    'schema', 'bk-waitlist-report/1',
    'business', 'Brownstone Kitchen',
    'generated_at', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'timezone', 'America/New_York',
    'day', y,
    'sample', false,
    'status', jsonb_build_object(
      'site_mode', coalesce((select body->>'mode' from public.bk_content where key = 'site.mode'), 'store'),
      'kitchen_phase', coalesce((select body->>'phase' from public.bk_content where key = 'kitchen.phase'), 'shared'),
      'preorder_log_since', (select min(day) from ev where via <> 'backfill'),
      'next_release', (select jsonb_build_object('week_of', r.week_of, 'title', r.title, 'status', r.status,
                                                 'opens_at', r.opens_at, 'closes_at', r.closes_at)
                         from public.bk_releases r where r.status in ('scheduled','open') and r.closes_at > now()
                         order by r.opens_at limit 1),
      'releases_ever', (select count(*) from public.bk_releases where status <> 'draft')),
    'traffic', jsonb_build_object(
      'day', public.bk_day_totals(y, y) - 'email',
      'last_7', public.bk_day_totals(w7, y) - 'email',
      'prev_7', public.bk_day_totals(w7 - 7, w7 - 1) - 'email'),
    'list', jsonb_build_object(
      'size_now', (select count(*) from lst),
      'size_end_of_day', (select count(*) from lst) - (select coalesce(sum(change), 0) from lc where day > y),
      'with_email', (select count(*) from lst where email is not null),
      'joins',  jsonb_build_object('day', (select count(*) from lc where change = 1 and day = y),
                                   'last_7', (select count(*) from lc where change = 1 and day between w7 and y),
                                   'last_28', (select count(*) from lc where change = 1 and day between w28 and y),
                                   'all', (select count(*) from lc where change = 1)),
      'leaves', jsonb_build_object('day', (select count(*) from lc where change = -1 and day = y),
                                   'last_7', (select count(*) from lc where change = -1 and day between w7 and y),
                                   'last_28', (select count(*) from lc where change = -1 and day between w28 and y),
                                   'all', (select count(*) from lc where change = -1)),
      'leaves_by_via_28', coalesce((select jsonb_object_agg(via, n) from (select via, count(*) n from lc
                                     where change = -1 and day between w28 and y group by via) v), '{}'::jsonb),
      'wait_days', jsonb_build_object(
        'median', (select round((percentile_cont(0.5) within group (order by extract(epoch from now() - waitlist_at) / 86400))::numeric, 1)
                     from lst where waitlist_at is not null),
        'oldest_joined', (select min((waitlist_at at time zone 'America/New_York')::date) from lst),
        'under_8', (select count(*) from lst where waitlist_at > now() - interval '7 days'),
        'd8_to_28', (select count(*) from lst where waitlist_at <= now() - interval '7 days' and waitlist_at > now() - interval '28 days'),
        'd29_to_90', (select count(*) from lst where waitlist_at <= now() - interval '28 days' and waitlist_at > now() - interval '90 days'),
        'over_90', (select count(*) from lst where waitlist_at <= now() - interval '90 days'),
        'no_stamp', (select count(*) from lst where waitlist_at is null))),
    'funnel', jsonb_build_object(
      'accounts', (select count(*) from cust),
      'accounts_new_day', (select count(*) from cust where (created_at at time zone 'America/New_York')::date = y),
      'accounts_new_7', (select count(*) from cust where (created_at at time zone 'America/New_York')::date between w7 and y),
      'unconfirmed', (select count(*) from cust c join conf on conf.id = c.id where not conf.confirmed),
      'unconfirmed_over_48h', (select count(*) from cust c join conf on conf.id = c.id where not conf.confirmed and c.created_at < now() - interval '48 hours'),
      'unconfirmed_asked_to_join', (select count(*) from cust c join conf on conf.id = c.id where not conf.confirmed and conf.asked_to_join),
      'confirmed_not_on_list', (select count(*) from cust c join conf on conf.id = c.id where conf.confirmed and not c.email_opt_in),
      'on_list', (select count(*) from lst),
      'on_list_with_preorder', (select count(*) from per where on_list),
      'preorder_off_list', (select count(*) from per where not on_list),
      'ordered_ever', (select count(distinct profile_id) from public.bk_orders where status <> 'cancelled' and profile_id in (select id from cust))),
    'attribution', jsonb_build_object(
      'list_by_segment', coalesce((select jsonb_object_agg(seg, n) from (select coalesce(s.segment, 'unknown') seg, count(*) n
                            from lst left join sig s on s.ref_id = lst.id group by 1) z), '{}'::jsonb),
      'signups_by_segment_7', coalesce((select jsonb_object_agg(segment, n) from (select segment, count(*) n from sig
                            where day between w7 and y group by 1) z), '{}'::jsonb),
      'list_by_source', coalesce((select jsonb_object_agg(src, n) from (select coalesce(s.utm_source, 'none') src, count(*) n
                            from lst left join sig s on s.ref_id = lst.id group by 1) z), '{}'::jsonb),
      'signups_by_source_7', coalesce((select jsonb_object_agg(src, n) from (select coalesce(utm_source, 'none') src, count(*) n from sig
                            where day between w7 and y group by 1) z), '{}'::jsonb),
      'preorder_units_by_segment', coalesce((select jsonb_object_agg(seg, n) from (select coalesce(s.segment, 'unknown') seg, sum(per.units) n
                            from per left join sig s on s.ref_id = per.profile_id group by 1) z), '{}'::jsonb)),
    'preorders', jsonb_build_object(
      'people', (select count(*) from per),
      'lines', (select count(*) from pre),
      'units', (select coalesce(sum(qty), 0) from pre),
      'value_cents', (select coalesce(sum(qty * price_cents), 0) from pre),
      'units_cost_known', (select coalesce(sum(qty), 0) from pre where cost_cents is not null),
      'materials_cents_known', (select coalesce(sum(qty * cost_cents), 0) from pre where cost_cents is not null),
      'units_on_list', (select coalesce(sum(qty), 0) from pre where on_list),
      'units_off_list', (select coalesce(sum(qty), 0) from pre where not on_list),
      'units_not_orderable', (select coalesce(sum(qty), 0) from pre where not orderable),
      'lines_unchanged_30d', (select count(*) from pre where updated_at < now() - interval '30 days'),
      'units_per_person', jsonb_build_object(
        'one', (select count(*) from per where units = 1),
        'two_three', (select count(*) from per where units between 2 and 3),
        'four_six', (select count(*) from per where units between 4 and 6),
        'seven_ten', (select count(*) from per where units between 7 and 10),
        'over_ten', (select count(*) from per where units > 10),
        'max', (select coalesce(max(units), 0) from per)),
      'by_product', coalesce((select jsonb_agg(jsonb_build_object(
          'slug', pr.slug, 'name', pr.name, 'category', pr.category,
          'line', case when pr.needs_licensed_kitchen then 'commercial' else 'home' end,
          'active', pr.active,
          'orderable_now', pr.active and (not pr.needs_licensed_kitchen or public.bk_shared_kitchen()),
          'price_cents', pr.price_cents, 'cost_cents', pr.cost_cents,
          'people', coalesce(a.people, 0), 'units', coalesce(a.units, 0), 'units_on_list', coalesce(a.units_on_list, 0),
          'largest_single', coalesce(a.largest, 0), 'value_cents', coalesce(a.cents, 0),
          'units_net_day', coalesce(d.net_day, 0), 'units_net_7', coalesce(d.net_7, 0))
          order by coalesce(a.units, 0) desc, pr.sort, pr.name)
        from public.bk_products pr
        left join (select product_id, count(*) people, sum(qty) units, sum(qty) filter (where on_list) units_on_list, max(qty) largest,
                          sum(qty * price_cents) cents
                     from pre group by product_id) a on a.product_id = pr.id
        left join (select product_id, sum(new_qty - old_qty) filter (where day = y) net_day,
                          sum(new_qty - old_qty) filter (where day between w7 and y) net_7
                     from ev group by product_id) d on d.product_id = pr.id
        where pr.active or a.units is not null), '[]'::jsonb),
      'changes', jsonb_build_object(
        'day', (select jsonb_build_object('adds', count(*) filter (where kind = 'add'), 'raises', count(*) filter (where kind = 'raise'),
                  'cuts', count(*) filter (where kind = 'cut'), 'removals', count(*) filter (where kind = 'remove'),
                  'units_in', coalesce(sum(greatest(new_qty - old_qty, 0)), 0), 'units_out', coalesce(sum(greatest(old_qty - new_qty, 0)), 0),
                  'units_net', coalesce(sum(new_qty - old_qty), 0),
                  'people_new', (select count(*) from firsts where first_day = y))
                from ev where day = y and via <> 'backfill'),
        'last_7', (select jsonb_build_object('adds', count(*) filter (where kind = 'add'), 'raises', count(*) filter (where kind = 'raise'),
                  'cuts', count(*) filter (where kind = 'cut'), 'removals', count(*) filter (where kind = 'remove'),
                  'units_in', coalesce(sum(greatest(new_qty - old_qty, 0)), 0), 'units_out', coalesce(sum(greatest(old_qty - new_qty, 0)), 0),
                  'units_net', coalesce(sum(new_qty - old_qty), 0),
                  'people_new', (select count(*) from firsts where first_day between w7 and y))
                from ev where day between w7 and y and via <> 'backfill'),
        'last_28', (select jsonb_build_object('adds', count(*) filter (where kind = 'add'), 'raises', count(*) filter (where kind = 'raise'),
                  'cuts', count(*) filter (where kind = 'cut'), 'removals', count(*) filter (where kind = 'remove'),
                  'units_in', coalesce(sum(greatest(new_qty - old_qty, 0)), 0), 'units_out', coalesce(sum(greatest(old_qty - new_qty, 0)), 0),
                  'units_net', coalesce(sum(new_qty - old_qty), 0),
                  'people_new', (select count(*) from firsts where first_day between w28 and y))
                from ev where day between w28 and y and via <> 'backfill'),
        'removed_by_account_deletion_28', (select count(*) from ev where via = 'account_deleted' and day between w28 and y))),
    'conversion', jsonb_build_object(
      'preorderers_who_ordered', (select count(*) from per where exists (select 1 from public.bk_orders o
                                    where o.profile_id = per.profile_id and o.status <> 'cancelled')),
      'preordered_units_ordered', (select coalesce(sum(least(x.qty, oi.q)), 0) from pre x
                                     join (select o.profile_id, i.product_id, sum(i.qty) q from public.bk_orders o
                                             join public.bk_order_items i on i.order_id = o.id
                                            where o.status <> 'cancelled' group by 1, 2) oi
                                       on oi.profile_id = x.profile_id and oi.product_id = x.product_id)),
    'email', jsonb_build_object(
      'audience', (select count(*) from public.bk_profiles where email_opt_in and email is not null),
      'last_28', public.bk_day_totals(w28, y)->'email'),
    'series', coalesce((select jsonb_agg(jsonb_build_object(
        'day', days.d,
        'list_joins', (select count(*) from lc where change = 1 and lc.day = days.d),
        'list_leaves', (select count(*) from lc where change = -1 and lc.day = days.d),
        'list_size', (select count(*) from lst) - (select coalesce(sum(change), 0) from lc where lc.day > days.d),
        'preorder_units_net', (select coalesce(sum(new_qty - old_qty), 0) from ev where ev.day = days.d and via <> 'backfill'),
        'preorderers_new', (select count(*) from firsts where first_day = days.d)) order by days.d) from days), '[]'::jsonb)
  ) into doc;
  return doc;
end $$;
revoke all on function public.bk_waitlist_report_json(date) from public, anon;
grant execute on function public.bk_waitlist_report_json(date) to authenticated, service_role;
