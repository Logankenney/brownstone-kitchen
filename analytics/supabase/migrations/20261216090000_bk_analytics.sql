-- Brownstone Kitchen analytics: site visits without cookies, list growth, email results, social numbers,
-- and one daily summary (bk_feed_json) that a scheduled report can read from a public file.
-- Runs after 20261215110000_brownstone_core.sql. Additive only: no existing table or policy is changed.
--
-- Privacy rules built in (see analytics/LEGAL.md):
--   * No cookies, no localStorage ids, no fingerprinting script. A visitor is counted once a day by a hash of
--     (daily random salt + IP + browser string). The IP and browser string are never stored, and each salt is
--     deleted after its day, so a hash can't be traced back or joined across days.
--   * Browsers that send Global Privacy Control or Do Not Track are counted as a page view with no visitor hash.
--   * Order codes and account pages are recorded only as the route name ("order", "account"), never the code.
--   * Staff pages are not tracked. Email events keep Resend's message id and a campaign tag, never the address.
--   * Everything leaving the database (the feed, Jarvis) is totals only (P143 rule 4 and 6: no customer data).

create extension if not exists pgcrypto;

-- ── Raw tables (no public access; written only through the functions below) ───────────────────────────────
create table if not exists public.bk_salts (
  day   date primary key,
  salt  bytea not null default gen_random_bytes(32)
);

create table if not exists public.bk_page_views (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  day         date not null default (now() at time zone 'America/New_York')::date,
  kind        text not null default 'pageview' check (kind in ('pageview','bag_add','sold_out_tap')),
  route       text not null check (route in ('week','bag','account','join','order','archive','story','other')),
  ref_host    text check (ref_host is null or ref_host ~ '^[a-z0-9.-]{1,120}$'),
  utm_source  text check (utm_source is null or char_length(utm_source) <= 60),
  utm_medium  text check (utm_medium is null or char_length(utm_medium) <= 60),
  utm_campaign text check (utm_campaign is null or char_length(utm_campaign) <= 80),
  utm_content text check (utm_content is null or char_length(utm_content) <= 60),
  device      text not null default 'unknown' check (device in ('mobile','tablet','desktop','unknown')),
  visitor     text check (visitor is null or visitor ~ '^[0-9a-f]{16}$'),   -- null when the browser asks not to be tracked
  entry       boolean not null default false                               -- first page of a page load (carries the source)
);
create index if not exists bk_page_views_day on public.bk_page_views (day);
create index if not exists bk_page_views_visitor on public.bk_page_views (visitor, at);

-- the list: one row per opt-in change, with no link to the person
create table if not exists public.bk_list_changes (
  id     bigserial primary key,
  at     timestamptz not null default now(),
  day    date not null default (now() at time zone 'America/New_York')::date,
  change smallint not null check (change in (-1, 1)),
  via    text not null default 'site' check (via in ('site','email_unsubscribe','staff'))
);

create table if not exists public.bk_email_events (
  id        bigserial primary key,
  at        timestamptz not null,
  day       date not null,
  kind      text not null check (kind in ('sent','delivered','delivery_delayed','opened','clicked','bounced','complained','unsubscribed')),
  email_id  text not null check (char_length(email_id) <= 80),     -- Resend's message id, for unique opens and clicks
  campaign  text not null default 'untagged' check (campaign ~ '^[a-z0-9][a-z0-9_.-]{0,79}$'),
  link_host text check (link_host is null or link_host ~ '^[a-z0-9.-]{1,120}$'),
  svix_id   text unique                                             -- webhook delivery id: a resent webhook counts once
);
create index if not exists bk_email_events_day on public.bk_email_events (day);

create table if not exists public.bk_social_daily (
  day          date not null,
  network      text not null check (network in ('instagram','facebook','tiktok','x')),
  followers    integer check (followers is null or followers >= 0),
  reach        integer check (reach is null or reach >= 0),        -- accounts reached that day
  views        integer check (views is null or views >= 0),
  interactions integer check (interactions is null or interactions >= 0),
  posts        integer check (posts is null or posts >= 0),        -- total posts on the account
  saves        integer check (saves is null or saves >= 0),        -- that day (Instagram only through the API)
  shares       integer check (shares is null or shares >= 0),
  source       text not null default 'api' check (source in ('api','manual')),
  updated_at   timestamptz not null default now(),
  primary key (day, network)
);

-- one stored copy of each day's summary, kept after raw rows are pruned
create table if not exists public.bk_daily_metrics (
  day        date primary key,
  data       jsonb not null,
  built_at   timestamptz not null default now()
);

alter table public.bk_salts         enable row level security;
alter table public.bk_page_views    enable row level security;
alter table public.bk_list_changes  enable row level security;
alter table public.bk_email_events  enable row level security;
alter table public.bk_social_daily  enable row level security;
alter table public.bk_daily_metrics enable row level security;
revoke all on public.bk_salts, public.bk_page_views, public.bk_list_changes, public.bk_email_events,
              public.bk_social_daily, public.bk_daily_metrics from anon, authenticated;
