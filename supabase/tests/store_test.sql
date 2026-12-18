-- Runs after local_stub.sql and the migrations. Each check raises on failure; the run prints PASS lines.
\set ON_ERROR_STOP on
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@example.test', '{"full_name":"Owner"}'),
  ('00000000-0000-0000-0000-00000000000b', 'ana@example.test',   '{"full_name":"Ana"}'),
  ('00000000-0000-0000-0000-00000000000c', 'ben@example.test',   '{"full_name":"Ben"}');
update public.bk_profiles set role = 'owner' where email = 'owner@example.test';   -- as the database owner (setup)

insert into public.bk_products (id, slug, name, category, price_cents, cost_cents) values
  ('10000000-0000-0000-0000-000000000001', 'country-sourdough', 'Country sourdough', 'sourdough', 1200, 310),
  ('10000000-0000-0000-0000-000000000002', 'rye-crackers', 'Rye and seed crackers', 'crackers', 900, 220);
insert into public.bk_products (id, slug, name, category, price_cents, cost_cents, needs_licensed_kitchen) values
  ('10000000-0000-0000-0000-000000000003', 'half-sours', 'Half-sour pickles', 'pickles', 1200, 270, true);
-- the default is the commercial kitchen (nothing held back); this run sets the apartment switch to check the hold still works when Logan uses it
insert into public.bk_content (key, body) values ('kitchen.phase', '{"phase":"apartment"}') on conflict (key) do update set body = excluded.body;
insert into public.bk_releases (id, week_of, title, status, opens_at, closes_at, per_order_limit) values
  ('20000000-0000-0000-0000-000000000001', date_trunc('week', now())::date, 'Week one', 'open', now() - interval '1 hour', now() + interval '2 days', 4);
insert into public.bk_release_items (id, release_id, product_id, qty_total, per_customer_limit) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 3, 2),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 10, 3),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 10, 2);
insert into public.bk_pickup_slots (id, release_id, starts_at, ends_at, capacity) values
  ('40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', now() + interval '3 days', now() + interval '3 days 1 hour', 2);

set role authenticated;
-- Ana orders two loaves and a box of crackers
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ declare o public.bk_orders; begin
  o := public.bk_place_order('20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001',
        '[{"release_item_id":"30000000-0000-0000-0000-000000000001","qty":2},{"release_item_id":"30000000-0000-0000-0000-000000000002","qty":1}]');
  if o.total_cents <> 3300 then raise exception 'total % <> 3300', o.total_cents; end if;
  raise notice 'PASS order placed % for %', o.code, o.total_cents;
end $$;
-- pickles wait for the licensed kitchen: hidden from customers and refused at checkout
do $$ declare n int; begin
  select count(*) into n from public.bk_products where slug = 'half-sours';
  if n <> 0 then raise exception 'FAIL licensed-kitchen item visible to a customer'; end if;
  begin
    perform public.bk_place_order('20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001',
          '[{"release_item_id":"30000000-0000-0000-0000-000000000003","qty":1}]');
    raise exception 'FAIL licensed-kitchen item sold';
  exception when sqlstate 'P0001' then raise notice 'PASS licensed-kitchen items wait: %', sqlerrm; end;
