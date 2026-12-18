-- Brownstone Kitchen: no per-person limit on items and no items-per-order limit (Logan 2026-12-18: "remove the
-- reservation maximum on products", then "remove the limit per order as well"). Runs after the security migration.
-- Safe to run again.
-- A customer can reserve as many of an item as are left, in one order or several. Stock, the pickup window's room, the
-- 20-line cap and the order rate limit still apply. A free item (price 0, the dried ancient starter) stays one per
-- order, as Logan chose on 2026-12-16.
-- per_customer_limit and per_order_limit stay as unused, empty columns so older copies of the kitchen app keep syncing.
alter table public.bk_release_items alter column per_customer_limit drop not null;
alter table public.bk_release_items alter column per_customer_limit drop default;
update public.bk_release_items set per_customer_limit = null where per_customer_limit is not null;
comment on column public.bk_release_items.per_customer_limit is 'Not used since 2026-12-18: there is no per-person limit.';
alter table public.bk_releases alter column per_order_limit drop not null;
alter table public.bk_releases alter column per_order_limit drop default;
update public.bk_releases set per_order_limit = null where per_order_limit is not null;
comment on column public.bk_releases.per_order_limit is 'Not used since 2026-12-18: there is no items-per-order limit.';

-- ── Placing an order: the one way in from the site ───────────────────────────
-- items: [{"release_item_id": "...", "qty": 2}, ...]. Locks the release, checks the window, stock and the slot.
create or replace function public.bk_place_order(p_release uuid, p_slot uuid, p_items jsonb, p_note text default null)
returns public.bk_orders
language plpgsql security definer set search_path = public as $$
declare
  r public.bk_releases; s public.bk_pickup_slots; o public.bk_orders;
  it jsonb; ri record; want int; have int; units int := 0; sub int := 0; booked int;
begin
  if auth.uid() is null then raise exception 'sign in to order' using errcode = '28000'; end if;
  select * into r from public.bk_releases where id = p_release for update;
  if not found or r.status <> 'open' or now() < r.opens_at or now() > r.closes_at then
    raise exception 'this release is not taking orders' using errcode = 'P0001';
  end if;
  select * into s from public.bk_pickup_slots where id = p_slot and release_id = p_release;
  if not found then raise exception 'pick a pickup time for this release' using errcode = 'P0001'; end if;
  select count(*) into booked from public.bk_orders where slot_id = p_slot and status <> 'cancelled';
  if booked >= s.capacity then raise exception 'that pickup time is full' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'the bag is empty' using errcode = 'P0001';
  end if;

  insert into public.bk_orders (profile_id, release_id, slot_id, note, source)
  values (auth.uid(), p_release, p_slot, left(p_note, 300), 'site') returning * into o;

  for it in select * from jsonb_array_elements(p_items) loop
    want := (it->>'qty')::int;
    select st.*, p.name, p.needs_licensed_kitchen into ri from public.bk_release_stock st join public.bk_products p on p.id = st.product_id
      where st.release_item_id = (it->>'release_item_id')::uuid and st.release_id = p_release;
    if not found then raise exception 'an item is not in this release' using errcode = 'P0001'; end if;
    if ri.needs_licensed_kitchen and not public.bk_shared_kitchen() then
      raise exception '% is not available yet', ri.name using errcode = 'P0001';
    end if;
    if want is null or want < 1 then raise exception 'quantities start at 1' using errcode = 'P0001'; end if;
    if ri.price_cents = 0 and want + (select coalesce(sum(qty), 0) from public.bk_order_items
                                       where order_id = o.id and release_item_id = ri.release_item_id) > 1 then
      raise exception '% is one per order', ri.name using errcode = 'P0001';
    end if;
    have := ri.qty_left;
    if want > have then raise exception 'only % left of %', have, ri.name using errcode = 'P0001'; end if;
    insert into public.bk_order_items (order_id, release_item_id, product_id, name, qty, unit_price_cents)
    values (o.id, ri.release_item_id, ri.product_id, ri.name, want, ri.price_cents);
    units := units + want; sub := sub + want * ri.price_cents;
  end loop;

  update public.bk_orders set subtotal_cents = sub, total_cents = sub where id = o.id returning * into o;
  insert into public.bk_events (actor, entity, entity_id, action, data)
  values (auth.uid(), 'order', o.id::text, 'placed', jsonb_build_object('code', o.code, 'total_cents', sub, 'units', units));
  return o;
end $$;

-- each order line: the 20-line cap still holds; the per-person check is gone
create or replace function public.bk_check_order_line() returns trigger
language plpgsql security definer set search_path = public as $$
declare lines int;
begin
  if public.bk_is_staff() then return new; end if;               -- phone orders and fixes by the kitchen
  select count(*) into lines from public.bk_order_items where order_id = new.order_id;
  if lines >= 20 then raise exception 'one order holds up to 20 lines' using errcode = 'P0001'; end if;
  return new;
end $$;
revoke all on function public.bk_check_order_line() from public, anon, authenticated;