-- staff (the Kitchen page, the Windows app) can read the totals tables, never the salts
create policy bk_social_staff_read  on public.bk_social_daily  for select to authenticated using (public.bk_is_staff());
create policy bk_daily_staff_read   on public.bk_daily_metrics for select to authenticated using (public.bk_is_staff());
grant select on public.bk_social_daily, public.bk_daily_metrics to authenticated;

-- ── Recording a page view: the one way in from the site ───────────────────────────────────────────────────
create or replace function public.bk_track(p_route text, p_kind text default 'pageview', p_ref text default null,
                                           p_utm jsonb default '{}'::jsonb, p_device text default 'unknown')
returns void
language plpgsql security definer set search_path = public as $$
declare
  h jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  ua text := lower(coalesce(h->>'user-agent', ''));
  ip text := trim(split_part(coalesce(h->>'x-forwarded-for', h->>'x-real-ip', ''), ',', 1));
  d  date := (now() at time zone 'America/New_York')::date;
  s  bytea; v text; r text; host text; recent int;
begin
  -- bots, link previews and staff accounts are not visitors
  if ua = '' or ua ~ '(bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|monitor|curl|wget|python|okhttp)' then return; end if;
  if auth.uid() is not null and public.bk_is_staff() then return; end if;

  r := case when p_route in ('week','bag','account','join','archive','story') then p_route
            when p_route like 'order%' then 'order' else 'other' end;
  host := nullif(lower(regexp_replace(coalesce(p_ref, ''), '^www\.', '')), '');
  if host is not null and host !~ '^[a-z0-9.-]{1,120}$' then host := null; end if;

  if coalesce(h->>'sec-gpc', '') <> '1' and coalesce(h->>'dnt', '') <> '1' and ip <> '' then
    insert into public.bk_salts (day) values (d) on conflict (day) do nothing;
    select salt into s from public.bk_salts where day = d;
    v := left(encode(digest(s || convert_to(ip || '|' || ua, 'UTF8'), 'sha256'), 'hex'), 16);
    -- more than 60 hits a minute from one visitor is not a person reading the site
    select count(*) into recent from public.bk_page_views where visitor = v and at > now() - interval '1 minute';
    if recent >= 60 then return; end if;
  end if;

  insert into public.bk_page_views (day, kind, route, ref_host, utm_source, utm_medium, utm_campaign, utm_content, device, visitor, entry)
  values (d, case when p_kind in ('bag_add','sold_out_tap') then p_kind else 'pageview' end, r, host,
          left(lower(p_utm->>'source'), 60), left(lower(p_utm->>'medium'), 60), left(lower(p_utm->>'campaign'), 80), left(lower(p_utm->>'content'), 60),
          case when p_device in ('mobile','tablet','desktop') then p_device else 'unknown' end, v,
          host is not null or (p_utm ? 'source'));
end $$;
revoke all on function public.bk_track(text, text, text, jsonb, text) from public;
grant execute on function public.bk_track(text, text, text, jsonb, text) to anon, authenticated;

-- ── List changes: counted when a profile's email opt-in turns on or off ───────────────────────────────────
create or replace function public.bk_list_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.email_opt_in then insert into public.bk_list_changes (change) values (1); end if;
  elsif new.email_opt_in is distinct from old.email_opt_in then
    insert into public.bk_list_changes (change, via)
    values (case when new.email_opt_in then 1 else -1 end,
            case when public.bk_is_staff() and auth.uid() <> new.id then 'staff' else 'site' end);
  end if;
  return new;
end $$;
drop trigger if exists bk_profiles_list on public.bk_profiles;
create trigger bk_profiles_list after insert or update of email_opt_in on public.bk_profiles
  for each row execute function public.bk_list_change();