end $$;
-- no per-person or items-per-order limit: Ana takes the last loaf and four more boxes of crackers in one order (5 items,
-- past the release's old cap of 4), and stock still holds (rolled back so the checks below see one order)
do $$ declare o public.bk_orders; begin
  o := public.bk_place_order('20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001',
        '[{"release_item_id":"30000000-0000-0000-0000-000000000001","qty":1},{"release_item_id":"30000000-0000-0000-0000-000000000002","qty":4}]');
  begin
    perform public.bk_place_order('20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001',
          '[{"release_item_id":"30000000-0000-0000-0000-000000000001","qty":1}]');
    raise exception 'FAIL sold past the stock' using errcode = 'P0098';
  exception when sqlstate 'P0001' then null; end;
  raise exception 'undo' using errcode = 'P0099';
exception when sqlstate 'P0099' then raise notice 'PASS no per-person or per-order limit: 5-item order with a third loaf placed, stock still holds';
end $$;
-- a free item (the dried starter) stays one per order, even split over two lines
reset role;
insert into public.bk_products (id, slug, name, category, price_cents) values
  ('10000000-0000-0000-0000-000000000009', 'free-starter', 'Free starter', 'pantry', 0);
insert into public.bk_release_items (id, release_id, product_id, qty_total) values
  ('30000000-0000-0000-0000-000000000009', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000009', 10);
set role authenticated;
do $$ declare msg text; begin
  begin
    perform public.bk_place_order('20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001',
          '[{"release_item_id":"30000000-0000-0000-0000-000000000009","qty":1},{"release_item_id":"30000000-0000-0000-0000-000000000009","qty":1}]');
    raise exception 'FAIL two free starters in one order' using errcode = 'P0098';
  exception when sqlstate 'P0001' then msg := sqlerrm; end;
  perform public.bk_place_order('20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001',
        '[{"release_item_id":"30000000-0000-0000-0000-000000000009","qty":1}]');
  raise exception 'undo' using errcode = 'P0099';
exception when sqlstate 'P0099' then raise notice 'PASS free item one per order: %', msg;
end $$;
reset role;
delete from public.bk_release_items where id = '30000000-0000-0000-0000-000000000009';
delete from public.bk_products where id = '10000000-0000-0000-0000-000000000009';
set role authenticated;
-- Ana sees her order, not costs
do $$ declare n int; begin
  select count(*) into n from public.bk_orders; if n <> 1 then raise exception 'FAIL Ana sees % orders', n; end if;
  begin perform cost_cents from public.bk_products; raise exception 'FAIL cost visible';
  exception when insufficient_privilege then raise notice 'PASS costs hidden from customers'; end;
  begin update public.bk_profiles set role = 'owner' where id = auth.uid(); raise exception 'FAIL role changed';
  exception when insufficient_privilege then raise notice 'PASS customer cannot change role'; end;
end $$;
-- Ben: only one loaf is left, and the slot has room for one more order
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
do $$ begin
  perform public.bk_place_order('20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001',
        '[{"release_item_id":"30000000-0000-0000-0000-000000000001","qty":2}]');
  raise exception 'FAIL oversold';
exception when sqlstate 'P0001' then raise notice 'PASS stock: %', sqlerrm; end $$;
do $$ declare n int; begin
  select count(*) into n from public.bk_orders; if n <> 0 then raise exception 'FAIL Ben sees % orders', n; end if;
  raise notice 'PASS Ben sees none of Ana''s orders';
end $$;
-- staff see everything, including the event log
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$ declare n int; begin
  select count(*) into n from public.bk_orders; if n <> 1 then raise exception 'FAIL staff sees % orders', n; end if;
  select count(*) into n from public.bk_events where entity = 'order'; if n < 1 then raise exception 'FAIL no order events'; end if;
  select qty_left into n from public.bk_release_stock where release_item_id = '30000000-0000-0000-0000-000000000001';
  if n <> 1 then raise exception 'FAIL stock left %', n; end if;
  raise notice 'PASS staff view, events and stock (1 loaf left)';
end $$;
reset role;

-- lot tracing: staff trace a batch to its orders; a customer sees nothing
reset role;
insert into public.bk_lots (id, code, item, supplier, supplier_lot) values ('50000000-0000-0000-0000-000000000001', 'L-TEST-FLOUR-01', 'Bread flour', 'Mill', 'M123');
insert into public.bk_batches (id, code, release_id, product_id, qty_made) values
  ('60000000-0000-0000-0000-000000000001', 'B-TEST-COUNTRY-1', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 3);
insert into public.bk_batch_lots (batch_id, lot_id, qty_used, unit) values ('60000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', 1.5, 'kg');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ declare n int; begin
  select count(*) into n from public.bk_lots;
  if n <> 0 then raise exception 'FAIL a customer reads lots'; end if;
  select count(*) into n from public.bk_trace_batch('60000000-0000-0000-0000-000000000001');
  if n <> 0 then raise exception 'FAIL a customer traces a batch'; end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$ declare n int; begin
  select count(*) into n from public.bk_trace_batch('60000000-0000-0000-0000-000000000001');
  if n < 1 then raise exception 'FAIL batch trace found no orders'; end if;
  raise notice 'PASS lot tracing: batch traced to % order(s), hidden from customers', n;
end $$;
reset role;


-- pickup-day items: an item tied to Sunday cannot go into a Saturday order; the same order with the Sunday window goes through
insert into public.bk_releases (id, week_of, title, status, opens_at, closes_at, per_order_limit) values
  ('20000000-0000-0000-0000-000000000002', date_trunc('week', now())::date + 7, 'Week two', 'open', now() - interval '1 hour', now() + interval '2 days', 6);
insert into public.bk_release_items (id, release_id, product_id, qty_total, per_customer_limit, pickup_days) values
  ('30000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 5, 2, '{0}'),
  ('30000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 5, 2, null);
insert into public.bk_pickup_slots (id, release_id, starts_at, ends_at, capacity) values
  ('40000000-0000-0000-0000-000000000011', '20000000-0000-0000-0000-000000000002',
   (date_trunc('week', now() at time zone 'America/New_York') + interval '12 days 10 hours') at time zone 'America/New_York',
   (date_trunc('week', now() at time zone 'America/New_York') + interval '12 days 12 hours') at time zone 'America/New_York', 10),   -- a Saturday
  ('40000000-0000-0000-0000-000000000012', '20000000-0000-0000-0000-000000000002',
   (date_trunc('week', now() at time zone 'America/New_York') + interval '13 days 12 hours') at time zone 'America/New_York',
   (date_trunc('week', now() at time zone 'America/New_York') + interval '13 days 14 hours') at time zone 'America/New_York', 10);   -- a Sunday
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
do $$ declare o public.bk_orders; n int; msg text; begin
  begin
    perform public.bk_place_order('20000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000011',
      '[{"release_item_id":"30000000-0000-0000-0000-000000000004","qty":1},{"release_item_id":"30000000-0000-0000-0000-000000000005","qty":1}]');
    raise exception 'FAIL a Sunday item went into a Saturday order';
  exception when sqlstate 'P0001' then msg := sqlerrm; end;
  if msg not like '%picked up on Sunday only' then raise exception 'FAIL wrong refusal: %', msg; end if;
  select count(*) into n from public.bk_orders where release_id = '20000000-0000-0000-0000-000000000002';
  if n <> 0 then raise exception 'FAIL the refused order left a row behind'; end if;
  o := public.bk_place_order('20000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000012',
      '[{"release_item_id":"30000000-0000-0000-0000-000000000004","qty":1},{"release_item_id":"30000000-0000-0000-0000-000000000005","qty":1}]');
  o := public.bk_place_order('20000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000011',
      '[{"release_item_id":"30000000-0000-0000-0000-000000000005","qty":1}]');
  raise notice 'PASS pickup days: %; same items on the Sunday window ordered, any-day item on Saturday ordered', msg;
end $$;
reset role;
-- the day set on the product holds in a release that says nothing about days
update public.bk_products set pickup_days = '{1}' where id = '10000000-0000-0000-0000-000000000001';
update public.bk_release_items set per_customer_limit = 6 where id = '30000000-0000-0000-0000-000000000005';   -- Ben has two already
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
do $$ declare msg text; begin
  begin
    perform public.bk_place_order('20000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000011',
      '[{"release_item_id":"30000000-0000-0000-0000-000000000005","qty":1}]');
    raise exception 'FAIL a Monday product went into a Saturday order';
  exception when sqlstate 'P0001' then msg := sqlerrm; end;
  if msg not like '%picked up on Monday only' then raise exception 'FAIL wrong refusal: %', msg; end if;
  raise notice 'PASS product pickup days: %', msg;
end $$;
reset role;
update public.bk_products set pickup_days = null where id = '10000000-0000-0000-0000-000000000001';
-- notes from the baker: staff write them, a member sees notes to everyone and to them only, and marks only their own read
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.bk_notices (id, kind, title, body, profile_id) values
  ('50000000-0000-0000-0000-000000000001', 'release', 'Week two is open', 'Orders close Tuesday.', null),
  ('50000000-0000-0000-0000-000000000002', 'pickup', 'Your loaf is ready', 'See you Friday.', '00000000-0000-0000-0000-00000000000b');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
do $$ declare n int; begin
  select count(*) into n from public.bk_notices;
  if n <> 1 then raise exception 'FAIL Ben sees % notes, expected only the one to everyone', n; end if;
  begin
    insert into public.bk_notices (title) values ('Not from the kitchen');
    raise exception 'FAIL a customer wrote a note';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.bk_notice_reads (notice_id, profile_id) values ('50000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b');
    raise exception 'FAIL Ben marked a note read for Ana';
  exception when insufficient_privilege then null; end;
  insert into public.bk_notice_reads (notice_id, profile_id) values ('50000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c');
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ declare n int; r int; begin
  select count(*) into n from public.bk_notices;
  select count(*) into r from public.bk_notice_reads;
  if n <> 2 or r <> 0 then raise exception 'FAIL Ana sees % notes and % read marks, expected 2 and 0', n, r; end if;
  raise notice 'PASS member notes: each member sees notes to everyone and their own, only staff write them, read marks stay private';
end $$;
reset role;
-- the newsletter: staff write drafts, members read only sent issues, nobody but the send function marks one sent
update public.bk_profiles set email_opt_in = true where email in ('ana@example.test', 'ben@example.test');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.bk_newsletters (id, subject, body, campaign) values
  ('60000000-0000-0000-0000-000000000001', 'Week two is open', 'Country sourdough and crackers.', 'justproofed-2026-w51');
do $$ declare n int; begin
  n := public.bk_newsletter_audience();
  if n <> 2 then raise exception 'FAIL audience % <> 2', n; end if;
  begin
    update public.bk_newsletters set status = 'sent' where id = '60000000-0000-0000-0000-000000000001';
    raise exception 'FAIL staff marked an issue sent by hand';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
do $$ declare n int; begin
  select count(*) into n from public.bk_newsletters;
  if n <> 0 then raise exception 'FAIL a member sees a draft issue'; end if;
  begin perform public.bk_newsletter_audience(); raise exception 'FAIL a member read the list size';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.bk_newsletters set status = 'sent', sent_at = now(), sent_count = 2 where id = '60000000-0000-0000-0000-000000000001';   -- as the send function (service role)
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
do $$ declare n int; begin
  select count(*) into n from public.bk_newsletters;
  if n <> 1 then raise exception 'FAIL a member cannot read a sent issue'; end if;
end $$;
reset role;
do $$ begin
  begin
    update public.bk_newsletters set body = 'changed' where id = '60000000-0000-0000-0000-000000000001';
    raise exception 'FAIL a sent issue was edited';
  exception when sqlstate 'P0001' then null; end;
  raise notice 'PASS newsletter: drafts staff only, list size staff only, only the sender marks sent, sent issues readable and fixed';
end $$;
-- card payments: only the Stripe webhook (service role) records one, once per Stripe payment, and the order turns paid
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
do $$ begin
  begin
    perform public.bk_record_card_payment(gen_random_uuid(), 100, 'pi_fake');
    raise exception 'FAIL a customer recorded a card payment';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
create temp table card_case as select id, total_cents from public.bk_orders where status <> 'cancelled' and payment_status = 'pay_at_pickup' order by created_at limit 1;
grant select on card_case to service_role;
set role service_role;
do $$ declare c record; r text; n int; ps text; begin
  select * into c from card_case;
  if c.id is null then raise exception 'FAIL no unpaid order to test card payments on'; end if;
  r := public.bk_record_card_payment(c.id, c.total_cents, 'pi_test_1');
  if r <> 'paid' then raise exception 'FAIL first card payment gave %', r; end if;
  r := public.bk_record_card_payment(c.id, c.total_cents, 'pi_test_1');
  if r <> 'already recorded' then raise exception 'FAIL repeated Stripe event gave %', r; end if;
  r := public.bk_record_card_payment(gen_random_uuid(), 500, 'pi_test_2');
  if r <> 'no such order' then raise exception 'FAIL unknown order gave %', r; end if;
  raise notice 'PASS card payments: webhook only, recorded once per Stripe payment, order marked paid';
end $$;
reset role;
do $$ declare n int; ps text; begin
  select count(*) into n from public.bk_transactions where provider_ref = 'pi_test_1';
  select payment_status into ps from public.bk_orders where id = (select id from card_case);
  if n <> 1 or ps <> 'paid' then raise exception 'FAIL card rows % status %', n, ps; end if;
end $$;
-- refunds and disputes from Stripe: only the webhook records them, once per Stripe id, and the order's status follows
reset role;
set role authenticated;
do $$ begin
  begin perform public.bk_record_stripe_refund('pi_test_1', 're_x', 100); raise exception 'FAIL a customer recorded a refund';
  exception when insufficient_privilege then null; end;
  begin perform public.bk_note_payment_issue('dispute', 'du_x', 'pi_test_1', 100, 'fraudulent'); raise exception 'FAIL a customer noted a dispute';
  exception when insufficient_privilege then null; end;
  begin perform public.bk_refund_order((select id from card_case), 100, 'cash'); raise exception 'FAIL a customer refunded an order';
  exception when insufficient_privilege or sqlstate '42501' then null; end;
end $$;
reset role;
set role service_role;
do $$ declare c record; r text; begin
  select * into c from card_case;
  r := public.bk_record_stripe_refund('pi_test_1', 're_test_1', 100);
  if r <> 'part_refunded' then raise exception 'FAIL part refund gave %', r; end if;
  r := public.bk_record_stripe_refund('pi_test_1', 're_test_1', 100);
  if r <> 'already recorded' then raise exception 'FAIL repeated refund gave %', r; end if;
  r := public.bk_record_stripe_refund('pi_nobody', 're_test_9', 100);
  if r <> 'no such payment' then raise exception 'FAIL refund on unknown payment gave %', r; end if;
  r := public.bk_note_payment_issue('dispute', 'du_test_1', 'pi_test_1', c.total_cents - 100, 'fraudulent');
  if r <> 'noted' then raise exception 'FAIL dispute note gave %', r; end if;
  r := public.bk_note_payment_issue('dispute', 'du_test_1', 'pi_test_1', c.total_cents - 100, 'fraudulent');
  if r <> 'already noted' then raise exception 'FAIL repeated dispute gave %', r; end if;
  r := public.bk_record_stripe_refund('pi_test_1', 'du_test_1', c.total_cents - 100, 'Card dispute lost');
  if r <> 'refunded' then raise exception 'FAIL lost dispute gave %', r; end if;
  raise notice 'PASS card refunds and disputes: webhook only, once per Stripe id, order turns partly refunded then refunded';
end $$;
reset role;
do $$ declare n int; paid int; ev int; begin
  select count(*), sum(case kind when 'payment' then amount_cents else -abs(amount_cents) end) into n, paid
    from public.bk_transactions where order_id = (select id from card_case);
  select count(*) into ev from public.bk_events where entity = 'payment' and action = 'dispute';
  if n <> 3 or paid <> 0 or ev <> 1 then raise exception 'FAIL refund rows % net % dispute notes %', n, paid, ev; end if;
  if exists (select 1 from public.bk_events where entity = 'payment' and data::text ~* '(@|phone|email)') then raise exception 'FAIL a payment note holds contact details'; end if;
end $$;
