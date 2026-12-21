-- Runs after local_stub.sql, the shared migrations, alert_stub.sql and staff-alert-trigger.sql. Prints PASS lines.
\set ON_ERROR_STOP on
insert into public.bk_products (id, slug, name, category, price_cents) values
  ('10000000-0000-0000-0000-000000000001', 'country-sourdough', 'Country sourdough', 'sourdough', 1200),
  ('10000000-0000-0000-0000-000000000002', 'rye-crackers', 'Rye and seed crackers', 'crackers', 900);

do $$ begin
  -- no Vault secrets yet: nothing is sent, and the sign-up still works
  insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000a', 'zed@example.test', '{}');
  update public.bk_profiles set email_opt_in = true where id = '00000000-0000-0000-0000-00000000000a';
  if (select count(*) from net.sent) <> 0 then raise exception 'FAIL sent without secrets'; end if;
  raise notice 'PASS no alert until the two Vault secrets exist';
end $$;

insert into vault.decrypted_secrets values ('bk_staff_alert_url', 'https://fn.test/functions/v1/bk-staff-alert'), ('bk_staff_alert_secret', 's3cret');

do $$ declare b jsonb; begin
  insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000b', 'ana@example.test', '{"full_name":"Ana Ruiz"}');
  if (select count(*) from net.sent) <> 0 then raise exception 'FAIL signing up without the box ticked sent an alert'; end if;
  update public.bk_profiles set email_opt_in = true where id = '00000000-0000-0000-0000-00000000000b';
  update public.bk_profiles set full_name = 'Ana R' where id = '00000000-0000-0000-0000-00000000000b';   -- not a new join
  if (select count(*) from net.sent) <> 1 then raise exception 'FAIL expected one waitlist alert, got %', (select count(*) from net.sent); end if;
  select body into b from net.sent order by id desc limit 1;
  if b <> jsonb_build_object('kind', 'waitlist', 'profile_id', '00000000-0000-0000-0000-00000000000b') then raise exception 'FAIL body %', b; end if;
  if (select headers->>'x-bk-secret' from net.sent order by id desc limit 1) <> 's3cret' then raise exception 'FAIL secret header'; end if;
  if b::text ~ 'ana@' then raise exception 'FAIL the request carries the email address'; end if;
  update public.bk_profiles set email_opt_in = false where id = '00000000-0000-0000-0000-00000000000b';
  update public.bk_profiles set email_opt_in = true where id = '00000000-0000-0000-0000-00000000000b';
  if (select count(*) from net.sent) <> 2 then raise exception 'FAIL leaving and joining again should alert again'; end if;
  raise notice 'PASS a new waitlist join sends one alert with ids only; other profile edits send none';
end $$;

-- a pre-order from someone not on the list: one pre-order alert saying it put them on the list, and no separate join alert
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000c', 'ben@example.test', '{"full_name":"Ben"}');
delete from net.sent;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000c', false);
select public.bk_set_preorder('10000000-0000-0000-0000-000000000001', 2);
select public.bk_set_preorder('10000000-0000-0000-0000-000000000001', 3);   -- quantity change: no alert
select public.bk_set_preorder('10000000-0000-0000-0000-000000000002', 1);   -- second item: an alert, already on the list
select public.bk_set_preorder('10000000-0000-0000-0000-000000000002', 0);   -- taken off: no alert
reset role;
do $$ begin
  if (select count(*) from net.sent) <> 2 then raise exception 'FAIL expected two pre-order alerts, got %', (select count(*) from net.sent); end if;
  if exists (select 1 from net.sent where body->>'kind' = 'waitlist') then raise exception 'FAIL the join from a pre-order was sent twice'; end if;
  if (select body from net.sent order by id limit 1) <> jsonb_build_object('kind', 'preorder', 'profile_id', '00000000-0000-0000-0000-00000000000c',
      'product_id', '10000000-0000-0000-0000-000000000001', 'joined', true) then raise exception 'FAIL first pre-order body'; end if;
  if (select body->>'joined' from net.sent order by id desc limit 1) <> 'false' then raise exception 'FAIL second item should not say joined'; end if;
  if not (select email_opt_in from public.bk_profiles where id = '00000000-0000-0000-0000-00000000000c') then raise exception 'FAIL pre-order did not join the list'; end if;
  raise notice 'PASS each new pre-order item sends one alert; the join it causes is not sent twice; changes and removals send none';
end $$;

-- a broken alert never blocks a sign-up or a pre-order, and customers can't call the sender
do $$ begin
  alter function net.http_post(text, jsonb, jsonb, jsonb, integer) rename to http_post_gone;
  insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000d', 'cy@example.test', '{}');
  update public.bk_profiles set email_opt_in = true where id = '00000000-0000-0000-0000-00000000000d';
  if not (select email_opt_in from public.bk_profiles where id = '00000000-0000-0000-0000-00000000000d') then raise exception 'FAIL join blocked'; end if;
  alter function net.http_post_gone(text, jsonb, jsonb, jsonb, integer) rename to http_post;
  if has_function_privilege('authenticated', 'public.bk_staff_alert_send(jsonb)', 'execute') then raise exception 'FAIL customers can send alerts'; end if;
  raise notice 'PASS an alert failure never blocks a join, and only the triggers can send';
end $$;