-- ── Social numbers typed in by hand (Kitchen page or Windows app) when an account has no API access ───────
create or replace function public.bk_social_record(p_network text, p_day date, p_followers int, p_reach int default null,
                                                   p_views int default null, p_interactions int default null, p_posts int default null,
                                                   p_saves int default null, p_shares int default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.bk_is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  insert into public.bk_social_daily (day, network, followers, reach, views, interactions, posts, saves, shares, source)
  values (p_day, p_network, p_followers, p_reach, p_views, p_interactions, p_posts, p_saves, p_shares, 'manual')
  on conflict (day, network) do update set followers = excluded.followers, reach = excluded.reach, views = excluded.views,
    interactions = excluded.interactions, posts = excluded.posts, saves = excluded.saves, shares = excluded.shares,
    source = 'manual', updated_at = now();
end $$;
revoke all on function public.bk_social_record(text, date, int, int, int, int, int, int, int) from public, anon;
grant execute on function public.bk_social_record(text, date, int, int, int, int, int, int, int) to authenticated;

-- ── One day's numbers ─────────────────────────────────────────────────────────────────────────────────────
-- Days are New York calendar days. Money is cents. "Booked" is reserved order value (not cancelled) placed that
-- day; "collected" is payments minus refunds recorded that day.
create or replace function public.bk_day_totals(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with
  pv as (select * from public.bk_page_views where day between p_from and p_to),
  od as (select o.* from public.bk_orders o where (o.created_at at time zone 'America/New_York')::date between p_from and p_to),
  tx as (select * from public.bk_transactions where (created_at at time zone 'America/New_York')::date between p_from and p_to),
  em as (select * from public.bk_email_events where day between p_from and p_to),
  lc as (select * from public.bk_list_changes where day between p_from and p_to)
  select jsonb_build_object(
    'from', p_from, 'to', p_to,
    -- visitors: unique per day, summed over the range (a person who comes on two days counts twice)
    'visitors',     (select coalesce(sum(n), 0) from (select count(distinct visitor) n from pv where kind = 'pageview' group by day) x),
    'untracked_views', (select count(*) from pv where kind = 'pageview' and visitor is null),
    'pageviews',    (select count(*) from pv where kind = 'pageview'),
    'join_page_visitors', (select coalesce(sum(n), 0) from (select count(distinct visitor) n from pv where route = 'join' group by day) x),
    'bag_adds',     (select count(*) from pv where kind = 'bag_add'),
    'list_joins',   (select count(*) from lc where change = 1),
    'list_leaves',  (select count(*) from lc where change = -1),
    'accounts_new', (select count(*) from public.bk_profiles where role = 'customer' and (created_at at time zone 'America/New_York')::date between p_from and p_to),
    'orders',       (select count(*) from od where status <> 'cancelled'),
    'orders_site',  (select count(*) from od where status <> 'cancelled' and source = 'site'),
    'cancellations',(select count(*) from od where status = 'cancelled'),
    'units',        (select coalesce(sum(oi.qty), 0) from od join public.bk_order_items oi on oi.order_id = od.id where od.status <> 'cancelled'),
    'booked_cents', (select coalesce(sum(total_cents), 0) from od where status <> 'cancelled'),
    'collected_cents', (select coalesce(sum(case when kind = 'refund' then -abs(amount_cents) else amount_cents end), 0) from tx),
    'no_shows',     (select count(*) from public.bk_orders where status = 'no_show' and (updated_at at time zone 'America/New_York')::date between p_from and p_to),
    'email', jsonb_build_object(
      'sent',       (select count(distinct email_id) from em where kind = 'sent'),
      'delivered',  (select count(distinct email_id) from em where kind = 'delivered'),
      'opened',     (select count(distinct email_id) from em where kind = 'opened'),
      'clicked',    (select count(distinct email_id) from em where kind = 'clicked'),
      'bounced',    (select count(distinct email_id) from em where kind = 'bounced'),
      'complained', (select count(distinct email_id) from em where kind = 'complained'),
      'unsubscribed', (select count(distinct email_id) from em where kind = 'unsubscribed'))
  );
$$;

-- ── The feed: everything the daily report and the dashboard read, as one JSON document ────────────────────
create or replace function public.bk_feed_json(p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  y   date := coalesce(p_day, (now() at time zone 'America/New_York')::date - 1);   -- the last full day
  t   date := (now() at time zone 'America/New_York')::date;
  mode text; phase text; out jsonb;
begin
  select body->>'mode'  into mode  from public.bk_content where key = 'site.mode';
  select body->>'phase' into phase from public.bk_content where key = 'kitchen.phase';
  out := jsonb_build_object(
    'schema', 'bk-analytics-feed/1',
    'business', 'Brownstone Kitchen',
    'generated_at', now(),
    'timezone', 'America/New_York',
    'day', y,
    'status', jsonb_build_object(
      'site_mode', coalesce(mode, 'waitlist'),
      'kitchen_phase', coalesce(phase, 'apartment'),
      'tracking_since', (select min(day) from public.bk_page_views),
      'last_page_view', (select max(at) from public.bk_page_views),
      'last_email_event', (select max(at) from public.bk_email_events),
      'social_last_day', (select jsonb_object_agg(network, d) from (select network, max(day) d from public.bk_social_daily group by network) s)),
    'yesterday',   public.bk_day_totals(y, y),
    'today_so_far', public.bk_day_totals(t, t),
    'last_7',      public.bk_day_totals(y - 6, y),
    'prev_7',      public.bk_day_totals(y - 13, y - 7),
    'last_28',     public.bk_day_totals(y - 27, y),
    'list', jsonb_build_object(
      'size',      (select count(*) from public.bk_profiles where email_opt_in and role = 'customer'),
      'sms_size',  (select count(*) from public.bk_profiles where sms_opt_in and role = 'customer'),
      'net_7',     (select coalesce(sum(change), 0) from public.bk_list_changes where day between y - 6 and y)),
    'series', (select coalesce(jsonb_agg(jsonb_build_object(
                 'day', g::date,
                 'visitors', (select count(distinct visitor) from public.bk_page_views where day = g::date and kind = 'pageview'),
                 'list_joins', (select count(*) from public.bk_list_changes where day = g::date and change = 1),
                 'orders', (select count(*) from public.bk_orders where status <> 'cancelled' and (created_at at time zone 'America/New_York')::date = g::date),
                 'booked_cents', (select coalesce(sum(total_cents), 0) from public.bk_orders where status <> 'cancelled' and (created_at at time zone 'America/New_York')::date = g::date))
               order by g), '[]'::jsonb)
               from generate_series(y - 27, y, interval '1 day') g),
    'sources_7', (select coalesce(jsonb_agg(jsonb_build_object('source', src, 'visitors', n) order by n desc), '[]'::jsonb) from (
                   select coalesce(utm_source, ref_host, 'direct') src, count(distinct visitor || day::text) n
                   from public.bk_page_views where day between y - 6 and y and kind = 'pageview' and entry
                   group by 1 order by 2 desc limit 8) s),
    'pages_7',   (select coalesce(jsonb_agg(jsonb_build_object('route', route, 'views', n) order by n desc), '[]'::jsonb) from (
                   select route, count(*) n from public.bk_page_views where day between y - 6 and y and kind = 'pageview'
                   group by 1 order by 2 desc limit 8) p),
    'devices_7', (select coalesce(jsonb_object_agg(device, n), '{}'::jsonb) from (
                   select device, count(*) n from public.bk_page_views where day between y - 6 and y and kind = 'pageview' group by 1) d),
    'campaigns_28', (select coalesce(jsonb_agg(c order by c->>'campaign'), '[]'::jsonb) from (
                   select jsonb_build_object('campaign', campaign,
                     'sent', count(distinct email_id) filter (where kind = 'sent'),
                     'delivered', count(distinct email_id) filter (where kind = 'delivered'),
                     'opened', count(distinct email_id) filter (where kind = 'opened'),
                     'clicked', count(distinct email_id) filter (where kind = 'clicked'),
                     'bounced', count(distinct email_id) filter (where kind = 'bounced'),
                     'complained', count(distinct email_id) filter (where kind = 'complained'),
                     'unsubscribed', count(distinct email_id) filter (where kind = 'unsubscribed')) c
                   from public.bk_email_events where day between y - 27 and y group by campaign) e),
    'social', (select coalesce(jsonb_object_agg(network, jsonb_build_object(
                 'day', day, 'followers', followers, 'reach', reach, 'views', views, 'interactions', interactions,
                 'posts', posts, 'saves', saves, 'shares', shares, 'source', source,
                 'followers_7d_ago', (select s2.followers from public.bk_social_daily s2 where s2.network = s.network and s2.day <= y - 7 order by s2.day desc limit 1))), '{}'::jsonb)
               from (select distinct on (network) * from public.bk_social_daily where day <= y order by network, day desc) s),
    'releases', (select coalesce(jsonb_agg(r order by r->>'opens_at' desc), '[]'::jsonb) from (
                 select jsonb_build_object(
                   'week_of', rl.week_of, 'title', rl.title, 'status', rl.status, 'opens_at', rl.opens_at, 'closes_at', rl.closes_at,
                   'units_total', (select coalesce(sum(qty_total), 0) from public.bk_release_items where release_id = rl.id),
                   'units_reserved', (select coalesce(sum(oi.qty), 0) from public.bk_order_items oi join public.bk_orders o on o.id = oi.order_id
                                      where o.release_id = rl.id and o.status <> 'cancelled'),
                   'units_collected', (select coalesce(sum(oi.qty), 0) from public.bk_order_items oi join public.bk_orders o on o.id = oi.order_id
                                      where o.release_id = rl.id and o.status = 'picked_up'),
                   'orders', (select count(*) from public.bk_orders o where o.release_id = rl.id and o.status <> 'cancelled'),
                   'no_shows', (select count(*) from public.bk_orders o where o.release_id = rl.id and o.status = 'no_show'),
                   'booked_cents', (select coalesce(sum(total_cents), 0) from public.bk_orders o where o.release_id = rl.id and o.status <> 'cancelled'),
                   'collected_cents', (select coalesce(sum(case when tx.kind = 'refund' then -abs(tx.amount_cents) else tx.amount_cents end), 0)
                                       from public.bk_transactions tx join public.bk_orders o on o.id = tx.order_id where o.release_id = rl.id),
                   -- the moment the last unit went: when reserved reached the total, the newest order's time
                   'sold_out_at', (select case when sum(st.qty_left) = 0 then (select max(o.created_at) from public.bk_orders o where o.release_id = rl.id and o.status <> 'cancelled') end
                                   from public.bk_release_stock st where st.release_id = rl.id),
                   'items', (select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'total', st.qty_total, 'reserved', st.qty_reserved) order by p.sort, p.name), '[]'::jsonb)
                             from public.bk_release_stock st join public.bk_products p on p.id = st.product_id where st.release_id = rl.id)) r
                 from public.bk_releases rl where rl.status <> 'draft' order by rl.opens_at desc limit 8) rr),
    'customers', jsonb_build_object(
      -- of the people who ordered in the last 28 days, how many had ordered from an earlier release too
      'ordering_28', (select count(distinct profile_id) from public.bk_orders where status <> 'cancelled' and profile_id is not null
                       and (created_at at time zone 'America/New_York')::date between y - 27 and y),
      'returning_28', (select count(distinct o.profile_id) from public.bk_orders o where o.status <> 'cancelled' and o.profile_id is not null
                       and (o.created_at at time zone 'America/New_York')::date between y - 27 and y
                       and exists (select 1 from public.bk_orders e where e.profile_id = o.profile_id and e.status <> 'cancelled' and e.release_id <> o.release_id and e.created_at < o.created_at)),
      'ever', (select count(distinct profile_id) from public.bk_orders where status <> 'cancelled' and profile_id is not null),
      'two_plus_releases', (select count(*) from (select profile_id from public.bk_orders where status <> 'cancelled' and profile_id is not null
                       group by profile_id having count(distinct release_id) >= 2) x))
  );
  -- the marketing plan's KPIs (marketing/plan/kpis.md), defined at the end of this file
  out := out || jsonb_build_object('kpis', public.bk_kpi_json(y));
  -- plain-language flags the report leads with
  out := out || jsonb_build_object('flags', public.bk_feed_flags(out));
  return out;
