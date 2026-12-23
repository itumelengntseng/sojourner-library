import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// L21: the ledger's Hours per book marks open loans that won't finish before they're due at the reader's usual pace.
const jar: Record<string, string> = {};
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (k: string) => (k in jar ? { value: jar[k] } : undefined) }) }));
vi.mock("@/lib/supabase/server", () => ({ supabaseServer: async () => null }));

import { finishLines, finishVerdicts, myWontFinish } from "@/lib/bookLeftStore";
import { finishBeforeDue, PREVIEW_COOKIE, PREVIEW_READER, serializePreviewLoans, type OnLoan } from "@/lib/loanDesk";
import { WontFinishMark } from "@/components/WontFinishMark";
import { getWork } from "@/lib/catalogue";
import { countWords } from "@/lib/engine/readingTime";

const D = 86_400_000;
const NOW = Date.parse("2026-12-23T08:00:00Z");
const onLoan = (o: Partial<OnLoan>): OnLoan => ({ workKey: "w", slug: "w", title: "T", due: "Sat", timeLeft: "3 days", dueSoon: false, resume: true, dueAt: NOW + 3 * D, bookmark: 0, renewalsLeft: 3, ...o });

describe("loans that won't finish before they're due (L21)", () => {
  it("gives the slip's own verdict per loan, the same as finishBeforeDue", () => {
    const loans = [onLoan({ slug: "a" }), onLoan({ slug: "b", renewalsLeft: 0 }), onLoan({ slug: "c", bookmark: 900 })];
    const words = { a: 230 * 400, b: 230 * 20, c: 900 };
    const v = finishVerdicts(loans, words, 230, 30, NOW);
    expect(v.a).toEqual({ ...finishBeforeDue({ remainingWords: 230 * 400, wpm: 230, now: NOW, dueAt: NOW + 3 * D, usualMinutesPerDay: 30, renewalsLeft: 3 })!, renewalsLeft: 3 });
    expect(v.a.fits).toBe(false);
    expect(v.b.fits).toBe(true);
    expect(v.c).toBeUndefined(); // at the end of the book
    expect(finishLines(loans, words, 230, 30, NOW)).toEqual({ a: v.a.line, b: v.b.line });
  });
  it("keeps only the loans that won't fit (preview desk, the reader's own loans)", async () => {
    expect(await myWontFinish([])).toEqual({});
    const w = getWork("placeholder-work-two")!;
    const total = w.chapters.reduce((n, c) => n + countWords(c.body), 0);
    const now = Date.now();
    jar[PREVIEW_COOKIE] = serializePreviewLoans([
      { id: "l1", workId: w.slug, readerId: PREVIEW_READER, period: "hour", borrowedAt: now - 1000, dueAt: now + 60_000, returnedAt: null, renewals: 0, bookmark: { chapterIndex: 0, wordOffset: 0 } },
      { id: "l2", workId: "placeholder-work-one", readerId: PREVIEW_READER, period: "two_weeks", borrowedAt: now - 1000, dueAt: now + 13 * D, returnedAt: null, renewals: 0, bookmark: { chapterIndex: 0, wordOffset: 0 } },
    ]);
    const late = await myWontFinish(undefined, now);
    expect(total).toBeGreaterThan(230); // more than a minute of reading, due in a minute
    expect(Object.keys(late)).toEqual([w.slug]);
    expect(late[w.slug].fits).toBe(false);
    expect(late[w.slug].line).toMatch(/is left — more than the .+ before it's due\. Renew it for more time\.$/);
  });
  it("marks the row and links to the work's loan desk, renew or not", () => {
    const html = renderToStaticMarkup(<WontFinishMark slug="a" title="A" line="About 2 h 14 min a day to finish before it's due (4 days, today counts) — more than your usual 30 min a day. Renew it for more time." renewalsLeft={2} />);
    expect(html).toContain("data-wont-finish");
    expect(html).toContain("Won&#x27;t finish in time");
    expect(html).toContain('href="/works/a#loan-desk"');
    expect(html).toContain("Renew it at the loan desk");
    expect(html).not.toContain("Renew it for more time.");
    const none = renderToStaticMarkup(<WontFinishMark slug="a" title="A" line="x" renewalsLeft={0} />);
    expect(none).toContain("No renewals left: see the loan desk");
  });
});
