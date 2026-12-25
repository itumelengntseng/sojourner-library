import { BackupEverything } from "@/components/BackupEverything";
import type { Metadata } from "next";
import Link from "next/link";
import { BackupLinks } from "@/components/BackupLinks";
import { FindAcrossWorks } from "@/components/FindAcrossWorks";
import { cleanSeries, filterBySeries, seriesHref, seriesList } from "@/lib/seriesShelf";
import { SendToChainline } from "@/components/SendToChainline";
import { ArchiveButton, DescriptionForm, GlossaryForm, HallForm, InviteForm, ManuscriptImport, RevokeInvite, WorkSettings } from "@/components/WritersRoomForms";
import { CANON_LABEL, formatWords } from "@/lib/workStats";
import { AUTHOR } from "@/lib/site";
import { changedLabel, glance } from "@/lib/glance";
import { loadRoom } from "@/lib/writersRoom";
import { cleanQuery, filterByTitle } from "@/lib/shelfSearch";
import { replaceHref, replaceNote, replaceTarget } from "@/lib/replaceManuscript";
import { waitingForWords } from "@/lib/waiting";
import { loadAtlas } from "@/lib/atlasStore";
import { atlasDigest } from "@/lib/atlasCompare";
import { partsDigest } from "@/lib/backupParts";
import { roomPitches } from "@/lib/pitchStore";

// Owner-only: always render per request (reads the session).
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Writer's Room" };

