-- RLS tests. Each block switches to the `authenticated` role as a given user and asserts.
\set ON_ERROR_STOP on
set client_min_messages = notice;

insert into public.invites (email, role, display_name) values ('itu@example.com', 'owner', 'Itu');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'itu@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'guest@example.com'),
  ('00000000-0000-0000-0000-00000000000c', 'other@example.com');

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.check(cond boolean, msg text) returns void language plpgsql as $$
begin
  if not cond then raise exception 'FAILED: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;
create or replace function pg_temp.fails(stmt text, msg text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'ok: % (%)', msg, sqlerrm;
    return;
  end;
  raise exception 'FAILED (statement succeeded): %', msg;
end $$;

-- profiles from invites
select pg_temp.check((select role from public.profiles where id = '00000000-0000-0000-0000-00000000000a') = 'owner', 'invited owner gets owner role');
select pg_temp.check((select role from public.profiles where id = '00000000-0000-0000-0000-00000000000b') = 'guest', 'uninvited/plain account is a guest');

-- catalog rows (as table owner)
insert into public.manuscripts (key, work_slug, category, visibility, storage_path, summary) values
  ('queenpin', 'queenpin', 'queenpin', 'all', 'queenpin.md', '{}'),
  ('draft-x', 'draft-x', 'drafts', 'owner', 'draft-x.md', '{}');
insert into storage.objects (bucket_id, name) values ('manuscripts', 'queenpin.md'), ('manuscripts', 'draft-x.md');

-- ── guest B ──
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from public.profiles) = 1, 'guest sees only own profile');
select pg_temp.fails($$update public.profiles set role = 'owner' where id = auth.uid()$$, 'guest cannot promote self');
update public.profiles set display_name = 'Naledi' where id = auth.uid();
select pg_temp.check((select display_name from public.profiles where id = auth.uid()) = 'Naledi', 'guest can rename self');
select pg_temp.fails($$select public.set_member_role(auth.uid(), 'owner')$$, 'guest cannot call set_member_role');
select pg_temp.check((select count(*) from public.invites) = 0, 'guest cannot read invites');
select pg_temp.check((select count(*) from public.manuscripts) = 1, 'guest sees shared manuscripts only');
select pg_temp.fails($$insert into public.manuscripts (key, work_slug, category, storage_path, summary) values ('x','x','atlas','x.md','{}')$$, 'guest cannot add manuscripts');
select pg_temp.check((select count(*) from storage.objects) = 0, 'guest without a loan cannot read manuscript files');
select pg_temp.fails($$insert into storage.objects (bucket_id, name) values ('manuscripts', 'evil.md')$$, 'guest cannot upload');
-- loan rules
insert into public.loans (id, work_slug, period, due_at) values ('10000000-0000-0000-0000-000000000001', 'queenpin', 'hour', now() + interval '1 hour');
select pg_temp.check((select count(*) from storage.objects) = 1, 'guest with an active loan can read that file');
select pg_temp.check((select count(*) from storage.objects where name = 'draft-x.md') = 0, 'loan never opens owner-only drafts');
select pg_temp.fails($$insert into public.loans (work_slug, period, due_at) values ('queenpin', 'hour', now() + interval '1 hour')$$, 'one active loan per work');
select pg_temp.fails($$insert into public.loans (work_slug, period, due_at) values ('atlas-1', 'hour', now() + interval '30 days')$$, 'due date cannot exceed the period');
update public.loans set renewals = 1, due_at = now() + interval '2 hours' where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.fails($$update public.loans set renewals = 0 where id = '10000000-0000-0000-0000-000000000001'$$, 'renewals cannot be reset');
select pg_temp.fails($$update public.loans set renewals = 4, due_at = now() + interval '5 hours' where id = '10000000-0000-0000-0000-000000000001'$$, 'guest renewal limit enforced');
-- upsert path used by the client (insert … on conflict do update) works for renewals
insert into public.loans (id, user_id, work_slug, period, borrowed_at, due_at, renewals)
  select id, user_id, work_slug, period, borrowed_at, due_at + interval '1 hour', 2 from public.loans where id = '10000000-0000-0000-0000-000000000001'
  on conflict (id) do update set due_at = excluded.due_at, renewals = excluded.renewals;
select pg_temp.check((select renewals from public.loans where id = '10000000-0000-0000-0000-000000000001') = 2, 'renewal via upsert');
select pg_temp.fails($$insert into public.loans (user_id, work_slug, period, due_at) values ('00000000-0000-0000-0000-00000000000c', 'atlas-1', 'hour', now() + interval '1 hour')$$, 'cannot create loans for someone else');
insert into public.bookmarks (manuscript_key, work_slug, chapter_index, word_offset) values ('queenpin', 'queenpin', 2, 140);
insert into public.reading_sessions (manuscript_key, work_slug, started_at, active_seconds, words_read) values ('queenpin', 'queenpin', now(), 600, 2000);
insert into public.highlights (manuscript_key, work_slug, chapter_index, start_word, end_word, text, note) values ('queenpin', 'queenpin', 0, 1, 5, 'words', 'mine');
reset role;

-- ── guest C cannot see B's data ──
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from public.loans) = 0, 'other reader cannot see loans');
select pg_temp.check((select count(*) from public.bookmarks) = 0, 'other reader cannot see bookmarks');
select pg_temp.check((select count(*) from public.reading_sessions) = 0, 'other reader cannot see sessions');
select pg_temp.check((select count(*) from public.highlights) = 0, 'other reader cannot see notes');
update public.highlights set note = 'tampered';
delete from public.bookmarks;
select pg_temp.check((select count(*) from storage.objects) = 0, 'B''s loan does not open files for C');
reset role;
select pg_temp.check((select note from public.highlights) = 'mine', 'other reader could not modify notes');
select pg_temp.check((select count(*) from public.bookmarks) = 1, 'other reader could not delete bookmarks');

-- ── anon sees nothing ──
select set_config('request.jwt.claim.sub', '', false);
set role anon;
select pg_temp.check((select count(*) from public.manuscripts) = 0, 'anon sees no catalog');
select pg_temp.check((select count(*) from public.profiles) = 0, 'anon sees no profiles');
reset role;

-- ── owner ──
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) from public.manuscripts) = 2, 'owner sees drafts too');
select pg_temp.check((select count(*) from storage.objects) = 2, 'owner reads every file without a loan');
select pg_temp.check((select count(*) from public.profiles) = 3, 'owner sees all members');
select pg_temp.check((select count(*) from public.loans) = 0, 'owner does not see readers'' private loans');
select pg_temp.check((select count(*) from public.highlights) = 0, 'owner does not see readers'' private notes');
insert into public.invites (email, role) values ('new@example.com', 'guest');
insert into storage.objects (bucket_id, name) values ('manuscripts', 'atlas-1.md');
select public.set_member_role('00000000-0000-0000-0000-00000000000c', 'guest');
reset role;
select 'ALL RLS TESTS PASSED' as result;
