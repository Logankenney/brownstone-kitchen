-- Notes from the baker on the member profile page (Logan 2026-12-16: "condense past orders, profile, newsletter and
-- bakers notifications in the profile"). Staff write a short note (a new release, a pickup reminder, anything else) to
-- every member or to one member; each member sees theirs on their profile and marks them read. No email or text is sent
-- from here: the release email list stays bk_profiles.email_opt_in and order texts stay sms_opt_in.

create table if not exists public.bk_notices (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null default 'note' check (kind in ('release','pickup','note')),
  title       text not null check (char_length(title) between 2 and 90),
  body        text not null default '' check (char_length(body) <= 600),
  profile_id  uuid references public.bk_profiles(id) on delete cascade,   -- null: every member
  created_by  uuid references public.bk_profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists bk_notices_profile on public.bk_notices (profile_id, created_at desc);

create table if not exists public.bk_notice_reads (
  notice_id   uuid not null references public.bk_notices(id) on delete cascade,
  profile_id  uuid not null references public.bk_profiles(id) on delete cascade,
  read_at     timestamptz not null default now(),
  primary key (notice_id, profile_id)
);

alter table public.bk_notices      enable row level security;
alter table public.bk_notice_reads enable row level security;

-- a member reads notes to everyone and notes to them; staff read and write all of them
create policy bk_notices_read  on public.bk_notices for select to authenticated
  using (profile_id is null or profile_id = auth.uid() or public.bk_is_staff());
create policy bk_notices_staff on public.bk_notices for all to authenticated
  using (public.bk_is_staff()) with check (public.bk_is_staff());
-- read marks are each member's own
create policy bk_notice_reads_own on public.bk_notice_reads for all to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());

grant select, insert, update, delete on public.bk_notices, public.bk_notice_reads to authenticated;
