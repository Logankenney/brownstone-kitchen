-- Card payments through Stripe Checkout (Logan 2026-12-17 chose Stripe; web/docs/STRIPE.md has the setup).
-- Stripe tells the bk-stripe-webhook edge function when a payment goes through; the function calls bk_record_card_payment
-- with the service role. Only the service role may run it: customers and staff can't write a card payment this way.

-- one row per Stripe payment, however many times Stripe repeats the event
create unique index if not exists bk_transactions_provider_ref on public.bk_transactions (provider_ref) where provider_ref is not null;

create or replace function public.bk_record_card_payment(p_order uuid, p_amount_cents integer, p_ref text, p_note text default 'Stripe')
returns text language plpgsql security definer set search_path = public as $$
declare o public.bk_orders; paid integer;
begin
  if p_ref is null or p_ref = '' or p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'a card payment needs its Stripe reference and an amount' using errcode = '22023';
  end if;
  select * into o from public.bk_orders where id = p_order for update;
  if not found then return 'no such order'; end if;
  if exists (select 1 from public.bk_transactions where provider_ref = p_ref) then return 'already recorded'; end if;
  -- the money arrived, so it is always written down, even on a cancelled order (the kitchen then refunds it)
  insert into public.bk_transactions (order_id, kind, method, amount_cents, provider_ref, note)
    values (o.id, 'payment', 'card', p_amount_cents, p_ref, left(coalesce(nullif(p_note, ''), 'Stripe'), 80));
  select coalesce(sum(case kind when 'payment' then amount_cents when 'refund' then -abs(amount_cents) else 0 end), 0)
    into paid from public.bk_transactions where order_id = o.id;
  if o.status = 'cancelled' then return 'recorded on a cancelled order: refund it'; end if;
  if o.payment_status = 'pay_at_pickup' and paid >= o.total_cents then
    update public.bk_orders set payment_status = 'paid', updated_at = now() where id = o.id;
    return 'paid';
  end if;
  return 'recorded';
end $$;
revoke all on function public.bk_record_card_payment(uuid, integer, text, text) from public, anon, authenticated;
grant execute on function public.bk_record_card_payment(uuid, integer, text, text) to service_role;
