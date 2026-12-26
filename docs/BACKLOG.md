# BACKLOG (top = next)

## ROUND 2 — two houses (from 22 Dec 2026)

Chainline is the shopfront and the Library is the back of house (see README.md). Work top to bottom. Chainline goes first, because readers will meet it first.

### Chainline (`chainline/`)
- [x] CL0 Repo layout: the Library moved to `library/`, the test room to `chainline/`. Per-book word swaps: a twin pair is used only where that book already uses both forms ≥5 times each (`book.json` "swaps" overrides). Edition import (`import_books.py edition`). `chainline/tests/test_room.py`: 11 checks on a placeholder edition.
- [x] CL1 (22 Dec) Plinth look for the test room's pages (`lab/static`):
  - front room = the shelf as the whole home page, each book a flat colour field from `book.json` "colour";
  - book page with one decision on one screen;
  - reading page in calm paper with Literata type, faint chain lines and day/paper/night;
  - desk in museum-label type.
  - No carousel, no banners. Check at 375px with Playwright (no sideways scroll, axe clean).
- [x] CL2 (22 Dec) Reading progress: each reader's place per book survives sign-in on another device (server-side, per reader). "Your room" page: books, progress %, devices (2 of 3) with Remove.
- [x] CL3 (22 Dec) Glossary: `books/<slug>/glossary.json` (word → meaning, written by Itu). Tap a marked Sesotho word to see its meaning. Starts EMPTY, with a placeholder sample only in tests; never write meanings yourself.
- [x] CL4 (22 Dec) Accessible mode on request: real text (no scrambled font) for screen-reader readers, with heavier marks (every space site carries a bit) and the same gate. The desk can switch it on per reader.
- [x] CL5 (22 Dec) Pulse on the desk: where readers stop, by chapter (furthest page per reader from room.log), as a bar list.
- [x] CL6 (22 Dec) Quote cards: highlight up to 280 characters, make a card image (title, "Itumeleng Ntseng", "Read chapter one free in Chainline"), 10 a month per reader, logged with the reader's mark.
- [x] CL7 (22 Dec) "Both ways" saga map: two orders (lived / written) from `chainline/saga.json`, set by Itu; placeholder orders until then. The last page of a book opens the next one in the reader's chosen order.
- [x] CL8 (22 Dec) Holdings without payment (Round 1, the invited room): per reader, per book, "own" or "borrow until <date>". The desk grants and ends them, and a book closes when its borrow ends (highlights wait).
- [x] CL9 (22 Dec; accounts → NEEDS ITU 5) Hosting plan for Round 1 online. Write `chainline/DEPLOY.md`: HTTPS, where the master key lives, backups, costs. Opening accounts goes under NEEDS ITU.

### The Library (`library/`)
- [x] L1 (22 Dec) "Send to Chainline" in the Writer's Room: beside "Download Markdown", a download of the edition plus a `book.json` card (colour, subtitle, blurb, free chapters), so Chainline's import takes both in one step. Owner-only, read-only.
- [x] L2 (22 Dec) C242 (a real defect): re-importing a placeholder backup marks it as Itu's own words. Mark placeholder backups in their front matter and warn in the import preview.
- [x] L3 (22 Dec) QA pass across both houses after CL1–CL3 and L1.

### Next proposals (22 Dec, after Round 2's list; each adds something a reader or Itu can use)
- [x] CL10 (22 Dec) Contents on the reading page: a drawer listing the book's chapters (free ones marked, closed ones marked for a reader without the book), jump to any open chapter; the current chapter marked.
- [x] CL11 (22 Dec) Change your password in "Your room" (current + new, 8+ characters); signs out the reader's other device.
- [x] CL12 (22 Dec) Invite links: the desk makes a one-time link (valid 7 days) instead of choosing a reader's password; the reader opens it and sets their own.
- [x] CL13 (22 Dec) The desk edits a book's card (colour, subtitle, blurb, free chapters) in a form, with the free pages worked out again, no JSON editing or re-import needed.
- [x] L4 (22 Dec; migration 0015 → NEEDS ITU 1) Glossary in the Library: an owner-only glossary per work in the Writer's Room (word → meaning, written by Itu; starts empty), carried in the "Send to Chainline" zip as `glossary.json` and taken by Chainline's import. Never prefilled.
- [x] CL14 (22 Dec) Reader page in the desk: one reader's activity (pages per day for 14 days, books, quote cards this month, devices) to decide on pauses.
- [x] QA79 (22 Dec) QA pass across both houses after CL10–CL14 and L4.
- [x] CL15 (22 Dec; wording → NEEDS ITU 6) A reader's own data: a plain `/privacy` page (what the room keeps — name, email, devices, pages read, holdings, quote counts — and why: the gate and leak tracing), linked from sign-in and welcome; and "Download my data" in Your room (their own record as JSON, no other reader's).
- [x] CL16 (22 Dec) Bookmarks: a reader keeps up to 20 bookmarks per book (server-side, follow them to any device), set from the reading page and listed in the contents drawer.
- [x] CL17 (22 Dec) Forgotten password without email: the desk makes a one-time reset link for a reader (like invites, 3 days); the reader sets a new password and every other session ends.
- [x] QA80 (22 Dec) QA pass across both houses after CL15–CL17.

### Proposals, run 18 (22 Dec, after a full QA pass; each adds something a reader or Itu can use, or fixes a defect)
- [x] CL18 (22 Dec; defect) The room's cross-site check on every POST only asks that the Origin *ends with* the host, so a look-alike site (`https://evil-example.com` for `example.com`) passes it. Compare the Origin's host exactly, and refuse `null`.
- [x] CL19 (22 Dec) "Ask the author for this book": a signed-in reader on a closed book (not held, or borrow ended) sends a request (optional note, 200 characters); one open request per book. Your room shows "Asked on <date>". The desk's new "Requests" section lists them with "Own", "Borrow 30 days" and "Dismiss"; granting sets the holding. Logged; in "Download my data".
- [x] CL20 (22 Dec) New chapters since you last read: when a re-imported edition brings more chapters than a reader had when they last read it, Your room and the book page say "2 new chapters since you last read" (and the Contents drawer marks them "new").
- [x] CL21 (22 Dec) A note from the author: the desk writes one short note (up to 280 characters, plain text) shown at the top of the shelf and in Your room, or clears it. Itu's own words; the build team never writes one.
- [x] L5 (22 Dec) The Writer's Room remembers when each work was last sent to Chainline (per browser, like "Last backed up") and shows "Last sent to Chainline on <date>" beside the button.
- [x] QA81 (22 Dec) QA pass across both houses after CL18–CL21 and L5.
- [x] CL22 (22 Dec) Text size on the reading page: "A−" / "A+" (five steps, 16–26px) beside the paper colour, kept per browser like the paper colour; the line length and the chain lines stay calm at every size, no sideways scroll at 375px.
- [x] QA82 (22 Dec) QA pass after CL22.

### Proposals, run 19 (22 Dec, after a full QA pass; each adds something a reader or Itu can use)
- [x] CL23 (22 Dec) The desk downloads the room's activity as a spreadsheet (CSV) for chosen days (a year at most), optionally one kind of event: time, event, reader name and email, book title, page, details. Formula-looking cells stay text. Desk-only.
- [x] CL24 (22 Dec) A "Finished" shelf in Your room: books the reader has read to the last page, with the day they first reached it.
- [x] CL25 (22 Dec) Reading time in the Contents drawer: about how many minutes each chapter takes, and on the reading page "About N min left in this chapter".
- [x] L6 (22 Dec) The Writer's Room shows how many glossary words each work carries beside "Send to Chainline" (so Itu sees whether the zip brings a glossary), and degrades quietly while migration 0015 is waiting.
- [x] QA83 (22 Dec) QA pass across both houses after CL23–CL25 and L6.
- [x] CL26 (22 Dec; defect found in QA83) Pausing or reopening a reader at the desk wasn't logged (so it never showed in the activity download), any status string was stored (a typo would lock a reader out for good), and an unknown reader answered "ok". Now: only active/paused, unknown → 404, and `reader_paused` / `reader_reopened` / `devices_cleared` are logged.

### Proposals, run 20 (22 Dec; each adds something a reader or Itu can use)
- [x] CL27 (22 Dec) Recent activity on the desk shows reader names (not ids) and books by title, with an event filter, read the same way as the download.
- [x] CL28 (22 Dec) "Your reading" in Your room: the reader's own pages read per day for the last 14 days, as bars, and about how many minutes in all.
- [x] CL29 (22 Dec; defect found building CL28) A reader who hit the pace limit while a page was opening was left on "Opening the page…" with a toast that vanished, and the page never opened. The room now says how many seconds to wait (`retry`), and the reading page shows it and opens the page by itself.
- [x] L7 (22 Dec) The Send to Chainline form previews the Chainline card (colour field, title, subtitle, "Itumeleng Ntseng") live as Itu edits it.
- [x] QA84 (22 Dec) QA pass across both houses after CL27–CL29 and L7.

### Proposals, run 21 (22 Dec; each adds something a reader or Itu can use)
- [x] CL30 (22 Dec) The front shelf, for a signed-in reader, marks each book with where they are ("Continue · 42%", "Finished", "2 new chapters since you last read", "Chapter one only", "Borrow ended … · your place is kept"), so the home page answers "where was I?" without opening Your room.
- [x] CL31 (22 Dec) Pulse over time on the desk: readers active in the last 7 and 30 days, and pages read per week for each book (from room.log), to see whether a book is being read now.
- [x] CL32 (22 Dec) The desk's "One reader" view lists the reader's open requests and bookmarks count, and links to their activity download (filtered to them).
- [x] QA85 (22 Dec) QA pass across both houses after CL30–CL32.

