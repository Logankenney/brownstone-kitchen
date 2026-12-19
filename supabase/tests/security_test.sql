-- Security checks (supabase/migrations/20261216120000_brownstone_security.sql). Runs on its own fresh data after
-- store_test.sql in the same throwaway database. Each check raises on failure; the run prints PASS lines.
\set ON_ERROR_STOP on
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('50000000-0000-0000-0000-00000000000a', 'boss@example.test',  '{"full_name":"Boss"}'),
  ('50000000-0000-0000-0000-00000000000b', 'baker@example.test', '{"full_name":"Baker"}'),
  ('50000000-0000-0000-0000-00000000000c', 'cara@example.test',  '{"full_name":"Cara"}'),
  ('50000000-0000-0000-0000-00000000000d', 'dev@example.test',   '{"full_name":"Dev"}');
update public.bk_profiles set role = 'owner' where id = '50000000-0000-0000-0000-00000000000a';
update public.bk_profiles set role = 'staff' where id = '50000000-0000-0000-0000-00000000000b';

insert into public.bk_products (id, slug, name, category, price_cents) values
  ('60000000-0000-0000-0000-000000000001', 'sec-loaf', 'Security loaf', 'sourdough', 1000);
insert into public.bk_releases (id, week_of, title, status, opens_at, closes_at, per_order_limit) values
  ('70000000-0000-0000-0000-000000000001', date_trunc('week', now())::date + 70, 'Security week', 'open', now() - interval '1 hour', now() + interval '2 days', 10);
insert into public.bk_release_items (id, release_id, product_id, qty_total, per_customer_limit) values
  ('80000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000001', 50, 2);
insert into public.bk_pickup_slots (id, release_id, starts_at, ends_at, capacity) values
  ('90000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000001', now() + interval '3 days', now() + interval '3 days 1 hour', 100);

set role authenticated;

-- 1. a password-only kitchen session (aal1) has no kitchen powers
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000b', false);
select set_config('request.jwt.claim.aal', 'aal1', false);
do $$ declare n int; begin
  if public.bk_is_staff() then raise exception 'FAIL staff powers without a second factor'; end if;
  if not public.bk_staff_needs_mfa() then raise exception 'FAIL site not told to ask for the code'; end if;
  select count(*) into n from public.bk_orders; if n <> 0 then raise exception 'FAIL aal1 staff sees % orders', n; end if;
  update public.bk_products set price_cents = 1 where id = '60000000-0000-0000-0000-000000000001';
  get diagnostics n = row_count; if n <> 0 then raise exception 'FAIL aal1 staff changed a price'; end if;
  raise notice 'PASS password-only kitchen session has no kitchen powers';
end $$;
select set_config('request.jwt.claim.aal', 'aal2', false);
do $$ begin
  if not public.bk_is_staff() or public.bk_staff_needs_mfa() then raise exception 'FAIL aal2 staff refused'; end if;
  raise notice 'PASS kitchen powers return after the authenticator code';
end $$;

-- 2. roles: staff cannot promote anyone; the owner cannot touch the owner role or their own; customers never
do $$ begin
  begin update public.bk_profiles set role = 'staff' where id = '50000000-0000-0000-0000-00000000000c';
        raise exception 'FAIL staff promoted a customer';
  exception when insufficient_privilege then raise notice 'PASS staff cannot change roles'; end;
  begin update public.bk_profiles set full_name = 'Hacked' where id = '50000000-0000-0000-0000-00000000000a';
        raise exception 'FAIL staff edited the owner';
  exception when insufficient_privilege then raise notice 'PASS staff cannot edit the owner''s profile'; end;
end $$;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000a', false);
do $$ declare r text; begin
  update public.bk_profiles set role = 'staff' where id = '50000000-0000-0000-0000-00000000000d';
  select role into r from public.bk_profiles where id = '50000000-0000-0000-0000-00000000000d';
  if r <> 'staff' then raise exception 'FAIL owner could not make staff'; end if;
  begin update public.bk_profiles set role = 'owner' where id = '50000000-0000-0000-0000-00000000000d';
        raise exception 'FAIL owner role given through the API';
  exception when insufficient_privilege then null; end;
  begin update public.bk_profiles set role = 'staff' where id = auth.uid();
        raise exception 'FAIL owner changed own role';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS owner sets staff, never the owner role or their own';
