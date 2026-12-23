import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

// L20: the card's On loan now gives each open loan L19's "finish before it's due" line, from the reader's own desk.
const jar: Record<string, string> = {};
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (k: string) => (k in jar ? { value: jar[k] } : undefined) }) }));
vi.mock("@/lib/supabase/server", () => ({ supabaseServer: async () => null }));

import { finishLines, myFinishBeforeDue } from "@/lib/bookLeftStore";
import { PREVIEW_COOKIE, PREVIEW_READER, serializePreviewLoans, type OnLoan } from "@/lib/loanDesk";
import { OnLoanNow } from "@/components/OnLoanNow";
import { getWork } from "@/lib/catalogue";
import { countWords } from "@/lib/engine/readingTime";

const D = 86_400_000;
const NOW = Date.parse("2026-12-23T08:00:00Z");
const onLoan = (o: Partial<OnLoan>): OnLoan => ({ workKey: "w", slug: "w", title: "T", due: "Sat", timeLeft: "3 days", dueSoon: false, resume: true, dueAt: NOW + 3 * D, bookmark: 0, renewalsLeft: 3, ...o });

describe("finish before it's due, per loan (L20)", () => {
  it("gives the slip's line from each loan's bookmark, and nothing at the end of a book", () => {
    const lines = finishLines([onLoan({ slug: "a", bookmark: 230 * 20 }), onLoan({ slug: "b", bookmark: 5000 })], { a: 230 * 120, b: 5000 }, 230, 30, NOW);
    expect(lines).toEqual({ a: "About 25 min a day finishes it before it's due (4 days, today counts)." });
  });
  it("offers a renewal only while one is left", () => {
    expect(finishLines([onLoan({ slug: "a", renewalsLeft: 0 })], { a: 230 * 400 }, 230, 30, NOW).a).not.toContain("Renew");
    expect(finishLines([onLoan({ slug: "a" })], { a: 230 * 400 }, 230, 30, NOW).a).toContain("Renew it for more time.");
  });
  it("reads the reader's own open loans (preview desk)", async () => {
    expect(await myFinishBeforeDue([])).toEqual({});
    const w = getWork("placeholder-work-two")!;
    const total = w.chapters.reduce((n, c) => n + countWords(c.body), 0);
    const now = Date.now();
    jar[PREVIEW_COOKIE] = serializePreviewLoans([
      { id: "l1", workId: w.slug, readerId: PREVIEW_READER, period: "two_weeks", borrowedAt: now - 1000, dueAt: now + 5 * D, returnedAt: null, renewals: 0, bookmark: { chapterIndex: 0, wordOffset: total } },
      { id: "l2", workId: "placeholder-work-one", readerId: PREVIEW_READER, period: "two_weeks", borrowedAt: now - 1000, dueAt: now + 5 * D, returnedAt: null, renewals: 0, bookmark: { chapterIndex: 0, wordOffset: 0 } },
    ]);
    const lines = await myFinishBeforeDue(undefined, now);
    expect(lines["placeholder-work-two"]).toBeUndefined();
    expect(lines["placeholder-work-one"]).toMatch(/^About .+ a day (finishes it|to finish) before it's due \(\d days, today counts\)/);
  });
  it("shows under the loan on the card, and not for a loan without a line", () => {
    const html = renderToStaticMarkup(<OnLoanNow loans={[onLoan({ slug: "a", title: "A" }), onLoan({ slug: "b", title: "B", workKey: "b" })]} finishBy={{ a: "About 25 min a day finishes it before it's due (4 days, today counts)." }} />);
    expect(html.match(/data-finish-before-due/g)?.length).toBe(1);
    expect(html).toContain("About 25 min a day finishes it before it&#x27;s due (4 days, today counts).");
  });
});