### Proposals, run 21b (22 Dec, after QA85; each adds something a reader or Itu can use)
- [x] CL33 (22 Dec) Bookmarks in Your room: every bookmark the reader keeps, by book (page, chapter), each a jump to that page, with Remove; today they can only be found one book at a time in the Contents drawer.
- [x] CL34 (22 Dec) The desk lends a book to every reader at once: on a book, "Lend to every reader until <date>" (or "Give to every reader"), setting the holding for each reader who doesn't already own it; logged once per reader.
- [x] L8 (22 Dec) Send to Chainline (and the desk's card editor, CL13) warns when the chosen colour makes the subtitle hard to read on the shelf (under 4.5:1 with the ink Chainline picks), so Itu can nudge the colour before readers see it.
- [x] QA86 (22 Dec) QA pass across both houses after CL33, CL34 and L8 (fixed: the desk's holdings named books by folder name).

### Proposals, run 22 (22 Dec, after QA87; each adds something a reader or Itu can use)
- [x] QA87 (22 Dec) Quick QA pass across both houses before run 22.
- [x] CL35 (22 Dec) A reader's bookmark can carry a short note of their own (up to 80 characters, plain text), shown in the Contents drawer and Your room; in "Download my data".
- [x] CL36 (22 Dec) The desk's Pulse shows, per book, how many readers finished in the last 30 days and the median days from first page to last (from room.log), so Itu sees how long a book takes readers.
- [x] L9 (22 Dec) The Writer's Room "Send to Chainline" form offers "Same colour as last time for this series": when another work in the same series was sent from this browser, its colour is one click away (series shelves look of a piece on Chainline).
- [x] QA88 (22 Dec) QA pass across both houses after CL35, CL36 and L9.

### Proposals, run 23 (22 Dec; each adds something a reader or Itu can use)
- [x] CL37 (22 Dec) A reader can write or change the note on the page's bookmark from the reading page itself (beside "Bookmarked", or in the Contents drawer), not only in Your room.
- [x] CL38 (22 Dec) The desk's Pulse lists, per book, readers who have gone quiet: no page in 14+ days and not finished, with where they stopped, so Itu can send a note or a borrow.
- [x] L10 (22 Dec) The Writer's Room shows each work's series beside its title and can show one series at a time, now that the room reads `works.series` (L9).
- [x] QA89 (22 Dec) QA pass across both houses after CL37, CL38 and L10.

### Proposals, run 24 (22 Dec; each adds something a reader or Itu can use)
- [x] CL39 (22 Dec) The desk sends a short note to one reader (from One reader, or "Gone quiet" on the Pulse): shown at the top of that reader's Your room until they next open a page; logged.
- [x] CL40 (22 Dec) The reading page offers "Back to your furthest page (N)" when a reader opens an earlier page (from a bookmark or the contents), one click back.
- [x] L11 (22 Dec) The halls show a series' works together in their series order (`works.series_order`, already in 0001), with the series name as a shelf label.
- [x] QA90 (22 Dec) QA pass across both houses after CL39, CL40 and L11.

### Proposals, run 25 (22 Dec; each adds something a reader or Itu can use)
- [x] CL41 (22 Dec) A reader can answer the author's note once, in up to 200 characters, from Your room; the answer shows in the desk's One reader view and the requests list, is logged, and is in "Download my data". Acceptance: one answer a note; desk-only to read; 400 over the limit.
- [x] L12 (22 Dec) The work page shows "Before this in the series" and "Next in the series" (by `series_order`), with each one's reading time at the reader's own pace; nothing shows for a work in no series. Acceptance: unit tests for the neighbours; QA step on a local shared-series copy.
- [x] L13 (22 Dec) The reading-time box answers "how long to finish the series?" and "can I finish the series by <date>?" for the work's series (words left across every work in it, from the reader's bookmarks). Acceptance: parser and engine unit tests; one end-to-end answer.
- [x] QA91 (22 Dec) QA pass across both houses after CL41, L12 and L13.

### Proposals, run 26 (23 Dec; each adds something a reader or Itu can use)
- [x] CL42 (23 Dec) From a book's "Gone quiet" list on the desk, leave one note for every reader in it at once ("Leave this note for all N"), each shown in their own room as in CL39; logged once with the count. Acceptance: desk-only; readers outside the list get nothing; each reader's existing note is replaced only after a confirm.
- [x] L14 (23 Dec) The ledger gains "Your series": for each series the reader has begun, works finished of N, the share of its words read, and the time left at their pace, linked to the next unfinished work. Acceptance: unit tests for the sums; QA step on a local shared-series copy.
- [x] L15 (23 Dec) The reading-time box answers "what should I read next in the series?" with the first work in series order the reader hasn't finished (and how long it is at their pace), or says they've read the whole series. Acceptance: engine unit tests; one end-to-end answer.
- [x] QA92 (23 Dec) QA pass across both houses after CL42, L14 and L15.

### Proposals, run 27 (23 Dec; each adds something a reader or Itu can use)
- [x] CL43 (23 Dec) Your room says, for each book a reader is partway through, about how long is left in the book at the room's reading pace (from their place to the end, using the CL25 chapter minutes). Acceptance: the sum matches the contents' minutes from the place on; nothing for a finished or unstarted book.
- [x] CL44 (23 Dec) The desk's Pulse says, per book, how many readers came back after a "Gone quiet" note (read a page of that book after the note was left), so Itu sees whether the notes work. Acceptance: counted from room.log; a reader who read before the note, or another book, doesn't count.
- [x] L16 (23 Dec) The front hall offers "Next in your series": when the reader has finished a work in a series and not begun the next one, a line naming the next work with its reading time at their pace, linked to it. Acceptance: unit tests; QA step on a local shared-series copy.
- [x] QA93 (23 Dec) QA pass across both houses after CL43, CL44 and L16.

### Proposals, run 28 (23 Dec; each adds something a reader or Itu can use)
- [x] CL45 (23 Dec) A reader can set "Finish by <date>" on a book they are reading, from Your room: the room keeps it (server-side, per reader, per book) and shows "About N min a day to finish by <date>" from their place, or that the date has passed; Clear removes it, and it goes when the book is finished. In "Download my data". Acceptance: a date in the past or more than a year ahead is refused; minutes a day = time left ÷ days left (today counts).
- [x] L17 (23 Dec) "Notes for this series" on the ledger's Your series: one Markdown file of the reader's own notes and highlights across every work of the series, in series order (as the per-book notes file, C68–C89). Acceptance: own notes only; a series with no notes says so; unit tests for the file; QA step on a local shared-series copy.
- [x] QA94 (23 Dec) QA pass across both houses after CL45 and L17.

### Proposals, run 29 (23 Dec; each adds something a reader or Itu can use)
- [x] CL46 (23 Dec) The desk's One reader view shows, for each book the reader is in, their place, about how long is left (CL43) and their "Finish by" day with the minutes a day it needs (CL45), so Itu sees who is aiming at a date. Acceptance: desk-only; nothing for books not begun.
- [x] CL47 (23 Dec) With a "Finish by" day set, the reading page's chapter-end line says whether the reader is on track ("On track for Dec 25" when today's reading reached the day's share, else "About N min more today to stay on track"). Acceptance: from the reader's own pages today (CL28) and the CL45 share; nothing without a day.
- [x] L18 (23 Dec) The work page's series box (L12) adds the reader's own progress in the series ("You've read 1 of 2 · 64% of its words"), linked to the ledger's Your series. Acceptance: nothing for a series not begun; unit test; QA step on a local shared-series copy.
- [x] QA95 (23 Dec) QA pass across both houses after CL46, CL47 and L18.

### Proposals, run 30 (23 Dec; each adds something a reader or Itu can use)
- [x] CL48 (23 Dec) Your room's "Finish by" line (CL45) also says whether today is on track, with the same figures as the reading page (CL47), so a reader sees it before opening the book. Acceptance: the room's line and the page's line agree; nothing without a day or once it has passed.
- [x] CL49 (23 Dec) The desk's Pulse lists, per book, readers whose "Finish by" day falls in the next 7 days, with whether they're on track today, so Itu can see who is about to finish. Acceptance: desk-only; finished books and passed days left out.
- [x] L19 (23 Dec) The Library's due-date slip (checkout) says about how many minutes a day it takes to finish the work before the loan is due, at the reader's own pace, or that it won't fit at their usual pace (offering a renewal). Acceptance: engine unit tests; QA step on a borrowed work.
- [x] QA96 (23 Dec) QA pass across both houses after CL48, CL49 and L19.

### Proposals, run 30b (23 Dec, after QA96; each adds something a reader or Itu can use)
- [x] L20 (23 Dec) The card's On loan now gives each open loan the slip's "finish before it's due" line (L19), so a reader with several loans sees which needs more time without opening each work. Acceptance: same line as the slip; nothing at the end of a book; unit tests; QA step.
- [x] CL50 (23 Dec) The desk's One reader shows, for a book with a "Finish by" day, whether the reader is on track today (CL47's figures), beside the minutes a day. Acceptance: desk-only; equals the reader's own page and room; nothing for a passed day.
- [x] QA97 (23 Dec) QA pass across both houses after L20 and CL50.

