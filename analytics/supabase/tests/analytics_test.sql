-- Runs after local_stub.sql, the core migration and the analytics migration. Raises on any failure.
\set ON_ERROR_STOP on
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@example.test', '{"full_name":"Owner"}'),
  ('00000000-0000-0000-0000-00000000000b', 'ana@example.test',   '{"full_name":"Ana","bk_attr":{"zip":"10024","utm":{"source":"instagram","medium":"social","campaign":"bio","content":"uws"}}}'),
  ('00000000-0000-0000-0000-00000000000c', 'ben@example.test',   '{"full_name":"Ben","bk_attr":{"zip":"33480","utm":{"source":"<script>","medium":"social"}}}');
update public.bk_profiles set role = 'owner' where email = 'owner@example.test';
insert into public.bk_products (id, slug, name, category, price_cents, cost_cents) values
  ('10000000-0000-0000-0000-000000000001', 'country-sourdough', 'Country sourdough', 'sourdough', 1400, 210);
insert into public.bk_releases (id, week_of, title, status, opens_at, closes_at) values
  ('20000000-0000-0000-0000-000000000001', date_trunc('week', now() - interval '14 days')::date, 'Week one', 'closed', now() - interval '15 days', now() - interval '13 days'),
  ('20000000-0000-0000-0000-000000000002', date_trunc('week', now())::date, 'Week three', 'open', now() - interval '3 days', now() + interval '2 days');
insert into public.bk_release_items (id, release_id, product_id, qty_total, per_customer_limit) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 4, 2),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 3, 2);
insert into public.bk_pickup_slots (id, release_id, starts_at, ends_at, capacity) values
  ('40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', now() - interval '12 days', now() - interval '12 days' + interval '1 hour', 10),
  ('40000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', now() + interval '3 days', now() + interval '3 days 1 hour', 10);

-- list changes: Ana opts in, then out, then in; Ben opts in
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
update public.bk_profiles set email_opt_in = true where id = auth.uid();
update public.bk_profiles set email_opt_in = false where id = auth.uid();
update public.bk_profiles set email_opt_in = true where id = auth.uid();
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
update public.bk_profiles set email_opt_in = true where id = auth.uid();
reset role;
do $$ declare n int; s int; begin
  select count(*), sum(change) into n, s from public.bk_list_changes;
  if n <> 4 or s <> 2 then raise exception 'FAIL list changes n=% net=%', n, s; end if;
  raise notice 'PASS list changes counted without names (4 changes, net +2)';
end $$;

-- orders: as the database owner, backdate an order in the closed release; Ana and Ben order this week
insert into public.bk_orders (id, profile_id, release_id, slot_id, status, subtotal_cents, total_cents, created_at)
  values ('50000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-000000000001',
          '40000000-0000-0000-0000-000000000001', 'picked_up', 2800, 2800, now() - interval '14 days');
insert into public.bk_order_items (order_id, release_item_id, product_id, name, qty, unit_price_cents)
  values ('50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Country sourdough', 2, 1400);
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select public.bk_place_order('20000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000002', '[{"release_item_id":"30000000-0000-0000-0000-000000000002","qty":2}]');
select public.bk_attribute_order((select id from public.bk_orders where profile_id = auth.uid() and release_id = '20000000-0000-0000-0000-000000000002'),
                                 '{"source":"oven","medium":"email","campaign":"drop-20261213"}');
-- someone else's order can't be tagged
select public.bk_attribute_order('50000000-0000-0000-0000-000000000001', '{"source":"x"}');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
select public.bk_place_order('20000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000002', '[{"release_item_id":"30000000-0000-0000-0000-000000000002","qty":1}]');
reset role;
-- move this week's orders to yesterday so they land in the "yesterday" totals
update public.bk_orders set created_at = now() - interval '1 day' where release_id = '20000000-0000-0000-0000-000000000002';
update public.bk_attribution set day = (now() at time zone 'America/New_York')::date - 1;
update public.bk_products set cost_cents = 210;