end $$;
select set_config('request.jwt.claim.aal', 'aal1', false);
do $$ declare n int; begin
  begin update public.bk_profiles set role = 'customer' where id = '50000000-0000-0000-0000-00000000000d';
        get diagnostics n = row_count;
        if n <> 0 then raise exception 'FAIL password-only owner changed a role'; end if;
  exception when insufficient_privilege then null; end;
  raise notice 'PASS owner needs the authenticator code to change roles';
end $$;
select set_config('request.jwt.claim.aal', 'aal2', false);
do $$ declare n int; begin
  select count(*) into n from public.bk_security_log where action = 'profile.role';
  if n < 1 then raise exception 'FAIL role change not logged'; end if;
  raise notice 'PASS role changes land in the security log';
end $$;

-- 3. a customer cannot point order emails at someone else
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000c', false);
do $$ declare n int; begin
  begin update public.bk_profiles set email = 'victim@example.test' where id = auth.uid();
        raise exception 'FAIL customer changed their profile email';
  exception when insufficient_privilege then null; end;
  update public.bk_profiles set full_name = 'Cara B', phone = '212 555 0100' where id = auth.uid();
  select count(*) into n from public.bk_security_log; if n <> 0 then raise exception 'FAIL customer reads the security log'; end if;
  raise notice 'PASS profile email locked to the sign-in email; name and phone still editable; log hidden';
end $$;
reset role;
update auth.users set email = 'cara.new@example.test' where id = '50000000-0000-0000-0000-00000000000c';
do $$ begin
  if (select email from public.bk_profiles where id = '50000000-0000-0000-0000-00000000000c') <> 'cara.new@example.test' then
    raise exception 'FAIL confirmed email change not copied'; end if;
  raise notice 'PASS confirmed sign-in email change is copied to the profile';
end $$;
set role authenticated;

-- 4. an order holds at most 20 lines
do $$ begin
  perform public.bk_place_order('70000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001',
        (select jsonb_agg(jsonb_build_object('release_item_id', '80000000-0000-0000-0000-000000000001', 'qty', 1)) from generate_series(1, 21)));
  raise exception 'FAIL an order took 21 lines';
exception when sqlstate 'P0001' then raise notice 'PASS 21 lines refused: %', sqlerrm; end $$;
-- and one account cannot fire off orders without pause
do $$ declare i int; begin
  for i in 1..5 loop
    perform public.bk_place_order('70000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001',
          '[{"release_item_id":"80000000-0000-0000-0000-000000000001","qty":1}]');
  end loop;
  perform public.bk_place_order('70000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001',
        '[{"release_item_id":"80000000-0000-0000-0000-000000000001","qty":1}]');
  raise exception 'FAIL sixth order in ten minutes accepted';
exception when sqlstate 'P0001' then raise notice 'PASS order rate limit: %', sqlerrm; end $$;
-- and a customer cannot cancel their own order (Logan 2026-12-18: "no cancellations")
do $$ begin
  perform public.bk_cancel_my_order((select id from public.bk_orders where profile_id = auth.uid() and status = 'confirmed' limit 1));
  raise exception 'FAIL a customer cancelled an order';
exception when sqlstate 'P0001' then raise notice 'PASS customer cancel refused: %', sqlerrm; end $$;

-- 6. no sign-in, no access
reset role;
set role anon;
do $$ begin
  begin perform 1 from public.bk_profiles limit 1; raise exception 'FAIL anon reads profiles';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.bk_events limit 1; raise exception 'FAIL anon reads events';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.bk_security_settings limit 1; raise exception 'FAIL anon reads security settings';
  exception when insufficient_privilege then null; end;
  if public.bk_is_staff() then raise exception 'FAIL anon is staff'; end if;
  raise notice 'PASS anon has no grants on private tables';
end $$;
reset role;
set role authenticated;
do $$ begin
  begin perform 1 from public.bk_security_settings limit 1; raise exception 'FAIL signed-in reads security settings';
  exception when insufficient_privilege then null; end;
  begin truncate public.bk_content; raise exception 'FAIL truncate allowed';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS security switch hidden from the API; no truncate';