### Proposals, run 31 (23 Dec; each adds something a reader or Itu can use)
- [x] CL51 (23 Dec) Your room's "Your reading" strip marks the days a reader met their "Finish by" share (CL47's figures, per day, from room.log), so a reader sees their streak toward the day. Acceptance: a day counts only when that day's pages reached that day's share; nothing without a day.
- [x] CL52 (23 Dec) The reading page's end-of-book card, for a reader who had a "Finish by" day, says whether they finished by it ("Finished 2 days before Dec 25") before the day is cleared. Acceptance: the room keeps the day until the card is shown once; in "Download my data".
- [x] L21 (23 Dec) The ledger's Hours per book marks open loans that won't finish before they're due at the reader's usual pace (L19's verdict), linked to the work's loan desk to renew. Acceptance: same verdict as the slip; unit tests; QA step.

- [x] QA98 (23 Dec) QA pass across both houses after CL51, CL52 and L21.

### Proposals, run 31b (23 Dec, after QA98; each adds something a reader or Itu can use)
- [x] CL53 (23 Dec) The desk's One reader lists the reader's "Finish by" results (CL52: the day, the day they finished, days before or after), so Itu sees who made their day. Acceptance: desk-only; from `goal_results.json`; nothing for a reader without one.
- [x] CL54 (23 Dec) Your room's Finished shelf says, for a book finished with a "Finish by" day, "2 days before your day" (or on it / after it), from the same result as the end-of-book card. Acceptance: same figures as CL52; nothing for a book finished without a day.
- [x] L22 (23 Dec) The ledger's "On loan" tile says how many open loans won't finish before they're due at the reader's usual pace (L21's verdict), leading down to Hours per book. Acceptance: same verdict as the slip; nothing when every loan fits; unit test; QA step.
- [x] QA99 (23 Dec) QA pass across both houses after CL53, CL54 and L22.

### Proposals, run 32 (23 Dec; each adds something a reader or Itu can use)
- [x] CL55 (23 Dec) The desk's Pulse says, per book, how many "Finish by" days readers met and missed in the last 30 days (from CL52's kept results), so Itu sees whether readers keep the pace they set. Acceptance: desk-only; counts from `goal_results.json` by the day finished; a passed day not finished counts as missed only once the day has passed.
- [x] CL56 (23 Dec) Your room, on a book whose "Finish by" day has passed, suggests a new day at the reader's own recent pace (their minutes a day over the last 14 days from Your reading), one tap to set it. Acceptance: nothing without recent reading; the suggested day gives the same minutes a day as CL45's figure.
- [x] L23 (23 Dec) The loan desk says, beside Renew, what renewing would change in the slip's verdict ("Renewing gives 14 more days: about 9 min a day, within your usual 30"), before the reader renews. Acceptance: same function as the slip (L19) with the renewed due date; nothing when no renewal is left; unit tests; QA step.
- [x] QA100 (23 Dec) QA pass across both houses after CL55, CL56 and L23.

### Proposals, run 33 (23 Dec; each adds something a reader or Itu can use)
- [x] CL57 (23 Dec) The desk's One reader shows the reader's "Your reading" marks (CL51: the days their "Finish by" share was met or missed), so Itu sees how a reader's pace has gone, not just today. Acceptance: desk-only; the same marks as the reader's own strip.
- [x] CL58 (23 Dec) "Download my data" adds the reader's Finish-by marks for the last 14 days (CL51) beside `finish_by` and `finished_by_your_day`, so the record holds what the room shows them. Acceptance: same figures as Your reading.
- [x] L24 (23 Dec) The card's On loan now carries L23's "what renewing would change" line under a loan that won't finish in time, beside its Renew link, so a reader decides from the card. Acceptance: same function as the loan desk; nothing when the loan fits or no renewal is left; unit tests; QA step.
- [x] QA101 (23 Dec) QA pass across both houses after CL57, CL58 and L24.

### Proposals, run 34 (23 Dec; each adds something a reader or Itu can use)
- [x] CL59 (23 Dec) The desk's Pulse "Finishing soon" list (CL49) adds each reader's run of days meeting their share (CL51's streak), so Itu sees who is keeping pace, not just today. Acceptance: desk-only; the same run as the reader's own strip.
- [x] CL60 (23 Dec) Your room's "Finish by" line, once today's share is met, says what tomorrow's share will be at the place reached ("Tomorrow: about 6 min"). Acceptance: CL47's formula seen from tomorrow; nothing without a day or on the day itself.
- [x] L25 (23 Dec) The work page's "Ask the librarian" answers "Can I finish it before it's due?" for a work on loan, with the slip's verdict (L19) and, when it won't fit, what renewing would change (L23). Acceptance: same functions as the slip and the desk; a chip on an open loan only; unit tests; QA step.
- [x] QA102 (23 Dec) QA pass across both houses after CL59, CL60 and L25.

### Proposals, run 35 (23 Dec; each adds something a reader or Itu can use, or fixes a defect)
- [x] CL61 (23 Dec) (defect) Moving a "Finish by" day wipes the reader's marks and run (CL51): days count only from the last time a day was set. Keep the date in the room's `goal_set` log line and judge each past day against the day in force then. Acceptance: moving the day keeps earlier marks; clearing it, then setting one, starts afresh; log lines from before the change behave as now.
- [x] CL62 (23 Dec) Find in this book: a signed-in reader searches the pages they may open and gets page numbers with the chapter, each a jump. Acceptance: only pages open to that reader; no text in the reply beyond the reader's own words; limited per hour like pages, and logged; nothing for visitors beyond the free pages.
- [x] L26 (23 Dec) The reading room's librarian also answers "Can I finish it before it's due?" (L25), from the page the reader is on; today it points to the loan desk. Acceptance: same function as the work page; no chip in the Keeper's proof copy; unit tests; QA step.
- [x] QA103 (23 Dec) QA pass across both houses after CL61, CL62 and L26.

### Proposals, run 36 (23 Dec; each adds something a reader or Itu can use)
- [x] CL63 (23 Dec) Find across the shelf: from the front room, a signed-in reader finds a word in every book they may open, by book, each opening that book's own results. Acceptance: CL62's rules and its hourly limit, shared; closed books are searched in their free pages only.
- [x] CL64 (23 Dec) The desk finds a word or phrase across all the books, with the sentence around it (the desk may read everything), so Itu can check how a word is used from one book to the next. Acceptance: desk-only; read-only; page, chapter and book on each line.
- [x] L27 (23 Dec) Find in this work: the Library's reading room finds words in the work on loan and jumps to the paragraph. Acceptance: only while the loan is open (the Keeper's proof copy always); the same word rules as CL62; unit tests; QA step.
- [x] QA104 (23 Dec) QA pass across both houses after CL63, CL64 and L27.

### Proposals, run 37 (23 Dec; each adds something a reader or Itu can use)
- [x] L28 (23 Dec) The Writer's Room finds a word or phrase across all of Itu's works (drafts included), with the sentence around each place and a link to that chapter in the proof copy, so he can check how a word is used from one work to the next, as CL64 does in Chainline. Acceptance: owner-only; read-only; the same word rules as L27; unit tests; QA step.
- [x] CL65 (23 Dec) The desk's "Find across the books" downloads its lines as a spreadsheet file (book, page, chapter, sentence), for Itu's own notes. Acceptance: desk-only; the same lines as on screen plus the full count; no reader data in it.
- [x] CL66 (23 Dec) "Find in this book" and "Find in your books" offer the reader's last five searches on that device as taps (kept only in the browser, cleared with one button), so a reader can look again without typing. Acceptance: never sent to the room or logged; a clear button; axe clean at 375px.
- [x] QA105 (23 Dec) QA pass across both houses after L28, CL65 and CL66.

### Proposals, run 38 (23 Dec; each adds something a reader or Itu can use)
- [x] CL67 (23 Dec) The desk's "Find across the books" can look in one book only (a choice of "Every book" or a title), for checking a word inside one book. Acceptance: desk-only; the download (CL65) follows the choice; the count says which book.
- [x] L29 (23 Dec) The Writer's Room's "Find across your works" downloads its lines as a spreadsheet file (work, chapter, paragraph, sentence, then the full count), as Chainline's desk does (CL65). Acceptance: owner-only; the same lines as on screen; formula-safe cells; unit tests; QA step.
- [x] L30 (23 Dec) When "Find in this work" (L27) opens a paragraph, the found words in it are marked for a moment, so the reader sees where on the page they are. Acceptance: the same word rules; nothing saved (not a highlight); respects reduced motion; unit tests; QA step.
- [x] QA106 (23 Dec) QA pass across both houses after CL67, L29 and L30.

### Proposals, run 39 (23 Dec; each adds something a reader or Itu can use)
- [x] CL68 (23 Dec) When a reader opens a page from "Find in this book" (CL62) or "Find in your books" (CL63), the found words on that page are marked for a moment, as the Library does (L30). The room's copy is scrambled, so the reply of that one page request carries where the words stand on it. Acceptance: only on pages that reader may open; positions, never text; nothing logged beyond the page; marks and tracing unchanged; axe clean at 375px.
- [x] L31 (23 Dec) The Writer's Room's "Find across your works" can look in one work only (a choice of "Every work" or a title), as Chainline's desk does (CL67). Acceptance: owner-only; the download (L29) follows the choice; the count names the work; unit tests; QA step.
- [x] L32 (23 Dec) The reading room's "Find in this work" offers the reader's last five searches as taps, kept only in that browser, with Clear, as Chainline does (CL66). Acceptance: never sent to the library or saved there; Clear; axe clean at 375px; unit tests; QA step.
- [x] QA107 (23 Dec) QA pass across both houses after CL68, L31 and L32.

### Proposals, run 40 (24 Dec; each adds something a reader or Itu can use)
- [x] CL69 (24 Dec) On the reading page, the "/" key opens Contents with the cursor in "Find in this book" (signed-in readers), so a reader on a keyboard can search without hunting for the drawer. Acceptance: not while typing in a field; Esc closes as now; the page's key help says so; axe clean.
- [x] L33 (24 Dec) In the Library's reading room, "/" puts the cursor in "Find in this work" (opening Contents), and the reading room's Keys help lists it. Acceptance: the reader-keys rules (not while typing; off in a dialog); unit tests on the key map; QA step.
- [x] CL70 (24 Dec) The desk's "Find across the books" says, above the lines, how many times the words stand in each book ("Placeholder Edition 120 · Placeholder Edition Two 120"), so Itu sees at a glance where a word lives. Acceptance: desk-only; every book with a hit, in shelf order, from the full count rather than the 200 lines; in the download's count row too.
- [x] QA108 (24 Dec) QA pass across both houses after CL69, L33 and CL70.

### Proposals, run 41 (24 Dec; each adds something a reader or Itu can use)
- [x] L34 (24 Dec) The Writer's Room's "Find across your works" says, under the count, how many times the words stand in each work with a hit ("Placeholder Work One 40 · Placeholder Work Three 12"), as Chainline's desk does (CL70). Acceptance: owner-only; from the full count, not the lines shown; in the work order of the shelf; in the download's count rows too; not shown when looking in one work; unit tests; QA step.
- [x] CL71 (24 Dec) After a reader opens a page from "Find in this book" (CL62), the reading page offers "Found 2 of 5 · Previous · Next" under the running head, stepping through the found pages without reopening Contents, each marked as CL68 does. Acceptance: only the pages that search found (those the reader may open); goes away with Close or a new page turn outside the list; keyboard reachable; axe clean at 375px.
- [x] L35 (24 Dec) In the Library's reading room, after a find opens a paragraph, "Found 2 of 40 · Previous · Next" steps through the found places (across chapters, opening the next chapter at its paragraph), each marked for a moment (L30). Acceptance: the same word rules; nothing saved; Close; unit tests; QA step.
- [x] QA109 (24 Dec) QA pass across both houses after L34, CL71 and L35.

### Proposals, run 42 (24 Dec; each adds something a reader or Itu can use)
- [x] CL72 (24 Dec) The reading page's found-pages bar (CL71) answers to keys while it shows: "n" next found page, "Shift+N" previous, and the key help says so. Acceptance: not while typing; off with the bar; axe clean.
- [x] L36 (24 Dec) The Writer's Room's "Find across your works" lines can be narrowed to one chapter of the chosen work ("Look in: <work> · Every chapter / <chapter>"), for checking a word inside a chapter being revised. Acceptance: owner-only; the download follows; the count names the chapter; unit tests; QA step.
- [x] CL73 (24 Dec) "Find in your books" on the shelf (CL63) shows, under each book, the first two chapters where the words stand ("in Placeholder chapter 1, Placeholder chapter 3"), so a reader can tell where to look before opening it. Acceptance: only pages that reader may open; no book text; the hourly limit as now; axe clean at 375px.
- [x] QA110 (24 Dec) QA pass across both houses after CL72, L36 and CL73.

### Proposals, run 43 (24 Dec; each adds something a reader or Itu can use)
- [x] L37 (24 Dec) In the Library's reading room, while the found-places bar (L35) shows, "]" steps to the next found place and "[" to the one before (Chainline's n/Shift+N, CL72, can't be used here: N already writes a margin note); the Keys card lists them. Acceptance: the reader-keys rules (not while typing, not in a dialog, no Ctrl/Alt/Meta); unit tests on the key map; QA step.
- [x] CL74 (24 Dec) In the front room's "Find in your books", each chapter named under a book (CL73) is a tap that opens that book at the first found page in that chapter, with the found-pages bar (CL71) running from there. Acceptance: only pages that reader may open; the words stay out of the address; axe clean at 375px.
- [x] CL75 (24 Dec) The desk's "Find across the books", with one book chosen, can be narrowed to one chapter of it ("Every chapter / <chapter>"), as the Writer's Room does (L36). Acceptance: desk-only; the count names the chapter; the download follows; an unknown chapter is refused.
- [x] QA111 (24 Dec) QA pass across both houses after L37, CL74 and CL75.

### Proposals, run 44 (24 Dec; each adds something a reader or Itu can use)
- [x] L38 (24 Dec) A line opened from the Writer's Room's "Find across your works" starts the proof copy's found-places bar (L35) over that work's places from the search, so Itu can step through every use of a word in a work without going back to the list. Acceptance: owner-only; the run is kept in this tab only; the words stay out of the address; unit tests; QA step.
- [x] CL76 (24 Dec) "Find in this book" in Contents can be narrowed to the chapter the reader is in ("This chapter only"), for a reader looking back for a name they just met. Acceptance: only pages that reader may open; one search against the hourly limit as now; the count names the chapter; axe clean at 375px.
- [x] QA112 (24 Dec) QA pass across both houses after L38 and CL76.

### Proposals, run 45 (24 Dec; each adds something a reader or Itu can use)
- [x] L39 (24 Dec) The Library's "Find in this work" gets "This chapter only", as Chainline's Contents does (CL76): it looks in the chapter open in the reading room, and the count names it. Acceptance: the same word rules; the proof copy too; nothing saved; unit tests; QA step.
- [x] CL77 (24 Dec) "Find in this book" groups its pages under their chapters ("Placeholder chapter 2 · 4 pages"), so a reader sees at a glance where a word gathers. Acceptance: only pages that reader may open; the list stays keyboard reachable in order; axe clean at 375px.
- [x] QA113 (24 Dec) QA pass across both houses after L39 and CL77.

### Proposals, run 46 (24 Dec; each adds something a reader or Itu can use)
- [x] L40 (24 Dec) The Library's "Find in this work" groups its paragraphs under their chapters with a count each ("Chapter 2 · 10 paragraphs"), as Chainline's Contents does (CL77), counted from every paragraph found. Acceptance: chapters and numbers only, never text; keyboard order kept; unit tests; QA step.
- [x] CL78 (24 Dec) The reading page's found-pages bar (CL71) names the chapter of the found page it stands on ("found page 2 of 9 · Placeholder chapter 2"), so a reader stepping with n / Shift+N knows when they cross into a new chapter. Acceptance: no book text beyond the chapter title; axe clean at 375px; no sideways scroll.
- [x] QA114 (24 Dec) QA pass across both houses after L40 and CL78.

### Proposals, run 47 (24 Dec; each adds something a reader or Itu can use)
- [x] CL79 (24 Dec) Each chapter heading in "Find in this book" (CL77) carries "Step through these": the found-pages bar then runs over that chapter's found pages only, from its first, so a reader can follow a name through one chapter without re-searching. Acceptance: no new search counted against the hourly limit; the words stay out of the address; keyboard reachable; axe clean at 375px.
- [x] L41 (24 Dec) The Library's found-places bar in the reading room (L35) names the chapter of the place it stands on ("found place 3 of 24 · Chapter 2"), as Chainline's does (CL78). Acceptance: chapter titles only; the proof copy too; unit tests; QA step.
- [x] QA115 (24 Dec) QA pass across both houses after CL79 and L41.

### Proposals, run 48 (24 Dec; each adds something a reader or Itu can use)
- [x] L42 (24 Dec) Each chapter line in the Library's "Find in this work" (L40) carries "Step through these", as Chainline's does (CL79): the found-places bar runs over that chapter's listed places only, from its first. Acceptance: no new search; the run kept in this tab only; the words stay out of the address; unit tests; QA step.
- [x] CL80 (24 Dec) The desk's "Find across the books" (CL64) shows, for each book, how many lines stand in each chapter ("Placeholder chapter 2 · 6"), counted from every line found, so Itu sees where a word gathers before downloading. Acceptance: desk-only; the download unchanged; axe clean at 375px.
- [x] QA116 (24 Dec) QA pass across both houses after L42 and CL80.

### Proposals, run 49 (24 Dec; each adds something a reader or Itu can use)
- [x] L43 (24 Dec) The Writer's Room's "Find across your works" (L28/L34) says, for each work (or the work chosen), how many times the words stand in each chapter ("Chapter 2 · 6"), from the full count, as Chainline's desk does (CL80). Acceptance: owner-only; the download unchanged; unit tests; QA step.
- [x] CL81 (24 Dec) Each chapter count on the desk's "Find across the books" (CL80) is a tap that searches again in just that book and chapter (CL75), so Itu can go from "where it gathers" to the lines in one step. Acceptance: desk-only; the count names the chapter; the download follows; axe clean at 375px.
- [x] QA117 (24 Dec) QA pass across both houses after L43 and CL81.

### Proposals, run 50 (24 Dec; each adds something a reader or Itu can use)
- [x] L44 (24 Dec) Each chapter count in the Writer's Room's "Find across your works" (L43) is a tap that searches again in just that work and chapter (L36), as the desk's does (CL81). Acceptance: owner-only; the count names the chapter; the download follows; keyboard reachable; unit tests; QA step.
- [x] CL82 (24 Dec) Each book's count on the desk's "Find across the books" (CL70, "Placeholder Edition Two 6") is a tap that searches again in just that book (CL67), so Itu can go from the shelf-wide count to one book's lines and chapters in one step. Acceptance: desk-only; the count names the book; the download follows; axe clean at 375px.
- [x] QA118 (24 Dec) QA pass across both houses after L44 and CL82.

### Proposals, run 51 (24 Dec; each adds something a reader or Itu can use)
- [x] CL83 (24 Dec) The desk's "Find across the books" keeps the last five searches in this browser as one-tap chips under the box (like the reader's recent searches, CL66), so Itu can go back to a word he checked a moment ago. Acceptance: desk-only; kept in this browser only, with Clear; never sent to the server or the log; axe clean at 375px.
- [x] L45 (24 Dec) The Writer's Room's "Find across your works" keeps the last five searches in this browser as one-tap chips, with Clear, as the desk does (CL83). Acceptance: owner-only; this browser only, nothing saved on the server; unit tests; QA step.
- [x] QA119 (24 Dec) QA pass across both houses after CL83 and L45.

