-- Brownstone Kitchen: no cancellations (Logan 2026-12-18: "no cancellations", then "switch it off too").
-- Every sale is final. A customer can no longer cancel their own order, before or after ordering closes. Staff can still
-- cancel an order (the Kitchen page and the kitchen app set its status), for example when a bake is called off.
-- Safe to run again. The function stays so an older copy of the site gets a clear answer instead of a missing call.
create or replace function public.bk_cancel_my_order(p_order uuid) returns public.bk_orders
language plpgsql security definer set search_path = public as $$
begin
  raise exception 'orders can''t be cancelled; every sale is final. Message the kitchen if something is wrong'
    using errcode = 'P0001';
end $$;
revoke all on function public.bk_cancel_my_order(uuid) from public, anon;
grant execute on function public.bk_cancel_my_order(uuid) to authenticated;
