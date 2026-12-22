-- L4: a glossary per work — the author's words and their meanings (Sesotho words above all),
-- written by Itu in the Writer's Room and carried to Chainline in the "Send to Chainline" zip.
-- Owner-only: only the owner reads or writes; nothing is ever deleted (no delete grant).
-- Starts empty: the build team never writes a meaning.
create table public.glossaries (
  work_id     uuid primary key references public.works(id),
  body        jsonb not null default '{"words": {}}'::jsonb
              check (jsonb_typeof(body) = 'object' and jsonb_typeof(body->'words') = 'object' and octet_length(body::text) <= 200000),
  updated_at  timestamptz not null default now()
);
alter table public.glossaries enable row level security;
create policy glossaries_owner_select on public.glossaries for select using (public.is_owner());
create policy glossaries_owner_insert on public.glossaries for insert with check (public.is_owner());
create policy glossaries_owner_update on public.glossaries for update using (public.is_owner()) with check (public.is_owner());
revoke all on public.glossaries from anon, authenticated;
grant select, insert, update on public.glossaries to authenticated;

create or replace function public.touch_glossary() returns trigger
  language plpgsql set search_path = public as
$$ begin new.updated_at := now(); return new; end $$;
create trigger glossaries_touch before update on public.glossaries
  for each row execute function public.touch_glossary();
