-- Change my pickup time (Logan 2026-12-17: "lets connect and build out the profile and reservation page").
-- A customer moves their own order to another window of the same release while ordering is still open, if the window
-- has room and suits every item in the order (day-only items keep their day). Staff move orders from the Kitchen side.
create or replace function public.bk_change_my_slot(p_order uuid, p_slot uuid) returns public.bk_orders
language plpgsql security definer set search_path = public as $$
declare o public.bk_orders; r public.bk_releases; s public.bk_pickup_slots; booked int; bad record; was uuid;
begin
  if auth.uid() is null then raise exception 'sign in to change your order' using errcode = '28000'; end if;
  select * into o from public.bk_orders where id = p_order and profile_id = auth.uid();
  if not found then raise exception 'no such order' using errcode = 'P0002'; end if;
  select * into r from public.bk_releases where id = o.release_id for update;   -- one change or order at a time per release
  select * into o from public.bk_orders where id = p_order for update;
  if o.status <> 'confirmed' or now() > r.closes_at then
    raise exception 'the pickup time can no longer be changed online; message the kitchen' using errcode = 'P0001';
  end if;
  select * into s from public.bk_pickup_slots where id = p_slot and release_id = o.release_id;
  if not found then raise exception 'pick a pickup time from this release' using errcode = 'P0001'; end if;
  if s.id = o.slot_id then return o; end if;
  select count(*) into booked from public.bk_orders where slot_id = s.id and status <> 'cancelled';
  if booked >= s.capacity then raise exception 'that pickup time is full' using errcode = 'P0001'; end if;
  select oi.name, coalesce(ri.pickup_days, p.pickup_days) as days into bad
    from public.bk_order_items oi join public.bk_release_items ri on ri.id = oi.release_item_id join public.bk_products p on p.id = ri.product_id
    where oi.order_id = o.id and coalesce(ri.pickup_days, p.pickup_days) is not null
      and not (extract(dow from s.starts_at at time zone 'America/New_York')::smallint = any(coalesce(ri.pickup_days, p.pickup_days)))
    limit 1;
  if found then raise exception '% is picked up on % only', bad.name, public.bk_day_words(bad.days) using errcode = 'P0001'; end if;
  was := o.slot_id;
  update public.bk_orders set slot_id = s.id where id = o.id returning * into o;
  insert into public.bk_events (actor, entity, entity_id, action, data)
    values (auth.uid(), 'order', o.id::text, 'pickup_changed_by_customer', jsonb_build_object('code', o.code, 'from_slot', was, 'to_slot', s.id));
  return o;
end $$;
revoke all on function public.bk_change_my_slot(uuid, uuid) from public, anon;
grant execute on function public.bk_change_my_slot(uuid, uuid) to authenticated;
