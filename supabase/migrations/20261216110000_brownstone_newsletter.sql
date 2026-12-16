-- The newsletter (Logan 2026-12-16: "build out newsletter"). One issue per row. Staff, or a Claude Duet task working for
-- Logan, write a draft; Logan reads it on the Kitchen page and presses Send; the bk-newsletter edge function sends it
-- through Resend to members with bk_profiles.email_opt_in, each with a one-click unsubscribe, and marks it sent.
-- Members read sent issues on their profile. Drafts are staff only.

create table if not exists public.bk_newsletters (
  id          uuid primary key default gen_random_uuid(),
  subject     text not null check (char_length(subject) between 2 and 120),
  preheader   text not null default '' check (char_length(preheader) <= 160),   -- the line inboxes show after the subject
  body        text not null default '' check (char_length(body) <= 8000),       -- plain text; a blank line starts a paragraph
  release_id  uuid references public.bk_releases(id) on delete set null,
  campaign    text not null check (campaign ~ '^[a-z0-9][a-z0-9-]{1,60}$'),     -- Resend tag, e.g. justproofed-2026-w51 (analytics/METRICS.md)
  status      text not null default 'draft' check (status in ('draft','sending','sent')),
  drafted_by  text not null default 'kitchen' check (drafted_by in ('kitchen','duet')),
  created_by  uuid references public.bk_profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  sent_at     timestamptz,
  sent_count  integer not null default 0
);
create index if not exists bk_newsletters_sent on public.bk_newsletters (status, sent_at desc);

-- a sent issue is a record: its words never change after it goes out
create or replace function public.bk_newsletter_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.status = 'sent' and (new.subject, new.preheader, new.body, new.status) is distinct from (old.subject, old.preheader, old.body, old.status) then
    raise exception 'this issue has been sent and cannot be changed' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists bk_newsletters_guard on public.bk_newsletters;
create trigger bk_newsletters_guard before update on public.bk_newsletters for each row execute function public.bk_newsletter_guard();

alter table public.bk_newsletters enable row level security;
create policy bk_newsletters_read  on public.bk_newsletters for select to authenticated
  using (status = 'sent' or public.bk_is_staff());
create policy bk_newsletters_staff on public.bk_newsletters for all to authenticated
  using (public.bk_is_staff()) with check (public.bk_is_staff() and status = 'draft');   -- only the send function marks an issue sent
grant select, insert, update, delete on public.bk_newsletters to authenticated;

-- how many members get the next issue (staff only; the Kitchen page shows it beside the Send button)
create or replace function public.bk_newsletter_audience() returns integer
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.bk_is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  return (select count(*) from public.bk_profiles where email_opt_in and email is not null);
end $$;
revoke all on function public.bk_newsletter_audience() from public, anon;
grant execute on function public.bk_newsletter_audience() to authenticated;