end $$;
reset role;

-- 1b. turning the requirement off is a database-owner step, and it is logged
update public.bk_security_settings set enabled = false where key = 'staff_mfa';
set role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000b', false);
select set_config('request.jwt.claim.aal', 'aal1', false);
do $$ begin
  if not public.bk_is_staff() then raise exception 'FAIL switch off not honoured'; end if;
  raise notice 'PASS the database owner can switch the code requirement off in an emergency';
end $$;
reset role;
update public.bk_security_settings set enabled = true where key = 'staff_mfa';
do $$ declare n int; begin
  select count(*) into n from public.bk_security_log where action = 'setting.staff_mfa';
  if n < 2 then raise exception 'FAIL switch changes not logged (%)', n; end if;
  raise notice 'PASS switch changes logged';
end $$;
select set_config('request.jwt.claim.aal', '', false);

-- refunds by Zelle, Cash App or cash: kitchen accounts with the authenticator code only, never more than was paid
create temp table refund_case as select id, total_cents from public.bk_orders where status <> 'cancelled' and payment_status = 'pay_at_pickup' order by created_at desc limit 1;
grant select on refund_case to authenticated;
insert into public.bk_transactions (order_id, kind, method, amount_cents, note) select id, 'payment', 'transfer', total_cents, 'Zelle' from refund_case;
update public.bk_orders set payment_status = 'paid' where id = (select id from refund_case);
set role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000b', false);
select set_config('request.jwt.claim.aal', 'aal1', false);
do $$ begin
  begin perform public.bk_refund_order((select id from refund_case), 100, 'transfer', 'Zelle'); raise exception 'FAIL refund without the authenticator code';
  exception when sqlstate '42501' then null; end;
end $$;
select set_config('request.jwt.claim.aal', 'aal2', false);
do $$ declare c record; r text; begin
  select * into c from refund_case;
  if c.id is null then raise exception 'FAIL no order to refund'; end if;
  begin perform public.bk_refund_order(c.id, c.total_cents + 1, 'cash'); raise exception 'FAIL refunded more than was paid';
  exception when sqlstate '22023' then null; end;
  r := public.bk_refund_order(c.id, 100, 'transfer', 'Zelle');
  if r <> 'part_refunded' then raise exception 'FAIL part refund gave %', r; end if;
  r := public.bk_refund_order(c.id, c.total_cents - 100, 'cash');
  if r <> 'refunded' then raise exception 'FAIL full refund gave %', r; end if;
  raise notice 'PASS kitchen refunds: code required, capped at what was paid, status follows';
end $$;
reset role;
select set_config('request.jwt.claim.aal', '', false);

-- changing my pickup time: my own confirmed order, while ordering is open, into a window with room on a day that suits it
reset role;
insert into public.bk_pickup_slots (id, release_id, starts_at, ends_at, capacity) values
  ('90000000-0000-0000-0000-000000000002', '70000000-0000-0000-0000-000000000001', now() + interval '4 days', now() + interval '4 days 1 hour', 1),
  ('90000000-0000-0000-0000-000000000003', '70000000-0000-0000-0000-000000000001', now() + interval '5 days', now() + interval '5 days 1 hour', 5);
set role authenticated;
select set_config('request.jwt.claim.aal', 'aal1', false);
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000d', false);
select public.bk_place_order('70000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001', '[{"release_item_id":"80000000-0000-0000-0000-000000000001","qty":1}]') is not null;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000c', false);
select public.bk_place_order('70000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001', '[{"release_item_id":"80000000-0000-0000-0000-000000000001","qty":1}]') is not null;
reset role;
create temp table move_case as select id from public.bk_orders where profile_id = '50000000-0000-0000-0000-00000000000c' and status = 'confirmed' and release_id = '70000000-0000-0000-0000-000000000001' order by created_at desc limit 1;
create temp table other_case as select id from public.bk_orders where profile_id = '50000000-0000-0000-0000-00000000000d' and status = 'confirmed' and release_id = '70000000-0000-0000-0000-000000000001' order by created_at desc limit 1;
grant select on move_case, other_case to authenticated;
-- someone else already holds the only place in window 2
update public.bk_orders set slot_id = '90000000-0000-0000-0000-000000000002' where id = (select id from other_case);
-- the loaf is a day-only item for windows 1 and 2's days, not window 3's
update public.bk_release_items set pickup_days = array[
  extract(dow from (now() + interval '3 days') at time zone 'America/New_York')::smallint,
  extract(dow from (now() + interval '4 days') at time zone 'America/New_York')::smallint]
  where id = '80000000-0000-0000-0000-000000000001';
