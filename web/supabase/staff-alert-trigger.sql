-- Brownstone Kitchen: tell the kitchen's inbox when someone new joins the waitlist or places a pre-order
-- (Logan 2026-12-21). Calls the bk-staff-alert function through pg_net; the request goes out only once the change is
-- saved, so a sign-up or pre-order that fails sends nothing. Run after the shared migrations (needs bk_preorders and the
-- consent_source setting from 20261221100000). Needs two Vault secrets, which `scripts/go-live.sh alerts` creates:
--   bk_staff_alert_url     https://<project-ref>.supabase.co/functions/v1/bk-staff-alert
--   bk_staff_alert_secret  the same value as the function's BK_ALERT_SECRET
-- Safe to run again. Nothing is sent while either secret is missing, and an alert problem never blocks a sign-up.
--
-- What counts as new:
--   waitlist  email_opt_in turns on (sign-up with the box ticked, ticking it later, or the kitchen adding someone).
--             Leaving and joining again counts again. A join that comes from a pre-order is not sent twice: the
--             pre-order alert says the pre-order put them on the list.
--   preorder  a product added to someone's pre-order. Changing the quantity or taking it off sends nothing.
do $$ begin create extension if not exists pg_net; exception when others then raise notice 'pg_net is not available here'; end $$;

create or replace function public.bk_staff_alert_send(p_body jsonb) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_url text; v_secret text;
begin
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'bk_staff_alert_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'bk_staff_alert_secret';
  if v_url is null or v_secret is null then return; end if;
  perform net.http_post(url := v_url, body := p_body,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-bk-secret', v_secret), timeout_milliseconds := 5000);
exception when others then
  raise warning 'bk_staff_alert_send: %', sqlerrm;
end $$;
revoke all on function public.bk_staff_alert_send(jsonb) from public, anon, authenticated;

create or replace function public.bk_staff_alert_waitlist() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email_opt_in and (tg_op = 'INSERT' or not old.email_opt_in)
     and coalesce(current_setting('bk.consent_source', true), '') <> 'preorder' then
    perform public.bk_staff_alert_send(jsonb_build_object('kind', 'waitlist', 'profile_id', new.id));
  end if;
  return new;
exception when others then
  raise warning 'bk_staff_alert_waitlist: %', sqlerrm;
  return new;
end $$;
revoke all on function public.bk_staff_alert_waitlist() from public, anon, authenticated;

create or replace function public.bk_staff_alert_preorder() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- bk_set_preorder saves the pre-order first and puts them on the list after, so "not on the list yet" here means
  -- this pre-order is what put them on it
  perform public.bk_staff_alert_send(jsonb_build_object('kind', 'preorder', 'profile_id', new.profile_id,
    'product_id', new.product_id,
    'joined', not exists (select 1 from public.bk_profiles p where p.id = new.profile_id and p.email_opt_in)));
  return new;
exception when others then
  raise warning 'bk_staff_alert_preorder: %', sqlerrm;
  return new;
end $$;
revoke all on function public.bk_staff_alert_preorder() from public, anon, authenticated;

drop trigger if exists bk_profiles_staff_alert on public.bk_profiles;
create trigger bk_profiles_staff_alert after insert or update of email_opt_in on public.bk_profiles
  for each row execute function public.bk_staff_alert_waitlist();
drop trigger if exists bk_preorders_staff_alert on public.bk_preorders;
create trigger bk_preorders_staff_alert after insert on public.bk_preorders
  for each row execute function public.bk_staff_alert_preorder();