### Proposals, run 52 (24 Dec; each adds something a reader or Itu can use)
- [x] CL84 (24 Dec) The desk's "Find across the books" can leave out the free first chapters ("Paid chapters only"), so Itu can see how a word is used where only holders read. Acceptance: desk-only; the count says so; the download follows; axe clean at 375px.
- [x] L46 (24 Dec) The Writer's Room's "Find across your works" can be narrowed to the works shared with readers ("Shared works only"), leaving out drafts kept for Itu alone, so he can check what readers can actually meet. Acceptance: owner-only; the count says so; the download follows; unit tests; QA step.
- [x] QA120 (24 Dec) QA pass across both houses after CL84 and L46.

### Proposals, run 53 (25 Dec; chosen away from search, which runs 36–52 have covered well)
- [x] CL85 (25 Dec) Before an edition replaces a book, `import_books.py edition <file> <books> --check` says what would change and writes nothing: chapters added, removed, renamed or reworded (with word counts), and whether the free chapters move. Acceptance: no file touched; a new book says so; no book text printed; tests on placeholder editions.
- [x] CL86 (25 Dec) `server.py check-backup <zip>` proves a backup can be restored: opens it in a temporary folder and says how many readers, places and log lines it holds, and whether the key is in it. Acceptance: the live `data/` is never touched; a damaged zip is refused plainly; DEPLOY.md's restore drill uses it; tests.
- [x] L47 (25 Dec; applying → NEEDS ITU 1) Migration 0016: a fixed `search_path` on the 7 helper functions Supabase's security check names, and no direct calls to the trigger function `guard_reader_role()`. Acceptance: behaviour unchanged (PGlite tests for loans, invites and the role guard); written only, applying it goes under NEEDS ITU.
- [x] QA121 (25 Dec) QA pass across both houses after CL85, CL86 and L47.

### Proposals, run 54 (25 Dec; each adds something a reader or Itu can use)
- [x] CL87 (25 Dec) `server.py restore <zip> [--key <file>]` makes the restore drill one step: it runs check-backup first, then unpacks into `data/` only when the room has no data yet (no readers.json), and puts the offline key in place. Acceptance: refuses when data/ already holds readers (never overwrites or deletes reader data); refuses a backup check-backup refuses; the restored room opens and a test reader reads a page; DEPLOY.md uses it; tests.
- [x] L48 (25 Dec) The Writer's Room's "Send to Chainline" can compare the work with the edition Itu sent last time: he picks that earlier edition file (Markdown, read in the browser only, nothing uploaded) and sees which chapters are new, gone, renamed or reworded (word counts), like Chainline's `--check` (CL85). Acceptance: owner-only; nothing saved on the server; no chapter text shown; unit tests; QA step.
- [x] QA122 (25 Dec) QA pass across both houses after CL87 and L48.

### Proposals, run 55 (25 Dec; each adds something a reader or Itu can use)
- [x] CL88 (25 Dec) The desk says when the last backup was made and how big it was ("Last backup: today 02:00, 41 files"), from a small note `backup` writes into data/ (no reader data in it), and warns when there's none from the last two days. Acceptance: desk-only; nothing about readers in the note; a room with no backup says so plainly; axe clean at 375px; tests.
- [x] L49 (25 Dec) The Writer's Room's backup download (C31) gets a check like Chainline's: pick a backup zip and the room says how many works and chapters (and words) it holds and whether each would re-import unchanged (`roundTrips`), read in the browser only. Acceptance: owner-only; nothing uploaded or saved; no chapter text shown; a damaged zip refused plainly; unit tests; QA step.
- [x] QA123 (25 Dec) QA pass across both houses after CL88 and L49.

### Proposals, run 56 (25 Dec; each adds something a reader or Itu can use)
- [x] CL89 (25 Dec) The desk's Backups line also says whether the newest backup has been checked: `check-backup` (CL86) records in `data/backup.json` when it last proved that zip restores, and the desk shows "checked today: it restores" or "not checked yet". Acceptance: desk-only; nothing about readers in the note; a failed check is shown plainly; a newer backup resets it; tests.
- [x] L50 (25 Dec) The Writer's Room's "Check a backup" (L49) also compares the backup with the shelves as they stand: works on the shelves that aren't in it, and works whose words have changed since (chapters and words then and now), so Itu knows whether to back up again. Acceptance: owner-only; read in the browser only; titles and counts only; unit tests; QA step.
- [x] QA124 (25 Dec) QA pass across both houses after CL89 and L50.

### Proposals, run 57 (25 Dec; each adds something a reader or Itu can use)
- [x] CL90 (25 Dec) "Your room" lists the reader's quote cards: this month's count and how many are left, and the newest 20 cards by book, page and chapter, each opening its page (the room keeps where a card came from, never its words). Acceptance: signed-in reader only; no quote text stored or shown; a page a re-import took away is skipped; axe clean at 375px; tests.
- [x] L51 (25 Dec) "Check a backup" can put one work's manuscript from the backup into "Shelve a manuscript" (for a work changed since, not in the shelves, or any work), so Itu restores it through the import preview he already knows: nothing is saved until he presses Save there. Acceptance: owner-only; read in the browser only; the preview shows what the re-import would change; unit tests; QA step.
- [x] QA125 (25 Dec) QA pass across both houses after CL90 and L51.

### Proposals, run 58 (25 Dec; each adds something a reader or Itu can use)
- [x] CL91 (done run 50) The desk's One reader view lists that reader's quote cards (book, page, chapter, when; the newest 20), not only the count, so Itu sees which passages a reader is sharing before deciding on a pause. Acceptance: desk-only; no quote words (the room never kept them); a page a re-import took away is skipped; axe clean at 375px; tests.
- [x] L52 (done run 50) "Check a backup" also compares the backup's family wall and timeline with the copies in use (people, places and events then and now; which names were added or are gone), so Itu knows whether the atlas changed since. Acceptance: owner-only; read in the browser only; names and counts only, no notes or descriptions; unit tests; QA step.
- [x] QA126 (done run 50) QA pass across both houses after CL91 and L52.

### Proposals, run 59 (25 Dec; each adds something a reader or Itu can use)
- [x] CL92 (done run 50) The desk's Pulse says, per book, which pages readers make quote cards from: "Most quoted · N cards from M readers" and the top 5 pages (page, chapter, cards, readers), from where the room keeps each card (never its words), so Itu sees which passages travel. Acceptance: desk-only; a page a re-import took away or a reader no longer on the desk is left out; nothing when no cards; pure function tested; axe clean at 375px.
- [x] L53 (done run 50) "Check a backup" also compares the backup's halls and pitch kits with those in use: halls added, gone or renamed, and which works' pitch kits changed since or aren't in it, so Itu knows every part of the library a backup would bring back. Acceptance: owner-only; read in the browser only; names and counts only, never kit text; unit tests; QA step.
- [x] QA127 (done run 50) QA pass across both houses after CL92 and L53.

### Proposals, run 60 (25 Dec; each adds something a reader or Itu can use)
- [x] CL93 (done run 50) `server.py check-backup <zip>` also compares the backup with the room as it stands (readers, reading places, log lines, books and their pages then and now; readers added since or no longer in the room, by count only), and ends "Back up again to keep …" when the room has moved on, so Itu knows whether a backup is current. Acceptance: read-only (the live data/ is only read); no reader names, emails or book text printed; tests.
- [x] L54 (done run 50) "Check a backup" can put the backup's family wall or timeline into the Writer's Room's atlas editor ("Put in the family wall editor"), as L51 does for manuscripts, so Itu restores an older atlas through the editor's own checks; nothing is saved until he presses Save there. Acceptance: owner-only; read in the browser only; the editor's validation shows; unit tests; QA step.
- [x] QA128 (done run 50) QA pass across both houses after CL93 and L54.

### Proposals, run 61 (25 Dec; each adds something a reader or Itu can use)
- [x] CL94 (done run 51) The desk's Backups line also says whether the room had moved on since the newest backup when it was checked (from CL93's comparison, recorded with the check: "Checked today 14:02: it restores; the room has moved on since, so back up again"). Acceptance: desk-only; the note holds a yes/no and counts only, nothing about readers by name; a newer backup starts unchecked as before; tests.
- [x] L55 (done run 51) "Check a backup" can put a pitch kit from the backup into that work's kit editor ("Put in the kit editor", beside a kit changed since or not in use, from L53), through this tab's session store as L54 does, so Itu restores a kit through the editor's own checks; nothing is saved until he presses Save there. Acceptance: owner-only; read in the browser only; the editor's checks show; unit tests; QA step.
- [x] QA129 (done run 51) QA pass across both houses after CL94 and L55.

### Proposals, run 62 (25 Dec; away from backups; each adds something a reader or Itu can use)
- [x] CL95 (done run 51) Contents on the reading page has "Go to page": a reader types a page number and goes straight there; a page in a chapter they can't open yet says which chapter and why (sign in / with the book); a bad number says the range. Acceptance: every visitor; no new endpoint, the page still goes through the gate; axe clean, no sideways scroll at 375px; tests.
- [x] L56 (done run 51) The pitch kit editor and the family wall & timeline editors say "Unsaved changes" beside Save, and leaving the page with changes not yet saved asks the browser's "Leave site?" first, so Itu doesn't lose an afternoon's edits to a stray tap. Acceptance: owner-only pages; untouched, saved or undone asks nothing; nothing stored; unit tests; QA step.
- [x] QA130 (done run 51) QA pass across both houses after CL95 and L56.

### Proposals, run 63 (25 Dec; each adds something a reader or Itu can use)
- [x] CL96 (done run 52) After a jump on the reading page (Go to page, a chapter or bookmark in Contents, a found page), a one-tap "Back to page 12" under the running head returns the reader to where they were, as a book's "back" finger does; it goes once they turn a page from there by hand. Acceptance: every visitor; kept in the page only (not the server); keyboard reachable; axe clean at 375px; tests.
- [x] L57 (done run 52) The Writer's Room's other editors keep unsaved work as L56 does: the glossary editor (L4) and "Shelve a manuscript" (pasted or picked text not yet saved) say "Unsaved changes" and ask before the page is left. Acceptance: owner-only; untouched, saved or cleared asks nothing; nothing stored; unit tests; QA step.
- [x] QA131 (done run 52) QA pass across both houses after CL96 and L57.

### Proposals, run 64 (26 Dec; each adds something a reader or Itu can use)
- [x] CL97 (done run 52) On a phone or tablet, tapping the right edge of the reading page turns to the next page and the left edge back, as in any e-reader, so a reader holding the phone in one hand needn't reach for the buttons at the foot. Not on a marked word, a link or a button, not while quoting or with text selected, and not with a mouse (the buttons and arrow keys stay). Counts as a turn by hand (lets go of CL96's "Back to page N"). Acceptance: every visitor; nothing stored; the gate unchanged; tests with a touch screen.
- [x] L58 (done run 52) The Library's reading room, in the Paged layout, turns a page when Itu taps the right or left edge of the text on a phone or tablet (not on a highlight, note, link or button, not with text selected, not with a mouse). Acceptance: every reader; nothing stored; unit tests; QA step with a touch screen.
- [x] QA132 (done run 52) QA pass across both houses after CL97 and L58.

### Proposals, run 65 (26 Dec; each adds something a reader or Itu can use)
- [x] CL98 (done run 53) "Keep the screen on" on the reading page: a reader on a phone switches it on and the screen doesn't dim or lock mid-page while the page is open (the browser's Screen Wake Lock), taken again when they come back to the tab; off by default, the choice kept in this browser like the paper colour; where the browser can't, the switch says so and stays off. Acceptance: every visitor; nothing sent to the room; keyboard reachable, axe clean at 375px; tests.
- [x] L59 (done run 53) The Library's reading room gets the same "Keep the screen on" in its settings (kept with the other reader settings in this browser), so a long chapter on a phone doesn't go dark. Acceptance: every reader; nothing stored on the server; unit tests; QA step.
- [x] QA133 (done run 53) QA pass across both houses after CL98 and L59 (the switch checked with axe on paper, day and night in Chainline, and dark, sepia and light in the Library).

### Proposals, run 66 (26 Dec; each adds something a reader or Itu can use)
- [x] CL99 (done run 53) Line spacing on the reading page: three steps (Close, Standard, Open) beside the text size, kept in this browser like the paper colour, so a reader who finds lines crowded (or a dyslexic reader) can open them up; the page count and the gate are unchanged (spacing only changes the look). Acceptance: every visitor; nothing sent to the room; keyboard reachable; axe clean and no sideways scroll at 375px at Open with the largest text; tests.
- [x] L60 (done run 53) The Library's reading room gets the same line spacing in its settings (kept with the other reader settings in this browser; the Paged layout's pages follow it). Acceptance: every reader; nothing stored on the server; unit tests; QA step.
- [x] QA134 (done run 53) QA pass across both houses after CL99 and L60.