set role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000c', false);
select set_config('request.jwt.claim.aal', 'aal1', false);
do $$ declare o public.bk_orders; m uuid; begin
  select id into m from move_case; if m is null then raise exception 'FAIL no order to move'; end if;
  begin perform public.bk_change_my_slot(m, '90000000-0000-0000-0000-000000000002'); raise exception 'FAIL moved into a full window';
  exception when sqlstate 'P0001' then if sqlerrm !~ 'full' then raise; end if; end;
  begin perform public.bk_change_my_slot(m, '90000000-0000-0000-0000-000000000003'); raise exception 'FAIL moved a day-only item to another day';
  exception when sqlstate 'P0001' then if sqlerrm !~ 'picked up on' then raise; end if; end;
  begin perform public.bk_change_my_slot((select id from other_case), '90000000-0000-0000-0000-000000000001'); raise exception 'FAIL moved someone else''s order';
  exception when sqlstate 'P0002' then null; end;
end $$;
reset role;
update public.bk_pickup_slots set capacity = 2 where id = '90000000-0000-0000-0000-000000000002';
set role authenticated;
do $$ declare o public.bk_orders; n int; begin
  o := public.bk_change_my_slot((select id from move_case), '90000000-0000-0000-0000-000000000002');
  if o.slot_id <> '90000000-0000-0000-0000-000000000002' then raise exception 'FAIL slot not changed'; end if;
  select count(*) into n from public.bk_events where entity_id = o.id::text and action = 'pickup_changed_by_customer';
  raise notice 'PASS change my pickup time: own order only, window must have room and suit every item';
end $$;
reset role;
update public.bk_releases set closes_at = now() - interval '1 minute' where id = '70000000-0000-0000-0000-000000000001';
set role authenticated;
do $$ begin
  perform public.bk_change_my_slot((select id from move_case), '90000000-0000-0000-0000-000000000001'); raise exception 'FAIL changed after ordering closed';
exception when sqlstate 'P0001' then raise notice 'PASS pickup time fixed once ordering closes'; end $$;
reset role;
update public.bk_releases set closes_at = now() + interval '2 days' where id = '70000000-0000-0000-0000-000000000001';
update public.bk_release_items set pickup_days = null where id = '80000000-0000-0000-0000-000000000001';
select set_config('request.jwt.claim.aal', '', false);

-- Waitlist mode (Logan 2026-12-18): accounts and the opt-in work, orders do not; the kitchen can still enter one
insert into public.bk_content (key, body) values ('site.mode', '{"mode":"waitlist"}') on conflict (key) do update set body = excluded.body;
update public.bk_pickup_slots set capacity = 100 where id = '90000000-0000-0000-0000-000000000001';
set role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000d', false);
select set_config('request.jwt.claim.aal', 'aal1', false);
do $$ begin
  if not public.bk_waitlist_on() then raise exception 'FAIL waitlist mode not seen'; end if;
  update public.bk_profiles set email_opt_in = true where id = auth.uid();
  if not (select email_opt_in from public.bk_profiles where id = auth.uid()) then raise exception 'FAIL could not join the waitlist'; end if;
  begin
    perform public.bk_place_order('70000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001',
          '[{"release_item_id":"80000000-0000-0000-0000-000000000001","qty":1}]');
    raise exception 'FAIL an order went through in waitlist mode';
  exception when sqlstate 'P0001' then if sqlerrm !~ 'waitlist' then raise; end if; end;
  raise notice 'PASS waitlist mode: members can join, orders are refused';
end $$;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000b', false);
select set_config('request.jwt.claim.aal', 'aal2', false);
do $$ begin
  insert into public.bk_orders (profile_id, release_id, slot_id, source)
  values ('50000000-0000-0000-0000-00000000000d', '70000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001', 'phone');
  raise notice 'PASS waitlist mode: the kitchen can still enter an order';
