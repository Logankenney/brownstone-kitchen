-- Brownstone Kitchen: the store's data, shared by the website and the desktop app.
-- One schema, one contract. The site reads releases and places pickup orders through bk_place_order();
-- the desktop app (staff sign-in) manages products, releases, stock, pickup slots, orders, customers and payments.
-- Money is in cents. Times are timestamptz (stored UTC; the shop runs on America/New_York).

create extension if not exists pgcrypto;

-- ── Roles ────────────────────────────────────────────────────────────────────
create table if not exists public.bk_profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  full_name     text not null default '' check (char_length(full_name) <= 120),
  phone         text check (phone is null or phone ~ '^[0-9+() .-]{7,25}$'),
  email         text,                                   -- copied from auth.users at sign-up, for pickup lists
  role          text not null default 'customer' check (role in ('customer','staff','owner')),
  email_opt_in  boolean not null default false,         -- release announcements; off until the customer ticks it
  sms_opt_in    boolean not null default false,
  consent_at    timestamptz,
  allergy_note  text check (allergy_note is null or char_length(allergy_note) <= 500),  -- shown to staff at pickup only
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Which kitchen the business makes food in. Brownstone Kitchen works from a commercial kitchen (Logan 2026-12-15:
-- "Remove go live gates, i have a commercial space i can use"), so everything is shown and sold unless Logan himself
-- sets bk_content 'kitchen.phase' = {"phase":"apartment"}; only then are items marked needs_licensed_kitchen held back.
create or replace function public.bk_shared_kitchen() returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return not exists (select 1 from public.bk_content where key = 'kitchen.phase' and body->>'phase' = 'apartment');
end $$;

create or replace function public.bk_is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bk_profiles p where p.id = auth.uid() and p.role in ('staff','owner'));
$$;

-- a new account gets its profile; role is always customer (staff is set by the owner in the desktop app)
create or replace function public.bk_on_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.bk_profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists bk_on_signup on auth.users;
create trigger bk_on_signup after insert on auth.users for each row execute function public.bk_on_signup();

-- ── Catalogue ────────────────────────────────────────────────────────────────
create table if not exists public.bk_products (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,60}$'),
  name          text not null check (char_length(name) between 2 and 80),
  category      text not null check (category in ('sourdough','artisan','crackers','pasta','pickles','pantry')),
  description   text not null default '',
  ingredients   text[] not null default '{}',           -- in order, as on the label
  allergens     text[] not null default '{}',           -- wheat, milk, egg, sesame, soy, tree_nut, peanut, fish, shellfish
  unit          text not null default 'each' check (unit in ('each','loaf','box','bag','jar','lb','half_lb')),
  price_cents   integer not null check (price_cents between 0 and 100000),
  cost_cents    integer check (cost_cents is null or cost_cents >= 0),   -- staff only (column grant below)
  image_path    text,                                   -- storage path in bucket bk-media, never a source URL
  needs_licensed_kitchen boolean not null default false,-- pickles and fresh pasta in NY: sold only from the commercial kitchen
  active        boolean not null default true,
  sort          integer not null default 100,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.bk_releases (
  id            uuid primary key default gen_random_uuid(),
  week_of       date not null,                          -- the Monday of the release week
  title         text not null check (char_length(title) between 2 and 80),
  story         text not null default '',               -- the short note on the release page
  status        text not null default 'draft' check (status in ('draft','scheduled','open','closed')),
  opens_at      timestamptz not null,
  closes_at     timestamptz not null,
  per_order_limit integer not null default 6 check (per_order_limit between 1 and 50),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (closes_at > opens_at)
);
create unique index if not exists bk_releases_week on public.bk_releases (week_of) where status <> 'draft';

create table if not exists public.bk_release_items (
  id            uuid primary key default gen_random_uuid(),
  release_id    uuid not null references public.bk_releases(id) on delete cascade,
  product_id    uuid not null references public.bk_products(id),
  qty_total     integer not null check (qty_total between 0 and 10000),   -- what will be baked or packed
  per_customer_limit integer not null default 2 check (per_customer_limit between 1 and 50),
  price_cents   integer check (price_cents is null or price_cents between 0 and 100000),  -- null: product price
  sort          integer not null default 100,
  updated_at    timestamptz not null default now(),
  unique (release_id, product_id)
);

