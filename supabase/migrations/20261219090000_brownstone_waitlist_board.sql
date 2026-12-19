-- Brownstone Kitchen: where each person sits on the waitlist (Logan 2026-12-18: "build a waitlist viewing page to track
-- and display where people sit on the list, store it in Database and pull it to a site
-- brownstonekitchen.com/waitinglist.html").
--
-- bk_profiles.waitlist_at is when the person last joined the list (email_opt_in turned on). Their place is their order by
-- that time among everyone on the list; leaving the list clears it, and joining again goes to the back. The public page
-- reads bk_waitlist_board(), which gives each place, the day joined and initials only: no names, emails or ids leave the
-- store. The signed-in person's own row comes back with me = true. Safe to run again.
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

-- "L. K." from "Logan Kenney"; one letter for a one-word name; "·" when there is no name
create or replace function public.bk_initials(name text) returns text
language sql immutable set search_path = public as $$
  select coalesce(nullif(array_to_string(array(
    select upper(left(w, 1)) || '.' from unnest(regexp_split_to_array(btrim(coalesce(name, '')), '\s+')) with ordinality as t(w, n)
    where w <> '' and (n = 1 or n = array_length(regexp_split_to_array(btrim(name), '\s+'), 1)) order by n), ' '), ''), '·');
$$;

create or replace function public.bk_waitlist_board()
returns table (place integer, joined date, initials text, me boolean)
language sql stable security definer set search_path = public as $$
  select (row_number() over (order by p.waitlist_at, p.created_at, p.id))::integer,
         (p.waitlist_at at time zone 'America/New_York')::date,
         public.bk_initials(p.full_name),
         p.id = auth.uid()
  from public.bk_profiles p
  where p.email_opt_in and p.waitlist_at is not null
  order by 1
  limit 2000;
$$;
revoke all on function public.bk_waitlist_board() from public;
grant execute on function public.bk_waitlist_board() to anon, authenticated;