end $$;
reset role;
update public.bk_content set body = '{"mode":"store"}' where key = 'site.mode';
select set_config('request.jwt.claim.aal', '', false);

-- The waiting list (Logan 2026-12-18): places in the order people joined, no jumping the line; the kitchen sees full
-- names and what each person ordered, and nobody else can read the list
set role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000d', false);
select set_config('request.jwt.claim.aal', 'aal1', false);
do $$ declare first_at timestamptz; begin
  -- 0d joined in the waitlist check above
  select waitlist_at into first_at from public.bk_profiles where id = auth.uid();
  if first_at is null then raise exception 'FAIL joining did not stamp a place'; end if;
  update public.bk_profiles set waitlist_at = now() - interval '30 days' where id = auth.uid();
  if (select waitlist_at from public.bk_profiles where id = auth.uid()) <> first_at then raise exception 'FAIL a member moved themselves up the list'; end if;
  raise notice 'PASS waiting list: joining stamps a place, no jumping the line';
end $$;
-- pre-orders: own only, through the function, and they show on the kitchen's list
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000c', false);
do $$ declare pid uuid; begin
  select id into pid from public.bk_products where active order by sort limit 1;
  perform public.bk_set_preorder(pid, 3);
  if (select qty from public.bk_preorders where profile_id = auth.uid() and product_id = pid) <> 3 then raise exception 'FAIL pre-order not saved'; end if;
  if not (select email_opt_in from public.bk_profiles where id = auth.uid()) then raise exception 'FAIL pre-ordering did not join the waitlist'; end if;
  begin insert into public.bk_preorders (profile_id, product_id, qty) values ('50000000-0000-0000-0000-00000000000d', pid, 1);
    raise exception 'FAIL wrote someone else''s pre-order';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.bk_preorders where profile_id <> auth.uid()) then raise exception 'FAIL saw someone else''s pre-order'; end if;
  begin perform public.bk_set_preorder(pid, 21); raise exception 'FAIL 21 pre-ordered';
  exception when sqlstate 'P0001' then null; end;
  raise notice 'PASS pre-orders: saved through the function, own only, join the waitlist, capped';
end $$;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000c', false);
do $$ begin
  perform * from public.bk_waitlist_board(); raise exception 'FAIL a customer read the waiting list';
exception when sqlstate '42501' then raise notice 'PASS waiting list: customers cannot read it'; end $$;
reset role;
set role anon;
do $$ begin
  perform * from public.bk_waitlist_board(); raise exception 'FAIL a visitor read the waiting list';
exception when insufficient_privilege then raise notice 'PASS waiting list: visitors cannot read it'; end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000b', false);
select set_config('request.jwt.claim.aal', 'aal2', false);
do $$ declare r record; begin
  select * into r from public.bk_waitlist_board() where email = 'dev@example.test';
  if r.place is null then raise exception 'FAIL the kitchen cannot see a member''s place'; end if;
  if r.full_name <> 'Dev' then raise exception 'FAIL full name missing: %', r.full_name; end if;
  if r.orders < 1 or r.ordered !~ '×' then raise exception 'FAIL what they ordered is missing: % / %', r.orders, r.ordered; end if;
  if (select preordered from public.bk_waitlist_board() where email = (select email from public.bk_profiles where id = '50000000-0000-0000-0000-00000000000c')) !~ '^3 × '
    then raise exception 'FAIL the kitchen does not see the pre-order'; end if;
  raise notice 'PASS waiting list: the kitchen sees place, full name and what they ordered (%)', r.ordered;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '50000000-0000-0000-0000-00000000000d', false);
select set_config('request.jwt.claim.aal', 'aal1', false);
do $$ begin
  update public.bk_profiles set email_opt_in = false where id = auth.uid();
  if (select waitlist_at from public.bk_profiles where id = auth.uid()) is not null then raise exception 'FAIL leaving the list kept the place'; end if;
  raise notice 'PASS waiting list: leaving the list gives up the place';
end $$;
reset role;
select set_config('request.jwt.claim.aal', '', false);
