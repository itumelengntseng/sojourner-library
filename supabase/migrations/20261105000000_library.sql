-- The Sojourner Library — schema, Row Level Security and Storage policies.
-- Every table is RLS-protected. Reader data is visible only to its reader.
-- Manuscript text (Storage) is readable only by the owner, or by a member with an active loan.

-- ───────────── roles & members ─────────────
create type public.member_role as enum ('owner', 'guest');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  role public.member_role not null default 'guest',
  card_number text not null,
  created_at timestamptz not null default now()
);

-- Invitations decide the role a new account receives (never user-editable metadata).
create table public.invites (
  email text primary key check (email = lower(email)),
  role public.member_role not null default 'guest',
  display_name text,
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'owner')
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid())
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  inv public.invites;
  h bigint := abs(hashtext(new.id::text));
begin
  select * into inv from public.invites where email = lower(new.email);
  insert into public.profiles (id, display_name, role, card_number)
  values (
    new.id,
    coalesce(nullif(inv.display_name, ''), split_part(new.email, '@', 1)),
    coalesce(inv.role, 'guest'),
    'SL-' || lpad((h % 10000)::text, 4, '0') || '-' || lpad(((h / 10000) % 100)::text, 2, '0')
  );
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Owner-only role changes (members cannot promote themselves).
create or replace function public.set_member_role(member uuid, new_role public.member_role) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_owner() then raise exception 'only the owner can change roles'; end if;
  update public.profiles set role = new_role where id = member;
end $$;

alter table public.profiles enable row level security;
alter table public.invites enable row level security;

create policy "profiles: read own, owner reads all" on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_owner());
create policy "profiles: update own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
-- Only display_name is writable by members; role/card_number are not.
revoke update on public.profiles from authenticated, anon;
grant update (display_name) on public.profiles to authenticated;

create policy "invites: owner only" on public.invites
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

-- ───────────── catalog ─────────────
create table public.manuscripts (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  work_slug text not null check (work_slug ~ '^[a-z0-9][a-z0-9-]*$'),
  canon_version text check (canon_version in ('historical', 'composite')),
  category text not null check (category in ('sojourner', 'queenpin', 'atlas', 'witnesses', 'drafts')),
  visibility text not null default 'all' check (visibility in ('all', 'owner')),
  storage_path text not null unique,
  summary jsonb not null, -- title, frontmatter, word counts, chapter titles/counts (no text)
  updated_at timestamptz not null default now(),
  uploaded_by uuid default auth.uid() references auth.users (id) on delete set null
);
create index on public.manuscripts (work_slug);
alter table public.manuscripts enable row level security;

create policy "manuscripts: members see shared, owner sees all" on public.manuscripts
  for select to authenticated using ((visibility = 'all' and public.is_member()) or public.is_owner());
create policy "manuscripts: owner inserts" on public.manuscripts
  for insert to authenticated with check (public.is_owner());
create policy "manuscripts: owner updates" on public.manuscripts
  for update to authenticated using (public.is_owner()) with check (public.is_owner());
create policy "manuscripts: owner deletes" on public.manuscripts
  for delete to authenticated using (public.is_owner());

-- ───────────── reader data ─────────────
create table public.loans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  work_slug text not null,
  period text not null check (period in ('hour', 'evening', '3days', '2weeks')),
  borrowed_at timestamptz not null default now(),
  due_at timestamptz not null,
  returned_at timestamptz,
  renewals int not null default 0 check (renewals >= 0),
  check (due_at > borrowed_at)
);
create index on public.loans (user_id, work_slug);

-- Server-side guard so the loan rules can't be bypassed from the browser.
create or replace function public.guard_loan() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  step interval := case new.period when 'hour' then interval '1 hour' when 'evening' then interval '24 hours'
                   when '3days' then interval '72 hours' else interval '14 days' end;
  owner boolean := public.is_owner();
begin
  if new.borrowed_at > now() + interval '5 minutes' then raise exception 'loan cannot start in the future'; end if;
  if tg_op = 'UPDATE' then
    if new.user_id <> old.user_id or new.work_slug <> old.work_slug or new.period <> old.period or new.borrowed_at <> old.borrowed_at then
      raise exception 'loan identity is immutable';
    end if;
    if new.renewals < old.renewals then raise exception 'renewals cannot decrease'; end if;
    if old.returned_at is not null and new.returned_at is distinct from old.returned_at then raise exception 'a returned loan stays returned'; end if;
  elsif exists (select 1 from public.loans l where l.id <> new.id and l.user_id = new.user_id and l.work_slug = new.work_slug
                and l.returned_at is null and l.due_at > now()) then
    raise exception 'already on loan';
  end if;
  if not owner and new.renewals > 3 then raise exception 'renewal limit reached'; end if;
  if new.due_at > new.borrowed_at + step * (new.renewals + 1) + interval '1 minute' then raise exception 'due date too far'; end if;
  return new;
end $$;
create trigger guard_loan before insert or update on public.loans for each row execute function public.guard_loan();

create table public.bookmarks (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  manuscript_key text not null,
  work_slug text not null,
  chapter_index int not null check (chapter_index >= 0),
  word_offset int not null check (word_offset >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, manuscript_key)
);

create table public.reading_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  manuscript_key text not null,
  work_slug text not null,
  started_at timestamptz not null,
  active_seconds int not null check (active_seconds between 0 and 86400),
  words_read int not null check (words_read >= 0)
);
create index on public.reading_sessions (user_id, started_at desc);

create table public.highlights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  manuscript_key text not null,
  work_slug text not null,
  chapter_index int not null check (chapter_index >= 0),
  start_word int not null check (start_word >= 0),
  end_word int not null,
  text text not null check (char_length(text) <= 4000),
  note text check (char_length(note) <= 8000),
  color text not null default 'ochre' check (color in ('ochre', 'clay', 'sky')),
  created_at timestamptz not null default now(),
  check (end_word >= start_word)
);
create index on public.highlights (user_id, manuscript_key);

do $$
declare t text;
begin
  foreach t in array array['loans', 'bookmarks', 'reading_sessions', 'highlights'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "%s: own rows only" on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t, t);
  end loop;
end $$;

-- ───────────── storage: private manuscripts bucket ─────────────
insert into storage.buckets (id, name, public) values ('manuscripts', 'manuscripts', false)
  on conflict (id) do update set public = false;

create or replace function public.can_read_manuscript_file(path text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_owner() or exists (
    select 1 from public.manuscripts m
    join public.loans l on l.work_slug = m.work_slug
    where m.storage_path = path and m.visibility = 'all'
      and l.user_id = auth.uid() and l.returned_at is null and l.due_at > now()
  )
$$;

create policy "manuscripts bucket: read with an active loan" on storage.objects
  for select to authenticated using (bucket_id = 'manuscripts' and public.can_read_manuscript_file(name));
create policy "manuscripts bucket: owner uploads" on storage.objects
  for insert to authenticated with check (bucket_id = 'manuscripts' and public.is_owner());
create policy "manuscripts bucket: owner updates" on storage.objects
  for update to authenticated using (bucket_id = 'manuscripts' and public.is_owner());
create policy "manuscripts bucket: owner deletes" on storage.objects
  for delete to authenticated using (bucket_id = 'manuscripts' and public.is_owner());