// Behind the stacks: a timber table under one lamp, where the Keeper shelves new work.
export default async function WritersRoom({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const room = await loadRoom();
  const params = await searchParams;
  const find = cleanQuery(params.find);
  const seriesPick = cleanSeries(params.series);
  const now = Date.now();
  if (room.mode === "closed") {
    return (
      <main id="main" className="mx-auto max-w-xl px-4 pt-24 text-center">
        <h1 className="text-2xl text-lamplight">The Writer&apos;s Room</h1>
        <p className="mt-4">{room.reason === "signed-out" ? "Show your card at the front desk first." : "This room is kept for the Keeper of the Library."}</p>
        <Link href="/" className="mt-6 inline-block font-sans text-sm text-lamplight underline">Back to the front hall</Link>
      </main>
    );
  }
  const live = room.mode === "library";
  const tiles = glance(room.works, live ? room.setAside.length : 0, live ? room.cardHolders : null, room.dueSoon, room.returnedHour, room.borrowedHour, room.loansMonth);
  // C61: "Find a work" narrows the shelf list and the set-aside list (a GET form — no JavaScript needed).
  // L10: one series at a time (?series=), alongside the title search.
  const allSeries = seriesList(room.works);
  const shownWorks = filterBySeries(filterByTitle(room.works, find), seriesPick);
  const shownAside = live ? filterByTitle(room.setAside, find) : [];
  // C218: "replace with your manuscript" — the placeholder's title waits in the import form.
  const replacing = replaceTarget(room.works, params.replace);
  // C224: everything still carrying placeholder text, from the copies the library is actually using.
  const [atlas, { pitches }] = await Promise.all([loadAtlas(), roomPitches()]);
  const waiting = waitingForWords({
    works: room.works, kits: pitches.map((p) => p.kit), people: atlas.lineage.people, places: atlas.timeline.places, events: atlas.timeline.events,
    hallsNamed: room.mode === "library" && room.hallsNamed,
  });
  return (
    <main id="main" className="mx-auto max-w-5xl px-4 pt-16">
      <nav className="font-sans text-xs text-sandstone"><Link href="/" className="hover:text-lamplight">Front hall</Link> / Writer&apos;s Room</nav>
      <h1 className="mt-6 text-3xl text-lamplight sm:text-4xl">The Writer&apos;s Room</h1>
      <p className="mt-1 font-sans text-sm text-sandstone">For {AUTHOR}: shelve manuscripts, decide who reads them, and issue reader cards.</p>
      {!live && <p className="mt-4 rounded-sm border border-ember/50 px-3 py-2 font-sans text-xs text-ember">Preview: the library isn&apos;t connected yet, so nothing here is saved. You can still try an import to see how a manuscript splits into chapters.</p>}

      <section aria-labelledby="glance" className="mt-8">
        <h2 id="glance" className="sr-only">The library at a glance</h2>
        <dl className={`grid grid-cols-2 gap-3 ${tiles.length >= 6 ? "sm:grid-cols-3" : tiles.length === 5 ? "sm:grid-cols-4 lg:grid-cols-5" : "sm:grid-cols-4"}`}>
          {tiles.map((t) => (
            <div key={t.label} className="rounded-sm border border-timber-dark bg-ink/40 p-4">
              <dt className="font-sans text-[0.65rem] uppercase tracking-wider text-sandstone">{t.label}</dt>
              <dd className="mt-1 text-2xl text-paper">{t.value}</dd>
              {t.note && <dd className="font-sans text-[0.65rem] text-sandstone/80">{t.href ? <a href={t.href} className="underline underline-offset-2 hover:text-lamplight">{t.note}</a> : t.note}{t.urgentNote && <span className="text-ember"> · {t.urgentNote}</span>}</dd>}
            </div>
          ))}
        </dl>
        <p className="mt-2 font-sans text-[0.65rem] text-sandstone/70">Counts only. Readers&apos; notes, highlights and who read what stay private.</p>
      </section>

      <section aria-labelledby="waiting" className="mt-6 rounded-sm border border-timber-dark/70 bg-ink/30 px-4 py-3">
        <h2 id="waiting" className="font-sans text-xs uppercase tracking-wider text-sandstone">What still waits for your words</h2>
        {waiting.allDone ? <p className="mt-1 font-sans text-sm text-lamplight">Everything is in your own words.</p> : (
          <ul className="mt-1 flex flex-col gap-1 font-sans text-sm text-paper/90">
            {waiting.rows.map((r) => <li key={r.key}>{r.text} · {r.links
              ? <><span aria-hidden="true">replace </span>{r.links.map((l, i) => <span key={l.href}>{i > 0 && " · "}<a href={l.href} className="text-lamplight underline underline-offset-2"><span className="sr-only">replace </span>{l.label}<span className="sr-only"> with your manuscript</span></a></span>)}</>
              : <a href={r.href} className="text-lamplight underline underline-offset-2">{r.linkLabel}</a>}</li>)}
          </ul>
        )}
      </section>

      <BackupEverything shelf={room.shelf} atlas={atlasDigest(atlas.lineage, atlas.timeline)}
        parts={partsDigest(room.halls, pitches.filter((p) => !live || p.stored).map((p) => p.kit), Object.fromEntries(room.works.map((w) => [w.slug, w.title])))} />

      <section aria-labelledby="import" className="mt-10 rounded-sm border border-timber-dark bg-stone-floor/60 p-5">
        <h2 id="import" className="text-xl text-paper">Shelve a manuscript</h2>
        <p className="mt-1 font-sans text-xs text-sandstone">Markdown, with each chapter starting &quot;## Chapter title&quot; (or &quot;# &quot; if there&apos;s no book title line). Re-importing the same title updates it; chapters are never deleted, only set aside.</p>
        <div className="threshold my-4 opacity-60" aria-hidden="true" />
        {replacing && <p role="status" className="mb-3 font-sans text-sm text-lamplight">{replaceNote(replacing)} <Link href="/writers-room#import" className="text-sandstone underline underline-offset-2 hover:text-lamplight">Start blank</Link></p>}
        <ManuscriptImport key={replacing?.slug ?? "blank"} canSave={live} shelf={room.shelf} initialTitle={replacing?.title} />
      </section>

      <section aria-labelledby="shelves" className="mt-10">
        <h2 id="shelves" className="text-xl text-paper">On the shelves</h2>
        {(room.works.length > 1 || find) && (
          <form role="search" action="/writers-room#shelves" method="get" className="mt-3 flex max-w-md items-center gap-2 font-sans text-sm">
            <label htmlFor="room-find" className="sr-only">Find a work</label>
            <input id="room-find" name="find" type="search" defaultValue={find} maxLength={80} autoComplete="off" placeholder="Find a work by title…"
              className="min-w-0 flex-1 rounded-sm border border-timber bg-stone-wall/70 px-3 py-2 text-paper placeholder:text-sandstone/70" />
            {seriesPick && <input type="hidden" name="series" value={seriesPick} />}
            <button type="submit" className="rounded-sm border border-lamplight/60 px-3 py-2 text-lamplight hover:bg-lamplight/10">Find</button>
            {find && <Link href={seriesHref(seriesPick)} className="text-sandstone underline underline-offset-2 hover:text-lamplight">Clear</Link>}
          </form>
        )}
        {(allSeries.length > 0 || seriesPick) && (
          <nav aria-label="Series" data-series-nav className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-sans text-sm">
            <span className="text-sandstone">Series:</span>
            <Link href={seriesHref("", find)} aria-current={seriesPick ? undefined : "page"} className={seriesPick ? "text-lamplight underline underline-offset-2" : "font-semibold text-paper"}>Every work</Link>
            {allSeries.map((s) => {
              const on = s.name.toLowerCase() === seriesPick.toLowerCase();
              return <Link key={s.name} href={seriesHref(s.name, find)} aria-current={on ? "page" : undefined} className={on ? "font-semibold text-paper" : "text-lamplight underline underline-offset-2"}>{s.name} <span className="text-sandstone">({s.count})</span></Link>;
            })}
          </nav>
        )}
        {seriesPick && <p role="status" className="mt-2 font-sans text-sm text-sandstone">{shownWorks.length === 0 ? `No work on the shelves is in the series “${seriesPick}”.` : `The series “${seriesPick}”: ${shownWorks.length} ${shownWorks.length === 1 ? "work" : "works"}${find ? ` matching “${find}”` : ""}.`} <Link href={seriesHref("", find)} className="underline underline-offset-2 hover:text-lamplight">Show every work</Link></p>}
        {find && <p role="status" className="mt-2 font-sans text-sm text-sandstone">{shownWorks.length + shownAside.length === 0 ? `No work’s title matches “${find}”.` : `Matching “${find}”: ${shownWorks.length} on the shelves${live ? ` · ${shownAside.length} set aside` : ""}.`}</p>}
        <ul className="mt-4 divide-y divide-timber-dark/70 border-y border-timber-dark/70">
          {shownWorks.map((w) => (
            <li key={w.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <Link href={`/works/${w.slug}`} className="hover:text-lamplight">{w.title}</Link>
                {w.series?.trim() && <Link href={seriesHref(w.series.trim(), find)} data-work-series className="ml-2 font-sans text-xs text-sandstone underline-offset-2 hover:text-lamplight hover:underline">· {w.series.trim()}<span className="sr-only"> series: show only this series</span></Link>}
                <Link href={`/works/${w.slug}/proof`} className="ml-3 font-sans text-xs text-lamplight underline underline-offset-2">Read the proof</Link>
                <span className="ml-3"><BackupLinks slug={w.slug} title={w.title} shelf={room.shelf[w.slug]} /></span>
                <span className="ml-3"><SendToChainline slug={w.slug} title={w.title} description={w.description} chapters={room.shelf[w.slug]?.chapters.filter((c) => !c.archived).length ?? 1} glossaryWords={w.glossary ? Object.keys(w.glossary).length : undefined} series={w.series} /></span>
                {w.isPlaceholder && <Link href={replaceHref(w.slug)} className="ml-3 font-sans text-xs text-lamplight underline underline-offset-2">replace with your manuscript<span className="sr-only">: {w.title}</span></Link>}
                <p className="font-sans text-xs text-sandstone">
                  {CANON_LABEL[w.canonStatus]}{w.isPlaceholder ? " · placeholder" : ""}{live ? ` · ${formatWords(w.words)} · ${w.readers} reader${w.readers === 1 ? "" : "s"}, ${w.openLoans} on loan now, ${w.minutes} min read` : ""}{live && w.finished !== undefined ? ` · ${w.finished} read to the end` : ""}{live && changedLabel(w.updatedAt, now) ? ` · ${changedLabel(w.updatedAt, now)}` : ""}
                </p>
                {live && <div className="mt-1 flex flex-wrap items-start gap-4"><DescriptionForm id={w.id} title={w.title} description={w.description} />{w.glossary && <GlossaryForm id={w.id} title={w.title} glossary={w.glossary} />}<ArchiveButton id={w.id} title={w.title} intent="archive" /></div>}
              </div>
              {live ? <WorkSettings id={w.id} visibility={w.visibility} canon={w.canonStatus} hall={w.hall} halls={room.halls} /> : <span className="font-sans text-xs text-sandstone">Settings open once connected</span>}
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-10 font-sans text-sm"><Link href="/pitch-room" className="text-lamplight underline underline-offset-2">The Pitch Room →</Link> <span className="text-sandstone">one-sheet pitches and private links for agents and producers.</span></p>
      <p className="mt-2 font-sans text-sm"><Link href="/writers-room/atlas" className="text-lamplight underline underline-offset-2">The family wall &amp; timeline →</Link> <span className="text-sandstone">edit the people, places and dates behind the explorers.</span></p>

      {live && shownAside.length > 0 && (
        <section aria-labelledby="set-aside" className="mt-8">
          <h2 id="set-aside" className="text-lg text-paper">Set aside</h2>
          <p className="font-sans text-xs text-sandstone">Off the shelves and out of the readers&apos; sight, kept whole.</p>
          <ul className="mt-2 divide-y divide-timber-dark/70 border-y border-timber-dark/70">
            {shownAside.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{w.title} <span className="font-sans text-xs text-sandstone">· set aside {new Date(w.archivedAt).toLocaleDateString("en-ZA", { timeZone: "Africa/Johannesburg" })}</span></span>
                <span className="flex flex-wrap items-center gap-3"><BackupLinks slug={w.slug} title={w.title} shelf={room.shelf[w.slug]} /><ArchiveButton id={w.id} title={w.title} intent="restore" /></span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="find-words" className="mt-10 rounded-sm border border-timber-dark bg-stone-floor/60 p-5">
        <h2 id="find-words" className="text-xl text-paper">Find across your works</h2>
        <p className="mt-1 font-sans text-xs text-sandstone">A word or phrase in every work on the shelves, drafts included, with the sentence around each place, so you can see how it is used from one work to the next. Capitals, accents and hyphens don&apos;t matter; the last word may be the start of a longer one. Each place opens in the proof copy. Nothing is kept.</p>
        <div className="threshold my-4 opacity-60" aria-hidden="true" />
        <FindAcrossWorks works={room.works.map((w) => ({ slug: w.slug, title: w.title, chapters: (room.shelf?.[w.slug]?.chapters ?? []).filter((c) => !c.archived).map((c) => ({ position: c.position, title: c.title })) }))} />
      </section>

      <section aria-labelledby="halls" className="mt-10 rounded-sm border border-timber-dark bg-stone-floor/60 p-5">
        <h2 id="halls" className="text-xl text-paper">The halls</h2>
        <p className="mt-1 font-sans text-xs text-sandstone">
          {live && room.hallsNamed ? "Name, describe and order the halls; choose each work's hall on the shelf list above." : "The halls carry placeholder names until you name them. Halls are never removed — works keep their place."}
        </p>
        <ul className="mt-4 flex flex-col gap-4">
          {room.halls.map((h, i) => <li key={h.id}><HallForm hall={{ ...h, position: i }} canSave={live} /></li>)}
          <li className="border-t border-timber-dark/70 pt-4"><HallForm canSave={live} /></li>
        </ul>
        {!live && <p className="mt-2 font-sans text-xs text-sandstone">Saving opens once the library is connected.</p>}
      </section>

      <section aria-labelledby="invites" className="mt-10 rounded-sm border border-timber-dark bg-ink/40 p-5">
        <h2 id="invites" className="text-xl text-paper">Reader cards</h2>
        {live ? (
          <>
            <div className="mt-4"><InviteForm /></div>
            <ul className="mt-6 divide-y divide-timber-dark/70 font-sans text-sm">
              {room.invites.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>{i.note || "Guest"}</span>
                  <span className="text-xs text-sandstone">
                    {i.redeemed ? "card issued" : i.revoked ? "revoked" : new Date(i.expiresAt) < new Date() ? "expired" : <>open until {new Date(i.expiresAt).toLocaleDateString("en-ZA", { timeZone: "Africa/Johannesburg" })} · <RevokeInvite id={i.id} /></>}
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : <p className="mt-2 font-sans text-sm text-sandstone">Invites can be issued once the library is connected.</p>}
      </section>
    </main>
  );
}