### Proposals, run 67 (26 Dec; each adds something a reader or Itu can use)
- [x] CL100 (done run 53; also fixed hidden buttons showing, e.g. Bookmark for visitors) "Full screen" on the reading page: one tap hides the browser's address bar and tabs (the Fullscreen API) so a phone shows only the page; Esc, the browser's own gesture or the same button ("Leave full screen") returns. Not kept between visits (browsers require a tap each time); where the browser can't (iPhone Safari), the button isn't shown. Acceptance: every visitor; nothing sent to the room; keyboard reachable; axe clean, no sideways scroll at 375px; tests.
- [x] L61 (done run 53) The Library's reading room gets the same "Full screen" beside its settings (not kept; hidden where the browser can't); the Paged layout's pages follow the new height. Acceptance: every reader; nothing stored; unit tests; QA step.
- [x] QA135 (done run 53) QA pass across both houses after CL100 and L61.

### Proposals, run 68 (26 Dec; each adds something a reader or Itu can use)
- [x] CL101 (done run 53) A reading ruler on the reading page: switched on beside Lines, a faint band of the book's own colour sits behind the line the reader taps or clicks (and moves with ↑/↓ on a keyboard), so a reader who loses their line (or a dyslexic reader) keeps their place; off by default, the choice kept in this browser. Not on a marked word, a link or a button, and not while quoting. Acceptance: every visitor; nothing sent to the room; the band keeps the text's contrast (AA) on paper, day and night; keyboard reachable; axe clean at 375px; tests.
- [x] L62 (done run 53) The Library's reading room gets the same reading ruler in its settings (kept with the reader settings in this browser; works in Scroll and Paged). Acceptance: every reader; nothing stored on the server; contrast AA on dark, sepia and light; unit tests; QA step.
- [x] QA136 (done run 53) QA pass across both houses after CL101 and L62.

