-- Swipe at pickup, refunds and disputes (Logan 2026-12-17: "draft swipe and all transaction processes").
-- Runs after 20261217100000_brownstone_card_payments.sql. Money rows are never edited or deleted: a refund is a new
-- row (kind refund, stored as a negative amount like the kitchen app does), and every sum reads refunds as -abs().
-- Card reader payments are recorded by the same bk_record_card_payment as online card payments (note 'Card reader').

-- what has been paid on an order, net of refunds
create or replace function public.bk_order_paid(p_order uuid) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce(sum(case kind when 'payment' then amount_cents when 'refund' then -abs(amount_cents) else 0 end), 0)::integer
  from public.bk_transactions where order_id = p_order
$$;
revoke all on function public.bk_order_paid(uuid) from public, anon, authenticated;

-- the order's payment status after a refund: nothing left is refunded, some left is partly refunded
create or replace function public.bk_after_refund(p_order uuid) returns text
language plpgsql security definer set search_path = public as $$
declare paid integer := public.bk_order_paid(p_order); ps text;
begin
  ps := case when paid <= 0 then 'refunded' else 'part_refunded' end;
  update public.bk_orders set payment_status = ps, updated_at = now() where id = p_order and payment_status is distinct from ps;
  return ps;
end $$;
revoke all on function public.bk_after_refund(uuid) from public, anon, authenticated;

-- A refund Stripe made (from the Kitchen page, the card reader or Stripe's dashboard), or a dispute lost. Found through
-- the card payment it came off (its pi_ reference). One row per Stripe refund id, however often Stripe repeats it.
create or replace function public.bk_record_stripe_refund(p_payment_ref text, p_refund_ref text, p_amount_cents integer, p_note text default 'Stripe refund')
returns text language plpgsql security definer set search_path = public as $$
declare oid uuid; o public.bk_orders;
begin
  if coalesce(p_payment_ref, '') = '' or coalesce(p_refund_ref, '') = '' or p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'a Stripe refund needs the payment it came off, its own reference and an amount' using errcode = '22023';
  end if;
  select order_id into oid from public.bk_transactions where provider_ref = p_payment_ref and kind = 'payment';
  if oid is null then return 'no such payment'; end if;
  select * into o from public.bk_orders where id = oid for update;
  if exists (select 1 from public.bk_transactions where provider_ref = p_refund_ref) then return 'already recorded'; end if;
  insert into public.bk_transactions (order_id, kind, method, amount_cents, provider_ref, note)
    values (oid, 'refund', 'card', -abs(p_amount_cents), p_refund_ref, left(coalesce(nullif(p_note, ''), 'Stripe refund'), 80));
  return public.bk_after_refund(oid);
end $$;
revoke all on function public.bk_record_stripe_refund(text, text, integer, text) from public, anon, authenticated;
grant execute on function public.bk_record_stripe_refund(text, text, integer, text) to service_role;

-- Something about a card payment the kitchen should see: a dispute opened, won or lost, a refund that failed, a card
-- declined. It goes in the activity log (bk_events, staff only) as entity 'payment'; once per Stripe reference.
-- Only Stripe's short reason code is kept: never a card, a name, an email or a phone number.
create or replace function public.bk_note_payment_issue(p_kind text, p_ref text, p_payment_ref text, p_amount_cents integer, p_reason text)
returns text language plpgsql security definer set search_path = public as $$
declare oid uuid; code text;
begin
  if p_kind not in ('dispute','dispute_won','dispute_lost','refund_failed','card_declined') or coalesce(p_ref, '') = '' then
    raise exception 'unknown payment issue' using errcode = '22023';
  end if;
  if exists (select 1 from public.bk_events where entity = 'payment' and action = p_kind and data->>'ref' = p_ref) then return 'already noted'; end if;
  select order_id into oid from public.bk_transactions where provider_ref = p_payment_ref and kind = 'payment';
  if oid is null and p_kind = 'card_declined' and p_payment_ref is not null then oid := null; end if;
  select o.code into code from public.bk_orders o where o.id = oid;
  insert into public.bk_events (actor, entity, entity_id, action, data)
    values (null, 'payment', coalesce(oid::text, p_payment_ref, p_ref), p_kind,
            jsonb_build_object('ref', p_ref, 'payment_ref', p_payment_ref, 'order_id', oid, 'code', code,
                               'amount_cents', coalesce(p_amount_cents, 0), 'reason', left(coalesce(p_reason, ''), 80)));
  return 'noted';
end $$;
revoke all on function public.bk_note_payment_issue(text, text, text, integer, text) from public, anon, authenticated;
grant execute on function public.bk_note_payment_issue(text, text, text, integer, text) to service_role;

-- A refund the kitchen gave back by Zelle, Cash App, cash or another way (card refunds through Stripe come in by the
-- webhook instead). Staff only; never more than was paid; the order's status follows in the same step.
create or replace function public.bk_refund_order(p_order uuid, p_amount_cents integer, p_method text, p_note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare o public.bk_orders; paid integer;
begin
  if not public.bk_is_staff() then raise exception 'kitchen accounts only' using errcode = '42501'; end if;
  if p_method not in ('cash','transfer','other','card') then raise exception 'method is cash, transfer, other or card' using errcode = '22023'; end if;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'a refund needs an amount' using errcode = '22023'; end if;
  select * into o from public.bk_orders where id = p_order for update;
  if not found then raise exception 'no such order' using errcode = 'P0002'; end if;
  paid := public.bk_order_paid(o.id);
  if p_amount_cents > paid then raise exception 'only % cents was paid on this order', paid using errcode = '22023'; end if;
  insert into public.bk_transactions (order_id, kind, method, amount_cents, note, by_profile)
    values (o.id, 'refund', p_method, -p_amount_cents, left(nullif(p_note, ''), 200), auth.uid());
  return public.bk_after_refund(o.id);
end $$;
revoke all on function public.bk_refund_order(uuid, integer, text, text) from public, anon;
grant execute on function public.bk_refund_order(uuid, integer, text, text) to authenticated;
