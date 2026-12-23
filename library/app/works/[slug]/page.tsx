import { borrowedTimesLine, justBorrowed, justReturnedLoan, openLoan, stampDate } from "@/lib/loanDesk";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AskLibrarian } from "@/components/AskLibrarian";
import { LoanDesk } from "@/components/LoanDesk";
import { SceneCover } from "@/components/SceneCover";
import { findWork, loadCatalogue } from "@/lib/catalogueServer";
import { seriesNeighbours } from "@/lib/seriesNeighbours";
import { formatDuration } from "@/lib/engine/readingTime";
import { librarianFacts, seriesFacts } from "@/lib/librarian";
import { seriesRun } from "@/lib/seriesNeighbours";
import { nextInSeries, seriesProgressLine, yourSeries } from "@/lib/yourSeries";
import { latestLoan } from "@/lib/loanDesk";
import { loadDesk } from "@/lib/loanStore";
import { outsideCanonNote } from "@/lib/canon";
import { myPace } from "@/lib/sessionStore";
import { myAnnotationTotals, myAnnotationCount, myAnnotationsByChapter, myChaptersRead, myFinish, myFirstRead, myHoursBySlug } from "@/lib/ledgerStore";
import { YourNotes } from "@/components/YourNotes";
import { NotedMark } from "@/components/NotedMark";
import { myContinueReading } from "@/lib/continueStore";
import { ChapterMarks } from "@/components/ChapterMarks";
import { locateBookmark } from "@/lib/reader";
import { paceNote } from "@/lib/sessions";
import { CANON_LABEL, formatWords, workStats } from "@/lib/workStats";
import { FINISHED_SHELF, finishedStampLine, readForLine } from "@/lib/ledger";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const work = await findWork((await params).slug);
  return { title: work ? `${work.title} — ${work.author}` : "Not on the shelves" };
}