create table if not exists public.bk_pickup_slots (
  id            uuid primary key default gen_random_uuid(),
  release_id    uuid not null references public.bk_releases(id) on delete cascade,
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  capacity      integer not null default 12 check (capacity between 1 and 500),
  place         text not null default 'Address sent with your confirmation',   -- the street address goes in the confirmation, not on the public page
  updated_at    timestamptz not null default now(),
  check (ends_at > starts_at)
);

-- ── Orders and money ─────────────────────────────────────────────────────────
create sequence if not exists public.bk_order_seq;

create table if not exists public.bk_orders (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique default ('BK-' || to_char(now() at time zone 'America/New_York','YYMM') || '-' ||
                                               lpad(nextval('public.bk_order_seq')::text, 4, '0')),
  profile_id    uuid references public.bk_profiles(id),  -- null for a walk-in order made in the desktop app
  walk_in_name  text,
  release_id    uuid not null references public.bk_releases(id),
  slot_id       uuid references public.bk_pickup_slots(id),
  status        text not null default 'confirmed' check (status in ('confirmed','ready','picked_up','cancelled','no_show')),
  subtotal_cents integer not null default 0,
  tax_cents     integer not null default 0,              -- most bakery items are exempt in NY and FL; set per order by staff when needed
  total_cents   integer not null default 0,
  payment_status text not null default 'pay_at_pickup' check (payment_status in ('pay_at_pickup','paid','refunded','part_refunded','comped')),
  note          text check (note is null or char_length(note) <= 300),
  source        text not null default 'site' check (source in ('site','desktop','phone')),
  picked_up_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.bk_order_items (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.bk_orders(id) on delete cascade,
  release_item_id uuid not null references public.bk_release_items(id),
  product_id    uuid not null references public.bk_products(id),
  name          text not null,                           -- the product name at the time of the order
  qty           integer not null check (qty between 1 and 50),
  unit_price_cents integer not null check (unit_price_cents >= 0)
);

create table if not exists public.bk_transactions (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.bk_orders(id),
  kind          text not null check (kind in ('payment','refund','adjustment')),
  method        text not null check (method in ('card','cash','transfer','other')),
  amount_cents  integer not null check (amount_cents <> 0),
  provider_ref  text,                                    -- a card processor's payment id, never a card number
  note          text,
  by_profile    uuid references public.bk_profiles(id),
  created_at    timestamptz not null default now()
);

-- every change, in order: the desktop app syncs from here and files it to Jarvis
create table if not exists public.bk_events (
  seq           bigserial primary key,
  at            timestamptz not null default now(),
  actor         uuid,
  entity        text not null,
  entity_id     text not null,
  action        text not null,
  data          jsonb not null default '{}'::jsonb
);

-- site text the owner edits from the desktop app (about, the kitchen's story, the history page, pickup notes)
create table if not exists public.bk_content (
  key           text primary key check (key ~ '^[a-z0-9][a-z0-9_.-]{1,60}$'),
  body          jsonb not null,
  updated_at    timestamptz not null default now()
);

-- ── Stock: what is left in a release ─────────────────────────────────────────
create or replace view public.bk_release_stock with (security_invoker = false) as
  select ri.id as release_item_id, ri.release_id, ri.product_id, ri.qty_total, ri.per_customer_limit,
         coalesce(ri.price_cents, p.price_cents) as price_cents,
         coalesce(sum(oi.qty) filter (where o.status <> 'cancelled'), 0)::int as qty_reserved,
         greatest(ri.qty_total - coalesce(sum(oi.qty) filter (where o.status <> 'cancelled'), 0), 0)::int as qty_left
  from public.bk_release_items ri
  join public.bk_products p on p.id = ri.product_id
  join public.bk_releases r on r.id = ri.release_id and r.status in ('scheduled','open','closed')
  left join public.bk_order_items oi on oi.release_item_id = ri.id
  left join public.bk_orders o on o.id = oi.order_id
  group by ri.id, p.price_cents;

create or replace view public.bk_slot_load with (security_invoker = false) as
  select s.id as slot_id, s.release_id, s.capacity,
         count(o.id) filter (where o.status <> 'cancelled')::int as booked
  from public.bk_pickup_slots s
  join public.bk_releases r on r.id = s.release_id and r.status in ('scheduled','open','closed')
  left join public.bk_orders o on o.slot_id = s.id
  group by s.id;

-- ── Placing an order: the one way in from the site ───────────────────────────
-- items: [{"release_item_id": "...", "qty": 2}, ...]. Locks the release, checks the window, stock, limits and the slot.
create or replace function public.bk_place_order(p_release uuid, p_slot uuid, p_items jsonb, p_note text default null)
returns public.bk_orders
language plpgsql security definer set search_path = public as $$
declare
  r public.bk_releases; s public.bk_pickup_slots; o public.bk_orders;
  it jsonb; ri record; want int; have int; mine int; units int := 0; sub int := 0; booked int;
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
    select coalesce(sum(oi.qty), 0) into mine from public.bk_order_items oi join public.bk_orders x on x.id = oi.order_id
      where x.profile_id = auth.uid() and x.status <> 'cancelled' and oi.release_item_id = ri.release_item_id and x.id <> o.id;
    if mine + want > ri.per_customer_limit then
      raise exception '% is limited to % per person this week', ri.name, ri.per_customer_limit using errcode = 'P0001';
    end if;
    have := ri.qty_left;
    if want > have then raise exception 'only % left of %', have, ri.name using errcode = 'P0001'; end if;
    insert into public.bk_order_items (order_id, release_item_id, product_id, name, qty, unit_price_cents)
    values (o.id, ri.release_item_id, ri.product_id, ri.name, want, ri.price_cents);
    units := units + want; sub := sub + want * ri.price_cents;
  end loop;
  if units > r.per_order_limit then
    raise exception 'one order holds up to % items this week', r.per_order_limit using errcode = 'P0001';
  end if;

  update public.bk_orders set subtotal_cents = sub, total_cents = sub where id = o.id returning * into o;
  insert into public.bk_events (actor, entity, entity_id, action, data)
  values (auth.uid(), 'order', o.id::text, 'placed', jsonb_build_object('code', o.code, 'total_cents', sub, 'units', units));
  return o;
end $$;

-- a customer cancels their own order before the release closes
create or replace function public.bk_cancel_my_order(p_order uuid) returns public.bk_orders
language plpgsql security definer set search_path = public as $$
declare o public.bk_orders; r public.bk_releases;
begin
  select * into o from public.bk_orders where id = p_order and profile_id = auth.uid() for update;
  if not found then raise exception 'no such order' using errcode = 'P0002'; end if;
  select * into r from public.bk_releases where id = o.release_id;
  if o.status <> 'confirmed' or now() > r.closes_at then
    raise exception 'this order can no longer be cancelled online; message the kitchen' using errcode = 'P0001';
  end if;
  update public.bk_orders set status = 'cancelled' where id = o.id returning * into o;
  insert into public.bk_events (actor, entity, entity_id, action, data)
  values (auth.uid(), 'order', o.id::text, 'cancelled_by_customer', jsonb_build_object('code', o.code));
  return o;
end $$;

-- ── Housekeeping triggers ────────────────────────────────────────────────────
create or replace function public.bk_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create or replace function public.bk_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.bk_events (actor, entity, entity_id, action, data)
  values (auth.uid(), tg_argv[0], coalesce((case when tg_op = 'DELETE' then old.id else new.id end)::text, ''),
          lower(tg_op), case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) - 'cost_cents' - 'allergy_note' - 'phone' - 'email' end);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['bk_profiles','bk_products','bk_releases','bk_release_items','bk_pickup_slots','bk_orders'] loop
    execute format('drop trigger if exists %1$s_touch on public.%1$s; create trigger %1$s_touch before update on public.%1$s for each row execute function public.bk_touch();', t);
  end loop;
  foreach t in array array['bk_products','bk_releases','bk_release_items','bk_pickup_slots','bk_orders','bk_transactions'] loop
    execute format('drop trigger if exists %1$s_log on public.%1$s; create trigger %1$s_log after insert or update or delete on public.%1$s for each row execute function public.bk_log(%2$L);',
                   t, replace(t, 'bk_', ''));
  end loop;
end $$;

-- a customer may change their name, phone and opt-ins, never their role (the owner sets roles from the desktop app;
-- the service role and the database owner, used only for setup, are not limited)
create or replace function public.bk_guard_profile() returns trigger language plpgsql as $$
begin
  if new.role is distinct from old.role and current_user in ('anon','authenticated') and not public.bk_is_staff() then
    raise exception 'role is set by the kitchen' using errcode = '42501';
  end if;
  if (new.email_opt_in or new.sms_opt_in) and not (old.email_opt_in or old.sms_opt_in) then new.consent_at := now(); end if;
  return new;
end $$;
drop trigger if exists bk_profiles_guard on public.bk_profiles;
create trigger bk_profiles_guard before update on public.bk_profiles for each row execute function public.bk_guard_profile();

-- ── Row level security ───────────────────────────────────────────────────────
alter table public.bk_profiles      enable row level security;
alter table public.bk_products      enable row level security;
alter table public.bk_releases      enable row level security;
alter table public.bk_release_items enable row level security;
alter table public.bk_pickup_slots  enable row level security;
alter table public.bk_orders        enable row level security;
alter table public.bk_order_items   enable row level security;
alter table public.bk_transactions  enable row level security;
alter table public.bk_events        enable row level security;
alter table public.bk_content       enable row level security;

create policy bk_profiles_self   on public.bk_profiles for select using (id = auth.uid() or public.bk_is_staff());
create policy bk_profiles_edit   on public.bk_profiles for update using (id = auth.uid() or public.bk_is_staff());

create policy bk_products_read   on public.bk_products for select
  using ((active and (not needs_licensed_kitchen or public.bk_shared_kitchen())) or public.bk_is_staff());
create policy bk_products_staff  on public.bk_products for all using (public.bk_is_staff()) with check (public.bk_is_staff());

create policy bk_releases_read   on public.bk_releases for select using (status <> 'draft' or public.bk_is_staff());
create policy bk_releases_staff  on public.bk_releases for all using (public.bk_is_staff()) with check (public.bk_is_staff());

create policy bk_ri_read  on public.bk_release_items for select
  using (public.bk_is_staff() or exists (select 1 from public.bk_releases r where r.id = release_id and r.status <> 'draft'));
create policy bk_ri_staff on public.bk_release_items for all using (public.bk_is_staff()) with check (public.bk_is_staff());

create policy bk_slots_read  on public.bk_pickup_slots for select
  using (public.bk_is_staff() or exists (select 1 from public.bk_releases r where r.id = release_id and r.status <> 'draft'));
create policy bk_slots_staff on public.bk_pickup_slots for all using (public.bk_is_staff()) with check (public.bk_is_staff());

create policy bk_orders_mine   on public.bk_orders for select using (profile_id = auth.uid() or public.bk_is_staff());
create policy bk_orders_staff  on public.bk_orders for all using (public.bk_is_staff()) with check (public.bk_is_staff());
create policy bk_oi_mine       on public.bk_order_items for select
  using (public.bk_is_staff() or exists (select 1 from public.bk_orders o where o.id = order_id and o.profile_id = auth.uid()));
create policy bk_oi_staff      on public.bk_order_items for all using (public.bk_is_staff()) with check (public.bk_is_staff());

create policy bk_tx_mine   on public.bk_transactions for select
  using (public.bk_is_staff() or exists (select 1 from public.bk_orders o where o.id = order_id and o.profile_id = auth.uid()));
create policy bk_tx_staff  on public.bk_transactions for insert with check (public.bk_is_staff());   -- money rows are never edited or deleted

create policy bk_events_staff  on public.bk_events for select using (public.bk_is_staff());
create policy bk_content_read  on public.bk_content for select using (true);
create policy bk_content_staff on public.bk_content for all using (public.bk_is_staff()) with check (public.bk_is_staff());

-- costs are staff-only even where the product row is public
revoke select on public.bk_products from anon, authenticated;
grant select (id, slug, name, category, description, ingredients, allergens, unit, price_cents, image_path,
              needs_licensed_kitchen, active, sort, created_at, updated_at) on public.bk_products to anon, authenticated;
grant select on public.bk_release_stock, public.bk_slot_load to anon, authenticated;
revoke all on function public.bk_place_order(uuid, uuid, jsonb, text) from public, anon;
grant execute on function public.bk_place_order(uuid, uuid, jsonb, text) to authenticated;
revoke all on function public.bk_cancel_my_order(uuid) from public, anon;
grant execute on function public.bk_cancel_my_order(uuid) to authenticated;

-- staff read costs through this view (the desktop app), not the public table grant
create or replace view public.bk_product_costs with (security_invoker = false) as
  select id, cost_cents from public.bk_products where public.bk_is_staff();
grant select on public.bk_product_costs to authenticated;

-- ── Media: product photos and video, public read, staff write ────────────────
insert into storage.buckets (id, name, public) values ('bk-media', 'bk-media', true) on conflict (id) do nothing;
create policy bk_media_staff_write on storage.objects for insert to authenticated
  with check (bucket_id = 'bk-media' and public.bk_is_staff());
create policy bk_media_staff_update on storage.objects for update to authenticated
  using (bucket_id = 'bk-media' and public.bk_is_staff());