-- page views: a visitor from Instagram, the same visitor again, a GPC visitor, a bot, a staff member
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select set_config('request.headers', '{"user-agent":"Mozilla/5.0 (iPhone)","x-forwarded-for":"203.0.113.7, 10.0.0.1"}', false);
select public.bk_track('week', 'pageview', 'www.instagram.com', '{"source":"instagram","medium":"social","campaign":"launch"}', 'mobile');
select public.bk_track('join', 'pageview', null, '{}', 'mobile');
select public.bk_track('order-BK-2612-0001', 'pageview', null, '{}', 'mobile');
select public.bk_track('week', 'bag_add', null, '{}', 'mobile');
select public.bk_track('week', 'sold_out_tap', null, '{}', 'mobile');
select set_config('request.headers', '{"user-agent":"Mozilla/5.0 (Mac)","x-forwarded-for":"198.51.100.2","sec-gpc":"1"}', false);
select public.bk_track('story', 'pageview', 'google.com', '{}', 'desktop');
select set_config('request.headers', '{"user-agent":"Googlebot/2.1","x-forwarded-for":"66.249.66.1"}', false);
select public.bk_track('week', 'pageview', null, '{}', 'desktop');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select set_config('request.headers', '{"user-agent":"Mozilla/5.0 (Windows)","x-forwarded-for":"192.0.2.9"}', false);
select public.bk_track('week', 'pageview', null, '{}', 'desktop');
-- a customer can't read raw page views, salts or the feed
do $$ begin
  begin perform count(*) from public.bk_page_views; raise exception 'FAIL page views readable';
  exception when insufficient_privilege then raise notice 'PASS raw page views hidden from accounts'; end;
  begin perform count(*) from public.bk_salts; raise exception 'FAIL salts readable';
  exception when insufficient_privilege then raise notice 'PASS salts hidden'; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ begin
  perform public.bk_feed_for_staff(); raise exception 'FAIL customer read feed';
exception when insufficient_privilege then raise notice 'PASS feed is staff only'; end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$ declare f jsonb; begin
  f := public.bk_feed_for_staff((now() at time zone 'America/New_York')::date);   -- "yesterday" = today for the page view checks
  raise notice 'PASS owner reads the feed (% keys)', (select count(*) from jsonb_object_keys(f));
end $$;
reset role;

do $$ declare n int; v int; nul int; r text; ip int; begin
  select count(*), count(distinct visitor), count(*) filter (where visitor is null) into n, v, nul from public.bk_page_views;
  if n <> 6 or v <> 1 or nul <> 1 then raise exception 'FAIL page views n=% visitors=% untracked=%', n, v, nul; end if;
  select string_agg(route, ',' order by id) into r from public.bk_page_views;
  if r <> 'week,join,order,week,week,story' then raise exception 'FAIL routes %', r; end if;
  select count(*) into ip from public.bk_page_views where row_to_json(bk_page_views)::text ~ '203\.0\.113|iPhone|BK-2612';
  if ip <> 0 then raise exception 'FAIL IP, browser or order code stored'; end if;
  raise notice 'PASS page views: bot and staff skipped, GPC counted without an id, no IP, browser or order code stored';
end $$;

-- email events and social numbers, as the feed functions would write them
insert into public.bk_email_events (at, day, kind, email_id, campaign, svix_id) values
  (now() - interval '1 day', (now() at time zone 'America/New_York')::date - 1, 'sent', 'e1', 'whats-in-the-oven-2027-01', 'm1'),
  (now() - interval '1 day', (now() at time zone 'America/New_York')::date - 1, 'delivered', 'e1', 'whats-in-the-oven-2027-01', 'm2'),
  (now() - interval '1 day', (now() at time zone 'America/New_York')::date - 1, 'opened', 'e1', 'whats-in-the-oven-2027-01', 'm3'),
  (now() - interval '1 day', (now() at time zone 'America/New_York')::date - 1, 'opened', 'e1', 'whats-in-the-oven-2027-01', 'm4'),
  (now() - interval '1 day', (now() at time zone 'America/New_York')::date - 1, 'sent', 'e2', 'whats-in-the-oven-2027-01', 'm5'),
  (now() - interval '1 day', (now() at time zone 'America/New_York')::date - 1, 'bounced', 'e2', 'whats-in-the-oven-2027-01', 'm6');
insert into public.bk_social_daily (day, network, followers, reach) values
  ((now() at time zone 'America/New_York')::date - 9, 'instagram', 120, 300),
  ((now() at time zone 'America/New_York')::date - 1, 'instagram', 151, 410);