export default async function WorkPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const work = await findWork((await params).slug);
  if (!work) notFound();
  const [desk, pace, finished, readPositions, annotations, continueAt, firstRead, myHours, noteTotals, byChapter] = await Promise.all([loadDesk(work.slug), myPace(), myFinish(work.slug), myChaptersRead(work.slug), myAnnotationCount(work.slug), myContinueReading(work.slug), myFirstRead(work.slug), myHoursBySlug(), myAnnotationTotals(), myAnnotationsByChapter(work.slug)]);
  const readFor = readForLine(myHours[work.slug]); // C170
  const shelfWorks = (await loadCatalogue()).works;
  const near = seriesNeighbours(shelfWorks, work.slug); // L12
  // L13: the whole series for the reading-time box — finished works whole, others to their latest bookmark.
  const run = near ? seriesRun(shelfWorks, work.slug) : [];
  const runProgress = near ? await Promise.all(run.map(async (w) => {
    const [d, fin] = w.slug === work.slug ? [desk, finished] : await Promise.all([loadDesk(w.slug), myFinish(w.slug)]);
    return { slug: w.slug, title: w.title, series: w.series, words: workStats(w, pace.wpm).words, bookmarkOffset: latestLoan(d.loans, d.workId, d.readerId)?.bookmark.wordOffset ?? 0, finished: fin !== undefined };
  })) : [];
  // L15: the first work in series order the reader hasn't finished, for "what should I read next in the series?".
  const nextUp = near ? nextInSeries(runProgress, pace.wpm) : null;
  const mySeries = near ? yourSeries(runProgress, pace.wpm)[0] ?? null : null; // L18: null until the series is begun
  const series = near ? { ...seriesFacts(near.series, runProgress),
    next: nextUp ? { title: nextUp.title, minutes: nextUp.minutesLeft, started: nextUp.started, current: nextUp.slug === work.slug } : null } : undefined;
  const stats = workStats(work, pace.wpm);
  const now = Date.now();
  // C54: with the book out, each chapter in Contents opens the reading room at that chapter.
  const openNow = desk.mode !== "signed-out" && desk.mode !== "not-shelved" ? openLoan(desk.loans, desk.workId, desk.readerId, now) : undefined;
  const facts = librarianFacts({
    chapters: stats.chapters,
    bookmarkOffset: latestLoan(desk.loans, desk.workId, desk.readerId)?.bookmark.wordOffset ?? 0,
    wpm: pace.wpm,
    usualMinutesPerDay: pace.minutesPerDay,
    readMs: myHours[work.slug] ?? 0, // C177
    series,
    loan: openNow ?? null, // L25
  });
  const bookmarkWords = latestLoan(desk.loans, desk.workId, desk.readerId)?.bookmark.wordOffset ?? 0;
  const here = bookmarkWords > 0 ? locateBookmark(stats.chapters, bookmarkWords).position : null;
  const read = new Set(readPositions);
  const out = !!openNow;
  // C129: handed back within the hour — a quiet line pointing back to the desk.
  const backNow = !openNow && desk.mode !== "signed-out" && desk.mode !== "not-shelved" ? justReturnedLoan(desk.loans, desk.workId, desk.readerId, now) : undefined;

  return (
    <main id="main" className="mx-auto max-w-4xl px-4 pt-16">
      <nav className="font-sans text-xs text-sandstone">
        <Link href="/" className="hover:text-lamplight">Front hall</Link> / <Link href="/halls" className="hover:text-lamplight">Halls</Link> / {work.title}
      </nav>
      <div className="mt-8 grid gap-8 sm:grid-cols-[minmax(0,18rem)_1fr]">
        <SceneCover work={work} size="lg" />
        <div>
          <p className={`inline-block rounded-sm border px-2 py-0.5 font-sans text-[0.65rem] uppercase tracking-wider ${
            work.canonStatus === "canon" ? "border-lamplight/60 text-lamplight" : "border-ember/60 text-ember"}`}>
            {CANON_LABEL[work.canonStatus]}
          </p>
          <h1 className="mt-3 text-3xl text-lamplight sm:text-4xl">{work.title}</h1>
          <p className="mt-1 font-sans text-sm uppercase tracking-[0.2em] text-sandstone">by {work.author}</p>
          {/* C121: the book is out to this reader — when it's due, and the way to the desk. C140: "Just borrowed ·" within the hour. */}
          {openNow && (
            <p className="mt-2 font-sans text-xs text-sandstone">
              <Link href="#desk" className="underline underline-offset-2 hover:text-lamplight">{justBorrowed(openNow, now) && (<><span aria-hidden="true" className="text-lamplight">Just borrowed</span><span className="sr-only">Just borrowed, {stampDate(openNow.borrowedAt)}</span>{" · "}</>)}On loan to you · due {stampDate(openNow.dueAt)}</Link>
            </p>
          )}
          {backNow && (
            <p className="mt-2 font-sans text-xs text-sandstone">
              <Link href="#desk" className="underline underline-offset-2 hover:text-lamplight"><span aria-hidden="true">Just returned</span><span className="sr-only">Just returned, {stampDate(backNow.returnedAt!)}</span> · borrow it again below</Link>
            </p>
          )}
          {finished !== undefined && (
            <p className="mt-3">
              {/* C82: the stamp leads to the ledger's "Read to the end" shelf; C86: it says how long the book took. */}
              <Link href={FINISHED_SHELF} className="inline-block -rotate-2 rounded-sm border border-lamplight/70 px-2 py-0.5 font-mono text-xs uppercase tracking-wider text-lamplight hover:border-ember hover:text-ember">
                {finishedStampLine(finished, firstRead)}<span className="sr-only"> — see it in your ledger</span>
              </Link>
            </p>
          )}
          {outsideCanonNote(work.canonStatus) && (
            <p className="mt-4 max-w-prose rounded-sm border border-ember/50 px-3 py-2 font-sans text-xs text-ember">{outsideCanonNote(work.canonStatus)}</p>
          )}
          <p className="mt-6 max-w-prose text-paper/90">{work.blurb}</p>
          {near && (
            <nav aria-label={`In the series ${near.series}`} data-series-near className="mt-4 max-w-prose rounded-sm border border-timber-dark bg-stone-floor/50 px-3 py-2 font-sans text-xs text-sandstone">
              <p>Book {near.place} of {near.of} in <span className="text-lamplight">{near.series}</span></p>
              {mySeries && (
                <p className="mt-1" data-series-progress>
                  {/* L18: the reader's own progress in the series, to the ledger's Your series. */}
                  <Link href="/ledger#your-series" className="underline underline-offset-2 hover:text-lamplight">{seriesProgressLine(mySeries)}<span className="sr-only"> — see your series in the ledger</span></Link>
                </p>
              )}
              <ul className="mt-1 space-y-1">
                {([["Before this in the series", near.before], ["Next in the series", near.next]] as const).map(([label, n]) => n && (
                  <li key={label}>{label}: <Link href={`/works/${n.slug}`} className="text-paper underline underline-offset-2 hover:text-lamplight">{n.title}</Link>
                    {" "}<span className="whitespace-nowrap">· {workStats(n, pace.wpm).readingTime}</span>{n.canonStatus !== "canon" && <> · {CANON_LABEL[n.canonStatus]}</>}</li>
                ))}
              </ul>
            </nav>
          )}

          <dl className="mt-6 grid max-w-sm grid-cols-2 gap-4 rounded-sm border border-timber-dark bg-ink/40 p-4">
            <div>
              <dt className="font-sans text-xs uppercase tracking-wider text-sandstone">Length</dt>
              <dd className="mt-1 text-lg">{formatWords(stats.words)}</dd>
            </div>
            <div>
              <dt className="font-sans text-xs uppercase tracking-wider text-sandstone">Reading time</dt>
              <dd className="mt-1 text-lg">{stats.readingTime}</dd>
              <dd className="font-sans text-[0.65rem] text-sandstone/80">{paceNote(pace)}</dd>
            </div>
          </dl>
          <YourNotes slug={work.slug} title={work.title} positions={work.chapters.map((c) => c.position)} counts={annotations} finished={finished !== undefined ? { at: finished, firstRead } : undefined} books={noteTotals?.books ?? null} />
          {work.isPlaceholder && (
            <p className="mt-4 font-sans text-xs text-sandstone/80">Placeholder text — the manuscript has not arrived yet.</p>
          )}
        </div>
      </div>

      <section aria-labelledby="desk" className="mt-12 rounded-sm border border-timber-dark bg-stone-floor/60 p-5">
        <h2 id="desk" className="text-xl text-paper">The loan desk</h2>
        <div className="threshold my-3 opacity-60" aria-hidden="true" />
        {(await searchParams).returned === "1" && !openLoan(desk.loans, desk.workId, desk.readerId, now) && (
          <p role="status" className="mb-4 font-sans text-sm text-lamplight">Returned to the shelf. Your bookmark is kept — borrow it again any time.</p>
        )}
        <LoanDesk desk={desk} slug={work.slug} title={work.title} now={now} continueAt={continueAt} totalWords={facts.totalWords} wpm={pace.wpm} minutesPerDay={pace.minutesPerDay} />
        {/* C153: a returning borrower (own loans of this work). */}
        {desk.mode !== "signed-out" && desk.mode !== "not-shelved" && borrowedTimesLine(desk.loans, desk.workId, desk.readerId) && (
          <p className="mt-3 font-sans text-xs text-sandstone">
            {/* C159: to the ledger's Borrowing history. */}
            <Link href="/ledger#history" className="underline underline-offset-2 hover:text-lamplight">{borrowedTimesLine(desk.loans, desk.workId, desk.readerId)}<span className="sr-only"> — see your borrowing history</span></Link>
          </p>
        )}
        {/* C170: the reader's own time in this book, to the ledger's Hours per book. */}
        {readFor && (
          <p className="mt-1 font-sans text-xs text-sandstone">
            <Link href="/ledger#hours" className="underline underline-offset-2 hover:text-lamplight">{readFor}<span className="sr-only"> — see your hours per book</span></Link>
          </p>
        )}
      </section>

      <div className="mt-8"><AskLibrarian facts={facts} title={work.title} annotations={annotations ?? { slug: work.slug, positions: work.chapters.map((c) => c.position) }}
        notesWhere={byChapter ? work.chapters.filter((c) => byChapter[c.position]).map((c) => c.title) : { slug: work.slug, chapters: work.chapters.map((c) => ({ position: c.position, title: c.title })) }} /></div>

      <section aria-labelledby="contents" className="mt-12">
        <h2 id="contents" className="text-xl text-paper">Contents</h2>
        <ol className="mt-4 divide-y divide-timber-dark/70 border-y border-timber-dark/70">
          {stats.chapters.map((c) => (
            <li key={c.position} className="flex items-baseline justify-between gap-4 py-3">
              <span>{out
                ? <Link href={`/works/${work.slug}/read?ch=${c.position}`} className="underline-offset-4 hover:text-lamplight hover:underline">{c.title}<span className="sr-only"> — open in the reading room</span></Link>
                : c.title}<ChapterMarks read={read.has(c.position)} here={here === c.position} />{/* C198 */}<NotedMark noted={byChapter ? !!byChapter[c.position] : null} slug={work.slug} position={c.position} href={out ? `/works/${work.slug}/read?ch=${c.position}` : undefined} chapter={c.title} /></span>
              <span className="shrink-0 font-sans text-xs text-sandstone">{formatWords(c.words)} · {formatDuration(c.minutes)}</span>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
