-- Brownstone Kitchen lot tracing (Logan 2026-12-15: "Build a lot tracing system for every item we use").
-- Every item received or harvested is a lot (ingredients, packaging, labels, home-grown herbs). Every bake is a batch
-- with its own code, the lots that went into it, and a hold / release decision. A complaint is an incident tied to a
-- batch. From any lot or batch the kitchen app traces forward to every order and customer, and back to every supplier.
-- Staff only: customers never read these tables. Nothing is deleted.

create table public.bk_lots (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique,                 -- our own lot number, printed on the bin: L-261215-FLOUR-01
  kind          text not null default 'ingredient' check (kind in ('ingredient','packaging','label','grown','other')),
  item          text not null,                        -- "Bread flour", "Kraft bread bag", "Rosemary (grown)"
  supplier      text not null default '',             -- who it came from; "Brownstone Kitchen" for home-grown
  supplier_lot  text not null default '',             -- the lot or date code printed on the supplier's package
  received_on   date not null default current_date,   -- for home-grown: the harvest date
  best_by       date,
  qty           numeric(12,3) not null default 0 check (qty >= 0),
  unit          text not null default 'kg',
  allergens     jsonb not null default '[]',
  condition_ok  boolean not null default true,        -- package intact, right item, right temperature on arrival
  status        text not null default 'accepted' check (status in ('quarantine','accepted','rejected','used_up','recalled')),
  note          text not null default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.bk_batches (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique,                 -- printed on the label: B-261218-COUNTRY-1
  release_id    uuid references public.bk_releases(id),
  product_id    uuid not null references public.bk_products(id),
  made_on       date not null default current_date,
  site          text not null default '',             -- which kitchen
  qty_made      integer not null default 0 check (qty_made >= 0),
  qty_wasted    integer not null default 0 check (qty_wasted >= 0),
  qty_donated   integer not null default 0 check (qty_donated >= 0),
  status        text not null default 'hold' check (status in ('hold','released','rejected','recalled')),
  checks        jsonb not null default '{}',          -- {"lots":true,"label":true,"allergens":true,"records":true}
  hold_reason   text not null default '',
  released_at   timestamptz,
  released_by   text not null default '',
  note          text not null default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index bk_batches_release on public.bk_batches (release_id, product_id);

create table public.bk_batch_lots (
  id            uuid primary key default gen_random_uuid(),
  batch_id      uuid not null references public.bk_batches(id),
  lot_id        uuid not null references public.bk_lots(id),
  qty_used      numeric(12,3) not null default 0 check (qty_used >= 0),
  unit          text not null default '',
  updated_at    timestamptz not null default now(),
  unique (batch_id, lot_id)
);
create index bk_batch_lots_lot on public.bk_batch_lots (lot_id);

create table public.bk_incidents (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique,                 -- C-261220-01
  batch_id      uuid references public.bk_batches(id),
  order_id      uuid references public.bk_orders(id),
  received_at   timestamptz not null default now(),
  description   text not null,                        -- in the customer's words
  illness       boolean not null default false,       -- an illness or injury is alleged: the batch goes on hold
  status        text not null default 'open' check (status in ('open','closed')),
  action        text not null default '',             -- what was done
  closed_at     timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['bk_lots','bk_batches','bk_batch_lots','bk_incidents'] loop
    execute format('drop trigger if exists %1$s_touch on public.%1$s; create trigger %1$s_touch before update on public.%1$s for each row execute function public.bk_touch();', t);
    execute format('alter table public.%1$s enable row level security;', t);
    execute format('create policy %1$s_staff on public.%1$s for all using (public.bk_is_staff()) with check (public.bk_is_staff());', t);
    execute format('grant select, insert, update on public.%1$s to authenticated;', t);
  end loop;
  foreach t in array array['bk_lots','bk_batches','bk_incidents'] loop
    execute format('drop trigger if exists %1$s_log on public.%1$s; create trigger %1$s_log after insert or update or delete on public.%1$s for each row execute function public.bk_log(%2$L);',
                   t, replace(t, 'bk_', ''));
  end loop;
end $$;

-- Forward trace in the store itself (the kitchen app does the same offline): every order that could hold units of a
-- batch. An order line belongs to a batch when it is the same product in the same release; with two batches of one
-- product in a week, both are returned (the wider answer is the safe one).
create or replace function public.bk_trace_batch(p_batch uuid)
returns table (order_code text, status text, customer text, phone text, email text, qty integer, picked_up_at timestamptz)
language sql stable security definer set search_path = public as $$
  select o.code, o.status, coalesce(p.full_name, o.walk_in_name, ''), coalesce(p.phone, ''), coalesce(p.email, ''),
         oi.qty, o.picked_up_at
  from public.bk_batches b
  join public.bk_order_items oi on oi.product_id = b.product_id
  join public.bk_orders o on o.id = oi.order_id and o.release_id = b.release_id and o.status <> 'cancelled'
  left join public.bk_profiles p on p.id = o.profile_id
  where b.id = p_batch and public.bk_is_staff()
  order by o.code;
$$;
revoke all on function public.bk_trace_batch(uuid) from public, anon;
grant execute on function public.bk_trace_batch(uuid) to authenticated;
