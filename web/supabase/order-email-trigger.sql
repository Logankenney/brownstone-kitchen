-- Brownstone Kitchen: call the bk-order-email function when an order is reserved, ready, or cancelled.
-- Run after the shared migration. Needs the pg_net extension and two Vault secrets, which scripts/go-live.sh creates:
--   bk_order_email_url     https://<project-ref>.supabase.co/functions/v1/bk-order-email
--   bk_order_email_secret  the same value as the function's BK_WEBHOOK_SECRET
-- Safe to run again. Nothing is sent while either secret is missing.
create extension if not exists pg_net;

create or replace function public.bk_order_email_notify() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_url text; v_secret text; v_kind text;
begin
  if new.profile_id is null then return new; end if;                                -- walk-in orders have no email
  if tg_op = 'INSERT' and new.status = 'confirmed' then v_kind := 'confirmed';
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status and new.status in ('ready', 'cancelled') then v_kind := new.status;
  else return new; end if;
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'bk_order_email_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'bk_order_email_secret';
  if v_url is null or v_secret is null then return new; end if;
  perform net.http_post(url := v_url, body := jsonb_build_object('order_id', new.id, 'kind', v_kind),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-bk-secret', v_secret), timeout_milliseconds := 5000);
  return new;
exception when others then
  raise warning 'bk_order_email_notify: %', sqlerrm;   -- an email problem never blocks an order
  return new;
end $$;
revoke all on function public.bk_order_email_notify() from public, anon, authenticated;

drop trigger if exists bk_orders_email on public.bk_orders;
create trigger bk_orders_email after insert or update of status on public.bk_orders
  for each row execute function public.bk_order_email_notify();