### Proposals, run 69 (26 Dec; each adds something a reader or Itu can use, or fixes a real cost)
- [x] L63 (done run 53; also fixed hover contrast on Bookmark here, Borrow and Read) On a phone, the reading room's settings (page colour, Scroll/Paged, Keep screen on, Full screen, Reading ruler, Lines, text size) fold into one "Reading settings" panel that opens from a single button, so the tools take one row instead of four and the text starts higher; Contents, Bookmark here, Note and Keys stay out. On a wide screen nothing changes. Acceptance: every reader; keyboard reachable, Esc closes and returns focus; axe clean at 375px; unit tests; QA step measuring the header's height.
- [x] CL102 (done run 53) A signed-in reader's reading settings (paper colour, text size, line spacing, ruler) follow them to their other devices: the room keeps them with the reader's place, and a new device starts from them; a visitor's stay in the browser as now. Acceptance: kept only for signed-in readers; in "Download my data"; the privacy page's list names them (flag NEEDS ITU 6 for Itu's read); tests.
- [x] QA137 (done run 53) QA pass across both houses after L63 and CL102.

### Proposals, run 70 (26 Dec; each adds something a reader or Itu can use)
- [x] CL103 (done run 54) Your room shows the reading settings the room keeps for the reader ("Night paper · Larger text · Open lines · Ruler on") with "Reset to the room's defaults", which clears them in the room and this browser, so a reader removes them without asking the author. Acceptance: signed-in only; the reset is logged without values; Download my data then shows none; axe clean at 375px; tests.
- [x] L64 (done run 54) The Library's reading settings panel has "Reset reading settings" (page colour, layout, text size, line spacing, ruler and Keep screen on back to their defaults, one confirm-free tap with an Undo for a few seconds). Acceptance: every reader; nothing on the server; unit tests; QA step.
- [x] QA138 (done run 54) QA pass across both houses after CL103 and L64.

### Proposals, run 71 (26 Dec; each adds something a reader or Itu can use)
- [x] CL104 (done run 54) Page width on the reading page: on a screen wider than the page, "Width: Standard" steps the line length Narrow / Standard / Wide (560 / 640 / 780px), kept in this browser and, for a signed-in reader, with the reading settings the room keeps (shown in Your room, cleared by its reset). Not shown on a phone. Acceptance: keyboard reachable; axe clean; no sideways scroll; tests.
- [x] L65 (done run 54) The Library's reading room gets the same "Width" (Narrow 36rem / Standard 48rem / Wide 64rem) in its reading settings, kept with the reader settings and put back by Reset; hidden on a phone. Acceptance: unit tests; QA step.
- [x] QA139 (done run 54) QA pass across both houses after CL104 and L65.

### Proposals, run 72 (26 Dec; each adds something a reader or Itu can use)
- [x] CL105 (done run 54) Your room's "Your reading settings" can be changed there (paper, text size, lines, width, ruler as plain choices with Save), so a signed-in reader sets up how books open on every device before opening one, e.g. for a new phone or for someone they're helping. Acceptance: signed-in only; values allow-listed as /api/settings; keyboard reachable; axe clean at 375px; Download my data shows the saved values; tests.
- [x] L66 (done run 54; migration 0017 → NEEDS ITU 1) The Library's reading settings follow a signed-in card holder to their other devices (library mode): a `reading_settings` jsonb on `readers` (migration 0017, written and checked on PGlite, applied by Itu → NEEDS ITU 1), read on opening the reading room and kept on change (debounced); preview mode stays in the browser as now; Reset clears them there too. Acceptance: RLS — a reader reads and writes only their own; values validated by `parseSettings` on read; unit tests; security test for 0017; QA step in preview mode unchanged.
- [x] QA140 (done run 54) QA pass across both houses after CL105 and L66.

### Proposals, run 73 (26 Dec; away from reading settings, which runs 53–54 have covered; each adds something a reader or Itu can use)
- [x] CL106 (done run 54) Your room's Finished list says how each book was read: "Read over 9 days · 24 pages · about 2 h" (first and last day the reader read in it, from room.log, and minutes from the words on the pages they read), so a reader sees their own reading of a book at a glance. Acceptance: signed-in only, the reader's own; nothing new kept (computed from the log); in Download my data; axe clean at 375px; tests.
- [x] L67 (dropped run 54: already in the Library) The ledger's Read to the end shelf, Recently returned, the end-of-book card and the work page's "You finished this · … · read over 9 days" have said how long a finished book took since C85/C86, with the hours beside it (readForLine); nothing to build.
- [ ] L68 (replaces L67) The card page in library mode shows the reading settings kept for the reader (L66: "Sepia · 22px · Open lines · Wide · Ruler on") with "Reset reading settings", which sets the kept row to the defaults, so a card holder clears them without opening a book. Acceptance: library mode only (preview says the browser keeps them); the reader's own row (RLS); unit tests for the words; QA step for the preview line.
- [ ] QA141 QA pass across both houses after CL106 and L68.

### Parked (placeholder-only polish; don't start)
- C243, C244.

---


- [x] E1 Reading-time engine + tests
- [x] E2 Checkout engine + tests
- [x] E3 Librarian desk (question parser) + tests
- [x] B1 Next.js (App Router, TS, Tailwind) scaffold; move engine into `lib/`; tests still green
- [x] B2 Supabase schema + RLS: readers, works, chapters, loans, sessions, notes, highlights
- [x] B3 Sign-in as a membership card (invite-only; owner + guest roles)
- [x] B4 Front hall: animated covers (layered CSS/JS scene transitions — Harlem streets into Free State plains)
- [x] B5 Halls & shelves → work detail page (word count, reading time, canon toggle)
- [x] B6 Checkout flow UI: due-date slip, renew, return-to-shelf on expiry
- [x] B7 Reader view: paged/scroll, dark/sepia/light, bookmarks, margin notes, highlights
- [x] B8 Session tracking feeding personal speed
- [x] B9 "Ask the librarian" box on every book
- [x] B10 Reading ledger: history, hours per book, streaks, notes export
- [x] B11 QA pass: accessibility, 375px mobile, performance, RLS security check

## NEXT ITERATION (after backlog)
a. ~~Lineage Explorer~~ (done 2026-11-06) · ~~b. Canon Switcher~~ (done 2026-11-06) · ~~c. Harlem Timeline Map~~ (done 2026-11-06) · ~~d. Writer's Room~~ (done 2026-11-06) · ~~e. Pitch Room~~ (done 2026-11-06)

## FOLLOW-UPS (proposed by the build team, in order — unblocked)
- [x] C1 Catalogue from Supabase: when connected, the front hall, halls, work page, lineage/timeline titles and librarian read `works`/`chapters` (not the static placeholder catalogue), so Writer's Room imports appear on the shelves. Keep the static catalogue for preview mode.
- [x] C2 Pitch kits editable in the Writer's Room (stored in Supabase, owner-only), with `content/pitches.ts` as the preview fallback.
- [x] C3 Lineage and timeline editable in the Writer's Room (same pattern), keeping the file validators.
- [x] C4 Owner preview of the reading room for unshared works without taking out a loan.
- [x] C5 Form-based editor for the family wall and timeline (add/edit one person, place or event at a time), on top of the C3 JSON store.
- [x] QA2 Second QA pass over C1–C5: axe/mobile sweep incl. owner pages, RLS audit of 0008–0010 added to `tests/security.test.ts`, performance check.
- [x] C6 Work descriptions: an owner-only "description" field per work in the Writer's Room (replaces "The author hasn't written a description…"), stored on `works`.
- [x] C7 Hall names editable in the Writer's Room (owner-only `halls` table: id, name, note, order) and a "Hall" choice per work; `lib/catalogue.ts` HALLS stays as the preview fallback.
- [x] C8 Library-mode end-to-end smoke script (Playwright) ready to run against a real Supabase project once NEEDS ITU 1 is done: sign in → redeem → borrow → read → note → ledger export → import → pitch link → proof.
- [x] C9 "Newly shelved" on the front hall: the few works most recently shared or updated, with a stamped date (library mode; preview shows none).
- [x] C10 Archive a work from the Writer's Room (sets `archived_at`; hidden from shelves, never deleted; can be restored).
- [x] C11 Reader card page shows "On loan now" (title, due-date stamp, link to the reading room) so readers can resume from the front desk.
- [x] C12 Reading-room "Contents" drawer: jump to any chapter, with words / minutes per chapter and a mark on the bookmarked one.
- [x] C13 Ledger: per-book "finished" stamp when a reader reaches the end of the last chapter (from sessions), shown in the ledger and on the work page.
- [x] C14 Work page: "You finished this on …" stamp (reuse `finishedAt()`; reader's own sessions for that work only).
- [x] C15 Reader preferences on the card page: display name and a fixed reading pace (`readers.display_name`, `wpm_override` — already writable by the reader under RLS), with "let the library learn my pace" to clear the override.
- [x] C16 Print-friendly pitch sheet: a print stylesheet for `/pitch-room/<slug>` and `/p/<token>` (paper colours, no nav, page breaks), so "Print → Save as PDF" gives a clean one-pager.
- [x] QA3 Full QA pass after C6–C16: axe/mobile sweep (incl. the pitch sheet in print), RLS audit of descriptions/halls/archive/reader privacy, performance, preview e2e.
- [x] C17 Search the shelves: a search box on `/halls` filtering by title, series, hall and description (client-side over what the reader can already see; respects the canon switch; no new data).
- [x] C18 Reading-room keyboard help: "?" (and a toolbar link) opens a small card listing the shortcuts (page turn, contents, bookmark, size), closable with Esc.
- [x] C19 Ledger "Reading by month": minutes read per month for the last 12 months as timber bars (SA time), from the reader's own sessions; preview mode from the cookie summaries.
- [x] C20 Pitch links "last opened": stamp the time a share link was last opened and show it in the Pitch Room list (owner-only; no visitor data beyond the time).
- [x] QA4 QA pass after C17–C20: axe/mobile sweep incl. search results, the keys card open and the monthly chart; preview e2e; performance.
- [x] C21 Re-import preview in the Writer's Room: before saving a manuscript that's already on the shelves, show which chapters are new, changed (word count differs), unchanged, or will be archived — so Itu sees what a re-import will do.
- [x] C22 "The library at a glance" in the Writer's Room: works (shared / only me / set aside), total words, card holders, loans open now — counts only, never who read what.
- [x] C23 Due-soon notice on the front hall: if one of the reader's loans is due within 24 hours, a small slip "Due back soon: <title> · <time>" linking to the card.
- [~] C24 (also 0014 now; blocked → NEEDS ITU 1: the live-database change was refused by this session's safety check as a production change; Itu applies it) Apply `0013_reader_name_length.sql` to the live Supabase project (with the Supabase connector, as earlier runs did) and record it in STATE → NEEDS ITU 1; if the connector asks for approval, leave it listed for Itu.
- [x] C25 Reading room "end of chapter" card: at the foot of each chapter, the next chapter's title and minutes at the reader's pace, with a Continue link (last chapter: "The end of <title>" + link to the ledger). No invented text.
- [x] C26 Card page: "Recently returned" — the reader's last 5 returned loans with stamped dates and a Borrow again link (own loans only).
- [x] QA5 QA pass after C21–C26 (axe/mobile incl. the Writer's Room tiles and re-import preview with a matching title; RLS audit if any migration lands; preview e2e).
- [x] C27 Manuscript backup: "Download Markdown" per work in the Writer's Room (owner-only route `/writers-room/export/<slug>`), in the import's own shape so it re-imports unchanged; set-aside chapters in a separate file; set-aside works included. Read-only.
- [x] C28 Work page chapter list: a small "read" tick on chapters the reader has finished (≥ 90% of its words, from their own sessions — same rule as C13), and "you're here" on the bookmarked one.
- [x] C29 Ledger notes export per book: a "Notes for this book" download on each row of Hours per book (same Markdown as the full export, filtered to one work; own notes only).
- [x] C30 Reading room "Skip to the text" link (first focusable item, visible on focus) and a visible focus ring check on the toolbar buttons in all three themes.
- [x] QA6 QA pass after C27–C30 (axe/mobile incl. the work page with ticks and the Writer's Room backup links; preview e2e; performance; RLS unchanged unless a migration lands).
- [x] C31 Writer's Room "Back up everything": one download with every work (shelved + set-aside, each as its own Markdown file inside a .zip, no new dependency — a stored-only zip writer), plus the family-wall/timeline JSON. Owner-only, read-only.
- [x] C32 Reading room "chapter progress" line under the title: a thin timber rule filling with the reader's progress through the chapter (from the paragraphs read past — same data as the "min left" line), with a spoken label; hidden in the proof copy.
- [x] C33 Halls: sort shelves by "Recently shared" or "Title" (GET param, works without JavaScript; default stays series order).
- [x] QA7 QA pass after C31–C33.
- [x] C34 Front hall "Continue reading": the reader's most recently read open loan (from their own sessions) as a single lamplit card — title, chapter, minutes left in it at their pace, Resume. Nothing open → nothing shown.
- [x] C35 Writer's Room: "Last backed up" line beside the backup button (a per-browser note of the last download time — no new table), with a gentle reminder after 30 days.
- [x] C36 Ledger: "Words read" total tile and per-month words on the month bars' spoken labels (no new data).
- [x] QA8 QA pass after C34–C36.
- [x] C37 Card page: the same "Continue reading" card above "On loan now" (reuse C34; nothing read → nothing shown).
- [x] C38 Halls: a small "on loan to you · due <stamp>" mark on shelf entries the reader has out (own loans only; preview from the cookie desk).
- [x] C39 Writer's Room shelf list: "changed <date>" beside each work (from `updated_at`, SA time; library mode), so Itu can see what moved last.
- [x] QA9 QA pass after C37–C39.
- [x] C40 Reading room end-of-book card: a "Return to shelf" button (same desk action as the work page, with a confirm line "Your bookmark is kept"), so a finished reader can hand the book back without leaving the room. Not in the proof copy.
- [x] C41 Ledger "Finished" list: a short list of books the reader has finished (from the C13 stamps), newest first, each with its date — above Hours per book.
- [x] C42 Front hall "Continue reading": when the loan is due within 24 hours, show the due stamp on the card too (and leave the separate Due-soon slip for the other loans), so one book isn't announced twice.
- [x] QA10 QA pass after C40–C42.
- [x] C43 Work page: "Your notes in this book" count (notes + highlights, own only) with a link to "Notes for this book" (C29), shown only when there are some.
- [x] C44 Reading room: remember the last-used loan period on the work page's borrow form (per browser), so "Borrow again" defaults to what the reader chose last time.
- [x] C45 Writer's Room glance: "Finished by readers" tile — how many loans' readers reached the end of each shared work (counts only, never who), via an owner-only SQL function; needs a migration → if the live database can't take it this run, write it and log it under NEEDS ITU like 0013.
- [x] QA11 QA pass after C43–C45.
- [x] C46 Ledger: "Borrowing history" gets a "Show all / Last 10" toggle (GET param, no JavaScript needed) once it's longer than 10 rows.
- [x] C47 Reading room: the Contents drawer shows the reader's own "✓ read" ticks (C28 data) beside chapters, matching the work page.
- [x] QA12 QA pass after C46–C47.
- [x] C48 Preview cookie compaction: store preview loans/sessions in a shorter shape (short keys, no empty bookmark) so preview keeps ~20 loans again under the 4 KB budget; must still read the current shape.
- [x] C49 Work page: when the reader has the book out, show "Continue at <chapter> · N min left" (the C34 card's logic for this one work) beside the loan desk's Open/Resume.
- [x] QA13 QA pass after C48–C49.
- [x] C50 Card page "On loan now": each loan the reader has read in gets "Continue at <chapter> · N min left" (C49's line, per loan; own sessions only), linking into that chapter.
- [x] C51 Search the shelves also matches chapter titles (titles only — never chapter text), showing "chapter: <title>" under the matching work.
- [x] C52 Reading room Contents drawer: a "Go to your bookmark" link at the top when the reader has one (not in the proof copy).
- [x] QA14 QA pass after C50–C52.
- [x] C53 Front hall: a small "Search the shelves" box (plain GET form to `/halls?q=`, works without JavaScript; keeps the canon choice).
- [x] C54 Work page Contents: when the reader has the book out, each chapter title links straight into the reading room at that chapter (`/read?ch=N`); otherwise plain text as now.
- [x] C55 Halls: under each hall's name, "N works · about H h to read at your pace" (what the reader can see, canon switch respected).
- [x] QA15 QA pass after C53–C55.
- [x] C56 Ledger: a "This week" tile — minutes read in the last 7 SA days and on how many of them (own sessions; no new data).
- [x] C57 Reading room Contents: a line at the top "About N left in this book" at the reader's pace (this chapter's remaining minutes + the chapters after it). Not in the proof copy.
- [x] C58 Family wall: a "Find a person" box filtering the plaques by name (client-side over what's shown; respects the canon switch; no new data).
- [x] QA16 QA pass after C56–C58.
- [x] C59 Harlem timeline: a "Find an event" box filtering the event list (and map markers) by title or place name (client-side over what's shown; respects the canon switch and year range).
- [x] C60 Card page: a one-line "This week: 35 min on 2 days · Your ledger" under the card (reuse C56; nothing read → "Nothing read this week yet").
- [x] C61 Writer's Room: a "Find a work" box over the shelf list, filtering by title (client-side; set-aside list included), for when the shelves grow.
- [x] QA17 QA pass after C59–C61.
- [x] C62 Front hall: one quiet line under the wall — "N works on the shelves · about H to read at your pace" (reuse C55's summary over what the reader can see; canon switch respected).
- [x] C63 Ledger "Hours per book": for a book the reader has out now, add "Continue at <chapter>" (reuse C50's per-loan cards).
- [x] C64 A per-browser "Still covers" switch (front hall footer or card page) that stops the living covers' motion even when the device doesn't ask for reduced motion; remembered in localStorage.
- [x] QA18 QA pass after C62–C64.
- [x] C65 Pitch Room: a "Find a kit" GET search over the kit list by work title (same rule as C61), shown with 2+ works.
- [x] C66 Reading room: the "Keys" card lists the new Contents items (Go to your bookmark, time left) in its help text — no new keys; keep the proof copy's card without bookmark lines.
- [x] C67 Halls: a "Clear search" link inside the "Nothing on the shelves matches" status, and the empty-result message suggests checking the canon switch when drafts are hidden ("Include drafts" link).
- [x] QA19 QA pass after C65–C67.
- [x] C68 Ledger notes export (Markdown): check every note/highlight sits under its chapter's title heading (not just the number) and the file opens with "Notes on the works of Itumeleng Ntseng" + export date; add tests for the per-book file too. Fix if not.
- [x] C69 Work page: "Ask the librarian" gains a suggested question "How long is left in this book?" when the reader has a bookmark (engine already answers remaining time — reuse, no new parser rules unless needed).
- [x] C70 Card page "Recently returned": show "Finished" beside a returned book the reader read to the end (C13 rule, own sessions).
- [x] QA20 QA pass after C68–C70.
- [x] C71 Card page "Recently returned": the Finished mark carries its date ("Finished 5 Nov 2026", SA time) for screen readers and sighted readers alike.
- [x] C72 Halls: a small "Finished" mark on a shelf entry the reader has read to the end (own sessions, C13 rule; reuse `myFinishes`).
- [x] C73 Librarian at the end of a book: time-left questions answer "You're at the end of this book." instead of "About 0 min to finish" (answer text only, no new parser rules); chapter question likewise at the end of a chapter with nothing left.
- [x] QA21 QA pass after C71–C73.
- [x] C74 Card page "On loan now": each loan shows "About N min left in this book" from the reader's bookmark at their pace (reuse the librarian facts; "At the end" when nothing's left).
- [x] C75 Reading room end-of-book card: when the reader has read this book to the end, it carries the "Finished <date>" stamp (reuse `myFinish`; not in the proof copy).
- [x] C76 Use one date helper for every Finished stamp (`finishedStamp()` in FinishedShelf, the ledger table and the work page) so they can never drift apart; tests pin the format.
- [x] QA22 QA pass after C74–C76.
- [x] C77 Ledger "Hours per book": a book out on loan also shows "About N min left in this book" beside its Continue at line (reuse `bookLeftLine`; own loan only).
- [x] C78 Work page loan desk: "About N min left in this book" under "Resume at your bookmark" (reuse `bookLeftLine`).
- [x] C79 Halls: a book on loan's spine screen-reader text adds the time left in the book ("…due Fri 6 Nov, 14:00; about 25 min left in this book").
- [x] QA23 QA pass after C77–C79.
- [x] C80 Front hall "Due back soon" slip: add the time left in the book ("Due back soon: <title> · <time> · about 25 min left in this book"), reusing `myBookLeft`.
- [x] C81 Notes export file names carry the export date in SA time ("sojourner-notes-2026-11-07.md", "sojourner-notes-<slug>-2026-11-07.md") so repeat downloads don't overwrite each other; library route and preview button alike.
- [x] C82 Work page: the "You finished this · …" stamp links to the ledger's "Read to the end" section (`/ledger#finished`).
- [x] QA24 QA pass after C80–C82.
- [x] C83 QA script: put a loan due within the day that is NOT the Continue reading book on the front hall, so the sweep sees the "Due back soon" slip (and its C80 time-left line) instead of skipping it.
- [x] C84 Card page: "Recently returned" rows for finished books link "Notes for this book" (own notes only; reuse the C29 per-book export — library route or preview button).
- [x] C85 Ledger "Read to the end": each finished book shows how long it took from first to last session ("over 9 days"), from the reader's own sessions (C13 rule for the end).
- [x] QA25 QA pass after C83–C85.
- [x] C86 Work page: the "You finished this · …" stamp adds how long it took ("· read over 9 days"), reusing `finishSpan()` (own sessions; keeps linking to `/ledger#finished`).
- [x] C87 Reading room end-of-book card: under the Finished stamp, "Read over 9 days" (reuse `finishSpan()`; not in the proof copy).
- [x] C88 Card page: under the week line, "N books read to the end · Read to the end" linking to `/ledger#finished` (own sessions; nothing finished → nothing shown).
- [x] QA26 QA pass after C86–C88.
- [x] C89 Ledger "Read to the end": each finished book offers "Notes for this book" (reuse the C29 per-book export — library route or preview button; own notes only), like the card's C84.
- [x] C90 Halls: the legend line "read marks the books you have read to the end." links "read to the end" to `/ledger#finished`.
- [x] C91 Ledger top tiles: a "Read to the end" tile (count from `finishedBooks()`, linking to `#finished`), shown once a book is finished.
- [x] QA27 QA pass after C89–C91.
- [x] C92 Ledger "Read to the end": a "Borrow again" link (to the work page) beside each finished book that isn't on loan to the reader now and is still on the shelves.
- [x] C93 Card page "Recently returned": the Finished mark adds how long it took ("· read over 9 days"), reusing `finishSpan()` with the reader's first session per book (own sessions; one pass for all rows).
- [x] C94 Notes export (Markdown): under a finished book's heading, one line "Finished 5 Nov 2026 · read over 9 days" (own sessions; full and per-book file alike; nothing for unfinished books).
- [x] QA28 QA pass after C92–C94.
- [x] C95 Front hall "Continue reading" card: add "· about N min left in this book" after the chapter's time left (reuse `myBookLeft` / `inline()`; own loan only).
- [x] C96 Card page "On loan now": a loan due within 24 hours carries a small "Due soon" mark (same rule as the front hall slip, `dueBackSoon()`), with the due time in its spoken label.
- [x] C97 Ledger "Borrowing history": a row whose book the reader has read to the end carries the small Finished stamp (reuse `finishedStamp()`; own sessions).
- [x] QA29 QA pass after C95–C97.
- [x] C98 Ledger "Borrowing history": each title links to its work page when the work is still on the shelves (plain text otherwise, as now).
- [x] C99 Halls: a spine on loan due back within the day (same rule as the front hall slip) shows a small "due soon" band, and its spoken text says "due back within the day".
- [x] C100 Card page "On loan now": a Due soon loan offers "Renew" linking to its work page's loan desk (`/works/<slug>#loan-desk`; add that anchor to the desk).
- [x] QA30 QA pass after C98–C100.
- [x] C101 Front hall "Due back soon" slip: each line offers "Renew" linking to the work's loan desk (`/works/<slug>#desk`, as C100), with the title in its spoken label.
- [x] C102 Reading room: when the open loan is due back within the hour, one quiet line under the toolbar — "Due back at 14:00 · renew at the desk" (link to `/works/<slug>#desk`). Not in the proof copy.
- [x] C103 Halls: a legend line for the "due soon" band ("due soon marks books due back within the day — renew at the front desk") shown only when a band shows.
- [x] QA31 QA pass after C101–C103.
- [x] C104 Card page "On loan now": a loan with no renewals left (3 used) says "No renewals left — return by <due>" instead of offering Renew on a Due soon loan (needs `renewalsLeft` on `OnLoan`).
- [x] C105 Front hall "Due back soon" slip: same rule — a loan with no renewals left says "no renewals left" instead of Renew.
- [x] C106 Reading room due line (C102): with no renewals left it reads "Due back at 14:00 · no renewals left — return at the desk".
- [x] QA32 QA pass after C104–C106.
- [x] C107 Work page loan desk: when the open loan is due back within the hour, the slip carries one ember line "Due back within the hour" (C102's rule, worked out in the browser; not in the proof copy).
- [x] C108 Halls: a spine on loan with no renewals left adds "no renewals left" to its spoken text (C104's rule).
- [x] C109 Ledger Borrowing history: an open loan's row shows "N renewals left" / "No renewals left" beside its renewals count (own loans).
- [x] QA33 QA pass after C107–C109.
- [x] C110 Work page loan desk: with no renewals left, a line under the (disabled) Renew button — "No renewals left — return it by <due> and borrow it again; your bookmark is kept."
- [x] C111 Card page "On loan now": a loan that isn't due soon but has no renewals left gets a quiet "· no renewals left" in its due line (C104's rule).
- [x] C112 Reading room Contents drawer: a line "Due back <stamp>" under the time left in the book (open loan only; not in the proof copy).
- [x] QA34 QA pass after C110–C112.
- [x] C113 Ledger top tiles: an "On loan" tile — how many books the reader has out now and the soonest due stamp, linking to the front desk (`/card`); shown only when something is out (own loans).
- [x] C114 Front hall Continue reading card: when its due stamp shows (C42) and the loan has no renewals left, the stamp reads "… · no renewals left · return" instead of "renew or return".
- [x] C115 Reading room end-of-book card: when the loan has no renewals left, the Return to shelf note adds "No renewals left on this loan." (not in the proof copy).
- [x] QA35 QA pass after C113–C115.
- [x] C116 Card page "On loan now": the heading carries the count ("On loan now · 2"), and with two or more due within the day a line under it, "2 due back within the day".
- [x] C117 Ledger "On loan" tile: when the soonest loan is due within the day (`dueBackSoon()`), its note turns ember and reads "due back within the day · <stamp>".
- [x] C118 Halls: the "out" legend line says how many ("2 books out to you — renew or return them at the front desk").
- [x] QA36 QA pass after C116–C118.
- [x] C119 Front hall "Due back soon" slip: with two or more lines, the heading carries the count ("Due back soon · 2").
- [x] C120 Ledger "Hours per book": a book on loan due back within the day carries a small "Due soon" mark (same look and spoken label as the card's C96).
- [x] C121 Work page: when the reader has the book out, a quiet line under the title — "On loan to you · due <stamp>" — linking to the loan desk (`#desk`).
- [x] QA37 QA pass after C119–C121.
- [x] C122 Writer's Room glance: the "Loans out now" tile adds "· N due back within the day" (counts only, never who; library mode from the same count query family, preview from the cookie desk).
- [x] C123 Pitch Room: each open share link says how long it has left ("open until 21 Nov · 14 days left"), SA time; "last day" on its final day.
- [x] C124 Card page "Recently returned": a book returned within the last hour shows "Just returned" instead of the stamp, with the stamp kept in its spoken label.
- [x] QA38 QA pass after C122–C124.
- [x] C125 Pitch Room: a share link on its last day carries a small ember "Last day" mark (same look as the card's "Due soon"), spoken "Last day: closes <time>".
- [x] C126 Card page "Recently returned": with two or more lines, the heading carries the count ("Recently returned · 3"), like C116/C119.
- [x] C127 Ledger Borrowing history: a loan the reader returned within the last hour reads "Just returned" (reuse `justReturned()`), stamp kept in its spoken label.
- [x] QA39 QA pass after C125–C127.
- [x] C128 Writer's Room glance: when some loans are due back within the day, that part of the "Out on loan now" note turns ember (the ledger tile's urgent look), counts only.
- [x] C129 Work page: a book the reader handed back within the hour shows "Just returned · borrow it again below" under the title (reuse `justReturned()`), linking to the desk.
- [x] C130 Pitch Room: each kit's share links list open links first (soonest closing first), then closed/expired, with "N open" before the list.
- [x] QA40 QA pass after C128–C130.
- [x] C131 Front hall: with no Continue reading card, the book the reader handed back within the hour shows as one quiet line — "Just returned · <title> · borrow it again" (re-scoped: the Continue card only ever shows open loans, so it never sees a returned book).
- [x] C132 Halls: a spine for a book the reader handed back within the hour carries a quiet "just returned" in its spoken label and a lamplight tick (no new data).
- [x] C133 Pitch Room: the "N open · M shared in all" line also says "1 closes today" when any open link is on its last day (reuse `lastDayLabel()`).
- [x] QA41 QA pass after C131–C133.
- [x] C134 Ledger "On loan" tile: with nothing out but a book handed back within the hour, the tile reads "Nothing out" with the note "just returned · <title>" linking to its work page.
- [x] C135 Reading room gate (no open loan): if the reader handed this book back within the hour, the gate says "You returned this just now — borrow it again to pick up at your bookmark."
- [x] C136 Writer's Room glance: "Out on loan now" note adds "· N returned in the last hour" (counts only, never who; library mode a head count, preview the cookie desk).
- [x] QA42 QA pass after C134–C136.
- [x] C137 Card page "On loan now": a loan borrowed within the last hour carries a quiet lamplight "Just borrowed" beside its title (spoken with the borrow stamp).
- [x] C138 Pitch Room: a share link opened within the last hour reads "opened just now" instead of the "last opened" stamp (stamp kept in its spoken label).
- [x] C139 Writer's Room glance: "Out on loan now" note adds "· N borrowed in the last hour" (counts only; library mode reads borrow times only, preview the cookie desk).
- [x] QA43 QA pass after C137–C139.
- [x] C140 Work page: the "On loan to you · due …" line starts "Just borrowed ·" for a loan taken out within the hour (reuse `justBorrowed()`).
- [x] C141 Ledger Borrowing history: an open loan taken out within the hour reads "just borrowed" in place of its borrow stamp (stamp kept in its spoken label).
- [x] C142 Halls legend: when a book was borrowed or returned within the hour, a one-line key for the lamplight ✓ ("✓ marks a book you returned in the last hour").
- [x] QA44 QA pass after C140–C142.
- [x] C143 Front hall: with no Continue reading card and nothing just returned, a loan taken out within the hour that the reader hasn't opened yet shows one quiet line — "Just borrowed · <title> · open it in the reading room" (spoken with the borrow stamp).
- [x] C144 Halls: a spine on loan taken out within the hour adds "just borrowed" to its spoken label (`justBorrowed()`; no new visual mark).
- [x] C145 Pitch Room: the "N open · M shared in all" line adds "· N opened in the last hour" when any open link was opened within the hour (reuse `openedJustNow()`).
- [x] QA45 QA pass after C143–C145.
- [x] C146 Ledger "On loan" tile: when any book out was taken out within the hour, the note adds "· N just borrowed" (own loans; `justBorrowed()`), after the due part.
- [x] C147 Reading room: on a loan taken out within the hour with no bookmark yet, one quiet line under the toolbar — "Just borrowed · due back <stamp>" (not in the proof copy; gives way to the C102 due-within-the-hour line).
- [x] C148 Card page "On loan now": with two or more loans taken out within the hour, a line under the heading — "2 borrowed in the last hour" (like C116's due line).
- [x] QA46 QA pass after C146–C148.
- [x] C149 Work page loan desk: on an open loan with no bookmark yet, the "Open the reading room" link reads "Start reading" (spoken with the title); "Resume at your bookmark" unchanged.
- [x] C150 Halls: the "out" legend notes fresh loans — "… 2 books out to you (1 just borrowed) — renew or return them at the front desk" (own loans; `justBorrowed()`).
- [x] C151 Writer's Room glance: the "Out on loan now" tile's spoken label reads the whole note as one sentence (check the ember due part and the borrowed/returned counts are announced in order; add an sr-only summary if not).
- [x] QA47 QA pass after C149–C151.
- [x] C152 Ledger Borrowing history: one line above the list — "N loans in the last 30 days · M handed back before they were due" (own loans; SA time; nothing when no loans in 30 days).
- [x] C153 Work page: under the loan desk, "You've borrowed this N times" when the reader has borrowed this work more than once (own loans only; first loan → nothing).
- [x] C154 (already covered — the card has shown "Issued <date>" from `readers.created_at` since B3; preview has no card, so nothing to add) Card page: "Member since <month year>" on the membership card (library: `readers.created_at`; preview: the earliest cookie loan, or nothing).
- [x] QA48 QA pass after C152–C154.
- [x] C155 Work page: the "You've borrowed this N times" line adds "· first on <date>" (the reader's earliest own loan of this work, SA date).
- [x] C156 Card page "Recently returned": a book the reader has borrowed more than once adds "· borrowed N times" to its line (own loans; preview from the cookie desk).
- [x] C157 Ledger "Hours per book": an "Order: Most hours / Recently read" GET toggle (works without JavaScript; default stays as now).
- [x] QA49 QA pass after C155–C157.
- [x] C158 Ledger Borrowing history: the "Show all" / "Show the last 10" links keep the Hours per book order (`hours=most`) so switching one doesn't reset the other.
- [x] C159 Work page: the "You've borrowed this N times" line links to the ledger's Borrowing history (`/ledger#history`).
- [x] C160 Ledger Hours per book, "Most hours" order: a thin timber bar under each row's time, scaled to the top book (aria-hidden; the time stays in text).
- [x] QA50 QA pass after C158–C160.
- [x] C161 Card page "Recently returned": the "· borrowed N times" part links to the ledger's Borrowing history (`/ledger#history`), like C159.
- [x] C162 Halls: an "Order: Most read by you" option (`?sort=read`) — the reader's own hours per work, most first, then series order (preview from the cookie summaries; unread works keep series order after them).
- [x] C163 Writer's Room glance: a "Loans this month" tile — how many loans were taken out in the last 30 days (a head count only, never who or what; preview from the cookie desk).
- [x] QA51 QA pass after C161–C163.
- [x] C164 Halls, "Most read by you" order: one quiet line under the Order links — "Ordered by your own reading time; books you haven't read in keep shelf order." (or "You haven't read in any book yet — shelf order kept." with no reading).
- [x] C165 Writer's Room "Loans this month" tile: the note adds "· N handed back before they were due" (counts only; same rule as C152).
- [x] C166 Ledger Hours per book, "Most hours" order: a quiet link "Order the halls the same way" → `/halls?sort=read`.
- [x] QA52 QA pass after C164–C166.
- [x] C167 Halls, "Most read by you" order: a read spine's spoken label adds "You've read for <time>." (own reading; sr-only, only under this order; no new visual mark).
- [x] C168 Halls, "Most read by you" order: each hall's summary line adds "· you've read in N of M here" (own reading only; nothing when none).
- [x] C169 Ledger Hours per book, "Most hours" order: the top row wears a small lamplight "most read" mark (spoken "your most-read book"; only with two or more books).
- [x] QA53 QA pass after C167–C169.
- [x] C170 Work page: under the loan desk, "You've read for <time> in this book" (own reading, the ledger's Time; links to `/ledger#hours`; nothing when none).
- [x] C171 Card page "On loan now": a loan the reader has read in adds "· read for <time>" to its line (own reading; nothing when none).
- [x] C172 Front hall: when the reader has read in two or more books, the library summary line adds "· most read: <title>" linking to the work (own reading).
- [x] QA54 QA pass after C170–C172.
- [x] C173 Card page "Recently returned": a book the reader has read in adds "· read for <time>" to its line (own reading; like C171).
- [x] C174 Reading room end card: "You've spent <time> reading this book" (own reading, the ledger's Time; not in the Keeper's proof copy).
- [x] C175 Writer's Room glance: check how the "Loans this month" tile reads aloud (label, count, note in order, as C151) and pin it with a test.
- [x] QA55 QA pass after C173–C175.
- [x] C176 Ledger Borrowing history: a row for a book the reader has read in adds "· read for <time>" (own reading, the Hours per book total; nothing when none).
- [x] C177 Ask the librarian: understands "How long have I read this book?" (and close phrasings) and answers from the reader's own reading time ("You've read for 45 min in this book so far." / "You haven't read in this book yet."); add it as a suggested chip once there is time to report.
- [x] C178 Consistency test: the card's "read for", the work page's "You've read for", the end card's "You've spent" and the ledger's Hours per book all show the same figure for one book (one source, pinned).
- [x] QA56 QA pass after C176–C178.
- [x] C179 Ledger "Your notes": above the export, a count line "N margin notes · M highlights across K books" (own annotations; nothing when none; preview mode counts this browser's).
- [x] C180 Ask the librarian: an unrecognised question's reply lists the read-so-far question too once there is time to report (keep the suggestion list and the fallback text in step).
- [x] C181 Writer's Room: the glance footnote "Counts only…" — check it's announced with the tiles (inside the section, after the list) and pin it with a test.
- [x] QA57 QA pass after C179–C181.
- [x] C182 Work page "Your notes in this book" line: once the reader has notes in two or more books, add a quiet link "· all your notes" to `/ledger#export` (own only).
- [x] C183 Ask the librarian: "How many notes have I made?" (and close phrasings) answered from the reader's own counts for this book ("You have 2 margin notes and 1 highlight in this book."); not in the Keeper's proof copy.
- [x] C184 QA sweep hardening: wait for every client-counted line (preview notes, the Notes tally, "most read") instead of reading it once, so slow hydration can't fail a run (QA57 saw one such flake).
- [x] QA58 QA pass after C182–C184.
- [x] C185 Ask the librarian: add "How many notes have I made?" as a chip once the book has a note or highlight (and to the fallback reply, keeping C180's rule that the reply suggests exactly the chips).
- [x] C186 Ledger Hours per book: a book with notes adds a quiet "· N notes" after its time (own only; library counts per work, preview counted in the browser).
- [x] C187 Reading room: after adding a margin note, the status line says "Note saved · N in this book" (own count, live; not in the proof copy, which can't add notes).
- [x] QA59 QA pass after C185–C187.
- [x] C188 Reading room: after adding a highlight, the status says "Highlight saved · N in this book" (own count, live; as C187).
- [x] C189 Card page "On loan now": a loan with the reader's notes adds "· N notes" to its line (own only; library counts per work, preview counted in the browser — reuse `BookNotesCount`).
- [x] C190 Librarian: "How many notes have I made?" in the reading room — check the answer counts a note removed a moment ago (live getter) and pin it with a test.
- [x] QA60 QA pass after C188–C190.
- [x] C191 Reading room: removing a note or highlight sets the status to "Note removed · N left in this book" / "Highlight removed · N left in this book" (own count, live — `liveBookCount()`; "… · none left in this book" at zero).
- [x] C192 Card page "Recently returned": a book with the reader's notes adds "· N notes · M highlights" to its stamp line (reuse `BookNotesCount`; own only).
- [x] C193 Front hall "Continue reading" card: adds "· N notes" for the book when the reader has any (own only; reuse `BookNotesCount`).
- [x] QA61 QA pass after C191–C193.
- [x] C194 Ledger Borrowing history: a row whose book holds the reader's notes adds "· N notes · M highlights" (own only; reuse `BookNotesCount`, as C186).
- [x] C195 Work page "You have … in this book" line: check it agrees with the ledger's Hours per book count and the card's counts for the same book (one consistency test, like C178).
- [x] C196 QA sweep: the Continue reading notes check (QA61) only runs when the card names Placeholder Work One — seed a note in whichever book the card names so it always runs.
- [x] QA62 QA pass after C194–C196.
- [x] C197 Reading room Contents drawer: a chapter holding the reader's notes or highlights adds "· 2 notes" to its line (own only; this browser in preview, the reading data's own rows in library mode; this chapter live).
- [x] C198 Work page chapter list: a chapter holding the reader's notes shows a quiet "noted" mark beside "read"/"you're here" (own only; spoken "you have notes here").
- [x] C199 Ask the librarian: "Where are my notes?" → "Your notes are in Placeholder chapter 1 and Placeholder chapter 3." (chapter titles only, own notes; none → the C183 'none yet' reply; not in the proof copy).
- [x] QA63 QA pass after C197–C199.
- [x] C200 Ask the librarian: offer "Where are my notes?" as a chip once the book holds notes in two or more chapters (and in the fallback reply, keeping C180's rule).
- [x] C201 Work page "noted" mark: link it to the reading room at that chapter while the book is on loan (spoken "open your notes in <chapter>"); plain mark otherwise.
- [x] C202 Reading room Contents: the drawer's heading line adds "· notes in 2 chapters" when the reader has notes in more than one chapter (own only; live).
- [x] QA64 QA pass after C200–C202.
- [x] C203 Card page: under the membership card, "Your notes: 3 margin notes · 1 highlight across 2 books" linking to `/ledger#export` (own only; reuse `notesAcrossLine`; nothing when none).
- [x] C204 Reading room end card: on the last page, "You made 3 notes and 1 highlight in this book" under "You've spent …" (own, live; never in the proof copy).
- [x] C205 `tests/chapterNotesConsistency.test.ts`: from one store, the Contents drawer counts, the work page's noted marks, "notes in N chapters" and the librarian's "Where are my notes?" name the same chapters.
- [x] QA65 QA pass after C203–C205.
- [x] C206 Ledger "Your notes": each book in the notes count line is named once notes sit in two or three books ("across Placeholder Work One and Placeholder Work Two"; titles only, own; more than three keeps the number).
- [x] C207 Reading room: the margin-note drawer's empty state ("No notes in this chapter yet") adds "· 2 elsewhere in this book" when other chapters hold own notes (live, from the Contents counts).
- [x] C208 Halls spines: a book holding the reader's notes adds "You have notes in it." to its spoken label (own only; nothing visible — keeps the shelf calm).
- [x] QA66 QA pass after C206–C208.
- [x] C209 `tests/notesNamesConsistency.test.ts`: from one browser store, the ledger's named books, the halls spines that say "You have notes in it.", and the card's "across N books" agree on which books hold notes (preview and library rules).
- [x] C210 Reading room: the C207 "elsewhere" line ends with a quiet "· see Contents" button that opens the Contents drawer (spoken "open Contents to find your notes"; not in the proof copy).
- [x] C211 Preview e2e script (`scripts/e2e.mjs`): after the note step, open chapter 2 and check the C207 line ("No notes in this chapter yet · 1 elsewhere in this book"); keep `tests/e2eScript.test.ts` in step.
- [x] QA67 QA pass after C209–C211.
- [x] C212 Ledger "Your notes": when two or three books are named (C206), each title links to its work page (own only; the count form stays plain).
- [x] C213 Halls legend: when any spine on the page holds the reader's notes, the legend adds a quiet spoken-only line "Books holding your notes say so when read aloud." (own only; nothing visible).
- [x] C214 Reading room: Escape closes the Contents drawer opened by "see Contents" and returns focus to the button that opened it (keyboard check, pinned with a test).
- [x] QA68 QA pass after C212–C214.
- [x] C215 Writer's Room glance: a tile "N works still marked Placeholder" (owner only; counts `is_placeholder` works, preview counts the static catalogue) linking to the shelf list, so Itu sees at a glance what's waiting for his manuscripts.
- [x] C216 Writer's Room import: after a successful import, the status line names the work and says it's Draft · Only me (C-rule: imports default to Draft + Only me) with a link to its proof copy.
- [x] C217 `tests/placeholderMarking.test.ts`: every placeholder work's page, spine and pitch sheet still shows "Itumeleng Ntseng" and a Placeholder mark (authorship + placeholder rules pinned in one place).
- [x] QA69 QA pass after C215–C217.
- [x] C218 Writer's Room shelf list: a work still marked Placeholder shows a quiet "replace with your manuscript" link that scrolls to Shelve a manuscript with its title filled in (owner only; the import plan then shows what changes — nothing is replaced until Save).
- [x] C219 Writer's Room glance: the Still placeholder tile names the works when there are one to three ("Placeholder Work One, Two and Three wait for your manuscripts"), as C206 does for notes.
- [x] C220 Every page's footer carries "© Itumeleng Ntseng" (authorship visible across the library, not only on works) — pinned with a test and swept.
- [x] QA70 QA pass after C218–C220.
- [x] C221 Writer's Room import preview: when the title matches a shelved work still marked Placeholder, add "Saving marks it as your own words — it stops being a placeholder." (the import RPC already sets `is_placeholder = false`), so Itu knows what Save does.
- [x] C222 Family wall & timeline editor: one line at the top "N of M people and K of L events are still placeholders" (counts `isPlaceholder` entries in the current copy, live as he edits; "everyone and everything is in your own words" at zero).
- [x] C223 Pitch Room: a line above the kit list "N of M kits still placeholder" (stored kit → file kit rule as shown), linking each placeholder kit's "Edit the kit"; zero → "every kit is in your own words".
- [x] QA71 QA pass after C221–C223.
- [x] C224 Writer's Room: a short "What still waits for your words" panel under the glance — works (C215), pitch kits (C223), family-wall people and timeline events (C222 counts over the copy in use), and hall names (placeholder until named) — each a count with a link to where it's done; "Everything is in your own words" when all are zero. Counts only; nothing invented.
- [x] C225 Pitch Room kit card: the "Placeholder — awaiting the author's words" status links to that kit's editor (spoken "edit the kit for <title>").
- [x] C226 Family wall & timeline editor: a "Placeholders only" toggle on the person / event pickers, so Itu can step through what's left to replace (client-side; no data change).
- [x] QA72 QA pass after C224–C226.
- [x] C227 Writer's Room "What still waits": with one to three placeholder works, the works row names each with its own "replace" link (reuse `replaceHref()`), instead of the single #shelves link.
- [x] C228 Pitch kit editor: while the kit is still marked Placeholder, one line at the top — "This kit is still a placeholder — tick “in my own words” when it is." (check the editor first; add only if it doesn't already say so).
- [x] C229 Back up everything (.zip): README.txt gains a "Still waiting for your words" section with the same counts as the C224 panel (counts only), so an offline copy says what is placeholder.
- [x] QA73 QA pass after C227–C229.
- [x] C230 Writer's Room import: when the save replaced a work that was still marked Placeholder, the status adds "· no longer a placeholder" (the action reads `is_placeholder` before saving; nothing else changes).
- [x] C231 Family wall & timeline (reader pages): check each placeholder plaque / event carries a visible "placeholder" mark and a spoken one; add whichever is missing (no new data).
- [x] C232 Front hall, for the Keeper only (owner in library mode; preview too): one quiet line "N things still wait for your words · Writer's Room" from the C224 counts; nothing for guests; nothing when all are done.
- [x] QA74 QA pass after C230–C232.
- [x] C233 Reading room (and the Keeper's proof copy): check a placeholder work says "Placeholder text — the manuscript has not arrived yet." near the top of each chapter, with "by Itumeleng Ntseng"; add whichever is missing.
- [x] C234 `tests/placeholderMarking.test.tsx`: extend to the reading room (C233) and the family wall / timeline marks (C231), so every reader-facing placeholder rule is pinned in one file.
- [x] C235 Writer's Room waiting panel: the family-wall and timeline rows link into the editor with "Placeholders only" already on (`/writers-room/atlas?only=1#…`; the toggle reads the param once).
- [x] QA75 QA pass after C233–C235.
- [x] C236 Ledger notes export (Markdown): under a placeholder book's heading, one line "Placeholder text — the manuscript has not arrived yet." so exported notes are never mistaken for notes on the real book (full and per-book file; preview and library).
- [x] C237 Halls spines: check a placeholder work's spoken label says "Placeholder." (after "by Itumeleng Ntseng"); add it if missing, keep it silent for works in Itu's own words.
- [x] C238 Pitch share page `/p/<token>` and the Keeper's sheet: the browser tab title adds "(placeholder)" while the kit is still a placeholder.
- [x] QA76 QA pass after C236–C238.
- [x] C239 Library e2e (`scripts/e2e.mjs`): after opening the pitch link once in the card-less browser, check the Pitch Room shows "1 view" for it (pins C238's one-open-per-request); keep `tests/e2eScript.test.ts` in step.
- [x] C240 Ledger "Hours per book": a placeholder book carries a quiet "· placeholder" after its title (own rows; same mark as the notes export, C236).
- [x] C241 Privacy pin: a test that the front hall's `keeperWaiting()` returns null for guests and signed-out visitors without reading the atlas, pitch kits or halls (mocked `ownerClient`).
- [x] QA77 QA pass after C239–C241.
- [x] C242 (done as L2, 22 Dec: also keeps the mark on save, no RPC change) Writer's Room import preview: a re-imported backup of placeholder text would be marked as Itu's own words (`import_manuscript()` always clears `is_placeholder`). Mark placeholder backups (C27/C31 front matter `placeholder: true`) and have the import preview warn "This file says it is placeholder text — saving marks it as your own words." No RPC change (a migration to respect the flag would go under NEEDS ITU).
- [ ] C243 Card page "On loan now" and "Recently returned": a placeholder book's line carries "· placeholder" (C240's mark).
- [ ] C244 Pitch Room one-pager download: the file name ends "-placeholder.md" while the kit is still a placeholder.
- [ ] QA78 QA pass after C242–C244.
