-- Brownstone Kitchen: fixes from the waitlist and pre-order review (Logan 2026-12-21: "give me the easiest fixes for all
-- issue in the pre order report in order and execute the fix for any obvious issues"). Runs after 20261219090000.
-- Safe to run again.
--
-- 1. Price lock: a pre-order keeps the price it was set at (bk_preorders.price_cents), so a later price change doesn't
--    re-value every pre-order on the Waiting list page or in the daily report.
-- 2. Consent source: bk_profiles.consent_source says how the email opt-in was given ('site', 'preorder' or 'staff').
--    Pre-ordering still puts the member on the waitlist (Logan 2026-12-18), and now the record says so.
-- 3. Off-list holders: someone who leaves the list keeps their pre-order (nothing is deleted for them), and the kitchen's
--    Waiting list now shows them at the bottom, marked as off the list, instead of hiding them.
-- 4. Unit costs: products with no cost get the master business plan's unit cost (BK-004, 2026-12-18), so margins and the
--    feed's contribution can be counted. A cost already set in the store is never changed.

-- 1. price lock ────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.bk_preorders add column if not exists price_cents integer
  check (price_cents is null or price_cents between 0 and 100000);
update public.bk_preorders x set price_cents = p.price_cents
  from public.bk_products p where p.id = x.product_id and x.price_cents is null;

-- 2. consent source ────────────────────────────────────────────────────────────────────────────────────────────
alter table public.bk_profiles add column if not exists consent_source text
  check (consent_source is null or consent_source in ('site','preorder','staff'));
update public.bk_profiles set consent_source = 'site' where email_opt_in and consent_source is null;

create or replace function public.bk_stamp_consent_source() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email_opt_in and (tg_op = 'INSERT' or not old.email_opt_in) then
    new.consent_source := case
      when nullif(current_setting('bk.consent_source', true), '') in ('site','preorder','staff') then current_setting('bk.consent_source', true)
      when auth.uid() is not null and auth.uid() <> new.id and public.bk_is_staff() then 'staff'
      else 'site' end;
  elsif tg_op = 'UPDATE' then
    new.consent_source := old.consent_source;            -- only a new opt-in changes it; nobody edits it by hand
  end if;
  return new;
end $$;
revoke all on function public.bk_stamp_consent_source() from public, anon, authenticated;
drop trigger if exists bk_profiles_consent_source on public.bk_profiles;
create trigger bk_profiles_consent_source before insert or update on public.bk_profiles
  for each row execute function public.bk_stamp_consent_source();

-- the same function as 20261219090000, plus the price lock and the consent source
create or replace function public.bk_set_preorder(p_product uuid, p_qty integer) returns void
language plpgsql security definer set search_path = public as $$
declare price integer;
begin
  if auth.uid() is null then raise exception 'sign in to pre-order' using errcode = '42501'; end if;
  if p_qty is null or p_qty < 0 or p_qty > 20 then raise exception 'pre-order between 0 and 20 of an item' using errcode = 'P0001'; end if;
  select price_cents into price from public.bk_products
    where id = p_product and active and (not needs_licensed_kitchen or public.bk_shared_kitchen());
  if not found then
    raise exception 'that item can''t be pre-ordered' using errcode = 'P0001';
  end if;
  if p_qty = 0 then
    delete from public.bk_preorders where profile_id = auth.uid() and product_id = p_product;
  else
    if (select count(*) from public.bk_preorders where profile_id = auth.uid() and product_id <> p_product) >= 30 then
      raise exception 'a pre-order holds up to 30 items' using errcode = 'P0001';
    end if;
    insert into public.bk_preorders (profile_id, product_id, qty, price_cents) values (auth.uid(), p_product, p_qty, price)
      on conflict (profile_id, product_id) do update set qty = excluded.qty, updated_at = now(),
        price_cents = coalesce(public.bk_preorders.price_cents, excluded.price_cents);   -- the first price holds
    perform set_config('bk.consent_source', 'preorder', true);
    update public.bk_profiles set email_opt_in = true where id = auth.uid() and not email_opt_in;
    perform set_config('bk.consent_source', '', true);
  end if;
end $$;
revoke all on function public.bk_set_preorder(uuid, integer) from public, anon;
grant execute on function public.bk_set_preorder(uuid, integer) to authenticated;

-- 3. the Waiting list: places for people on the list, then pre-order holders who have left it (place null) ──────
drop function if exists public.bk_waitlist_board();
create or replace function public.bk_waitlist_board()
returns table (place integer, joined timestamptz, full_name text, email text, preordered text, preorder_cents integer,
               orders integer, ordered text, spent_cents integer, on_list boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.bk_is_staff() then
    raise exception 'the waiting list is for the kitchen team' using errcode = '42501';
  end if;
  return query
  with people as (
    select p.*, (p.email_opt_in and p.waitlist_at is not null) as listed
    from public.bk_profiles p
    where (p.email_opt_in and p.waitlist_at is not null)
       or exists (select 1 from public.bk_preorders x where x.profile_id = p.id)
  ), placed as (
    select people.*, case when listed then row_number() over (partition by listed order by waitlist_at, created_at, id) end as pl
    from people
  )
  select pl::integer, coalesce(p.waitlist_at, p.updated_at), p.full_name, p.email,
         coalesce(po.items, ''), coalesce(po.cents, 0)::integer,
         coalesce(o.n, 0)::integer, coalesce(o.items, ''), coalesce(o.spent, 0)::integer, p.listed
  from placed p
  left join lateral (
    select count(distinct ord.id) as n, sum(ord.total_cents) as spent,
           (select string_agg(x.qty || ' × ' || x.name, ', ' order by x.first)
              from (select i.name, sum(i.qty) as qty, min(ord2.created_at) as first
                      from public.bk_orders ord2 join public.bk_order_items i on i.order_id = ord2.id
                     where ord2.profile_id = p.id and ord2.status <> 'cancelled'
                     group by i.name) x) as items
    from public.bk_orders ord where ord.profile_id = p.id and ord.status <> 'cancelled'
  ) o on true
  left join lateral (
    select string_agg(x.qty || ' × ' || pr.name, ', ' order by pr.sort, pr.name) as items,
           sum(x.qty * coalesce(x.price_cents, pr.price_cents)) as cents
    from public.bk_preorders x join public.bk_products pr on pr.id = x.product_id
    where x.profile_id = p.id
  ) po on true
  order by p.listed desc, p.pl nulls last, p.updated_at
  limit 2000;
end $$;
revoke all on function public.bk_waitlist_board() from public, anon;
grant execute on function public.bk_waitlist_board() to authenticated;

-- 4. unit costs from the master business plan, only where the store has none ─────────────────────────────────────
update public.bk_products p set cost_cents = c.cents, updated_at = now()
from (values ('country-sourdough', 240), ('sea-salt-focaccia', 400), ('baguette', 90), ('olive-oil-crackers', 150),
             ('black-pepper-crackers', 160), ('seeded-crackers', 190), ('seasonal-crackers', 200), ('pasta-night-kit', 500),
             ('dill-brining-blend', 240), ('scallion-chili-sourdough', 340), ('rosemary-focaccia', 420),
             ('rosemary-thyme-crackers', 160), ('egg-tagliatelle', 196), ('sage-ravioli', 500),
             ('lemon-pepper-tagliatelle', 220), ('saffron-pappardelle', 300), ('squash-ravioli', 500), ('sunday-sauce', 400),
             ('margherita-pizza', 700), ('saturday-pinwheel', 120), ('garlic-dill-pickles', 320)) as c(slug, cents)
where p.slug = c.slug and p.cost_cents is null;
