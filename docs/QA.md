# QA pass — 2026-11-05 (T22)

| Area | Method | Result |
|---|---|---|
| Accessibility | axe-core (WCAG 2.0/2.1 A + AA) via Playwright on /card, Front Hall, Halls, a hall, book detail, ledger, owner's room, reader in light/sepia/dark | **0 violations** after fixes |
| Keyboard | Skip link; visible focus ring (`:focus-visible`); reader paging with ←/→/PageUp/PageDown/Space; Esc closes panels | OK |
| Reduced motion | Covers, lamp flicker and page transitions stop under `prefers-reduced-motion` | OK |
| Mobile 375 px | `e2e/mobile.spec.ts`: no horizontal scroll on any page incl. reader scroll + paged | **Pass** after fixes |
| Performance (local prod build) | Front Hall HTML 61 KB gzip (inline SVG covers), JS ≈ 210 KB gzip, fonts ≈ 200 KB, DOMContentLoaded < 160 ms | Acceptable — see opportunities |
| RLS / security | `npm run test:rls` (33 checks): reader isolation, role escalation, drafts, storage reads need a loan, loan-rule trigger, anon | **Pass** |
| Security review | Owner server actions call `requireOwner`; open-redirects blocked (`safeNext`, callback check); HMAC demo cards, httpOnly + secure cookies; service-role key server-only; security headers; `noindex` | OK |

## Fixed during QA
- Link/button accessible names now contain their visible text (cover links, spines, reader controls).
- Reader toolbar wraps on narrow screens (was 408 px wide at 375).
- Reader text is left-aligned below 640 px (justified text left rivers on phones).
- Cover on the book page is smaller on phones so the title and borrowing desk are visible sooner.
- Reader hook dependencies tightened (no lint warnings).

## Opportunities (not blocking)
- Serve covers as cached SVG images (`/covers/[slug].svg`) to cut Front Hall HTML by ~80%.
- Load `@supabase/supabase-js` only in library mode (dynamic import) to save ~50 KB gzip in demo builds.
- Chunk very long manuscripts per chapter when real texts exceed ~1 MB.
