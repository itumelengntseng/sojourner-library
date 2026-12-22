# The Sojourner Library — Architecture

A private, invite-only digital library for the literary work of **Itumeleng Ntseng**.
The product should feel like a specific place — stone, timber, lamplight, Sotho threshold
and courtyard (lelapa) motifs, litema wall patterns — not a dashboard.

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, TypeScript, `src/` dir). Route protection lives in `src/proxy.ts` (Next 16 renamed `middleware` → `proxy`). |
| Styling | Tailwind CSS v4 + CSS custom properties for the library palette (`src/app/globals.css`). |
| Auth | Supabase Auth (email magic link / password), **sign-ups disabled** — readers are invited. Roles in `public.profiles.role`: `owner` \| `guest`. |
| Data | Supabase Postgres with Row Level Security on every table (`supabase/migrations`). |
| Manuscripts | Markdown + YAML frontmatter. Private Storage bucket `manuscripts` in production; `content/manuscripts/` placeholder samples in demo mode. |
| Tests | Vitest (unit: engine, checkout, parser, stores), Playwright (e2e per user flow), SQL RLS tests run against a local Postgres with a stubbed `auth` schema (`supabase/tests`). |
| Deploy | Vercel preview builds only. Production promotion needs Itu. |

## Two runtime modes

The app runs with or without Supabase, so it can be developed, tested and previewed before
Itu has created the Supabase project.

* **Demo mode** — `NEXT_PUBLIC_SUPABASE_URL` unset. Sign-in is a membership card unlocked
  with `DEMO_ACCESS_CODE` (cookie `sl_card`). Reader state (loans, bookmarks, sessions,
  notes, highlights) lives in the browser's `localStorage` via `LocalStore`. Only the
  placeholder sample manuscripts in `content/manuscripts/` are served.
* **Library mode** — Supabase env vars set. Real auth, `SupabaseStore` (RLS-enforced,
  using the signed-in user's JWT), manuscripts pulled from the private bucket by the server
  using the *user's* session so Storage RLS decides access.

`src/lib/config.ts` decides the mode; nothing else branches on env vars.

## Module map

```
src/
  proxy.ts                    auth gate: unauthenticated → /card
  app/
    card/                     membership-card sign-in (server actions)
    (library)/                authenticated shell (lamp-lit header, nav)
      page.tsx                Front Hall — the viewing room of animated covers
      halls/[category]/       shelves for one hall
      works/[slug]/           book detail: synopsis, counts, time, canon toggle, checkout
      read/[slug]/            reader (scroll / paged, themes, notes, highlights)
      ledger/                 reading ledger: history, hours, streaks, notes export
      owner/                  owner-only: upload manuscripts, invite readers
  components/
    covers/                   code-built layered SVG covers, one per work
    motifs/                   litema patterns, threshold arch, lamp glow
    reader/ checkout/ reading-time/ ...
  lib/
    manuscripts/              frontmatter + chapter parsing, word counts, catalog grouping
    reading-time/             engine.ts (estimates), speed.ts (wpm model), activity.ts (idle-aware timer), query.ts (NL parser)
    checkout/                 loan periods, due dates, expiry, renewals (pure functions)
    store/                    LibraryStore interface; local.ts (demo), supabase.ts
    ledger/                   streaks, hours per book, Markdown export
content/manuscripts/          placeholder samples (NEVER invented canon)
supabase/migrations/          schema + RLS + storage policies
supabase/tests/               RLS SQL tests
e2e/                          Playwright specs
docs/                         STATE.md, BACKLOG.md, ARCHITECTURE.md
```

## Manuscript format

```markdown
---
title: "Sojourner — Book One"
work: sojourner-1            # groups canon versions of one book; one cover per work
series: "The Sojourner Trilogy"
canon_version: historical    # historical | composite | (omit when not applicable)
order: 1                     # order within series
category: sojourner          # hall: sojourner | queenpin | atlas | witnesses | drafts
visibility: all              # all | owner  (drafts default to owner)
status: placeholder          # placeholder | draft | complete
synopsis: "…"                # written by Itu only; UI shows "Synopsis forthcoming" otherwise
---

## Chapter title
Body…
```

* Chapters are split on level-2 headings (`## `). Text before the first `##` is a prologue chapter only if non-empty.
* Word counts strip Markdown syntax and count Unicode word tokens (`[\p{L}\p{N}'’-]+`).
* Reader position = `(chapterIndex, wordOffset)`; remaining words are computed from it exactly.

## Reading-time engine

* Default speed **230 wpm**.
* `ActivityTimer` accumulates *active* time: a gap between consecutive activity signals
  (scroll, key, pointer, visibility) counts only up to the idle threshold (**120 s**); longer
  gaps are idle and discarded. Hidden tabs are idle.
* Each reading session records `activeSeconds` and `wordsRead` (difference in absolute word
  position, clamped ≥ 0, plus words passed in paged mode).
* Speed model: rolling weighted average over the last 12 valid sessions,
  weight = `activeMinutes × 0.85^age`, plus a prior of 230 wpm with weight 10 (minutes),
  so early sessions nudge rather than swing the estimate. Sessions with < 60 s active time
  or implausible speed (< 60 or > 1200 wpm) are ignored.
* Queries: time to finish; can I finish by <date> (compares required minutes/day with the
  reader's typical daily minutes — observed 14-day average, default 30); minutes per day to
  finish in N days; time left in this chapter.
* `query.ts` parses natural language ("can I finish by Friday?", "how long left in this
  chapter", "20 minutes a day — when will I finish?", "finish in 5 days") into the same calls.

## Checkout

Periods: `hour` (1 h), `evening` (until 23:59 local tonight, at least 3 h), `3days`, `2weeks`.
One active loan per reader per work. Renewal extends from `max(now, dueAt)` by the loan's
period; guests may renew up to 3 times per loan, owner unlimited. An expired loan returns the
book to the shelf (reader view locks with a "returned" slip); bookmark, notes and highlights
are untouched, and a new checkout resumes from the bookmark.

## Data model (Supabase)

`profiles(id → auth.users, display_name, role, card_number)` ·
`manuscripts(id, work_slug, canon_version, storage_path, visibility, meta jsonb)` ·
`loans(id, user_id, work_slug, period, borrowed_at, due_at, returned_at, renewals)` ·
`positions(user_id, manuscript_key, chapter_index, word_offset, updated_at)` ·
`reading_sessions(id, user_id, manuscript_key, started_at, active_seconds, words_read)` ·
`highlights(id, user_id, manuscript_key, chapter_index, start_word, end_word, text, color, note)` ·
`invites(email, role, invited_by)`.

RLS: every user-data table is `user_id = auth.uid()` for all operations. `manuscripts`
readable when `visibility = 'all'` or the caller is owner; writable only by owner.
Storage bucket `manuscripts` is private; `select` allowed when a matching manuscripts row is
visible to the caller; insert/update/delete owner only. `profiles.role` cannot be changed by
its user (only owner / service role).

## Creative rules enforced in code

* `<Byline/>` ("Itumeleng Ntseng") is part of the cover, detail and reader components.
* Synopses come only from frontmatter; no generated copy describes plot, characters or
  resolves mysteries.
* Covers describe visual atmosphere only.
