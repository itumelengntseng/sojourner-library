# Backlog — The Sojourner Library

Priority order, top first. Each task ≤ ~1 h. `[x]` = done & verified (see STATE.md).

## P0 — Foundations
- [x] **T01 Scaffold & harness** — Next 16 + Tailwind + Vitest + Playwright configured; `npm test`, `npm run e2e`, `npm run build` work; `.env.example`.
  - AC: `npm test` runs a smoke test green; `npm run build` passes; `.env.local` git-ignored.
- [x] **T02 Manuscript parser & catalog** — frontmatter parsing, `##` chapter split, exact word counts, catalog grouping by work/canon; placeholder samples for every planned work.
  - AC: unit tests for word counting (markdown stripped, unicode, apostrophes), chapters, grouping; samples carry `status: placeholder` and no invented story content.
- [x] **T03 Reading-time engine** — estimates (finish, chapter left, by-date, per-day), wpm model, idle-aware activity timer.
  - AC: unit tests: 230 default, weighted learning, idle >120 s ignored, invalid sessions dropped, date math across days.
- [x] **T04 Natural-language query parser** — intents: finish, by-date, per-day (N days), chapter-left, at-N-min/day.
  - AC: ≥ 15 phrasing tests incl. weekday names, "tomorrow", ISO dates, "Dec 3", "in N days/weeks", "end of the month".
- [x] **T05 Checkout logic** — periods, due date, status, renewals, expiry.
  - AC: unit tests: evening edge cases, renew limits (guest 3, owner ∞), expiry → returned, one active loan per work.
- [x] **T06 Store layer** — `LibraryStore` interface + `LocalStore` (localStorage) + React provider.
  - AC: unit tests with an in-memory storage shim for loans, positions, sessions, highlights.
- [x] **T07 Design system** — palette tokens, fonts, litema SVG patterns, threshold arch, lamp glow, layout shell + Byline.
  - AC: shell renders with header/nav; reduced-motion respected; AA contrast for text tokens.
- [x] **T08 Membership-card sign-in** — demo-mode card (access code) and Supabase mode (email + password / magic link, no sign-up); proxy gate; sign out.
  - AC: e2e: unauthenticated → /card; wrong code rejected; right code → Front Hall; sign out works.

## P1 — The library
- [x] **T09 Front Hall viewing room** — animated, code-built cover per work (two-scene dissolve), keyboard navigable.
  - AC: one cover per work (shared across canons); animation paused under reduced motion; e2e sees all covers.
- [x] **T10 Halls & shelves** — category halls with spines on timber shelves.
  - AC: each category route lists its works; drafts hall owner-only.
- [x] **T11 Book detail** — synopsis (or "forthcoming"), words, chapters, reading time at personal wpm, canon toggle, byline.
  - AC: counts match parser; canon toggle switches stats; e2e.
- [x] **T12 Checkout dialog & due slip** — choose period, due-date slip, renew, return.
  - AC: e2e borrow → slip shown → reader opens; renew extends.
- [x] **T13 Reader (scroll)** — typography, dark/sepia/light, font size, position persistence, session tracking.
  - AC: e2e: reopen resumes at bookmark; theme persists.
- [x] **T14 Reader (paged)** — CSS-column pagination, keyboard/touch paging, position mapping.
  - AC: e2e: next/prev page; switching modes keeps position.
- [x] **T15 Loan expiry in reader** — lock on expiry with "returned to shelf" slip, renew inline, bookmark persists.
  - AC: unit + e2e with fake clock.
- [x] **T16 Reading-time widgets & query box** — widgets on detail + reader; NL box answers.
  - AC: e2e asks "can I finish by Friday" and gets an answer.
- [x] **T17 Highlights & margin notes** — select text → highlight / note; margin rail; persisted.
  - AC: e2e highlight + note survive reload.
- [x] **T18 Reading ledger** — history, hours per book, streaks, notes export (Markdown download).
  - AC: unit tests for streaks/export; e2e sees ledger + downloads export.

## P2 — Supabase & owner tools
- [x] **T19 Supabase schema + RLS + storage policies** — migration + SQL RLS tests on local Postgres.
  - AC: guest cannot read others' rows, cannot read owner-only manuscripts, cannot change role; owner can.
- [x] **T20 SupabaseStore + server manuscript source** — implementation of store and Storage-backed manuscripts.
  - AC: type-checks; unit tests with mocked client; documented setup.
- [x] **T21 Owner room** — upload Markdown manuscript to Storage (validates frontmatter), invite reader (service role, server only).
  - AC: owner-only route guarded; validation unit-tested.

## P3 — QA
- [x] **T22 Full QA pass** — a11y (axe-like checks, keyboard), 375 px mobile, performance (build size, LCP-heavy assets), RLS re-check; fix findings.

## NEXT ITERATION
Recommended progression (from the brief). Each feature is broken into ≤ 1 h tasks; build in order.
Content for all of these (family members, eras, scenes, rules, treatments) must come from Itu —
the app ships empty structures and editors, never invented canon.

### a. Lineage Explorer — interactive Ntseng family tree across eras
- [x] **L1 Data model** — `lineage/*.yaml` (or `lineage_people`, `lineage_links` tables with owner-write/member-read RLS): person {id, name, era, born?, died?, canon: historical|composite|both, notes_owner_only}, link {parent, child, kind}. Validation + unit tests.
  - AC: parser rejects cycles and dangling ids; canon filter tested.
- [x] **L2 Layout engine** — generational layout (era bands left→right, generations top→bottom), pure function, unit-tested with a fixture of placeholder people ("Person A", "Person B").
- [x] **L3 Explorer page** `/lineage` — SVG tree with era bands styled as courtyard wall courses; pan/zoom; keyboard focus moves along relationships.
  - AC: e2e navigates by keyboard; 375 px usable; axe clean.
- [ ] **L4 Canon filter & person card** — toggle historical/composite/both; card shows only Itu-authored text; spoilers gated per person (`reveal_after_work`).
- [ ] **L5 Owner editor** — add/edit people & links in the Owner's room with live validation.
### b. Canon Switcher with side-by-side divergence view
- [ ] C1 chapter alignment map (frontmatter `aligns_with`), C2 paragraph diff engine (unit-tested), C3 side-by-side reader with synced scrolling, C4 divergence markers in margin.
### c. Harlem Timeline Map
- [ ] H1 scene-pin data model (decade, place, work/chapter), H2 code-drawn Harlem street grid map, H3 decade scrubber, H4 pin → open reader at chapter (loan-aware).
### d. Writer's Room (owner-only)
- [ ] W1 continuity facts store, W2 craft notes, W3 rule definitions (e.g. names/dates per canon) + checker that flags violations in manuscripts, W4 report view.
### e. Pitch Room
- [ ] P1 password-gated route (separate from membership; hashed passphrase per pitch, expiring), P2 treatment pages from Markdown, P3 print/PDF styles.

**Now building:** L4 (progress-based reveals + person-card refinements), then L5 owner editor.

