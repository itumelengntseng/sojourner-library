-- L66: a card holder's reading-room settings (page colour, layout, text size, line spacing, ruler, Keep screen on,
-- text width), kept so their other devices open the reading room the same way. Private to the reader, like their
-- notes and highlights: not even the owner reads them. One small row per reader; the app checks every value
-- (parseSettings) when it reads them, so an odd value can't reach the page. Reset deletes the row.
create table public.reader_settings (
  reader_id   uuid primary key references public.readers(id) on delete cascade default auth.uid(),
  settings    jsonb not null
              check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 2000),
  updated_at  timestamptz not null default now()
);
alter table public.reader_settings enable row level security;
create policy reader_settings_own on public.reader_settings for all
  using (reader_id = auth.uid()) with check (reader_id = auth.uid());
revoke all on public.reader_settings from anon, authenticated;
grant select, insert, update, delete on public.reader_settings to authenticated;

create or replace function public.touch_reader_settings() returns trigger
  language plpgsql set search_path = public as
$$ begin new.updated_at := now(); return new; end $$;
revoke all on function public.touch_reader_settings() from public, anon, authenticated;
create trigger reader_settings_touch before update on public.reader_settings
  for each row execute function public.touch_reader_settings();
