-- Brownstone Kitchen: pickup-day items. Runs after the core and lots migrations. Additive.
-- A release item can be tied to the pickup days it is made for (the Sunday sauce on Sunday, the Monday pizza on Monday).
-- pickup_days holds days of the week in New York time, 0 = Sunday ... 6 = Saturday. null means any pickup day of the release.
alter table public.bk_release_items
  add column if not exists pickup_days smallint[]
  check (pickup_days is null or (cardinality(pickup_days) between 1 and 7 and pickup_days <@ array[0,1,2,3,4,5,6]::smallint[]));
comment on column public.bk_release_items.pickup_days is
  'Days of the week (New York time, 0 = Sunday ... 6 = Saturday) this item can be picked up. null = any pickup day of the release.';

-- "Sunday", "Friday or Saturday": the days in pickup order (Friday first), for messages a customer reads.
create or replace function public.bk_day_words(p_days smallint[]) returns text
language sql immutable set search_path = public as $$
  select string_agg(trim(to_char(date '2023-01-01' + d, 'Day')), ' or ' order by (d + 2) % 7)
  from (select distinct unnest(p_days)::int as d) x
$$;

-- An order line must match its order's pickup window: bk_place_order adds lines one by one, so a line for the wrong
-- day stops the whole order. Staff adding a line by hand (a phone order, an exception) are not held to it.
create or replace function public.bk_check_pickup_day() returns trigger
language plpgsql security definer set search_path = public as $$
declare days smallint[]; starts timestamptz;
begin
  select ri.pickup_days into days from public.bk_release_items ri where ri.id = new.release_item_id;
  if days is null or public.bk_is_staff() then return new; end if;
  select s.starts_at into starts from public.bk_orders o join public.bk_pickup_slots s on s.id = o.slot_id where o.id = new.order_id;
  if starts is null then return new; end if;
  if not (extract(dow from starts at time zone 'America/New_York')::smallint = any(days)) then
    raise exception '% is picked up on % only', new.name, public.bk_day_words(days) using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.bk_check_pickup_day() from public, anon, authenticated;

drop trigger if exists bk_order_items_pickup_day on public.bk_order_items;
create trigger bk_order_items_pickup_day before insert on public.bk_order_items
  for each row execute function public.bk_check_pickup_day();
