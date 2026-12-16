-- Brownstone Kitchen analytics: flood guard (security hardening, 2026-12-16). Runs after 20261216090000_bk_analytics.sql.
-- bk_track() is open to anyone without sign-in. It already drops a visitor past 60 hits a minute, but a browser that
-- sends Do Not Track or Global Privacy Control gets no visitor id, so nothing limited it. Past 1,500 rows a minute
-- site-wide (far above any real Harlem bakery traffic) further page views are dropped quietly until the minute passes.
create index if not exists bk_page_views_at on public.bk_page_views (at);

create or replace function public.bk_page_views_flood() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.bk_page_views where at > now() - interval '1 minute') >= 1500 then
    return null;   -- skip the row, never raise: counting visits must not break a page
  end if;
  return new;
end $$;
revoke all on function public.bk_page_views_flood() from public, anon, authenticated;
drop trigger if exists bk_page_views_flood on public.bk_page_views;
create trigger bk_page_views_flood before insert on public.bk_page_views
  for each row execute function public.bk_page_views_flood();