end $$;

create or replace function public.bk_feed_flags(f jsonb) returns jsonb
language plpgsql immutable as $$
declare fl jsonb := '[]'::jsonb; e jsonb := f->'last_7'->'email'; r jsonb;
begin
  if (f->'status'->>'last_page_view') is null then
    fl := fl || jsonb_build_array(jsonb_build_object('level','info','code','no_traffic_yet','text','No site visits recorded yet.'));
  elsif (f->'status'->>'last_page_view')::timestamptz < (f->>'generated_at')::timestamptz - interval '48 hours' then
    fl := fl || jsonb_build_array(jsonb_build_object('level','warn','code','tracking_quiet','text','No site visits in the last 48 hours: the site or its tracking may be down.'));
  end if;
  if coalesce((e->>'delivered')::int, 0) >= 20 and (e->>'bounced')::numeric / greatest((e->>'sent')::numeric, 1) > 0.02 then
    fl := fl || jsonb_build_array(jsonb_build_object('level','warn','code','bounces','text','Email bounces passed 2% of sends this week.'));
  end if;
  if coalesce((e->>'complained')::int, 0) > 0 then
    fl := fl || jsonb_build_array(jsonb_build_object('level','warn','code','complaints','text','Someone marked an email as spam this week.'));
  end if;
  if coalesce((f->'kpis'->'compliance'->>'out_of_state_signups_7')::int, 0) + coalesce((f->'kpis'->'compliance'->>'out_of_state_orders_28')::int, 0) > 0 then
    fl := fl || jsonb_build_array(jsonb_build_object('level','warn','code','out_of_state',
      'text','Someone outside New York signed up or ordered. Home processor sales must stay in New York (compliance check C5).'));
  end if;
  for r in select * from jsonb_array_elements(f->'releases') loop
    if r->>'status' = 'open' and (r->>'sold_out_at') is not null then
      fl := fl || jsonb_build_array(jsonb_build_object('level','good','code','sold_out','text', 'The open release ' || (r->>'title') || ' is sold out.'));
    end if;
  end loop;
  return fl;
