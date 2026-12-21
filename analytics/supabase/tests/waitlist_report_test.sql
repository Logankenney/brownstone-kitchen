-- The waitlist and pre-order report (analytics/supabase/migrations/20261221090000_bk_waitlist_report.sql).
-- Runs after analytics_test.sql on the same throwaway database, so it only checks its own people and product.
\set ON_ERROR_STOP on
alter table auth.users add column if not exists email_confirmed_at timestamptz;   -- Supabase has it; the stub doesn't
insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000e1', 'eve@example.test', '{"full_name":"Eve Waitlist","bk_attr":{"zip":"10027","utm":{"source":"flyer"}}}', now()),
  ('00000000-0000-0000-0000-0000000000e2', 'fay@example.test', '{"full_name":"Fay Waitlist","bk_attr":{"zip":"10021"}}', now()),
  ('00000000-0000-0000-0000-0000000000e3', 'gus@example.test', '{"full_name":"Gus Pending","bk_join":true}', null);
insert into public.bk_products (id, slug, name, category, price_cents, cost_cents) values
  ('10000000-0000-0000-0000-0000000000e1', 'report-test-loaf', 'Report test loaf', 'sourdough', 1800, 240);

-- Eve pre-orders 2, raises to 5, cuts to 4; Fay pre-orders 3 and takes it off, then 1 again, then leaves the list
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false);
select public.bk_set_preorder('10000000-0000-0000-0000-0000000000e1', 2);
select public.bk_set_preorder('10000000-0000-0000-0000-0000000000e1', 5);
select public.bk_set_preorder('10000000-0000-0000-0000-0000000000e1', 5);   -- same number: not logged
select public.bk_set_preorder('10000000-0000-0000-0000-0000000000e1', 4);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e2', false);
select public.bk_set_preorder('10000000-0000-0000-0000-0000000000e1', 3);
select public.bk_set_preorder('10000000-0000-0000-0000-0000000000e1', 0);
select public.bk_set_preorder('10000000-0000-0000-0000-0000000000e1', 1);
update public.bk_profiles set email_opt_in = false where id = auth.uid();
reset role;

do $$ declare k text; begin
  select string_agg(kind || ':' || old_qty || '>' || new_qty || ':' || via, ',' order by id) into k
    from public.bk_preorder_events where product_id = '10000000-0000-0000-0000-0000000000e1';
  if k <> 'add:0>2:site,raise:2>5:site,cut:5>4:site,add:0>3:site,remove:3>0:site,add:0>1:site' then
    raise exception 'FAIL pre-order log: %', k; end if;
  raise notice 'PASS pre-order log: adds, raises, cuts and removals kept, a repeat of the same number is not';
end $$;

-- customers and visitors can't run the report or read the log
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false);
do $$ begin
  perform public.bk_waitlist_report_json(); raise exception 'FAIL a customer ran the waitlist report';
exception when sqlstate '42501' then null; end $$;
do $$ begin
  perform * from public.bk_preorder_events; raise exception 'FAIL a customer read the pre-order log';
exception when insufficient_privilege then null; end $$;
reset role;
set role anon;
do $$ begin
  perform public.bk_waitlist_report_json(); raise exception 'FAIL a visitor ran the waitlist report';
exception when insufficient_privilege then raise notice 'PASS waitlist report: customers and visitors are refused'; end $$;
reset role;

-- the kitchen (owner, two-step sign-in) gets totals
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select set_config('request.jwt.claim.aal', 'aal2', false);
do $$ declare j jsonb; p jsonb; t text; begin
  j := public.bk_waitlist_report_json((now() at time zone 'America/New_York')::date);
  if j->>'schema' <> 'bk-waitlist-report/1' then raise exception 'FAIL schema %', j->>'schema'; end if;
  select x into p from jsonb_array_elements(j->'preorders'->'by_product') x where x->>'slug' = 'report-test-loaf';
  if (p->>'units')::int <> 5 or (p->>'people')::int <> 2 or (p->>'units_on_list')::int <> 4 or (p->>'largest_single')::int <> 4
     or (p->>'value_cents')::int <> 9000 or (p->>'units_net_day')::int <> 5 then
    raise exception 'FAIL by product: %', p; end if;
  if (j->'preorders'->>'units_off_list')::int < 1 or (j->'funnel'->>'preorder_off_list')::int < 1 then
    raise exception 'FAIL pre-orders held by someone off the list not counted: %', j->'funnel'; end if;
  if (j->'funnel'->>'unconfirmed_asked_to_join')::int < 1 then raise exception 'FAIL unconfirmed join not counted: %', j->'funnel'; end if;
  if (j->'preorders'->'changes'->'day'->>'removals')::int < 1 or (j->'preorders'->'changes'->'day'->>'people_new')::int < 2 then
    raise exception 'FAIL changes: %', j->'preorders'->'changes'->'day'; end if;
  if (j->'attribution'->'list_by_segment'->>'wh')::int < 1 then raise exception 'FAIL segment: %', j->'attribution'; end if;
  if jsonb_array_length(j->'series') <> 28 then raise exception 'FAIL series length %', jsonb_array_length(j->'series'); end if;
  t := j::text;
  if t ~ '@|Eve|Fay|Gus' then raise exception 'FAIL the report carries a name or email'; end if;
  raise notice 'PASS waitlist report: per-product units, off-list holders, pending joins, daily changes, 28-day series, no names';