do $$ declare f jsonb; y jsonb; rel jsonb; k jsonb; begin
  f := public.bk_analytics_daily();
  y := f->'yesterday';
  if (y->>'orders')::int <> 2 or (y->>'units')::int <> 3 or (y->>'booked_cents')::int <> 4200 then raise exception 'FAIL yesterday orders %', y; end if;
  if (y->'email'->>'opened')::int <> 1 or (y->'email'->>'bounced')::int <> 1 then raise exception 'FAIL email unique counts %', y->'email'; end if;
  if (f->'list'->>'size')::int <> 2 then raise exception 'FAIL list size %', f->'list'; end if;
  select r into rel from jsonb_array_elements(f->'releases') r where r->>'title' = 'Week three';
  if (rel->>'units_reserved')::int <> 3 or (rel->>'sold_out_at') is null then raise exception 'FAIL release ledger %', rel; end if;
  if (f->'customers'->>'returning_28')::int <> 1 or (f->'customers'->>'two_plus_releases')::int <> 1 then raise exception 'FAIL repeat %', f->'customers'; end if;
  if (f->'social'->'instagram'->>'followers_7d_ago')::int <> 120 then raise exception 'FAIL social %', f->'social'; end if;
  if not exists (select 1 from jsonb_array_elements(f->'flags') x where x->>'code' = 'sold_out') then raise exception 'FAIL flags %', f->'flags'; end if;
  if (select count(*) from public.bk_daily_metrics) <> 1 then raise exception 'FAIL daily snapshot not stored'; end if;
  if (select count(*) from public.bk_salts where day < (now() at time zone 'America/New_York')::date) <> 0 then raise exception 'FAIL old salt kept'; end if;
  if f::text ~ '(ana|ben|owner)@example' then raise exception 'FAIL feed carries an email address'; end if;
  raise notice 'PASS feed: orders 2, units 3, booked $42, unique opens 1, list 2, sell-through 3 of 3 (sold out), 1 returning customer, followers +31 in 7 days, no addresses';
  -- marketing plan KPIs
  k := f->'kpis';
  if (k->'signups'->>'total')::int <> 2 or (k->'signups'->'by_segment_7'->>'uws')::int <> 1 or (k->'signups'->'by_segment_7'->>'out_of_state')::int <> 1
     or (k->'signups'->'by_source_7'->>'instagram')::int <> 1 or (k->'signups'->'by_source_7'->>'none')::int <> 1 then raise exception 'FAIL signups %', k->'signups'; end if;
  if (select count(*) from public.bk_attribution where kind = 'order') <> 1
     or (select first_order from public.bk_attribution where kind = 'order') then raise exception 'FAIL order tagging'; end if;
  select r into rel from jsonb_array_elements(k->'releases') r where r->>'title' = 'Week three';
  if (rel->>'sell_through')::numeric <> 1 or (rel->>'hours_to_sell_out')::numeric not between 47.9 and 48.1 or (rel->>'aov_cents')::int <> 2100
     or (rel->>'first_time_buyers')::int <> 1 or (rel->>'repeat_rate')::numeric <> 0.5 or (rel->>'unit_cost_cents')::int <> 630
     or (rel->>'contribution_cents')::int <> 4200 - 630 - (rel->>'spend_cents')::int or (rel->>'sold_out_taps')::int <> 1
  then raise exception 'FAIL release KPIs %', rel; end if;
  if (k->'compliance'->>'out_of_state_signups_7')::int <> 1 or not exists (select 1 from jsonb_array_elements(f->'flags') x where x->>'code' = 'out_of_state')
  then raise exception 'FAIL compliance %', k->'compliance'; end if;
  if f::text ~ '(10024|33480|script)' then raise exception 'FAIL feed carries a ZIP or a raw tag'; end if;
  raise notice 'PASS KPIs: sign-ups by segment and source (ZIP not kept, bad tag dropped), order tagged by its owner only, sell-through 100%%, sold out in 48 h, AOV $21, 1 first-time buyer, repeat 50%%, contribution after unit costs, out-of-state flag';
  raise notice 'FEED %', f::text;
end $$;
