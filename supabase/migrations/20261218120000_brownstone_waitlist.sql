-- Brownstone Kitchen: waitlist mode closes ordering in the store too (Logan 2026-12-18: "allow them to sign up but do not
-- make the add to bag button active", then "add a waitlist header and build out the function").
-- While bk_content 'site.mode' is {"mode":"waitlist"} people can make accounts and ask for the email when a bake opens
-- (bk_profiles.email_opt_in), and nothing can be reserved: the site switches Add to bag off, and this refuses the order
-- itself, so an old copy of the site or a hand-made request gets the same answer. Staff orders (walk-ins entered in the
-- Kitchen, the kitchen app) and work done in the SQL editor are not held to it. Safe to run again.
create or replace function public.bk_waitlist_on() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bk_content where key = 'site.mode' and body->>'mode' = 'waitlist');
$$;
revoke all on function public.bk_waitlist_on() from public;
grant execute on function public.bk_waitlist_on() to anon, authenticated;   -- the same fact the public site text already says

create or replace function public.bk_check_waitlist() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.bk_is_staff() then return new; end if;
  if public.bk_waitlist_on() then
    raise exception 'ordering opens with the first bake; join the waitlist to hear the day' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.bk_check_waitlist() from public, anon, authenticated;

drop trigger if exists bk_orders_waitlist on public.bk_orders;
create trigger bk_orders_waitlist before insert on public.bk_orders
  for each row execute function public.bk_check_waitlist();