end $$;
reset role;

-- a deleted account leaves its removal in the log, without its id
delete from auth.users where id = '00000000-0000-0000-0000-0000000000e1';
do $$ begin
  if exists (select 1 from public.bk_preorder_events where profile_id = '00000000-0000-0000-0000-0000000000e1') then
    raise exception 'FAIL a deleted account''s id stayed in the pre-order log'; end if;
  if not exists (select 1 from public.bk_preorder_events where via = 'account_deleted' and old_qty = 4) then
    raise exception 'FAIL the deleted account''s removal was not logged'; end if;
  raise notice 'PASS pre-order log: a deleted account is counted out and its id forgotten';
end $$;

-- the service role (the report script's key) can run it
grant usage on schema public to service_role;   -- Supabase grants this; the stub doesn't
set role service_role;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  if public.bk_waitlist_report_json() is null then raise exception 'FAIL empty report for the service role'; end if;
  raise notice 'PASS waitlist report: the service role can run it';
end $$;
reset role;

-- ── Fixes (supabase/migrations/20261221100000) and the history page with its Jarvis filing (20261221110000) ──────
insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000e4', 'hal@example.test', '{"full_name":"Hal History"}', now()),
  ('00000000-0000-0000-0000-0000000000e5', 'ida@example.test', '{"full_name":"Ida Site"}', now());
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e4', false);
select public.bk_set_preorder('10000000-0000-0000-0000-0000000000e1', 2);      -- at $18.00
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e5', false);
update public.bk_profiles set email_opt_in = true where id = auth.uid();
reset role;
update public.bk_products set price_cents = 2500 where id = '10000000-0000-0000-0000-0000000000e1';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e4', false);
select public.bk_set_preorder('10000000-0000-0000-0000-0000000000e1', 3);      -- raised after the price went up
reset role;
do $$ begin
  if (select price_cents from public.bk_preorders where profile_id = '00000000-0000-0000-0000-0000000000e4') <> 1800 then
    raise exception 'FAIL the pre-order price did not hold'; end if;
  if (select consent_source from public.bk_profiles where id = '00000000-0000-0000-0000-0000000000e4') <> 'preorder' then
    raise exception 'FAIL pre-ordering did not record its consent source'; end if;
  if (select consent_source from public.bk_profiles where id = '00000000-0000-0000-0000-0000000000e5') <> 'site' then
    raise exception 'FAIL joining on the site did not record its consent source'; end if;
  raise notice 'PASS fixes: a pre-order keeps its first price; the opt-in records whether it came from the site or a pre-order';
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e5', false);
do $$ begin
  update public.bk_profiles set consent_source = 'staff' where id = auth.uid();
  if (select consent_source from public.bk_profiles where id = auth.uid()) <> 'site' then raise exception 'FAIL a member edited their consent source'; end if;
  perform public.bk_preorder_history(); raise exception 'FAIL a customer read the pre-order history';
exception when sqlstate '42501' then raise notice 'PASS history: customers cannot read it or change their consent source'; end $$;
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select set_config('request.jwt.claim.aal', 'aal2', false);
do $$ declare r record; h record; x record; rid bigint; rid2 bigint; begin
  -- the Waiting list shows Fay, who left the list with a pre-order, at the bottom without a place
  select * into r from public.bk_waitlist_board() where email = 'fay@example.test';
  if r.email is null or r.place is not null or r.on_list then raise exception 'FAIL off-list holder not shown as off the list: %', r; end if;
  select * into r from public.bk_waitlist_board() where email = 'hal@example.test';
  if r.place is null or not r.on_list or r.preorder_cents <> 5400 then raise exception 'FAIL board row for Hal: %', r; end if;
  -- the history page: newest first, with names
  select * into h from public.bk_preorder_history(5) limit 1;
  if h.full_name <> 'Hal History' or h.kind <> 'raise' or h.old_qty <> 2 or h.new_qty <> 3 then raise exception 'FAIL history row: %', h; end if;
  -- the Jarvis copy: codes, never names or emails
  if exists (select 1 from public.bk_preorder_export(0) e where e.member ~ 'Hal|Fay|Eve|@') then raise exception 'FAIL a name went into the Jarvis copy'; end if;
  select * into x from public.bk_preorder_export(0) e where e.kind = 'raise' order by e.id desc limit 1;
  if x.member !~ '^M-[0-9a-f]{8}$' or x.product_slug <> 'report-test-loaf' then raise exception 'FAIL export row: %', x; end if;
  -- the button: one open request; the app closes it with Jarvis's number
  rid := public.bk_request_jarvis_filing(); rid2 := public.bk_request_jarvis_filing();
  if rid <> rid2 then raise exception 'FAIL two open requests'; end if;
  if (select status from public.bk_jarvis_requests_list(1)) <> 'pending' then raise exception 'FAIL request not pending'; end if;
  if public.bk_jarvis_mark('filed', 'JRV-TEST-0001') <> 1 then raise exception 'FAIL request not closed'; end if;
  if (select record_ref from public.bk_jarvis_requests_list(1)) <> 'JRV-TEST-0001' then raise exception 'FAIL record number not kept'; end if;
  raise notice 'PASS history: board shows off-list holders, history page has names, Jarvis copy has codes only, one request at a time, closed with the record number';
end $$;
reset role;