end $$;

revoke all on function public.bk_day_totals(date, date), public.bk_feed_json(date), public.bk_feed_flags(jsonb) from public, anon, authenticated;
-- the service role (the scheduled feed function) and staff read the feed; customers and strangers can't
create or replace function public.bk_feed_for_staff(p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.bk_is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  return public.bk_feed_json(p_day);
end $$;
revoke all on function public.bk_feed_for_staff(date) from public, anon;
grant execute on function public.bk_feed_for_staff(date) to authenticated;

-- ── Social account tokens that rotate (Instagram long-lived token, TikTok refresh token) ──────────────────
-- Written and read only by the service role (bk-social-pull). No policy, no grant: accounts and strangers can't see it.
create table if not exists public.bk_social_tokens (
  network    text primary key check (network in ('instagram','tiktok')),
  token      text not null,
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.bk_social_tokens enable row level security;
revoke all on public.bk_social_tokens from anon, authenticated;

-- ── Daily housekeeping: store yesterday's summary, drop old salts and raw rows ────────────────────────────
create or replace function public.bk_analytics_daily() returns jsonb
language plpgsql security definer set search_path = public as $$
declare y date := (now() at time zone 'America/New_York')::date - 1; f jsonb;
begin
  f := public.bk_feed_json(y);
  insert into public.bk_daily_metrics (day, data) values (y, f)
    on conflict (day) do update set data = excluded.data, built_at = now();
  delete from public.bk_salts where day < (now() at time zone 'America/New_York')::date;      -- yesterday's salt is gone for good
  delete from public.bk_page_views where at < now() - interval '400 days';
  delete from public.bk_email_events where at < now() - interval '120 days';
  return f;
end $$;
revoke all on function public.bk_analytics_daily() from public, anon, authenticated;

-- ── The public bucket the feed file is written to (totals only, at an unguessable path) ───────────────────
insert into storage.buckets (id, name, public) values ('bk-reports', 'bk-reports', true) on conflict (id) do nothing;
-- no insert or update policy for anon or authenticated: only the service role (the feed function) writes here

-- the scheduled functions run as the service role
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.bk_feed_json(date), public.bk_analytics_daily() to service_role;
    grant select, insert, update on public.bk_email_events, public.bk_social_daily, public.bk_social_tokens to service_role;
    grant usage on sequence public.bk_email_events_id_seq to service_role;
  end if;
end $$;

-- ══ Marketing plan KPIs (marketing/plan/kpis.md) ══════════════════════════════════════════════════════════
-- Neighborhood comes from the 5-digit ZIP a person gives when they join, reduced at once to a segment.
-- The ZIP itself is not copied into analytics; only the segment and whether it is in New York.
create or replace function public.bk_zip_segment(p_zip text, p_content text default null) returns text
language sql immutable as $$
  select case
    when p_zip is null or p_zip !~ '^[0-9]{5}$' then 'unknown'
    when p_zip = '10025' then case when lower(coalesce(p_content, '')) = 'wh' then 'wh' else 'uws' end   -- spans UWS and Morningside
    when p_zip in ('10023','10024','10069') then 'uws'
    when p_zip in ('10021','10028','10065','10075','10128') then 'ues'
    when p_zip in ('10027','10031') then 'wh'
    when p_zip in ('10026','10030','10037','10039') then 'harlem'
    when left(p_zip, 2) in ('10','11','12','13','14') or p_zip in ('00501','00544','06390') then 'other_ny'
    else 'out_of_state' end
$$;

-- one row per sign-up and per site order: segment and campaign tags only, never a ZIP, name or address
create table if not exists public.bk_attribution (
  kind         text not null check (kind in ('signup','order')),
  ref_id       uuid not null,                 -- the profile id for a sign-up, the order id for an order
  at           timestamptz not null default now(),
  day          date not null default (now() at time zone 'America/New_York')::date,
  segment      text not null default 'unknown' check (segment in ('uws','ues','wh','harlem','other_ny','out_of_state','unknown')),
  utm_source   text check (utm_source is null or utm_source ~ '^[a-z0-9][a-z0-9_.-]{0,59}$'),
  utm_medium   text check (utm_medium is null or utm_medium ~ '^[a-z0-9][a-z0-9_.-]{0,59}$'),
  utm_campaign text check (utm_campaign is null or utm_campaign ~ '^[a-z0-9][a-z0-9_.-]{0,79}$'),
  utm_content  text check (utm_content is null or utm_content ~ '^[a-z0-9][a-z0-9_.-]{0,59}$'),
  first_order  boolean,                       -- orders only: the person's first order that wasn't cancelled
  primary key (kind, ref_id)
);
create index if not exists bk_attribution_day on public.bk_attribution (day);

-- what was spent on marketing, typed in by staff (unit costs come from bk_products.cost_cents)
create table if not exists public.bk_marketing_spend (
  id          bigserial primary key,
  day         date not null,
  channel     text not null check (channel ~ '^[a-z0-9][a-z0-9_.-]{0,39}$'),   -- same words as utm_source
  cents       integer not null check (cents between 0 and 10000000),
  note        text check (note is null or char_length(note) <= 120),
  created_at  timestamptz not null default now()
);
alter table public.bk_attribution     enable row level security;
alter table public.bk_marketing_spend enable row level security;
revoke all on public.bk_attribution, public.bk_marketing_spend from anon, authenticated;
create policy bk_spend_staff      on public.bk_marketing_spend for all to authenticated using (public.bk_is_staff()) with check (public.bk_is_staff());
grant select, insert, update, delete on public.bk_marketing_spend to authenticated;
grant usage on sequence public.bk_marketing_spend_id_seq to authenticated;

create or replace function public.bk_clean_tag(p text, n int) returns text language sql immutable as $$
  select case when lower(p) ~ ('^[a-z0-9][a-z0-9_.-]{0,' || (n - 1) || '}$') then lower(p) end
$$;

-- sign-up: the site passes {zip, utm:{source,medium,campaign,content}} as bk_attr in the sign-up metadata
create or replace function public.bk_signup_attr() returns trigger
language plpgsql security definer set search_path = public as $$
declare a jsonb;
begin
  if new.role <> 'customer' then return new; end if;
  select raw_user_meta_data->'bk_attr' into a from auth.users where id = new.id;
  a := coalesce(a, '{}'::jsonb);
  insert into public.bk_attribution (kind, ref_id, segment, utm_source, utm_medium, utm_campaign, utm_content)
  values ('signup', new.id, public.bk_zip_segment(a->>'zip', a->'utm'->>'content'),
          public.bk_clean_tag(a->'utm'->>'source', 60), public.bk_clean_tag(a->'utm'->>'medium', 60),
          public.bk_clean_tag(a->'utm'->>'campaign', 80), public.bk_clean_tag(a->'utm'->>'content', 60))
  on conflict do nothing;
  return new;
exception when others then return new;   -- analytics never blocks a sign-up
end $$;
drop trigger if exists bk_profiles_attr on public.bk_profiles;
create trigger bk_profiles_attr after insert on public.bk_profiles for each row execute function public.bk_signup_attr();

-- order: the site calls this right after bk_place_order with the visit's campaign tags
create or replace function public.bk_attribute_order(p_order uuid, p_utm jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare o public.bk_orders; seg text;
begin
  select * into o from public.bk_orders where id = p_order;
  if o.id is null or o.profile_id is distinct from auth.uid() or o.created_at < now() - interval '1 hour' then return; end if;
  select segment into seg from public.bk_attribution where kind = 'signup' and ref_id = o.profile_id;
  insert into public.bk_attribution (kind, ref_id, day, segment, utm_source, utm_medium, utm_campaign, utm_content, first_order)
  values ('order', o.id, (o.created_at at time zone 'America/New_York')::date, coalesce(seg, 'unknown'),
          public.bk_clean_tag(p_utm->>'source', 60), public.bk_clean_tag(p_utm->>'medium', 60),
          public.bk_clean_tag(p_utm->>'campaign', 80), public.bk_clean_tag(p_utm->>'content', 60),
          not exists (select 1 from public.bk_orders e where e.profile_id = o.profile_id and e.id <> o.id
                      and e.status <> 'cancelled' and e.created_at < o.created_at))
  on conflict do nothing;
end $$;
revoke all on function public.bk_attribute_order(uuid, jsonb) from public, anon;
grant execute on function public.bk_attribute_order(uuid, jsonb) to authenticated;

create or replace function public.bk_count_by(p_kind text, p_col text, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  execute format('select coalesce(jsonb_object_agg(k, n), ''{}''::jsonb) from (
                    select coalesce(%I, ''none'') k, count(*) n from public.bk_attribution
                    where kind = $1 and day between $2 and $3
                      and (kind <> ''signup'' or ref_id in (select id from public.bk_profiles where role = ''customer''))
                    group by 1) x', p_col)
    into r using p_kind, p_from, p_to;
  return r;
end $$;

create or replace function public.bk_count_by_first(p_kind text, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (
    select coalesce(utm_source, 'none') k, count(*) n from public.bk_attribution
    where kind = p_kind and first_order and day between p_from and p_to group by 1) x
$$;

create or replace function public.bk_kpi_json(y date) returns jsonb
language sql stable security definer set search_path = public as $$
  with wk as (select date_trunc('week', y)::date mon, date_trunc('month', y)::date m1)
  select jsonb_build_object(
    'week_to_date', public.bk_day_totals((select mon from wk), y),
    'signups', jsonb_build_object(                                   -- KPI 1 to 3
      'yesterday', (select count(*) from public.bk_attribution where kind = 'signup' and day = y and ref_id in (select id from public.bk_profiles where role = 'customer')),
      'week_to_date', (select count(*) from public.bk_attribution where kind = 'signup' and day between (select mon from wk) and y and ref_id in (select id from public.bk_profiles where role = 'customer')),
      'total', (select count(*) from public.bk_attribution where kind = 'signup' and ref_id in (select id from public.bk_profiles where role = 'customer')),
      'by_segment_7', public.bk_count_by('signup', 'segment', y - 6, y),
      'by_segment_all', public.bk_count_by('signup', 'segment', '2000-01-01', y),
      'by_source_7', public.bk_count_by('signup', 'utm_source', y - 6, y),
      'by_source_all', public.bk_count_by('signup', 'utm_source', '2000-01-01', y)),
    'social_visits', jsonb_build_object(                             -- KPI 7: visits that arrived from a social link
      'yesterday', (select count(distinct coalesce(visitor, id::text)) from public.bk_page_views where day = y and entry and utm_medium = 'social'),
      'last_7', (select count(distinct coalesce(visitor, id::text) || day::text) from public.bk_page_views where day between y - 6 and y and entry and utm_medium = 'social')),
    'email_28', (select coalesce(jsonb_agg(jsonb_build_object(        -- KPI 4 and 5, per campaign tag
        'campaign', campaign, 'delivered', d,
        'click_rate', round(c::numeric / nullif(d, 0), 4), 'open_rate', round(op::numeric / nullif(d, 0), 4),
        'unsub_rate', round(u::numeric / nullif(d, 0), 4), 'complaint_rate', round(cp::numeric / nullif(d, 0), 4)) order by campaign), '[]'::jsonb)
      from (select campaign,
                   count(distinct email_id) filter (where kind = 'delivered') d, count(distinct email_id) filter (where kind = 'clicked') c,
                   count(distinct email_id) filter (where kind = 'opened') op, count(distinct email_id) filter (where kind = 'unsubscribed') u,
                   count(distinct email_id) filter (where kind = 'complained') cp
            from public.bk_email_events where day between y - 27 and y group by campaign) e),
    'social_engagement_7', (select coalesce(jsonb_object_agg(network, jsonb_build_object(   -- KPI 8
        'reach', r, 'saves', sv, 'shares', sh, 'rate', round((sv + sh)::numeric / nullif(r, 0), 4))), '{}'::jsonb)
      from (select network, sum(reach) r, sum(coalesce(saves, 0)) sv, sum(coalesce(shares, 0)) sh
            from public.bk_social_daily where day between y - 6 and y group by network having sum(reach) > 0) s),
    'releases', (select coalesce(jsonb_agg(x order by x->>'opens_at' desc), '[]'::jsonb) from (       -- KPI 9 to 16
      select jsonb_build_object(
        'week_of', rl.week_of, 'title', rl.title, 'opens_at', rl.opens_at,
        'units_total', ut, 'units_sold', us,
        'sell_through', round(us::numeric / nullif(ut, 0), 4),
        'hours_to_sell_out', case when us >= ut and ut > 0 then round(extract(epoch from (lo - rl.opens_at)) / 3600.0, 1) end,
        'orders', n, 'aov_cents', case when n > 0 then booked / n end,
        'first_time_buyers', ft, 'list_at_open', lst, 'waitlist_conversion', round(ft::numeric / nullif(lst, 0), 4),
        'buyers', b, 'repeat_rate', round(rp::numeric / nullif(b, 0), 4),
        'no_show_rate', round(ns::numeric / nullif(n, 0), 4),
        'unit_costs_known', uc_known, 'unit_cost_cents', uc, 'spend_cents', sp,
        'contribution_cents', case when uc_known then booked - uc - sp end,
        'sold_out_taps', taps) x
      from public.bk_releases rl
      cross join lateral (select
          (select coalesce(sum(qty_total), 0) from public.bk_release_items where release_id = rl.id) ut,
          (select coalesce(sum(oi.qty), 0) from public.bk_order_items oi join public.bk_orders o on o.id = oi.order_id where o.release_id = rl.id and o.status <> 'cancelled') us,
          (select max(o.created_at) from public.bk_orders o where o.release_id = rl.id and o.status <> 'cancelled') lo,
          (select count(*) from public.bk_orders o where o.release_id = rl.id and o.status <> 'cancelled') n,
          (select count(*) from public.bk_orders o where o.release_id = rl.id and o.status = 'no_show') ns,
          (select coalesce(sum(total_cents), 0) from public.bk_orders o where o.release_id = rl.id and o.status <> 'cancelled') booked,
          (select count(distinct o.profile_id) from public.bk_orders o where o.release_id = rl.id and o.status <> 'cancelled' and o.profile_id is not null) b,
          (select count(distinct o.profile_id) from public.bk_orders o where o.release_id = rl.id and o.status <> 'cancelled' and o.profile_id is not null
             and not exists (select 1 from public.bk_orders e join public.bk_releases er on er.id = e.release_id
                             where e.profile_id = o.profile_id and e.status <> 'cancelled' and er.opens_at < rl.opens_at)) ft,
          (select coalesce(sum(change), 0) from public.bk_list_changes where at <= rl.opens_at) lst,
          -- buyers of this release who bought in at least 2 of the last 4 releases (this one included)
          (select count(*) from (select o.profile_id from public.bk_orders o
             where o.status <> 'cancelled' and o.profile_id is not null and o.profile_id in
                   (select profile_id from public.bk_orders where release_id = rl.id and status <> 'cancelled')
               and o.release_id in (select id from public.bk_releases where status <> 'draft' and opens_at <= rl.opens_at order by opens_at desc limit 4)
             group by o.profile_id having count(distinct o.release_id) >= 2) q) rp,
          (select coalesce(bool_and(p.cost_cents is not null), false) from public.bk_order_items oi join public.bk_orders o on o.id = oi.order_id
             join public.bk_products p on p.id = oi.product_id where o.release_id = rl.id and o.status <> 'cancelled') uc_known,
          (select coalesce(sum(oi.qty * p.cost_cents), 0) from public.bk_order_items oi join public.bk_orders o on o.id = oi.order_id
             join public.bk_products p on p.id = oi.product_id where o.release_id = rl.id and o.status <> 'cancelled') uc,
          (select coalesce(sum(cents), 0) from public.bk_marketing_spend where day between rl.week_of and rl.week_of + 6) sp,
          (select count(*) from public.bk_page_views where kind = 'sold_out_tap' and at between rl.opens_at and rl.closes_at) taps) m
      where rl.status <> 'draft' order by rl.opens_at desc limit 8) rr),
    'month_to_date', jsonb_build_object(                             -- KPI 17 and 19
      'spend_by_channel', (select coalesce(jsonb_object_agg(channel, c), '{}'::jsonb) from
          (select channel, sum(cents) c from public.bk_marketing_spend where day between (select m1 from wk) and y group by 1) s),
      'first_time_buyers_by_source', public.bk_count_by_first('order', (select m1 from wk), y),
      'cac_cents', (select coalesce(jsonb_object_agg(channel, case when f > 0 then c / f end), '{}'::jsonb) from
          (select s.channel, sum(s.cents) c,
                  (select count(*) from public.bk_attribution a where a.kind = 'order' and a.first_order and a.utm_source = s.channel
                     and a.day between (select m1 from wk) and y) f
           from public.bk_marketing_spend s where s.day between (select m1 from wk) and y group by s.channel) z)),
    'compliance', jsonb_build_object(                                -- C5: home processor sales stay in New York
      'out_of_state_signups_7', (select count(*) from public.bk_attribution where kind = 'signup' and segment = 'out_of_state' and day between y - 6 and y and ref_id in (select id from public.bk_profiles where role = 'customer')),
      'out_of_state_orders_28', (select count(*) from public.bk_attribution where kind = 'order' and segment = 'out_of_state' and day between y - 27 and y))
  )
$$;

revoke all on function public.bk_kpi_json(date), public.bk_count_by(text, text, date, date),
                       public.bk_count_by_first(text, date, date), public.bk_signup_attr() from public, anon, authenticated;
