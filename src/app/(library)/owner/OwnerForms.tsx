"use client";
import { useActionState } from "react";
import { inviteReader, shelveManuscript, type InviteState, type ShelveState } from "./actions";

const box = "rounded-sm bg-stone-850/80 p-5 ring-1 ring-timber-700/60";
const btn = "rounded-sm bg-lamp px-4 py-2 font-display text-lg font-semibold text-ink hover:bg-lamp-soft disabled:opacity-60";
const input = "w-full rounded-sm border border-timber-700 bg-stone-950/70 px-3 py-2 font-serif text-parchment focus:border-lamp focus:outline-none";
const lbl = "mb-1 block font-mono text-[11px] uppercase tracking-[0.18em] text-muted";

export function ShelveForm() {
  const [s, action, pending] = useActionState<ShelveState, FormData>(shelveManuscript, {});
  return (
    <form action={action} className={box}>
      <h2 className="font-display text-2xl text-lamp-soft">Shelve a manuscript</h2>
      <p className="mb-4 font-serif text-sm text-parchment-dim">Markdown with frontmatter: <code className="font-mono text-xs">title, work, category, canon_version, order, visibility, status, synopsis</code>. Chapters start with <code className="font-mono text-xs">## </code>. Re-shelving the same work and canon replaces its text; nothing is ever deleted from here.</p>
      <label htmlFor="manuscript" className={lbl}>Manuscript file (.md)</label>
      <input id="manuscript" name="manuscript" type="file" accept=".md,.markdown,text/markdown" required className="mb-3 block w-full font-mono text-sm text-parchment-dim file:mr-3 file:rounded-sm file:border-0 file:bg-timber-500 file:px-3 file:py-1.5 file:text-parchment" />
      <button disabled={pending} className={btn}>{pending ? "Checking…" : "Check & shelve"}</button>
      <div role="status" aria-live="polite" className="mt-3 font-mono text-sm">
        {s.error && <p className="text-[#f08b6b]">{s.error}</p>}
        {s.preview && <p className="text-parchment">{s.preview.title} · {s.preview.edition} · {s.preview.words.toLocaleString("en")} words · {s.preview.chapters} {s.preview.chapters === 1 ? "chapter" : "chapters"}</p>}
        {s.ok && <p className="text-lamp-soft">{s.ok}</p>}
      </div>
    </form>
  );
}

export function InviteForm({ enabled }: { enabled: boolean }) {
  const [s, action, pending] = useActionState<InviteState, FormData>(inviteReader, {});
  return (
    <form action={action} className={box}>
      <h2 className="font-display text-2xl text-lamp-soft">Invite a reader</h2>
      <p className="mb-4 font-serif text-sm text-parchment-dim">Admission is by invitation only; the library has no sign-up page.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label htmlFor="inv-email" className={lbl}>Email</label><input id="inv-email" name="email" type="email" required className={input} disabled={!enabled} /></div>
        <div><label htmlFor="inv-name" className={lbl}>Name on the card</label><input id="inv-name" name="name" className={input} disabled={!enabled} /></div>
      </div>
      <fieldset className="mt-3 flex gap-4 font-serif text-sm text-parchment" disabled={!enabled}>
        <legend className={lbl}>Role</legend>
        <label><input type="radio" name="role" value="guest" defaultChecked /> Guest reader</label>
        <label><input type="radio" name="role" value="owner" /> Co-owner</label>
      </fieldset>
      <button disabled={pending || !enabled} className={`${btn} mt-4`}>{pending ? "Writing the card…" : "Send invitation"}</button>
      {!enabled && <p className="mt-3 font-mono text-xs text-muted">Demo desk: readers enter with the guest access code (DEMO_ACCESS_CODE). Invitations work once Supabase is connected.</p>}
      <div role="status" aria-live="polite" className="mt-3 font-mono text-sm">
        {s.error && <p className="text-[#f08b6b]">{s.error}</p>}
        {s.ok && <p className="text-lamp-soft">{s.ok}</p>}
      </div>
    </form>
  );
}
