-- Brownstone Kitchen: where each person sits on the waitlist (Logan 2026-12-18: "build a waitlist viewing page to track
-- and display where people sit on the list, store it in Database and pull it to a site
-- brownstonekitchen.com/waitinglist.html").
--
-- bk_profiles.waitlist_at is when the person last joined the list (email_opt_in turned on). Their place is their order by
-- that time among everyone on the list; leaving the list clears it, and joining again goes to the back. The kitchen's
-- Waiting list page reads bk_waitlist_board() (staff only, below). Safe to run again.
alter table public.bk_profiles add column if not exists waitlist_at timestamptz;

-- everyone already on the list keeps the order they joined in
update public.bk_profiles set waitlist_at = coalesce(consent_at, created_at)
  where email_opt_in and waitlist_at is null;
update public.bk_profiles set waitlist_at = null where not email_opt_in and waitlist_at is not null;

create index if not exists bk_profiles_waitlist_at on public.bk_profiles (waitlist_at) where waitlist_at is not null;

create or replace function public.bk_stamp_waitlist() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email_opt_in and (tg_op = 'INSERT' or not old.email_opt_in) then new.waitlist_at := now();
  elsif not new.email_opt_in then new.waitlist_at := null;
  elsif tg_op = 'UPDATE' then new.waitlist_at := old.waitlist_at;   -- nobody moves themselves up the list
  end if;
  return new;
end $$;
revoke all on function public.bk_stamp_waitlist() from public, anon, authenticated;

drop trigger if exists bk_profiles_waitlist on public.bk_profiles;
create trigger bk_profiles_waitlist before insert or update on public.bk_profiles
  for each row execute function public.bk_stamp_waitlist();

-- Pre-orders (Logan 2026-12-18: "add a pre-order function to the waitlist"). While the site is a waitlist, a member can
-- set aside what they want from the first bake: a product and how many, saved here. Nothing is paid or taken off the
-- rack; the kitchen sees it on the Waiting list and the member confirms it as a real order when the bake opens.
-- Setting a pre-order puts the member on the waitlist if they weren't already.
create table if not exists public.bk_preorders (
  profile_id  uuid not null references public.bk_profiles(id) on delete cascade,
  product_id  uuid not null references public.bk_products(id) on delete cascade,
  qty         integer not null check (qty between 1 and 20),
  updated_at  timestamptz not null default now(),
  primary key (profile_id, product_id)
);
alter table public.bk_preorders enable row level security;
drop policy if exists bk_preorders_own on public.bk_preorders;
create policy bk_preorders_own on public.bk_preorders for select to authenticated
  using (profile_id = auth.uid() or public.bk_is_staff());
revoke all on public.bk_preorders from anon;
revoke insert, update, delete on public.bk_preorders from authenticated;   -- changes go through bk_set_preorder only
grant select on public.bk_preorders to authenticated;

create or replace function public.bk_set_preorder(p_product uuid, p_qty integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sign in to pre-order' using errcode = '42501'; end if;
  if p_qty is null or p_qty < 0 or p_qty > 20 then raise exception 'pre-order between 0 and 20 of an item' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.bk_products where id = p_product and active and (not needs_licensed_kitchen or public.bk_shared_kitchen())) then
    raise exception 'that item can''t be pre-ordered' using errcode = 'P0001';
  end if;
  if p_qty = 0 then
    delete from public.bk_preorders where profile_id = auth.uid() and product_id = p_product;
  else
    if (select count(*) from public.bk_preorders where profile_id = auth.uid() and product_id <> p_product) >= 30 then
      raise exception 'a pre-order holds up to 30 items' using errcode = 'P0001';
    end if;
    insert into public.bk_preorders (profile_id, product_id, qty) values (auth.uid(), p_product, p_qty)
      on conflict (profile_id, product_id) do update set qty = excluded.qty, updated_at = now();
    update public.bk_profiles set email_opt_in = true where id = auth.uid() and not email_opt_in;
  end if;
end $$;
revoke all on function public.bk_set_preorder(uuid, integer) from public, anon;
grant execute on function public.bk_set_preorder(uuid, integer) to authenticated;

-- Logan 2026-12-18, on seeing it: "make this an admin page / show full first and last name with what they ordered".
-- So the board is for the kitchen only (bk_is_staff(): staff or owner, signed in with the authenticator code): each place,
-- the day joined, the full name, the email, their pre-order, and what they have ordered (every order that isn't cancelled).
drop function if exists public.bk_waitlist_board();
create or replace function public.bk_waitlist_board()
returns table (place integer, joined timestamptz, full_name text, email text, preordered text, preorder_cents integer, orders integer, ordered text, spent_cents integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.bk_is_staff() then
    raise exception 'the waiting list is for the kitchen team' using errcode = '42501';
  end if;
  return query
  select (row_number() over (order by p.waitlist_at, p.created_at, p.id))::integer,
         p.waitlist_at, p.full_name, p.email,
         coalesce(po.items, ''), coalesce(po.cents, 0)::integer,
         coalesce(o.n, 0)::integer, coalesce(o.items, ''), coalesce(o.spent, 0)::integer
  from public.bk_profiles p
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
    select string_agg(x.qty || ' × ' || pr.name, ', ' order by pr.sort, pr.name) as items, sum(x.qty * pr.price_cents) as cents
    from public.bk_preorders x join public.bk_products pr on pr.id = x.product_id
    where x.profile_id = p.id
  ) po on true
  where p.email_opt_in and p.waitlist_at is not null
  order by 1
  limit 2000;
end $$;
revoke all on function public.bk_waitlist_board() from public, anon;
grant execute on function public.bk_waitlist_board() to authenticated;
