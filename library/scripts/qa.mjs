// QA sweep: every route at phone and desktop widths — accessibility (axe, WCAG 2.1 AA),
// sideways overflow, and console errors. Usage: npm run build && npx next start -p 3200 & npm run qa
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
// Playwright is not a project dependency: use the machine's install (`npm i -g playwright` locally).
const { chromium } = require("playwright");
// Loading axe also waits (up to 3 s) for the page's <title>: just after a soft navigation or a refresh, Next
// streams the new <title> in a moment later, and axe could catch the page in between (runs 46 and 48 saw
// document-title once each, never twice in a row). A page with no title at all still fails after the wait.
const axeSource = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8") +
  ";\nnew Promise(async (done) => { for (let i = 0; i < 60 && !document.title.trim(); i++) await new Promise((t) => setTimeout(t, 50)); done(true); })";
const BASE = process.env.QA_BASE ?? "http://localhost:3200";
const WIDTHS = [375, 1280];

const browser = await chromium.launch();
const ctx = await browser.newContext();
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

// Borrow a book first so the reading room and a full ledger are reachable.
await page.goto(`${BASE}/works/placeholder-work-one`);
await page.getByRole("button", { name: "Borrow this work" }).click();
await page.getByRole("link", { name: /^Start reading/ }).waitFor();

const routes = ["/", "/halls", "/halls?canon=all", "/halls?q=two", "/halls?sort=title", "/halls?q=placeholder&sort=recent", "/halls?q=zzzz", "/halls?q=chapter+5", "/writers-room?find=two", "/writers-room?series=Placeholder+Series", "/pitch-room?find=two", "/halls?q=three", "/card", "/works/placeholder-work-one", "/works/placeholder-work-one/read",
  "/works/placeholder-work-three/read", "/works/placeholder-work-one/proof", "/works/placeholder-work-one/proof?ch=2", "/works/placeholder-work-one/read?ch=2", "/ledger", "/ledger?history=all", "/lineage", "/lineage?canon=all", "/timeline", "/timeline?canon=all", "/writers-room", "/writers-room/atlas", "/pitch-room", "/pitch-room/placeholder-work-one", "/pitch-room/placeholder-work-one/edit", "/p/xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", "/works/no-such-book"];
let failures = 0;
for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  for (const route of routes) {
    errors.length = 0;
    await page.goto(BASE + route);
    await page.waitForTimeout(400);
    await page.evaluate(axeSource);
    const result = await page.evaluate(async () =>
      // eslint-disable-next-line no-undef
      await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] }));
    const bad = result.violations.filter((v) => ["serious", "critical"].includes(v.impact));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const problems = [
      ...bad.map((v) => `axe ${v.impact}: ${v.id} — ${v.help} (${v.nodes.length}× e.g. ${v.nodes.slice(0, 9).map((n) => n.target.join(" ")).join(", ")})`),
      ...(overflow > 0 ? [`page scrolls sideways by ${overflow}px`] : []),
      // QA70 (C220): every page's footer names the author and carries the copyright.
      ...((await page.locator("footer").filter({ hasText: "All works by Itumeleng Ntseng" }).filter({ hasText: "© Itumeleng Ntseng" }).count()) ? [] : ["footer without '© Itumeleng Ntseng'"]),
      ...errors.filter((e) => !/404/.test(e)).map((e) => `console: ${e}`),
    ];
    failures += problems.length;
    console.log(`${problems.length ? "✗" : "✓"} ${width}px ${route}`);
    for (const p of problems) console.log(`    ${p}`);
  }
}
// The reading room in every theme and layout, with a highlight and a note on the page.
await page.setViewportSize({ width: 375, height: 900 });
for (const settings of [{ theme: "sepia" }, { theme: "light" }, { theme: "dark", layout: "paged" }]) {
  errors.length = 0;
  await page.goto(`${BASE}/works/placeholder-work-one/read?ch=1`);
  await page.evaluate((s) => localStorage.setItem("soj:reader-settings", JSON.stringify({ ...s, fontSize: 19 })), settings);
  await page.evaluate(() => localStorage.setItem("soj:ann:placeholder-work-one:1", JSON.stringify({
    notes: [{ id: "n1", anchor: 0, body: "QA note", createdAt: 1 }],
    highlights: ["lamplight", "ochre", "sky"].map((c, i) => ({ id: c, start: i * 40, end: i * 40 + 30, colour: c })),
  })));
  await page.reload();
  // C184: the stored highlights are drawn after hydration — wait for them, not a fixed pause.
  if (!(await appears(page.locator("mark[data-start]")))) { failures++; console.log(`✗ reading room (${settings.theme}${settings.layout ? `, ${settings.layout}` : ""}): stored highlights never appeared`); }
  await page.evaluate(axeSource);
  const result = await page.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }));
  const bad = result.violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const problems = [
    ...bad.map((v) => `axe ${v.impact}: ${v.id} — ${v.help} (${v.nodes.length}× e.g. ${v.nodes.slice(0, 9).map((n) => n.target.join(" ")).join(", ")})`),
    ...(overflow > 0 ? [`page scrolls sideways by ${overflow}px`] : []),
    ...errors.map((e) => `console: ${e}`),
  ];
  failures += problems.length;
  console.log(`${problems.length ? "✗" : "✓"} reading room ${JSON.stringify(settings)}`);
  for (const p of problems) console.log(`    ${p}`);
}

// The pitch sheet on paper (C16): one A4 page, no nav, footer or print button.
{
  await page.goto(`${BASE}/pitch-room/placeholder-work-one`);
  await page.emulateMedia({ media: "print" });
  const shown = await page.evaluate(() => [...document.querySelectorAll("nav, footer, button")].filter((el) => el.getClientRects().length > 0).map((el) => el.tagName.toLowerCase())); // rendered at all (a hidden parent hides it too)
  const pdf = await page.pdf({ format: "A4", printBackground: true });
  const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  await page.emulateMedia({ media: "screen" });
  const problems = [...shown.map((t) => `${t} still visible on paper`), ...(pages !== 1 ? [`placeholder sheet prints on ${pages} pages, expected 1`] : [])];
  failures += problems.length;
  console.log(`${problems.length ? "✗" : "✓"} pitch sheet in print`);
  for (const p of problems) console.log(`    ${p}`);
}

// Pages in a particular state (QA4): the keys card open, and a ledger with months of reading.
// C184: wait for a line the browser fills in after hydration (localStorage counts) instead of reading it once.
async function appears(locator, timeout = 5000) {
  return locator.first().waitFor({ timeout }).then(() => true, () => false);
}

async function axeCheck(label) {
  // QA96: Next streams the <title> in after the page shows; wait up to 5 s for it, so a check made the moment a
  // page appears doesn't report a missing title (a page that never gets one still fails below).
  await page.waitForFunction(() => document.title.length > 0, null, { timeout: 5000 }).catch(() => {});
  await page.evaluate(axeSource);
  const result = await page.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }));
  const bad = result.violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const problems = [
    ...bad.map((v) => `axe ${v.impact}: ${v.id} — ${v.help} (${v.nodes.length}×)`),
    ...(overflow > 0 ? [`page scrolls sideways by ${overflow}px`] : []),
    ...errors.map((e) => `console: ${e}`),
  ];
  failures += problems.length;
  console.log(`${problems.length ? "✗" : "✓"} ${label}`);
  for (const p of problems) console.log(`    ${p}`);
}
{
  errors.length = 0;
  await page.goto(`${BASE}/works/placeholder-work-one/read?ch=1`);
  await page.getByRole("button", { name: /Keys/ }).click();
  await page.locator("dialog[open]").waitFor();
  await axeCheck("reading room with the keys card open");

  errors.length = 0;
  const now = Date.now();
  const stats = [0, 35, 70, 140].map((d, i) => ({ id: `qa${i}`, slug: "placeholder-work-one", position: 1, wordsRead: 400, activeMs: (20 + i * 10) * 60000, endedAt: now - d * 86400000 }));
  await ctx.addCookies([{ name: "soj_preview_sessions", value: encodeURIComponent(JSON.stringify(stats)), url: BASE }]);
  await page.goto(`${BASE}/ledger`);
  await page.locator("#by-month").waitFor();
  await axeCheck("ledger with reading by month");

  // C34: with a book on loan and sessions recorded, the front hall shows "Continue reading".
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    errors.length = 0;
    await page.goto(`${BASE}/`);
    await page.getByRole("region", { name: "Continue reading" }).waitFor();
    await axeCheck(`${width}px front hall with continue reading`);
    errors.length = 0;
    await page.goto(`${BASE}/card`);
    await page.getByRole("region", { name: "Continue reading" }).waitFor();
    await axeCheck(`${width}px card page with continue reading`);
  }
  await page.setViewportSize({ width: 375, height: 900 });
}
// C35: the Writer's Room with a stale "last backed up" note (and its reminder) showing.
for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  errors.length = 0;
  await page.goto(`${BASE}/writers-room`);
  await page.evaluate(() => localStorage.setItem("soj:last-backup", String(Date.now() - 40 * 86400000)));
  await page.reload();
  await page.getByText("a fresh copy would be wise").waitFor();
  await axeCheck(`${width}px writer's room with a stale backup reminder`);
  await page.evaluate(() => localStorage.removeItem("soj:last-backup"));
}
await page.setViewportSize({ width: 375, height: 900 });
// L49: "Check a backup" reads the zip just downloaded (whole, every manuscript would shelve again), and refuses a damaged one
{
  await page.goto(`${BASE}/writers-room`);
  const zipBuf = await (await page.request.get(`${BASE}/writers-room/backup`)).body();
  const pick = page.getByLabel(/^Check a backup/);
  const result = page.locator("[data-backup-result]");
  await pick.setInputFiles({ name: "sojourner-library-backup.zip", mimeType: "application/zip", buffer: zipBuf });
  await result.locator("[data-backup-ok]").waitFor({ timeout: 10000 }).catch(() => {});
  const good = await result.innerText();
  const okFlag = await result.locator("[data-backup-ok]").getAttribute("data-backup-ok").catch(() => null);
  const items = await result.locator("li").count();
  await page.evaluate(axeSource);
  const bAxe = (await page.evaluate(async () => await axe.run({ include: [["[data-backup-check]"]] }, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const bOver = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const broken = Buffer.from(zipBuf); broken[400] ^= 0x5a;
  await pick.setInputFiles({ name: "damaged.zip", mimeType: "application/zip", buffer: broken });
  await result.filter({ hasText: "damaged" }).waitFor({ timeout: 10000 }).catch(() => {});
  const bad = await result.innerText();
  if (okFlag !== "yes" || !/reads back whole: 3 works/.test(good) || items !== 3 || !/Also in it, and readable/.test(good) || !/damaged/.test(bad) || bAxe.length || bOver > 0) {
    failures++; console.log(`✗ Check a backup: "${good.slice(0, 200)}" (${okFlag}, ${items} works) then "${bad.slice(0, 120)}" axe ${bAxe.map((v) => v.id)} overflow ${bOver}`);
  } else console.log(`✓ Check a backup reads the downloaded zip back whole ("${good.split("\n")[0].slice(0, 70)}…") and refuses a damaged one (axe clean at 375px)`);
}
// L50: the same check compares the backup with the shelves as they stand: the fresh zip matches; an older one doesn't
{
  const pick = page.getByLabel(/^Check a backup/);
  const result = page.locator("[data-backup-result]");
  const zipBuf = await (await page.request.get(`${BASE}/writers-room/backup`)).body();
  await pick.setInputFiles({ name: "sojourner-library-backup.zip", mimeType: "application/zip", buffer: zipBuf });
  await result.locator("[data-backup-shelves]").waitFor({ timeout: 10000 }).catch(() => {});
  const sameFlag = await result.locator("[data-backup-shelves]").getAttribute("data-backup-shelves").catch(() => null);
  const sameText = await result.innerText();
  // a small stored zip, as an older backup holding one work that is no longer shelved and none of today's
  const { crc32 } = await import("node:zlib");
  const files = [["README.txt", "The Sojourner Library — backup\nAll works by Itumeleng Ntseng. Exported 2026-01-01T10:00:00.000Z.\n"],
    ["manuscripts/qa-placeholder-old.md", "# QA Placeholder Old\n\n## Chapter 1\n\nPlaceholder words.\n"]].map(([n, d]) => [Buffer.from(n), Buffer.from(d)]);
  const locals = [], centrals = [];
  let off = 0;
  for (const [n, d] of files) {
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc32(d), 14);
    h.writeUInt32LE(d.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc32(d), 16);
    c.writeUInt32LE(d.length, 20); c.writeUInt32LE(d.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    locals.push(h, n, d); centrals.push(c, n); off += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  await pick.setInputFiles({ name: "older-backup.zip", mimeType: "application/zip", buffer: Buffer.concat([...locals, cd, end]) });
  await result.locator("[data-backup-shelves='changed']").waitFor({ timeout: 10000 }).catch(() => {});
  const oldText = await result.innerText();
  await page.evaluate(axeSource);
  const sAxe = (await page.evaluate(async () => await axe.run({ include: [["[data-backup-check]"]] }, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const sOver = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (sameFlag !== "same" || !/every work matches this backup \(3 works\)/.test(sameText) || !/3 not in it/.test(oldText)
    || !/QA Placeholder Old: in this backup \(1 chapter, 2 words\) but no longer on the shelves/.test(oldText) || /Placeholder words\./.test(oldText) || sAxe.length || sOver > 0) {
    failures++; console.log(`✗ Backup against the shelves: "${sameText.slice(-200)}" (${sameFlag}) then "${oldText.slice(-300)}" axe ${sAxe.map((v) => v.id)} overflow ${sOver}`);
  } else console.log(`✓ Check a backup compares it with the shelves: the fresh zip matches all 3 works; an older one names what isn't in it (axe clean at 375px)`);
}
// L51: a work from the backup goes into "Shelve a manuscript", where the preview says what saving would change; nothing is saved
{
  const pick = page.getByLabel(/^Check a backup/);
  const result = page.locator("[data-backup-result]");
  const zipBuf = await (await page.request.get(`${BASE}/writers-room/backup`)).body();
  await pick.setInputFiles({ name: "sojourner-library-backup.zip", mimeType: "application/zip", buffer: zipBuf });
  await result.locator("[data-backup-restore]").first().waitFor({ timeout: 10000 }).catch(() => {});
  const buttons = await result.locator("[data-backup-restore]").count();
  await result.locator("[data-backup-restore]").first().click().catch(() => {});
  await page.locator("[data-backup-handed]").waitFor({ timeout: 5000 }).catch(() => {});
  const handed = await page.locator("[data-backup-handed]").innerText().catch(() => "");
  const area = page.getByLabel(/^Or paste the manuscript/);
  const md = await area.inputValue().catch(() => "");
  const focused = await page.evaluate(() => document.activeElement?.getAttribute("name"));
  const preview = await page.getByRole("region", { name: "Import preview" }).innerText().catch(() => "");
  const title = await page.locator("input[name=title]").inputValue().catch(() => "");
  await page.evaluate(axeSource);
  const rAxe = (await page.evaluate(async () => await axe.run({ include: [["[data-backup-check]"], ["#import"]] }, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const rOver = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (buttons !== 3 || !/is in “Shelve a manuscript” below/.test(handed) || !/^---\n/.test(md) || focused !== "manuscript" || !title
    || !/Updates the work already on the shelves: \d+ unchanged\./.test(preview) || rAxe.length || rOver > 0) {
    failures++; console.log(`✗ Backup → Shelve a manuscript: ${buttons} buttons, "${handed.slice(0, 120)}", title "${title}", focus ${focused}, preview "${preview.slice(0, 200)}" axe ${rAxe.map((v) => v.id)} overflow ${rOver}`);
  } else console.log(`✓ A work from the backup goes into Shelve a manuscript ("${title}"), whose preview says every chapter is unchanged; nothing saved (axe clean at 375px)`);
  await area.fill("").catch(() => {});
}

// L52: the backup's family wall and timeline against the copies in use: the fresh zip matches; an older one names what changed
{
  const pick = page.getByLabel(/^Check a backup/);
  const result = page.locator("[data-backup-result]");
  const zipBuf = await (await page.request.get(`${BASE}/writers-room/backup`)).body();
  await pick.setInputFiles({ name: "sojourner-library-backup.zip", mimeType: "application/zip", buffer: zipBuf });
  await result.locator("[data-backup-atlas]").waitFor({ timeout: 10000 }).catch(() => {});
  const sameFlag = await result.locator("[data-backup-atlas]").getAttribute("data-backup-atlas").catch(() => null);
  const sameText = await result.locator("[data-backup-atlas]").innerText().catch(() => "");
  const partsFlag = await result.locator("[data-backup-parts]").getAttribute("data-backup-parts").catch(() => null);
  const partsSame = await result.locator("[data-backup-parts]").innerText().catch(() => "");
  const { crc32 } = await import("node:zlib");
  const lineage = { title: "The family wall", isPlaceholder: true, people: [
    { id: "placeholder-elder-a", name: "Placeholder Elder A", isPlaceholder: true, parents: [], partners: [], appearsIn: [] },
    { id: "qa-placeholder-gone", name: "QA Placeholder Gone", isPlaceholder: true, note: "QA placeholder note, never shown.", parents: [], partners: [], appearsIn: [] }] };
  const timeline = { isPlaceholder: true, places: [], events: [] };
  const files = [["README.txt", "The Sojourner Library — backup\nAll works by Itumeleng Ntseng. Exported 2026-01-01T10:00:00.000Z.\n"],
    ["manuscripts/qa-placeholder-old.md", "# QA Placeholder Old\n\n## Chapter 1\n\nPlaceholder words.\n"],
    ["atlas/lineage.json", JSON.stringify(lineage)], ["atlas/timeline.json", JSON.stringify(timeline)],
    // L53: an older hall list (one renamed since, one gone) and no pitch kits kept yet
    ["library/halls.json", JSON.stringify([{ id: "main", name: "QA Old Hall Name", note: "", position: 0 }, { id: "qa-gone-hall", name: "QA Gone Hall", note: "QA hall note, never shown.", position: 1 }])],
    ["library/pitch-kits.json", "[]"]].map(([n, d]) => [Buffer.from(n), Buffer.from(d)]);
  const locals = [], centrals = [];
  let off = 0;
  for (const [n, d] of files) {
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc32(d), 14);
    h.writeUInt32LE(d.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc32(d), 16);
    c.writeUInt32LE(d.length, 20); c.writeUInt32LE(d.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    locals.push(h, n, d); centrals.push(c, n); off += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  await pick.setInputFiles({ name: "older-backup.zip", mimeType: "application/zip", buffer: Buffer.concat([...locals, cd, end]) });
  await result.locator("[data-backup-atlas='changed']").waitFor({ timeout: 10000 }).catch(() => {});
  const oldText = await result.locator("[data-backup-atlas]").innerText().catch(() => "");
  const partsOld = await result.locator("[data-backup-parts]").innerText().catch(() => "");
  if (partsFlag !== "same" || !/The halls and pitch kits match those in use \(1 hall, 3 pitch kits\)/.test(partsSame)
    || !/The halls: then 2 halls, now 1 hall · gone QA Gone Hall · renamed QA Old Hall Name → The Main Hall\./.test(partsOld)
    || !/The pitch kits: then 0 pitch kits, now 3 pitch kits · not in this backup: Placeholder Work One, Placeholder Work Two, Placeholder Work Three\./.test(partsOld)
    || /QA hall note/.test(partsOld)) {
    failures++; console.log(`✗ Backup's halls and pitch kits: "${partsSame.slice(0, 200)}" (${partsFlag}) then "${partsOld.slice(0, 400)}"`);
  } else console.log(`✓ Check a backup compares its halls and pitch kits with those in use: the fresh zip matches; an older one names the renamed and gone hall and the kits not in it`);
  await page.evaluate(axeSource);
  const aAxe = (await page.evaluate(async () => await axe.run({ include: [["[data-backup-check]"]] }, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const aOver = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (sameFlag !== "same" || !/match the copies in use \(7 people, 4 places, 5 events\)/.test(sameText)
    || !/have changed since this backup/.test(oldText) || !/The family wall: then 2 people, now 7 people · added .+ · gone QA Placeholder Gone · 1 other changed\./.test(oldText)
    || !/The timeline's events: then 0 events, now 5 events · added /.test(oldText) || /QA placeholder note/.test(oldText) || aAxe.length || aOver > 0) {
    failures++; console.log(`✗ Backup's family wall and timeline: "${sameText.slice(0, 200)}" (${sameFlag}) then "${oldText.slice(0, 400)}" axe ${aAxe.map((v) => v.id)} overflow ${aOver}`);
  } else console.log(`✓ Check a backup compares its family wall and timeline with the copies in use: the fresh zip matches; an older one names who was added and who is gone (axe clean at 375px)`);
}

// L54: the backup's family wall goes into its editor, where the checks run; nothing is saved
{
  const pick = page.getByLabel(/^Check a backup/);
  const result = page.locator("[data-backup-result]");
  const zipBuf = await (await page.request.get(`${BASE}/writers-room/backup`)).body();
  await pick.setInputFiles({ name: "sojourner-library-backup.zip", mimeType: "application/zip", buffer: zipBuf });
  await result.locator("[data-backup-atlas-edit]").first().waitFor({ timeout: 10000 }).catch(() => {});
  const editButtons = await result.locator("[data-backup-atlas-edit]").count();
  await result.locator("[data-backup-atlas-edit='lineage']").click().catch(() => {});
  await page.waitForURL(/\/writers-room\/atlas/, { timeout: 15000 }).catch(() => {});
  await page.locator("[data-atlas-from-backup]").waitFor({ timeout: 10000 }).catch(() => {});
  const fromNote = await page.locator("[data-atlas-from-backup]").innerText().catch(() => "");
  const focusNote = await page.evaluate(() => document.activeElement?.hasAttribute("data-atlas-from-backup") ?? false);
  const lineageStatus = await page.locator("section[aria-labelledby='lineage-doc'] [role=status][aria-live=polite]").innerText().catch(() => "");
  const timelineNote = await page.locator("section[aria-labelledby='timeline-doc'] [data-atlas-from-backup]").count();
  const left = await page.evaluate(() => sessionStorage.getItem("soj:atlas-from-backup"));
  const inAddress = /lineage|people|Placeholder/.test(new URL(page.url()).search);
  await page.evaluate(axeSource);
  const eAxe = (await page.evaluate(async () => await axe.run({ include: [["#main"]] }, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const eOver = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (editButtons !== 2 || !/^This is the family wall from your backup made \d{4}-\d{2}-\d{2}\. Check it below/.test(fromNote) || !focusNote
    || !/Checks out — 7 people\./.test(lineageStatus) || timelineNote !== 0 || left !== null || inAddress || eAxe.length || eOver > 0) {
    failures++; console.log(`✗ Backup → family wall editor: ${editButtons} buttons, note "${fromNote.slice(0, 120)}", focus ${focusNote}, status "${lineageStatus}", timeline note ${timelineNote}, left ${left === null ? "none" : "some"}, axe ${eAxe.map((v) => v.id)} overflow ${eOver}`);
  } else console.log(`✓ Check a backup puts its family wall into the editor, which says where it came from and checks it (7 people); taken once, nothing saved (axe clean at 375px)`);
  await page.goto(`${BASE}/writers-room`);
}

// L55: a pitch kit changed since the backup goes into its work's kit editor, where the kit's checks run; nothing is saved
{
  const pick = page.getByLabel(/^Check a backup/);
  const result = page.locator("[data-backup-result]");
  const { crc32 } = await import("node:zlib");
  const oldKit = { slug: "placeholder-work-two", isPlaceholder: true, logline: "QA placeholder logline from an older backup.",
    synopsis: "Placeholder synopsis.", themes: ["Placeholder theme"], comparables: [], audience: "", formats: [],
    sample: "Placeholder excerpt.", authorNote: "Placeholder note from the author.", contact: "" };
  const files = [["README.txt", "The Sojourner Library — backup\nAll works by Itumeleng Ntseng. Exported 2026-01-02T10:00:00.000Z.\n"],
    ["manuscripts/placeholder-work-two.md", "# Placeholder Work Two\n\n## Chapter 1\n\nPlaceholder words.\n"],
    ["library/pitch-kits.json", JSON.stringify([oldKit, { ...oldKit, slug: "qa-gone-work", logline: "QA placeholder." }])]].map(([n, d]) => [Buffer.from(n), Buffer.from(d)]);
  const locals = [], centrals = [];
  let off = 0;
  for (const [n, d] of files) {
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc32(d), 14);
    h.writeUInt32LE(d.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc32(d), 16);
    c.writeUInt32LE(d.length, 20); c.writeUInt32LE(d.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    locals.push(h, n, d); centrals.push(c, n); off += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  await pick.setInputFiles({ name: "older-kit-backup.zip", mimeType: "application/zip", buffer: Buffer.concat([...locals, cd, end]) });
  await result.locator("[data-backup-kits]").waitFor({ timeout: 10000 }).catch(() => {});
  const kitsText = await result.locator("[data-backup-kits]").innerText().catch(() => "");
  const kitButtons = await result.locator("[data-backup-kit-edit]").count();
  await page.evaluate(axeSource);
  const kAxe = (await page.evaluate(async () => await axe.run({ include: [["[data-backup-check]"]] }, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  await result.locator("[data-backup-kit-edit='placeholder-work-two']").click().catch(() => {});
  await page.waitForURL(/\/pitch-room\/placeholder-work-two\/edit/, { timeout: 15000 }).catch(() => {});
  await page.locator("[data-kit-from-backup]").waitFor({ timeout: 10000 }).catch(() => {});
  const fromNote = await page.locator("[data-kit-from-backup]").innerText().catch(() => "");
  const focusNote = await page.evaluate(() => document.activeElement?.hasAttribute("data-kit-from-backup") ?? false);
  const logline = await page.locator("textarea[name=logline]").inputValue().catch(() => "");
  const left = await page.evaluate(() => sessionStorage.getItem("soj:kit-from-backup"));
  const inAddress = /logline|QA/.test(new URL(page.url()).search);
  await page.evaluate(axeSource);
  const eAxe = (await page.evaluate(async () => await axe.run({ include: [["#main"]] }, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const eOver = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await page.getByRole("button", { name: "Put back the kit in use" }).click().catch(() => {});
  const putBack = await page.locator("textarea[name=logline]").inputValue().catch(() => "");
  if (kitButtons !== 1 || !/Placeholder Work Two \(changed since\): Put in the kit editor/.test(kitsText) || !/qa-gone-work \(not in use now\): its work isn.t on the shelves/.test(kitsText)
    || !/^This is the pitch kit from your backup made 2026-01-02\. Check it below/.test(fromNote) || !/It passes the kit.s checks\./.test(fromNote) || !focusNote
    || logline !== oldKit.logline || /QA placeholder logline/.test(putBack) || left !== null || inAddress || kAxe.length || eAxe.length || eOver > 0) {
    failures++; console.log(`✗ Backup → kit editor: ${kitButtons} buttons "${kitsText.slice(0, 200)}", note "${fromNote.slice(0, 160)}", focus ${focusNote}, logline "${logline.slice(0, 60)}", put back "${putBack.slice(0, 60)}", left ${left === null ? "none" : "some"}, axe ${kAxe.map((v) => v.id)} ${eAxe.map((v) => v.id)} overflow ${eOver}`);
  } else console.log(`✓ Check a backup puts a pitch kit changed since into its kit editor, which says where it came from and that it passes the kit's checks; a kit whose work is gone says shelve it first; taken once, nothing saved (axe clean at 375px)`);
  await page.goto(`${BASE}/writers-room`);
}

// L56: the kit and atlas editors say "Unsaved changes" and ask before the page is left; saved or untouched, they don't
{
  const asked = [];
  const onDialog = async (d) => { asked.push(d.type()); await d.accept().catch(() => {}); };
  page.on("dialog", onDialog);
  await page.goto(`${BASE}/pitch-room/placeholder-work-one/edit`, { waitUntil: "networkidle" });
  const before = await page.locator("[data-unsaved]").count();
  await page.locator("textarea[name=synopsis]").fill("QA placeholder synopsis, changed and never saved.");
  await page.locator("[data-unsaved]").waitFor({ timeout: 5000 }).catch(() => {});
  const kitNote = await page.locator("[data-unsaved]").innerText().catch(() => "");
  await page.evaluate(axeSource);
  const uAxe = (await page.evaluate(async () => await axe.run({ include: [["#main"]] }, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  await page.goto(`${BASE}/writers-room/atlas`, { waitUntil: "networkidle" }).catch(() => {});
  const kitAsked = asked.filter((t) => t === "beforeunload").length;
  const atlasBefore = await page.locator("section[aria-labelledby='timeline-doc'] [data-unsaved]").count();
  const tl = page.locator("section[aria-labelledby='timeline-doc']");
  await tl.getByRole("button", { name: "Whole file (JSON)" }).click().catch(() => {});
  const area = tl.locator("textarea[name=body]");
  const orig = await area.inputValue().catch(() => "");
  await area.fill(orig.replace("{", "{ ")).catch(() => {});
  const atlasNote = await tl.locator("[data-unsaved]").innerText().catch(() => "");
  await tl.getByRole("button", { name: "Undo my changes" }).click().catch(() => {});
  const atlasAfterUndo = await tl.locator("[data-unsaved]").count();
  await page.goto(`${BASE}/writers-room`, { waitUntil: "networkidle" }).catch(() => {});
  page.off("dialog", onDialog);
  if (before !== 0 || kitNote !== "Unsaved changes (this preview can't save them)" || kitAsked !== 1 || atlasBefore !== 0
    || !/^Unsaved changes/.test(atlasNote) || atlasAfterUndo !== 0 || asked.length !== 1 || uAxe.length) {
    failures++; console.log(`✗ Unsaved changes: kit before ${before}, note "${kitNote}", asked ${JSON.stringify(asked)}, atlas before ${atlasBefore}, note "${atlasNote}", after undo ${atlasAfterUndo}, axe ${uAxe.map((v) => v.id)}`);
  } else console.log(`✓ The kit and atlas editors say "Unsaved changes" and ask before the page is left; untouched or undone, they let it go (axe clean at 375px)`);
}

// L57: "Shelve a manuscript" says "Unsaved changes" for text not yet shelved and asks before the page is left;
// untouched or cleared, it lets the page go
{
  const asked = [];
  const onDialog = async (d) => { asked.push(d.type()); await d.accept().catch(() => {}); };
  page.on("dialog", onDialog);
  await page.goto(`${BASE}/writers-room`, { waitUntil: "networkidle" });
  const box = page.locator("section[aria-labelledby='import']");
  const before = await box.locator("[data-unsaved]").count();
  const md = "# QA Placeholder Shelving\n\n## Placeholder chapter\n\nPlaceholder text, never shelved.";
  await box.locator("textarea[name=manuscript]").fill(md);
  await box.locator("[data-unsaved]").waitFor({ timeout: 5000 }).catch(() => {});
  const note = await box.locator("[data-unsaved]").innerText().catch(() => "");
  await page.evaluate(axeSource);
  const mAxe = (await page.evaluate(async () => await axe.run({ include: [["section[aria-labelledby='import']"]] }, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  await box.getByRole("button", { name: "Clear the box" }).click().catch(() => {});
  const cleared = (await box.locator("textarea[name=manuscript]").inputValue().catch(() => "x")) === "" && (await box.locator("[data-unsaved]").count()) === 0;
  await page.goto(`${BASE}/writers-room/atlas`, { waitUntil: "networkidle" }).catch(() => {});
  const askedCleared = asked.length;
  await page.goto(`${BASE}/writers-room`, { waitUntil: "networkidle" });
  await page.locator("section[aria-labelledby='import'] textarea[name=manuscript]").fill(md);
  await page.locator("section[aria-labelledby='import'] [data-unsaved]").waitFor({ timeout: 5000 }).catch(() => {});
  await page.goto(`${BASE}/writers-room/atlas`, { waitUntil: "networkidle" }).catch(() => {});
  await page.goto(`${BASE}/writers-room`, { waitUntil: "networkidle" }).catch(() => {});
  page.off("dialog", onDialog);
  if (before !== 0 || note !== "Unsaved changes (this preview can't save them)" || !cleared || askedCleared !== 0
    || asked.length !== 1 || asked[0] !== "beforeunload" || mAxe.length) {
    failures++; console.log(`✗ Shelve a manuscript, unsaved: before ${before}, note "${note}", cleared ${cleared}, asked ${JSON.stringify(asked)} (${askedCleared} after clearing), axe ${mAxe.map((v) => v.id)}`);
  } else console.log(`✓ "Shelve a manuscript" says "Unsaved changes" and asks before the page is left; untouched or cleared, it lets the page go (axe clean at 375px)`);
}

// QA5: the re-import preview with a title already on the shelves, the glance tiles, the
// end-of-chapter card on the last chapter, and "Recently returned" on the card.
for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  errors.length = 0;
  await page.goto(`${BASE}/writers-room`);
  await page.locator('textarea[name="manuscript"]').fill("# Placeholder Work One\n\n## Chapter 1\n\nPlaceholder text for the QA sweep.\n\n## A new chapter\n\nMore placeholder text.");
  await page.getByRole("region", { name: "Import preview" }).waitFor();
  await axeCheck(`${width}px writer's room re-import preview + glance tiles`);
  // QA71 (C221): re-importing over a placeholder says Save makes it your own words.
  if (!(await page.getByRole("region", { name: "Import preview" }).getByText("Saving marks it as your own words — it stops being a placeholder.", { exact: false }).count())) { failures++; console.log(`✗ ${width}px import preview without the own-words line`); }
  // QA69 (C215): the glance counts the placeholder works (all of them in preview) and leads to the shelf list; QA70 (C219): one to three are named.
  if (!(await page.locator("dl div", { has: page.locator("dt", { hasText: "Still placeholder" }) }).locator("a[href='#shelves']", { hasText: /^(Placeholder Work \w+(, Placeholder Work \w+)*( and Placeholder Work \w+)?|works?) waits? for your manuscripts?$/ }).count())) { failures++; console.log(`✗ ${width}px writer's room glance without the Still placeholder tile`); }
  else console.log(`✓ ${width}px writer's room glance counts placeholder works`);
  // QA70 (C218): a placeholder work's "replace with your manuscript" opens the import form with its title filled in.
  {
    const link = page.locator("a[href*='replace=']", { hasText: "replace with your manuscript" }).first();
    if (!(await link.count())) { failures++; console.log(`✗ ${width}px writer's room: no 'replace with your manuscript' link`); }
    else {
      await link.click();
      await page.waitForURL(/replace=placeholder-work-/);
      const val = await page.locator('input[name="title"]').inputValue();
      const note = await page.getByRole("status").filter({ hasText: "Nothing changes until you save" }).count();
      if (!/^Placeholder Work /.test(val) || !note) { failures++; console.log(`✗ ${width}px replace: title '${val}', note ${note}`); }
      else { await axeCheck(`${width}px writer's room replacing a placeholder`); console.log(`✓ ${width}px replace with your manuscript fills in '${val}'`); }
    }
  }

  errors.length = 0;
  await page.goto(`${BASE}/works/placeholder-work-one/read?ch=2`);
  await page.getByRole("region", { name: "End of the chapter" }).waitFor();
  await axeCheck(`${width}px reading room end-of-chapter card`);
  // QA55 (C174): if the end card says how long the book was read, it's in the ledger's form (short sweep sessions may hold no active time).
  {
    const spent = await page.getByRole("region", { name: "End of the chapter" }).getByText(/^You've spent /).allTextContents();
    if (spent.length && !/^You've spent (under a minute|\d+ (h|min)( \d+ min)?) reading this book$/.test(spent[0])) { failures++; console.log(`✗ ${width}px end card: '${spent[0]}'`); }
  }
}
{
  await page.setViewportSize({ width: 375, height: 900 });
  errors.length = 0;
  await page.goto(`${BASE}/works/placeholder-work-one`);
  await page.getByRole("button", { name: "Return to shelf" }).click();
  await page.getByRole("button", { name: "Return to shelf" }).waitFor({ state: "detached" });
  await page.goto(`${BASE}/card`);
  await page.getByRole("region", { name: "Recently returned" }).waitFor();
  await axeCheck("card with recently returned");
}

// C30: "Skip to the text" reaches the chapter text by keyboard, and the focus ring is timber on sepia/light.
await page.goto(`${BASE}/works/placeholder-work-one`);
if (await page.getByRole("button", { name: "Borrow this work" }).count()) {
  await page.getByRole("button", { name: "Borrow this work" }).click();
  await page.getByRole("link", { name: /^Start reading/ }).waitFor();
}
for (const theme of ["dark", "sepia", "light"]) {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(`${BASE}/works/placeholder-work-one/read?ch=1`);
  await page.evaluate((t) => localStorage.setItem("soj:reader-settings", JSON.stringify({ theme: t, fontSize: 19 })), theme);
  await page.reload();
  await page.waitForTimeout(300);
  let reached = false;
  for (let i = 0; i < 4 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = await page.evaluate(() => document.activeElement?.textContent?.trim() === "Skip to the text");
  }
  if (reached) await page.keyboard.press("Enter");
  const got = await page.evaluate(() => {
    const el = document.activeElement;
    return { id: el?.id ?? "", ring: el ? getComputedStyle(el).outlineColor : "", style: el ? getComputedStyle(el).outlineStyle : "" };
  });
  const want = theme === "dark" ? "rgb(242, 197, 124)" : "rgb(107, 68, 40)";
  const ok = reached && got.id === "chapter-text" && got.ring === want && got.style !== "none";
  if (!ok) failures++;
  console.log(`${ok ? "✓" : "✗"} skip to the text + focus ring (${theme})${ok ? "" : ` — reached=${reached} ${JSON.stringify(got)}`}`);
}

// QA6: the work page with read ticks (sessions in the cookie) at both widths.
for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  errors.length = 0;
  await ctx.addCookies([{ name: "soj_preview_sessions", value: encodeURIComponent(JSON.stringify([{ id: "qa-t", slug: "placeholder-work-one", position: 1, wordsRead: 99999, activeMs: 600000, endedAt: Date.now() - 60000 }])), url: BASE }]);
  await page.goto(`${BASE}/works/placeholder-work-one`);
  await page.getByText(/✓\s*read/).first().waitFor();
  await axeCheck(`${width}px work page with read ticks`);
}

// C49: the loan desk's "Continue at <chapter>" line (book out, read partway into chapter 2).
for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  errors.length = 0;
  await page.goto(`${BASE}/works/placeholder-work-one`);
  const borrow = page.getByRole("button", { name: "Borrow this work" });
  if (await borrow.count()) {
    await borrow.click();
    await page.getByRole("button", { name: "Return to shelf" }).waitFor();
  }
  await ctx.addCookies([{ name: "soj_preview_sessions", value: encodeURIComponent(JSON.stringify([{ id: "qa-c", slug: "placeholder-work-one", position: 2, wordsRead: 50, activeMs: 600000, endedAt: Date.now() - 60000 }])), url: BASE }]);
  await page.goto(`${BASE}/works/placeholder-work-one`);
  await page.getByText("Continue at").first().waitFor();
  await axeCheck(`${width}px work page with Continue at`);
}

// C58: the family wall with a name typed into "Find a person".
for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  errors.length = 0;
  await page.goto(`${BASE}/lineage`);
  await page.fill("#find-person", "placeholder");
  await page.getByRole("status").filter({ hasText: /match/ }).waitFor();
  await axeCheck(`${width}px family wall with Find a person`);
}

// C59: the timeline with "Find an event" typed.
for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  errors.length = 0;
  await page.goto(`${BASE}/timeline`);
  await page.fill("#find-event", "placeholder");
  await page.getByRole("status").filter({ hasText: /match/ }).waitFor();
  await axeCheck(`${width}px timeline with Find an event`);
}

// C64: "Hold the covers still" — the covers stop moving, and stay still after a reload.
{
  await page.setViewportSize({ width: 375, height: 900 });
  errors.length = 0;
  await page.goto(`${BASE}/`);
  await page.getByRole("button", { name: "Hold the covers still" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Covers held still" }).waitFor();
  const still = await page.evaluate(() => getComputedStyle(document.querySelector(".scene-cover .scene-harlem")).animationName === "none");
  if (!still) { failures++; console.log("✗ covers held still after reload"); }
  await axeCheck("375px front hall with the covers held still");
  await page.getByRole("button", { name: "Covers held still" }).click();
}

// C52: the reading room's Contents open with "Go to your bookmark" (book out from the C49 check; bookmark in chapter 2).
{
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(`${BASE}/works/placeholder-work-one/read?ch=2`);
  await page.getByRole("button", { name: "Bookmark here" }).click();
  await page.waitForTimeout(800);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    errors.length = 0;
    await page.goto(`${BASE}/works/placeholder-work-one/read?ch=1`);
    await page.getByText("Contents", { exact: true }).click();
    await page.getByRole("link", { name: /Go to your bookmark/ }).waitFor();
    await axeCheck(`${width}px reading room Contents with Go to your bookmark`);
  }
}

// C41: the ledger with a book read to the end (a session through the last chapter, just now — during the open loan, C97).
for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  errors.length = 0;
  await ctx.addCookies([{ name: "soj_preview_sessions", value: encodeURIComponent(JSON.stringify([{ id: "qa-f", slug: "placeholder-work-one", position: 6, wordsRead: 99999, activeMs: 600000, endedAt: Date.now() - 1000 }])), url: BASE }]);
  await page.goto(`${BASE}/ledger`);
  await page.getByRole("region", { name: "Read to the end" }).waitFor();
  await axeCheck(`${width}px ledger with a finished book`);
}

// QA20: the librarian's "How long is left in this book?" chip (a bookmark is set by the sweeps above),
// and "Finished" beside a returned book read to the end on the card (C70).
for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  errors.length = 0;
  await page.goto(`${BASE}/works/placeholder-work-one`);
  const chip = page.getByRole("button", { name: "How long is left in this book?" });
  if (await chip.count()) {
    await chip.click();
    await page.getByText(/to finish at your pace/).first().waitFor();
    await axeCheck(`${width}px work page with the book-left question answered`);
  } else {
    console.log(`✗ ${width}px work page: no "How long is left in this book?" chip with a bookmark`);
    failures++;
  }
}
{
  await page.setViewportSize({ width: 375, height: 900 });
  errors.length = 0;
  await page.goto(`${BASE}/works/placeholder-work-one`);
  if (await page.getByRole("button", { name: "Return to shelf" }).count()) {
    await page.getByRole("button", { name: "Return to shelf" }).click();
    await page.getByRole("button", { name: "Return to shelf" }).waitFor({ state: "detached" });
  }
  await page.goto(`${BASE}/card`);
  await page.getByRole("region", { name: "Recently returned" }).getByText(/^Finished /).waitFor();
  await axeCheck("card with a finished book in recently returned");
  // QA26 (C88): the front desk counts the books read to the end and leads to that shelf.
  if (!(await page.getByText(/books? read to the end/).count()) || !(await page.locator("a[href='/ledger#finished']", { hasText: "Read to the end" }).count())) { failures++; console.log("✗ card: no 'read to the end' line"); }
  // QA25 (C84): the finished book offers its notes; in preview the file is built in the browser.
  const notesBtn = page.getByRole("region", { name: "Recently returned" }).getByRole("button", { name: /Notes for this book/ });
  if (!(await notesBtn.count())) { failures++; console.log("✗ card: no Notes for this book beside the finished returned book"); }
  else {
    const [dl] = await Promise.all([page.waitForEvent("download"), notesBtn.first().click()]);
    if (!/^sojourner-notes-placeholder-work-one-\d{4}-\d{2}-\d{2}\.md$/.test(dl.suggestedFilename())) { failures++; console.log(`✗ card notes download named ${dl.suggestedFilename()}`); }
    else console.log("✓ card: Notes for this book downloads " + dl.suggestedFilename());
    // QA28 (C94): a finished book's notes carry its Finished line under the byline.
    const md = readFileSync(await dl.path(), "utf8");
    if (md.includes("## Placeholder Work One") && !/^Finished .+ · read (in a day|over \d+ days)$/m.test(md)) { failures++; console.log("✗ card notes file: no Finished line for the finished book"); }
    else console.log(`✓ card notes file ${md.includes("## Placeholder Work One") ? "has the Finished line" : "(no notes in this book yet)"}`);
  }
  // QA28 (C93): the Finished mark says how long it took.
  if (!(await page.getByRole("region", { name: "Recently returned" }).getByText(/· read (in a day|over \d+ days)/).count())) { failures++; console.log("✗ card: Recently returned Finished mark without how long it took"); }
  // QA55 (C173): a returned book read in says for how long on its stamp line (a sweep's short sessions may hold no active time, so only the form is required).
  {
    const back = page.getByRole("region", { name: "Recently returned" });
    const n = await back.getByText(/ · read for /).count();
    if (n && !(await back.getByText(/ · read for (under a minute|\d+ (h|min))/).count())) { failures++; console.log("✗ card: Recently returned 'read for' is malformed"); }
    else console.log(`✓ card: Recently returned ${n ? "says how long the book was read" : "(no active time yet — no 'read for')"}`);
  }
  // QA28 (C92): with the book back on the shelf, the ledger's Read to the end offers Borrow again.
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    errors.length = 0;
    await page.goto(`${BASE}/ledger`);
    if (!(await page.getByRole("region", { name: "Read to the end" }).getByRole("link", { name: /Borrow again/ }).count())) { failures++; console.log(`✗ ${width}px ledger Read to the end without Borrow again`); }
    await axeCheck(`${width}px ledger Read to the end with Borrow again`);
  }
  await page.setViewportSize({ width: 375, height: 900 });
}

// QA21: the halls with a book read to the end (the "read" mark and its legend, C72).
for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  errors.length = 0;
  await page.goto(`${BASE}/halls`);
  await page.getByText("marks the books you have read to the end.").waitFor();
  // QA27 (C90): the legend leads to the ledger's Read to the end shelf.
  if (!(await page.getByRole("link", { name: "read to the end" }).count())) { failures++; console.log(`✗ ${width}px halls legend without the Read to the end link`); }
  const spoken = await page.locator("a[href='/works/placeholder-work-one'] .sr-only").first().textContent();
  if (!/read this to the end on/.test(spoken ?? "")) { failures++; console.log(`✗ ${width}px halls: the finished book's spine doesn't say so to screen readers`); }
  // QA66 (C208): a spine says "You have notes in it." exactly when this browser holds notes in that book (spoken only).
  {
    const noted = await page.evaluate(() => Object.keys(localStorage).some((k) => { if (!k.startsWith("soj:ann:placeholder-work-one:")) return false; try { const v = JSON.parse(localStorage.getItem(k) ?? "{}"); return (v.notes?.length ?? 0) + (v.highlights?.length ?? 0) > 0; } catch { return false; } }));
    const sr = page.locator("a[href='/works/placeholder-work-one'] .sr-only", { hasText: / You have notes in it\.$/ });
    if (noted ? !(await appears(sr)) : await sr.count()) { failures++; console.log(`✗ ${width}px halls: Placeholder Work One's spine ${noted ? "doesn't say" : "says"} 'You have notes in it.'`); }
    else console.log(`✓ ${width}px halls: Placeholder Work One's spine ${noted ? "says it holds your notes" : "is silent on notes (none)"}`);
    // QA68 (C213): with a noted book on the page, the legend says so (spoken only).
    if (noted && !(await appears(page.locator("[data-spine-notes-legend].sr-only", { hasText: "Books holding your notes say so when read aloud." })))) { failures++; console.log(`✗ ${width}px halls legend without the spoken notes line`); }
  }
  await axeCheck(`${width}px halls with a book read to the end`);
}

// QA22: borrow again → the card's "left in this book" line (C74), and the end-of-book card with the
// Finished stamp (C75; the sessions cookie above has the last chapter read through).
{
  await page.setViewportSize({ width: 375, height: 900 });
  errors.length = 0;
  await page.goto(`${BASE}/works/placeholder-work-one`);
  if (await page.getByRole("button", { name: "Borrow this work" }).count()) {
    await page.getByRole("button", { name: "Borrow this work" }).click();
    await page.getByRole("link", { name: /Start reading|Open the reading room|Resume at your bookmark/ }).waitFor();
  }
  await page.goto(`${BASE}/card`);
  await page.getByRole("region", { name: "On loan now" }).getByText(/left in this book|At the end of this book/).first().waitFor();
  await axeCheck("card with time left in the book on loan");
}
for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  errors.length = 0;
  await page.goto(`${BASE}/works/placeholder-work-one/read?ch=6`);
  await page.getByRole("region", { name: "End of the chapter" }).getByText(/^Finished /).waitFor();
  // QA26 (C87): how long the book took, under the stamp.
  if (!(await page.getByRole("region", { name: "End of the chapter" }).getByText(/^Read (in a day|over \d+ days)$/).count())) { failures++; console.log(`✗ ${width}px end-of-book card without how long it took`); }
  await axeCheck(`${width}px end-of-book card with the Finished stamp`);
}

// QA23: with the book on loan again (QA22) and a bookmark, the work page desk, the ledger and the
// halls spine all say how long is left in the book (C77–C79).
for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  errors.length = 0;
  await page.goto(`${BASE}/works/placeholder-work-one`);
  await page.getByText(/left in this book|At the end of this book/).first().waitFor();
  await axeCheck(`${width}px work page desk with time left in the book`);
  errors.length = 0;
  await page.goto(`${BASE}/ledger`);
  await axeCheck(`${width}px ledger with a book on loan`);
  errors.length = 0;
  await page.goto(`${BASE}/halls`);
  const spoken = await page.locator("a[href='/works/placeholder-work-one'] .sr-only").first().textContent();
  if (!/On loan to you, due .+; (about .+ left in this book|at the end of this book)\./.test(spoken ?? "")) { failures++; console.log(`✗ ${width}px halls: the spine on loan doesn't say the time left (${spoken})`); }
  // QA45 (C144): this run's loan was taken out within the hour — the spine says so.
  if (!/ Just borrowed, .+\./.test(spoken ?? "")) { failures++; console.log(`✗ ${width}px halls: the spine on loan doesn't say just borrowed (${spoken})`); }
  await axeCheck(`${width}px halls with the time left spoken on a spine`);
}

// C83: borrow a second book for an hour — due within the day and NOT the Continue reading book —
// so the front hall shows its "Due back soon" slip to the sweep below.
{
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(`${BASE}/works/placeholder-work-two`);
  if (await page.getByRole("button", { name: "Borrow this work" }).count()) {
    await page.getByRole("radio", { name: "An hour" }).check();
    await page.getByRole("button", { name: "Borrow this work" }).click();
    await page.getByRole("link", { name: /Start reading|Open the reading room|Resume at your bookmark/ }).waitFor();
  }
}

// QA24: the front hall's due-soon slip with the time left in the book (C80 — the slip must show now, C83),
// and the work page's finished stamp leading to the ledger's Read to the end shelf (C82).
for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  errors.length = 0;
  await page.goto(`${BASE}/`);
  const slip = page.getByRole("complementary", { name: "Due back soon" });
  if (!(await slip.count())) { failures++; console.log(`✗ ${width}px front hall: no due-soon slip for the book due within the hour`); }
  else {
    if (!(await slip.getByRole("link", { name: "Placeholder Work Two" }).count())) { failures++; console.log(`✗ ${width}px due-soon slip doesn't list the book due within the hour`); }
    if (!(await slip.getByText(/left in this book|At the end of this book/).count())) { failures++; console.log(`✗ ${width}px due-soon slip without the time left in the book`); }
    // QA31 (C101): each slip line offers Renew → the work's loan desk.
    if (!(await slip.locator("a[href='/works/placeholder-work-two#desk']").getByText("Renew").count())) { failures++; console.log(`✗ ${width}px due-soon slip without Renew to the loan desk`); }
  }
  // QA29 (C95): the Continue reading card adds the time left in the book.
  if (!(await page.getByRole("region", { name: "Continue reading" }).getByText(/left in this book|at the end of this book/).count())) { failures++; console.log(`✗ ${width}px Continue reading card without the time left in the book`); }
  await axeCheck(`${width}px front hall with the due-soon slip`);
  // QA29 (C96): the front desk marks the loan due back within the hour.
  errors.length = 0;
  await page.goto(`${BASE}/card`);
  if (!(await page.getByRole("region", { name: "On loan now" }).getByText("Due soon").count())) { failures++; console.log(`✗ ${width}px card: no Due soon mark on the loan due within the hour`); }
  // QA30 (C100): the due-soon loan's Renew leads to its loan desk.
  const renew = page.getByRole("region", { name: "On loan now" }).getByRole("link", { name: /^Renew/ });
  if (!(await renew.count())) { failures++; console.log(`✗ ${width}px card: no Renew on the Due soon loan`); }
  await axeCheck(`${width}px card with a Due soon mark`);
  if (await renew.count()) {
    errors.length = 0;
    await renew.first().click();
    await page.waitForURL(/\/works\/placeholder-work-two#desk$/);
    await page.getByRole("button", { name: "Renew" }).waitFor();
    // QA33 (C107): the slip calls out the loan's last hour.
    if (!(await page.getByText("Due back within the hour").count())) { failures++; console.log(`✗ ${width}px work page slip without "Due back within the hour"`); }
    await axeCheck(`${width}px card Renew → the work's loan desk`);
  }
  // QA30 (C99): the halls spine of the loan due within the hour says so.
  errors.length = 0;
  await page.goto(`${BASE}/halls`);
  const soonSpine = await page.locator("a[href='/works/placeholder-work-two'] .sr-only").first().textContent();
  if (!/due back within the day/.test(soonSpine ?? "")) { failures++; console.log(`✗ ${width}px halls: the due-soon spine doesn't say so (${soonSpine})`); }
  // QA31 (C103): the due-soon band has its legend while one shows.
  if (!(await page.getByText(/marks books due back within the day/).count())) { failures++; console.log(`✗ ${width}px halls: no legend for the due-soon band`); }
  await axeCheck(`${width}px halls with a due-soon band`);
  errors.length = 0;
  await page.goto(`${BASE}/works/placeholder-work-one`);
  // QA26 (C86): the stamp says how long the book took.
  if (!(await page.getByRole("link", { name: /You finished this · .+ · read (in a day|over \d+ days)/ }).count())) { failures++; console.log(`✗ ${width}px work page finished stamp without how long it took`); }
  await page.getByRole("link", { name: /You finished this/ }).click();
  await page.waitForURL(/\/ledger#finished$/);
  await page.getByRole("heading", { name: "Read to the end" }).waitFor();
  // QA30 (C98): history titles lead to their work pages.
  if (!(await page.getByRole("region", { name: "Borrowing history" }).getByRole("link", { name: "Placeholder Work One" }).count())) { failures++; console.log(`✗ ${width}px ledger Borrowing history titles aren't links`); }
  // QA29 (C97): the loan during which the book was finished carries the stamp in Borrowing history.
  if (!(await page.getByRole("region", { name: "Borrowing history" }).getByText(/^Finished /).count())) { failures++; console.log(`✗ ${width}px ledger Borrowing history without the Finished stamp`); }
  // QA27 (C89, C91): the shelf offers each book's notes, and the top tile counts the finished books.
  if (!(await page.getByRole("region", { name: "Read to the end" }).getByRole("button", { name: /Notes for this book/ }).count())) { failures++; console.log(`✗ ${width}px ledger Read to the end without Notes for this book`); }
  if (!(await page.locator("a[href='#finished']").count())) { failures++; console.log(`✗ ${width}px ledger without the Read to the end tile`); }
  // QA25 (C85): the finished book says how long it took.
  if (!(await page.getByText(/· read (in a day|over \d+ days)/).count())) { failures++; console.log(`✗ ${width}px ledger Read to the end without how long it took`); }
  await axeCheck(`${width}px finished stamp → ledger Read to the end`);
}

// QA31 (C102): the reading room says the loan is due back within the hour, linking to the desk.
// Run after the front-hall sweep: opening the book makes it the Continue reading book,
// which then (rightly, C42) leaves the Due back soon slip.
for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  errors.length = 0;
  await page.goto(`${BASE}/works/placeholder-work-two/read`);
  const dueLine = page.getByText(/^Due back at \d\d:\d\d ·/);
  try { await dueLine.waitFor({ timeout: 5000 }); } catch { failures++; console.log(`✗ ${width}px reading room: no "Due back at" line for the loan due within the hour`); }
  if (!(await page.locator("main a[href='/works/placeholder-work-two#desk']").getByText("renew at the desk").count())) { failures++; console.log(`✗ ${width}px reading room: the due line doesn't link to the loan desk`); }
  await axeCheck(`${width}px reading room with the due-within-the-hour line`);
}

// QA32 (C104–C106): use every renewal on the hour loan, then the front desk and the reading room
// say "no renewals left" instead of sending the reader to renew.
{
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(`${BASE}/works/placeholder-work-two#desk`);
  for (let i = 0; i < 3; i++) {
    const btn = page.getByRole("button", { name: "Renew", exact: true });
    if (!(await btn.isEnabled())) break;
    await btn.click();
    await page.getByText(/^(\d renewals? left|No renewals left)$/).filter({ hasText: i === 2 ? "No renewals left" : `${2 - i} renewal` }).waitFor({ timeout: 10000 }).catch(() => {});
  }
  if (await page.getByRole("button", { name: "Renew", exact: true }).isEnabled()) { failures++; console.log("✗ the desk still offers Renew after three renewals"); }
  // QA34 (C110): the desk explains the greyed-out Renew.
  if (!(await page.getByText(/^No renewals left — return it by .+ and borrow it again; your bookmark is kept\.$/).count())) { failures++; console.log("✗ the desk doesn't explain a spent loan"); }
  // QA37 (C121): the line under the title says the book is out and leads to the desk.
  if (!(await page.locator("a[href='#desk']", { hasText: /On loan to you · due / }).count())) { failures++; console.log("✗ work page without the On loan to you line"); }
  // QA44 (C140): this run's loan was taken out within the hour — the line leads with "Just borrowed ·", stamp spoken.
  if (!(await page.locator("a[href='#desk']", { hasText: /^Just borrowed.* · On loan to you · due / }).locator(".sr-only", { hasText: /^Just borrowed, / }).count())) { failures++; console.log("✗ work page On loan line without Just borrowed"); }
  await axeCheck("375px work page desk with no renewals left");
}
for (const width of WIDTHS) {
  await page.setViewportSize({ width, height: 900 });
  errors.length = 0;
  await page.goto(`${BASE}/card`);
  const onLoan = page.getByRole("region", { name: "On loan now" });
  if (!(await onLoan.getByText(/No renewals left — return by /).count())) { failures++; console.log(`✗ ${width}px card: no "No renewals left" on the spent loan`); }
  if (await onLoan.locator("a[href='/works/placeholder-work-two#desk']").count()) { failures++; console.log(`✗ ${width}px card: still offers Renew on the spent loan`); }
  // QA43 (C137): this run's loans were taken out within the hour.
  if (!(await onLoan.locator(".sr-only", { hasText: /^Just borrowed, / }).count())) { failures++; console.log(`✗ ${width}px card: no "Just borrowed" on a loan taken out this hour`); }
  // QA46 (C148): with two or more fresh loans, the line under the heading counts them.
  if ((await onLoan.locator(".sr-only", { hasText: /^Just borrowed, / }).count()) > 1 && !(await onLoan.getByText(/^\d+ borrowed in the last hour$/).count())) { failures++; console.log(`✗ ${width}px card: no "N borrowed in the last hour" line`); }
  // QA36 (C116): the heading carries the count.
  if (!(await page.getByRole("heading", { name: /^On loan now · \d+$/ }).count())) { failures++; console.log(`✗ ${width}px card: the On loan now heading has no count`); }
  // QA38 (C124): the book handed back earlier this run reads "Just returned", stamp kept for screen readers.
  const back = page.getByRole("region", { name: "Recently returned" });
  // QA39 (C126): with two or more lines the heading carries the count.
  if ((await back.locator("li").count()) > 1 && !(await page.getByRole("heading", { name: /^Recently returned · \d+$/ }).count())) { failures++; console.log(`✗ ${width}px card: Recently returned heading has no count`); }
  if (await back.count()) {
    if (!(await back.locator("span[aria-hidden='true']", { hasText: /^Just returned$/ }).count()) || !(await back.locator(".sr-only", { hasText: /^Just returned, / }).count())) { failures++; console.log(`✗ ${width}px card: a book returned this hour doesn't read "Just returned"`); }
  }
  await axeCheck(`${width}px card with no renewals left`);
  // QA38 (C122): the Writer's Room loans tile counts the spent hour loan as due back within the day.
  errors.length = 0;
  await page.goto(`${BASE}/writers-room`);
  // QA40 (C128): the due part sits in ember. QA43 (C139): this run's borrowing is counted.
  if (!(await page.getByText(/^\d+ open loans? · \d+ borrowed in the last hour( · \d+ returned in the last hour)? · \d+ due back within the day$/).count()) || !(await page.locator("dd span.text-ember", { hasText: /^ · \d+ due back within the day$/ }).count())) { failures++; console.log(`✗ ${width}px Writer's Room loans tile doesn't count the loans due back within the day (${await page.locator("dd", { hasText: /open loan/ }).first().textContent()})`); }
  // QA51 (C163): this run's borrowing shows in the Loans this month tile (a head count only).
  if (!(await page.locator("dl div", { has: page.locator("dt", { hasText: /^Loans this month$/ }) }).getByText(/^taken out in the last 30 days( · \d+ handed back before (it was|they were) due)?$/).count())) { failures++; console.log(`✗ ${width}px Writer's Room without the Loans this month tile`); }
  await axeCheck(`${width}px Writer's Room with a loan due within the day`);
  // QA33 (C108, C109): the spine says so, and the ledger's history row too.
  errors.length = 0;
  await page.goto(`${BASE}/halls`);
  const spent = await page.locator("a[href='/works/placeholder-work-two'] .sr-only").first().textContent();
  // QA36 (C118): the out legend says how many.
  if (!(await page.getByText(/marks the (book|\d+ books) out to you( \((\d+ )?just borrowed\))? — renew or return (it|them) at the/).count())) { failures++; console.log(`✗ ${width}px halls: the out legend doesn't count the books`); }
  // QA47 (C150): this run's loans were taken out within the hour, so the legend says so.
  if (!(await page.getByText(/out to you \((\d+ )?just borrowed\) — /).count())) { failures++; console.log(`✗ ${width}px halls: the out legend doesn't note the fresh loans`); }
  if (!/no renewals left/.test(spent ?? "")) { failures++; console.log(`✗ ${width}px halls: the spent loan's spine doesn't say no renewals left (${spent})`); }
  await page.goto(`${BASE}/ledger`);
  if (!(await page.getByRole("region", { name: "Borrowing history" }).getByText(/· no renewals left/).count())) { failures++; console.log(`✗ ${width}px ledger: the open loan's row doesn't say no renewals left`); }
  if (!(await page.getByRole("region", { name: "Borrowing history" }).getByText(/· [123] renewals? left/).count())) { failures++; console.log(`✗ ${width}px ledger: no open loan with renewals left`); }
  // QA39 (C127): the book handed back this run reads "Just returned" in Borrowing history, stamp kept for screen readers.
  if (!(await page.getByRole("region", { name: "Borrowing history" }).locator(".sr-only", { hasText: /^Just returned, / }).count())) { failures++; console.log(`✗ ${width}px ledger Borrowing history without "Just returned"`); }
  // QA49 (C157): the Hours per book order toggle (two or more books read this run).
  if ((await page.locator("#hours ~ table tbody tr, section[aria-labelledby='hours'] tbody tr").count()) > 1) {
    await page.goto(`${BASE}/ledger?hours=most#hours`);
    if (!(await page.getByRole("navigation", { name: "Order hours per book" }).getByRole("link", { name: "Most hours" }).getAttribute("aria-current"))) { failures++; console.log(`✗ ${width}px ledger: Most hours order not current`); }
    // QA50 (C160, C158): the bars show under Most hours; history links keep the order.
    if (!(await page.locator("section[aria-labelledby='hours'] tbody span.bg-timber[aria-hidden='true']").count())) { failures++; console.log(`✗ ${width}px ledger: no Most hours bars`); }
    if (await page.locator("a[href*='history=all']").count() && !(await page.locator("a[href='/ledger?hours=most&history=all#history']").count())) { failures++; console.log(`✗ ${width}px ledger: Show all drops the hours order`); }
    await axeCheck(`${width}px ledger ordered by most hours`);
    // QA53 (C169): the top row wears the most read mark, and only it.
    if ((await page.locator("section[aria-labelledby='hours'] tbody tr").first().locator(".sr-only", { hasText: /^your most-read book$/ }).count()) !== 1 || (await page.locator("section[aria-labelledby='hours'] tbody .sr-only", { hasText: /^your most-read book$/ }).count()) !== 1) { failures++; console.log(`✗ ${width}px ledger: Most hours top row without (only) the most read mark`); }
    // QA52 (C166): a link to order the halls the same way.
    if (!(await page.getByRole("navigation", { name: "Order hours per book" }).locator("a[href='/halls?sort=read']", { hasText: "Order the halls the same way" }).count())) { failures++; console.log(`✗ ${width}px ledger: Most hours without the link to the halls`); }
    // QA51 (C162): the halls' "Most read by you" puts the ledger's top book first on its shelf.
    const topHref = await page.locator("section[aria-labelledby='hours'] tbody tr td a").first().getAttribute("href");
    await page.goto(`${BASE}/halls?sort=read`);
    if (!(await page.getByRole("navigation", { name: "Order the shelves" }).getByRole("link", { name: "Most read by you" }).getAttribute("aria-current"))) { failures++; console.log(`✗ ${width}px halls: Most read by you order not current`); }
    if (topHref && (await page.locator(`section:has(a[href='${topHref}']) ul > li:first-child a`).first().getAttribute("href")) !== topHref) { failures++; console.log(`✗ ${width}px halls: Most read by you doesn't put ${topHref} first on its shelf`); }
    // QA53 (C167): the top book's spine says how long the reader has read in it.
    if (topHref && !/You've read for (under a minute|\d+ (h|min))/.test((await page.locator(`a[href='${topHref}'] .sr-only`).first().textContent()) ?? "")) { failures++; console.log(`✗ ${width}px halls: Most read by you spine doesn't say the time read`); }
    // QA53 (C168): the top book's hall says how many of its works the reader has read in.
    if (topHref && !(await page.locator(`section:has(a[href='${topHref}']) > p`, { hasText: /· you've read in \d+ of \d+ here$/ }).count())) { failures++; console.log(`✗ ${width}px halls: Most read by you hall line without 'read in N of M here'`); }
    // QA52 (C164): the order is explained.
    if (!(await page.getByText(/^Ordered by your own reading time; books you haven't read in keep shelf order\.$/).count())) { failures++; console.log(`✗ ${width}px halls: Most read by you without its note`); }
    await axeCheck(`${width}px halls ordered by most read`);
    // QA54 (C170): the top book's work page says how long the reader has read in it, linked to Hours per book.
    if (topHref) {
      await page.goto(`${BASE}${topHref}`);
      if (!(await page.locator("a[href='/ledger#hours']", { hasText: /^You've read for (under a minute|\d+ (h|min)).* in this book/ }).count())) { failures++; console.log(`✗ ${width}px work page without 'You've read for … in this book'`); }
      // QA56 (C177): with a minute or more read, the librarian offers "How long have I read this book?" and answers in the same figure.
      const chip = page.getByRole("button", { name: "How long have I read this book?" });
      if (await chip.count()) {
        await chip.first().click();
        const slip = page.locator("figure", { hasText: "You asked: How long have I read this book?" }).first();
        await slip.waitFor();
        if (!/^You've read for (under a minute|\d+ (h|min)( \d+ min)?) in this book so far\.$/.test(((await slip.locator("p").textContent()) ?? "").trim())) { failures++; console.log(`✗ ${width}px librarian: read-so-far answer malformed`); }
        else console.log(`✓ ${width}px librarian answers how long the book has been read`);
      }
    }
    // QA54 (C172): the front hall names the most-read book after its summary.
    // (Rows reading "under a minute" may hold no active time, so only two rows with whole minutes make it certain.)
    const timed = (await page.locator("section[aria-labelledby='hours'] tbody tr td:nth-child(2)").allTextContents()).filter((t) => /\d+ (h|min)/.test(t)).length;
    await page.goto(`${BASE}/`);
    const mostHref = (await page.locator("p", { hasText: / · most read: / }).count()) ? await page.locator("p", { hasText: / · most read: / }).locator("a").first().getAttribute("href") : null;
    if ((timed >= 2 && mostHref !== topHref) || (mostHref && mostHref !== topHref)) { failures++; console.log(`✗ ${width}px front hall '· most read' is ${mostHref}, expected ${topHref}`); }
    // QA54 (C171): if that book is out, the card's On loan now line says how long it has been read.
    await page.goto(`${BASE}/card`);
    const outLi = page.getByRole("region", { name: /^On loan now/ }).locator("li", { has: page.locator(`a[href='${topHref}']`) });
    if (topHref && (await outLi.count()) && !(await outLi.getByText(/ · read for (under a minute|\d+ (h|min))/).count())) { failures++; console.log(`✗ ${width}px card On loan now without 'read for <time>'`); }
    await page.goto(`${BASE}/ledger`);
  }
  // QA57 (C179): the sweep has left notes and highlights in this browser, so "Your notes" counts them.
  // (In preview the line is counted in the browser after hydration, so wait for it.)
  if (!(await appears(page.locator("section[aria-labelledby='export'] p", { hasText: /^You have (\d+ margin notes?|\d+ highlights?)( · \d+ highlights?)? across (\d+ books?|Placeholder Work .+)\.$/ })))) { failures++; console.log(`✗ ${width}px ledger Your notes without the count line`); }
  // QA59 (C186): the sweep's notes show beside Placeholder Work One's time in Hours per book.
  if (!(await appears(page.locator("section[aria-labelledby='hours'] tbody tr", { has: page.locator("a[href='/works/placeholder-work-one']") }).locator("td:nth-child(2)", { hasText: / · \d+ (notes?|highlights?)/ })))) { failures++; console.log(`✗ ${width}px ledger Hours per book without the notes count beside Placeholder Work One`); }
  // QA62 (C194): Borrowing history's Placeholder Work One row counts the same notes.
  if (!(await appears(page.getByRole("region", { name: "Borrowing history" }).locator("li", { has: page.locator("a[href='/works/placeholder-work-one']") }).getByText(/ · \d+ (notes?|highlights?)/)))) { failures++; console.log(`✗ ${width}px ledger Borrowing history without the notes count on Placeholder Work One`); }
  // QA63 (C198): the work page marks chapter 1, which holds the sweep's notes, as noted.
  await page.goto(`${BASE}/works/placeholder-work-one`);
  // QA64 (C200): at the last width a note in chapter 3 too, so the where-notes chip is seen both ways.
  if (width === WIDTHS[WIDTHS.length - 1]) {
    await page.evaluate(() => { if (!localStorage.getItem("soj:ann:placeholder-work-one:3")) localStorage.setItem("soj:ann:placeholder-work-one:3", JSON.stringify({ notes: [{ id: "qa3", anchor: 0, body: "QA note, chapter 3", createdAt: 1 }], highlights: [] })); });
    await page.reload();
  }
  {
    await appears(page.locator(".sr-only", { hasText: /^(you have notes here|open your notes in .+)$/ }));
    const noted = await page.locator(".sr-only", { hasText: /^(you have notes here|open your notes in .+)$/ }).count();
    const chip = await page.getByRole("button", { name: "Where are my notes?" }).count();
    if ((noted >= 2) !== (chip > 0)) { failures++; console.log(`✗ ${width}px librarian where-notes chip ${chip ? "shown" : "missing"} with notes in ${noted} chapter(s)`); }
    else console.log(`✓ ${width}px librarian where-notes chip (${noted} chapter(s) noted${chip ? ", offered" : ""})`);
  }
  if (!(await appears(page.getByRole("region", { name: "Contents" }).locator("li").first().locator(".sr-only", { hasText: /^(you have notes here|open your notes in .+)$/ })))) { failures++; console.log(`✗ ${width}px work page Contents without the noted mark on chapter 1`); }
  else console.log(`✓ ${width}px work page marks chapter 1 noted`);
  // QA64 (C201): the book is out, so chapter 1's mark opens it in the reading room.
  if (!(await page.locator("section[aria-labelledby='contents'] li").first().locator("a[href='/works/placeholder-work-one/read?ch=1']", { hasText: /open your notes in / }).count())) { failures++; console.log(`✗ ${width}px work page noted mark isn't a link to chapter 1 while the book is out`); }
  // QA63 (C199): the librarian says where the notes are — chapter 1's title among them.
  {
    // Chapter 1's own title: the first text node of its link (or of the line, when the book isn't out).
    const ch1 = await page.evaluate(() => { const span = document.querySelector("section[aria-labelledby='contents'] li span"); const el = span?.querySelector("a") ?? span; return (el?.firstChild?.textContent ?? "").trim(); });
    await page.getByLabel("Your question").first().fill("Where are my notes?");
    await page.getByRole("button", { name: "Ring the bell" }).first().click();
    const slip = page.locator("figure", { hasText: "You asked: Where are my notes?" }).first();
    await slip.waitFor();
    const answer = ((await slip.locator("p").textContent()) ?? "").trim();
    if (!/^Your notes and highlights are in .+\.$/.test(answer) || !ch1 || !answer.includes(ch1)) { failures++; console.log(`✗ ${width}px librarian 'Where are my notes?' said '${answer}' (chapter 1: '${ch1}')`); }
    else console.log(`✓ ${width}px librarian says where the notes are`);
  }
  // QA60 (C189): Placeholder Work One is on loan and holds the sweep's notes, so its On loan now line counts them.
  await page.goto(`${BASE}/card`);
  // QA65 (C203): the card says how many notes there are across the library, linking to them.
  if (!(await appears(page.locator("p", { hasText: /^You have .* across \d+ books? · see them in the ledger$/ }).locator("a[href='/ledger#export']")))) { failures++; console.log(`✗ ${width}px card without the notes line linking to the ledger`); }
  {
    const li = page.getByRole("region", { name: /^On loan now/ }).locator("li", { has: page.locator("a[href='/works/placeholder-work-one']") });
    if ((await li.count()) && !(await appears(li.getByText(/ · \d+ (notes?|highlights?)/)))) { failures++; console.log(`✗ ${width}px card On loan now without the notes count on Placeholder Work One`); }
    else console.log(`✓ ${width}px card On loan now counts the notes`);
  }
  // QA61 (C192): a returned book holding the sweep's notes says so on its stamp line (Placeholder Work Two gets one at 1280px).
  {
    const back = page.getByRole("region", { name: /^Recently returned/ }).locator("li", { hasText: "Placeholder Work One" });
    if ((await back.count()) && !(await appears(back.getByText(/ · \d+ (notes?|highlights?)/)))) { failures++; console.log(`✗ ${width}px card Recently returned without the notes count on Placeholder Work One`); }
  }
  // QA61 (C193) + C196: the Continue reading card counts its book's notes (front hall) — whichever book it names,
  // with a note seeded in that book's first chapter if this browser holds none there yet.
  await page.goto(`${BASE}/`);
  {
    const cont = page.getByRole("region", { name: "Continue reading" });
    if (await cont.count()) {
      const slug = ((await cont.getByRole("link", { name: /^Resume/ }).getAttribute("href")) ?? "").match(/^\/works\/([^/]+)\/read/)?.[1];
      if (slug) {
        await page.evaluate((s) => {
          const k = `soj:ann:${s}:1`;
          let v = {}; try { v = JSON.parse(localStorage.getItem(k) ?? "{}"); } catch { v = {}; }
          if (!(Array.isArray(v.notes) && v.notes.length) && !(Array.isArray(v.highlights) && v.highlights.length)) localStorage.setItem(k, JSON.stringify({ notes: [{ id: "qa-cont", anchor: 0, body: "QA note, continue card", createdAt: 1 }], highlights: Array.isArray(v.highlights) ? v.highlights : [] }));
        }, slug);
        await page.reload();
        if (!(await appears(page.getByRole("region", { name: "Continue reading" }).getByText(/ · \d+ (notes?|highlights?)/)))) { failures++; console.log(`✗ ${width}px front hall Continue reading without the notes count (${slug})`); }
        else console.log(`✓ ${width}px front hall Continue reading counts the notes (${slug})`);
        // QA64 (C202): at the last width a note in that book's chapter 3 as well, so the drawer's line counts two chapters.
        const last = width === WIDTHS[WIDTHS.length - 1];
        if (last) await page.evaluate((s) => { const k = `soj:ann:${s}:3`; if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ notes: [{ id: "qa-c3", anchor: 0, body: "QA note, chapter 3", createdAt: 1 }], highlights: [] })); }, slug);
        // QA63 (C197): from that book's second chapter, Contents says chapter 1 holds the note (the same book, so the Continue card is unchanged).
        await page.goto(`${BASE}/works/${slug}/read?ch=2`);
        await page.locator("summary", { hasText: "Contents" }).click();
        const drawerLine = page.getByRole("navigation", { name: "Contents" }).locator(":scope > p").first();  // L27: past the find form
        const lineText = (await drawerLine.textContent()) ?? "";
        if (last ? !/ · notes in \d+ chapters$/.test(lineText) : / · notes in /.test(lineText) && !/ · notes in \d+ chapters$/.test(lineText)) { failures++; console.log(`✗ ${width}px reading room Contents line '${lineText}'`); }
        else console.log(`✓ ${width}px reading room Contents line ('${lineText}')`);
        if (!(await appears(page.getByRole("navigation", { name: "Contents" }).locator("li").first().getByText(/ · \d+ (notes?|highlights?)/)))) { failures++; console.log(`✗ ${width}px reading room Contents without the notes count on chapter 1 (${slug})`); }
        else console.log(`✓ ${width}px reading room Contents counts chapter 1's notes (${slug})`);
        // QA66 (C207): chapter 2 holds none of the notes chapter 1 does, so the page says how many are elsewhere.
        const ch2Noted = await page.getByRole("navigation", { name: "Contents" }).locator("li").nth(1).getByText(/ · \d+ (notes?|highlights?)/).count();
        const elsewhere = page.locator("[data-notes-elsewhere]", { hasText: /^No notes in this chapter yet · \d+ elsewhere in this book · see Contents$/ });
        if (ch2Noted ? await elsewhere.count() : !(await appears(elsewhere))) { failures++; console.log(`✗ ${width}px reading room chapter 2 notes-elsewhere line ${ch2Noted ? "shown with notes here" : "missing"} (${slug})`); }
        else console.log(`✓ ${width}px reading room chapter 2 ${ch2Noted ? "has notes (no elsewhere line)" : "says how many notes are elsewhere"} (${slug})`);
        // QA67 (C210): "see Contents" opens the drawer.
        if (!ch2Noted && (await elsewhere.count())) {
          await page.keyboard.press("Escape");
          await page.evaluate(() => { const d = document.querySelector("details"); if (d) d.open = false; });
          await elsewhere.getByRole("button", { name: "open Contents to find your notes" }).click();
          if (!(await page.evaluate(() => document.querySelector("details")?.open))) { failures++; console.log(`✗ ${width}px reading room 'see Contents' didn't open the drawer`); }
          else console.log(`✓ ${width}px reading room 'see Contents' opens the drawer`);
          // QA68 (C214): Escape closes it and focus returns to "see Contents".
          await page.keyboard.press("Escape");
          const back = await page.evaluate(() => !document.querySelector("details")?.open && document.activeElement?.getAttribute("aria-label") === "open Contents to find your notes");
          if (!back) { failures++; console.log(`✗ ${width}px reading room Escape didn't close Contents and return to 'see Contents'`); }
          else console.log(`✓ ${width}px reading room Escape returns to 'see Contents'`);
          await page.evaluate(() => { const d = document.querySelector("details"); if (d) d.open = false; });
        }
      }
    }
  }
  await page.goto(`${BASE}/ledger`);
  // QA58 (C182): with notes in two or more books, a work page with notes links to all of them.
  {
    // At the last width, a note in a second book makes it two books, so both sides of the rule are seen.
    if (width === WIDTHS[WIDTHS.length - 1]) {
      await page.evaluate(() => localStorage.setItem("soj:ann:placeholder-work-two:1", JSON.stringify({ notes: [{ id: "qa2", anchor: 0, body: "QA note, second book", createdAt: 1 }], highlights: [] })));
      await page.reload();
    }
    const tallyLoc = page.locator("section[aria-labelledby='export'] p", { hasText: /^You have .* across .+\.$/ });
    const tally = (await appears(tallyLoc)) ? ((await tallyLoc.first().textContent()) ?? "") : "";
    // QA66 (C206): two or three books are named ("across A and B" / "A, B and C"); one or four+ are counted.
    const across = tally.match(/ across (.+)\.$/)?.[1] ?? "";
    const counted = across.match(/^(\d+) books?$/);
    const named = counted ? [] : across.split(/, | and /).filter(Boolean);
    const books = counted ? Number(counted[1]) : named.length;
    if (tally && (counted ? books >= 2 && books <= 3 : books < 2 || books > 3 || !named.every((n) => /^Placeholder Work /.test(n)))) { failures++; console.log(`✗ ${width}px ledger Your notes '${across}' — two or three books should be named, others counted`); }
    else if (tally) console.log(`✓ ${width}px ledger Your notes ${counted ? "counts" : "names"} ${books} book(s)`);
    // QA68 (C212): each named book links to its work page.
    if (tally && !counted) {
      const hrefs = await tallyLoc.first().locator("a[href^='/works/']").evaluateAll((as) => as.map((a) => a.textContent));
      if (hrefs.join("|") !== named.join("|")) { failures++; console.log(`✗ ${width}px ledger Your notes named books aren't each linked (${hrefs.join(", ")})`); }
      else console.log(`✓ ${width}px ledger Your notes links ${hrefs.length} named book(s)`);
    }
    await page.goto(`${BASE}/works/placeholder-work-one`);
    const line = page.locator("p", { hasText: /^You have .* in this book/ }).first();
    if (await appears(line)) {
      const linked = await line.locator("a[href='/ledger#export']").count();
      if ((books >= 2) !== (linked > 0)) { failures++; console.log(`✗ ${width}px work page 'all your notes' link ${linked ? "shown" : "missing"} with notes in ${books} book(s)`); }
      else console.log(`✓ ${width}px work page notes line (${books} book(s) with notes${linked ? ", links to all" : ""})`);
    }
    // QA58 (C183): the librarian counts this book's notes the same way the line does.
    {
      const lineText = (await line.textContent().catch(() => "")) ?? "";
      // QA59 (C185): a book with notes offers the notes question as a chip.
      if (/^You have /.test(lineText) && !(await appears(page.getByRole("button", { name: "How many notes have I made?" })))) { failures++; console.log(`✗ ${width}px librarian without the notes chip on a book with notes`); }
      await page.getByLabel("Your question").first().fill("How many notes have I made?");
      await page.getByRole("button", { name: "Ring the bell" }).first().click();
      const slip = page.locator("figure", { hasText: "You asked: How many notes have I made?" }).first();
      await slip.waitFor();
      const answer = ((await slip.locator("p").textContent()) ?? "").trim();
      const said = lineText.match(/^You have (.*) in this book/)?.[1];
      if (said ? answer !== `You have ${said} in this book.` : answer !== "You haven't made any notes or highlights in this book yet.") { failures++; console.log(`✗ ${width}px librarian notes answer '${answer}' vs line '${said ?? "none"}'`); }
      else console.log(`✓ ${width}px librarian counts this book's notes`);
    }
    await page.goto(`${BASE}/ledger`);
  }
  // QA56 (C176): once Hours per book shows whole minutes, Borrowing history says how long that book was read.
  {
    const timedRows = (await page.locator("section[aria-labelledby='hours'] tbody tr td:nth-child(2)").allTextContents()).filter((t) => /\d+ (h|min)/.test(t)).length;
    const hist = page.getByRole("region", { name: "Borrowing history" });
    if (timedRows && !(await hist.getByText(/ · read for \d+ (h|min)/).count())) { failures++; console.log(`✗ ${width}px ledger Borrowing history without 'read for <time>'`); }
  }
  // QA44 (C141): this run's open loans were taken out within the hour — "just borrowed", stamp spoken.
  if (!(await page.getByRole("region", { name: "Borrowing history" }).locator(".sr-only", { hasText: /^Just borrowed, / }).count())) { failures++; console.log(`✗ ${width}px ledger Borrowing history without "just borrowed"`); }
  // QA37 (C120): Hours per book marks the book due within the day.
  if (!(await page.getByText(/^Due soon/).filter({ has: page.locator(".sr-only", { hasText: /back by/ }) }).count())) { failures++; console.log(`✗ ${width}px ledger Hours per book without the Due soon mark`); }
  // QA36 (C117): the spent hour loan is due within the day, so the tile says so.
  if (!(await page.locator("dl a[href='/card']", { hasText: /^due back within the day · / }).count())) { failures++; console.log(`✗ ${width}px ledger On loan tile doesn't say due back within the day`); }
  // QA35 (C113): the On loan tile leads to the front desk.
  if (!(await page.locator("dt", { hasText: /^On loan$/ }).count()) || !(await page.locator("dl a[href='/card']").count())) { failures++; console.log(`✗ ${width}px ledger without the On loan tile`); }
  await axeCheck(`${width}px ledger with renewals left on open loans`);
  // QA35 (C114): the spent loan is the Continue reading book — its stamp offers only the return.
  errors.length = 0;
  await page.goto(`${BASE}/`);
  const cont = page.getByRole("region", { name: "Continue reading" });
  if (!(await cont.getByText(/no renewals left/i).count()) || (await cont.getByText(/renew or return/i).count())) { failures++; console.log(`✗ ${width}px front hall Continue card doesn't say no renewals left`); }
  await axeCheck(`${width}px front hall with a spent Continue reading loan`);
  // QA35 (C115): the end-of-book card says the loan can't be renewed.
  errors.length = 0;
  await page.goto(`${BASE}/works/placeholder-work-two/read?ch=4`);
  if (!(await page.getByText(/No renewals left on this loan\./).count())) { failures++; console.log(`✗ ${width}px end-of-book card without "No renewals left on this loan."`); }
  await axeCheck(`${width}px end-of-book card with no renewals left`);
  // The reading room's line is worked out in the browser, so move the page's clock into the loan's last hour.
  const p2 = await page.context().newPage();
  p2.on("pageerror", (e) => errors.push(String(e)));
  await p2.clock.setFixedTime(Date.now() + 3 * 3600_000 + 40 * 60_000);
  await p2.setViewportSize({ width, height: 900 });
  await p2.goto(`${BASE}/works/placeholder-work-two/read`);
  try { await p2.getByText(/no renewals left/).waitFor({ timeout: 5000 }); } catch { failures++; console.log(`✗ ${width}px reading room: the due line doesn't say no renewals left`); }
  if (!(await p2.locator("main a[href='/works/placeholder-work-two#desk']").getByText("return at the desk").count())) { failures++; console.log(`✗ ${width}px reading room: no "return at the desk" link`); }
  // QA34 (C112): Contents stamps the loan's due time.
  await p2.getByText("Contents", { exact: true }).click();
  if (!(await p2.getByRole("navigation", { name: "Contents" }).getByText(/^Due back /).count())) { failures++; console.log(`✗ ${width}px reading room Contents without the due stamp`); }
  await p2.close();
}

// QA40 (C129): a book handed back this hour says so under its title, pointing to the desk.
await page.setViewportSize({ width: 375, height: 900 });
errors.length = 0;
await page.goto(`${BASE}/works/placeholder-work-three`);
if (await page.getByRole("button", { name: "Borrow this work" }).count()) {
  await page.getByRole("button", { name: "Borrow this work" }).click();
  await page.getByRole("button", { name: "Return to shelf" }).waitFor();
}
await page.getByRole("button", { name: "Return to shelf" }).click();
await page.getByRole("button", { name: "Return to shelf" }).waitFor({ state: "detached" });
await page.goto(`${BASE}/works/placeholder-work-three`);
if (!(await page.locator("a[href='#desk']", { hasText: /Just returned.*· borrow it again below$/ }).count())) { failures++; console.log("✗ work page without the Just returned line"); }
await axeCheck("375px work page just returned");
// QA41 (C132): its spine on the halls says so, with the lamplight tick.
errors.length = 0;
await page.goto(`${BASE}/halls`);
const spine3 = page.locator("a[href='/works/placeholder-work-three']").first();
if (!/Just returned, /.test((await spine3.locator(".sr-only").textContent()) ?? "") || !(await spine3.locator("span[title='Just returned']").count())) { failures++; console.log("✗ halls: the just-returned spine doesn't say so"); }
// QA44 (C142): the ✓ has its key.
if (!(await page.getByText(/marks (a book|the \d+ books) you returned in the last hour — borrow (it|them) again any time\./).count())) { failures++; console.log("✗ halls: no key for the just-returned ✓"); }
await axeCheck("375px halls with a just-returned spine");
// QA42 (C134, C135): the reading room gate and — with nothing else out — the ledger tile say it was just returned.
errors.length = 0;
await page.goto(`${BASE}/works/placeholder-work-three/read`);
if (!(await page.getByText("You returned this just now — borrow it again to pick up at your bookmark.").count())) { failures++; console.log("✗ reading room gate doesn't say the book was just returned"); }
await axeCheck("375px reading room gate just returned");
// QA41 (C131): a fresh visitor with nothing on loan sees the Just returned line in the front hall.
{
  const fresh = await browser.newContext({ viewport: { width: 375, height: 900 } });
  const fp = await fresh.newPage();
  await fp.goto(`${BASE}/works/placeholder-work-three`);
  await fp.getByRole("button", { name: "Borrow this work" }).click();
  await fp.getByRole("button", { name: "Return to shelf" }).click();
  await fp.getByRole("button", { name: "Return to shelf" }).waitFor({ state: "detached" });
  await fp.goto(`${BASE}/writers-room`);
  if (!(await fp.getByText(/^every book is in · 1 returned in the last hour$/).count())) { failures++; console.log("✗ Writer's Room loans tile doesn't count the book returned in the last hour"); }
  await fp.goto(`${BASE}/ledger`);
  if (!(await fp.locator("dl a[href='/works/placeholder-work-three']", { hasText: /^just returned · / }).count()) || !(await fp.locator("dd", { hasText: /^Nothing out$/ }).count())) { failures++; console.log("✗ ledger On loan tile doesn't say just returned"); }
  await fp.goto(`${BASE}/`);
  if (!(await fp.locator("main a[href='/works/placeholder-work-three#desk']", { hasText: /^borrow it again/ }).count()) || !(await fp.locator(".sr-only", { hasText: /^Just returned, / }).count())) { failures++; console.log("✗ front hall without the Just returned line"); }
  await fp.evaluate(axeSource);
  const res = await fp.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] })); // eslint-disable-line no-undef
  const bad = res.violations.filter((v) => ["serious", "critical"].includes(v.impact));
  if (bad.length) { failures++; console.log(`✗ 375px front hall just returned\n${bad.map((v) => `    axe ${v.impact}: ${v.id}`).join("\n")}`); } else console.log("✓ 375px front hall just returned");
  await fresh.close();
}
// QA45 (C143): a fresh visitor who borrows a book and hasn't opened it sees the Just borrowed line in the front hall.
{
  const fresh = await browser.newContext({ viewport: { width: 375, height: 900 } });
  const fp = await fresh.newPage();
  await fp.goto(`${BASE}/works/placeholder-work-two`);
  await fp.getByRole("button", { name: "Borrow this work" }).click();
  await fp.getByRole("button", { name: "Return to shelf" }).waitFor();
  await fp.goto(`${BASE}/`);
  if (!(await fp.locator("main a[href='/works/placeholder-work-two/read']", { hasText: /^open it in the reading room/ }).count()) || !(await fp.locator(".sr-only", { hasText: /^Just borrowed, / }).count())) { failures++; console.log("✗ front hall without the Just borrowed line"); }
  // QA46 (C146, C147): the ledger tile counts the fresh loan; the reading room says so before the first bookmark.
  await fp.goto(`${BASE}/ledger`);
  if (!(await fp.locator("dl a[href='/card']", { hasText: / · 1 just borrowed/ }).count())) { failures++; console.log("✗ ledger On loan tile doesn't count the book just borrowed"); }
  await fp.goto(`${BASE}/works/placeholder-work-two/read`);
  if (!(await fp.getByText(/· due back /).filter({ has: fp.locator(".sr-only", { hasText: /^Just borrowed, / }) }).first().waitFor({ timeout: 5000 }).then(() => true, () => false))) { failures++; console.log("✗ reading room without the Just borrowed line"); }
  await fp.evaluate(axeSource);
  {
    const r = await fp.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] })); // eslint-disable-line no-undef
    const v = r.violations.filter((x) => ["serious", "critical"].includes(x.impact));
    if (v.length) { failures++; console.log(`✗ 375px reading room just borrowed\n${v.map((x) => `    axe ${x.impact}: ${x.id}`).join("\n")}`); } else console.log("✓ 375px reading room just borrowed");
  }
  await fp.goto(`${BASE}/`);
  await fp.evaluate(axeSource);
  const res = await fp.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] })); // eslint-disable-line no-undef
  const bad = res.violations.filter((v) => ["serious", "critical"].includes(v.impact));
  if (bad.length) { failures++; console.log(`✗ 375px front hall just borrowed\n${bad.map((v) => `    axe ${v.impact}: ${v.id}`).join("\n")}`); } else console.log("✓ 375px front hall just borrowed");
  // QA48 (C152, C153): hand it back and borrow it again — the work page counts the loans, the ledger sums the month.
  await fp.goto(`${BASE}/works/placeholder-work-two`);
  await fp.getByRole("button", { name: "Return to shelf" }).click();
  await fp.getByRole("button", { name: "Borrow this work" }).click();
  await fp.getByRole("button", { name: "Return to shelf" }).waitFor();
  await fp.goto(`${BASE}/works/placeholder-work-two`);
  if (!(await fp.getByText("You've borrowed this twice").count())) { failures++; console.log("✗ work page doesn't count a second loan"); }
  await fp.goto(`${BASE}/ledger`);
  if (!(await fp.getByText("2 loans in the last 30 days · 1 handed back before it was due").count())) { failures++; console.log("✗ ledger Borrowing history without the 30-day line"); }
  // QA49 (C155, C156): the work page dates the first loan; the card counts the loans of a returned book.
  await fp.goto(`${BASE}/works/placeholder-work-two`);
  if (!(await fp.getByText(/^You've borrowed this twice · first on \d{2} \w{3} \d{4}/).count())) { failures++; console.log("✗ work page borrowed-times line without its first date"); }
  // QA50 (C159): it leads to the ledger's Borrowing history.
  if (!(await fp.locator("a[href='/ledger#history']", { hasText: /^You've borrowed this twice/ }).count())) { failures++; console.log("✗ work page borrowed-times line doesn't link to the history"); }
  await fp.getByRole("button", { name: "Return to shelf" }).click();
  await fp.getByRole("button", { name: "Borrow this work" }).waitFor();
  await fp.goto(`${BASE}/card`);
  if (!(await fp.getByRole("region", { name: "Recently returned" }).locator("a[href='/ledger#history']", { hasText: /^borrowed 2 times/ }).count())) { failures++; console.log("✗ card Recently returned without a 'borrowed 2 times' link to the history (C156/C161)"); }
  // QA52 (C165): this browser's two loans both came back early — the Writer's Room tile says so (preview counts the cookie desk).
  await fp.goto(`${BASE}/writers-room`);
  if (!(await fp.getByText(/^taken out in the last 30 days · 2 handed back before they were due$/).count())) { failures++; console.log(`✗ Writer's Room Loans this month without '2 handed back before they were due'`); }
  await fp.goto(`${BASE}/card`);
  await fp.evaluate(axeSource);
  {
    const r = await fp.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] })); // eslint-disable-line no-undef
    const v = r.violations.filter((x) => ["serious", "critical"].includes(x.impact));
    if (v.length) { failures++; console.log(`✗ 375px card borrowed twice\n${v.map((x) => `    axe ${x.impact}: ${x.id}`).join("\n")}`); } else console.log("✓ 375px card borrowed twice");
  }
  await fresh.close();
}

// QA65 (C204): in a fresh browser, a book with a note says so on its last page's end card.
{
  const ctx3 = await browser.newContext();
  const p3 = await ctx3.newPage();
  await p3.goto(`${BASE}/works/placeholder-work-three`);
  await p3.getByRole("button", { name: "Borrow this work" }).click();
  await p3.getByRole("link", { name: /^Start reading/ }).waitFor();
  await p3.evaluate(() => localStorage.setItem("soj:ann:placeholder-work-three:1", JSON.stringify({ notes: [{ id: "qa-end", anchor: 0, body: "QA note, end card", createdAt: 1 }], highlights: [] })));
  const lastHref = await p3.locator("section[aria-labelledby='contents'] li a").last().getAttribute("href");
  await p3.goto(`${BASE}${lastHref}`);
  if (!(await appears(p3.getByRole("region", { name: "End of the chapter" }).getByText(/^You made 1 margin note in this book\.$/)))) { failures++; console.log("✗ end card without 'You made 1 margin note in this book.'"); }
  else console.log("✓ end card says what was made in the book");
  await ctx3.close();
}

// QA69 (C217): every placeholder work's page and pitch sheet names Itumeleng Ntseng and carries a Placeholder mark.
{
  const ctx4 = await browser.newContext();
  const p4 = await ctx4.newPage();
  for (const slug of ["placeholder-work-one", "placeholder-work-two", "placeholder-work-three"]) {
    await p4.goto(`${BASE}/works/${slug}`);
    const page = (await p4.locator("main").textContent()) ?? "";
    await p4.goto(`${BASE}/pitch-room/${slug}`);
    const sheet = (await p4.locator("main").textContent()) ?? "";
    if (!page.includes("by Itumeleng Ntseng") || !page.includes("Placeholder text — the manuscript has not arrived yet.")) { failures++; console.log(`✗ ${slug} page without the author or the placeholder line`); }
    else if (!sheet.includes("by Itumeleng Ntseng") || !sheet.includes("Placeholder pitch")) { failures++; console.log(`✗ ${slug} pitch sheet without the author or the placeholder mark`); }
    else console.log(`✓ ${slug}: page and pitch sheet name Itumeleng Ntseng and say Placeholder`);
  }
  await ctx4.close();
}

// QA71 (C223): the Pitch Room counts placeholder kits and links each one's editor.
{
  const ctx6 = await browser.newContext();
  const p6 = await ctx6.newPage();
  await p6.goto(`${BASE}/pitch-room`);
  const line = (await p6.locator("[data-kits-placeholder]").textContent()) ?? "";
  const links = await p6.locator("[data-kits-placeholder] a[href$='/edit']").count();
  if (!/^3 of 3 kits still placeholders/.test(line) || links !== 3) { failures++; console.log(`✗ pitch room placeholder line '${line}' with ${links} edit links`); }
  else console.log("✓ pitch room counts placeholder kits and links their editors");
  await ctx6.close();
}

// QA72 (C224, C225): the Writer's Room lists what still waits for Itu's words; placeholder kit statuses link to the editor.
{
  const ctx7 = await browser.newContext();
  const p7 = await ctx7.newPage();
  await p7.goto(`${BASE}/writers-room`);
  const rows = await p7.locator("section[aria-labelledby='waiting'] li").allTextContents();
  const want = [/^3 of 3 works on the shelves · replace (replace )?Placeholder Work One( with your manuscript)? · (replace )?Placeholder Work Two( with your manuscript)? · (replace )?Placeholder Work Three( with your manuscript)?$/, /^3 of 3 pitch kits · the Pitch Room$/, /^\d+ of \d+ people on the family wall · edit the family wall$/, /places and \d+ of \d+ events on the timeline · edit the timeline$/, /^the halls' names · name the halls$/];
  if (rows.length !== want.length || !want.every((re, i) => re.test(rows[i]))) { failures++; console.log(`✗ waiting panel: ${JSON.stringify(rows)}`); }
  // QA73 (C227): each named work's link opens the import with its title filled in.
  else if ((await p7.locator("section[aria-labelledby='waiting'] a[href*='replace=placeholder-work-']").count()) !== 3) { failures++; console.log("✗ waiting panel without three replace links"); }
  else console.log("✓ writer's room lists what still waits for your words");
  await p7.goto(`${BASE}/pitch-room`);
  const st = await p7.locator("a[data-kit-status][href$='/edit']").count();
  if (st !== 3) { failures++; console.log(`✗ pitch room: ${st} placeholder status links (expected 3)`); }
  else console.log("✓ placeholder kit statuses link to their editors");
  // QA73 (C228): the kit editor says it's still a placeholder and points to the tick.
  await p7.goto(`${BASE}/pitch-room/placeholder-work-one/edit`);
  if (!(await p7.locator("[data-kit-placeholder] a[href='#own-words']").count()) || !(await p7.locator("#own-words").count())) { failures++; console.log("✗ kit editor without the placeholder line or the own-words tick"); }
  else console.log("✓ kit editor says it's still a placeholder");
  await ctx7.close();
}

// QA74 (C231, C232): placeholder marks on the timeline and family wall; the Keeper's line on the front hall.
{
  const ctx8 = await browser.newContext();
  const p8 = await ctx8.newPage();
  await p8.goto(`${BASE}/timeline?canon=all`);
  const tl = await p8.locator("[data-placeholder-mark]").count();
  await p8.goto(`${BASE}/lineage?canon=all`);
  const card = await p8.locator("aside [data-placeholder-mark]").count();
  if (tl < 9 || card !== 1) { failures++; console.log(`✗ placeholder marks: timeline ${tl}, family-wall card ${card}`); }
  else console.log(`✓ placeholder marks on the timeline (${tl}) and the family-wall card`);
  await p8.goto(`${BASE}/`);
  const line = (await p8.locator("[data-keeper-line]").textContent()) ?? "";
  if (!/^Still waiting for your words: 3 works, 3 pitch kits, \d+ people, \d+ places, \d+ events and the hall names\. Writer's Room$/.test(line) || !(await p8.locator("[data-keeper-line] a[href='/writers-room#waiting']").count())) { failures++; console.log(`✗ keeper line: '${line}'`); }
  else console.log("✓ front hall tells the Keeper what still waits for his words");
  // QA75 (C233, C235): the proof copy says placeholder text under the author; the waiting rows open the editor on Placeholders only.
  await p8.goto(`${BASE}/works/placeholder-work-two/proof?ch=2`);
  if (!(await p8.getByText("by Itumeleng Ntseng", { exact: true }).count()) || !(await p8.locator("[data-placeholder-text]").count())) { failures++; console.log("✗ proof copy without 'by Itumeleng Ntseng' or the placeholder line"); }
  else console.log("✓ proof copy names the author and says it's placeholder text");
  await p8.goto(`${BASE}/writers-room`);
  await p8.locator("section[aria-labelledby='waiting'] a[href='/writers-room/atlas?only=1#lineage-doc']").click();
  await p8.waitForURL(/only=1/);
  const onlyOn = await p8.getByLabel(/^Placeholders only/).evaluateAll((els) => els.filter((e) => e.checked).length);
  if (onlyOn !== 2) { failures++; console.log(`✗ atlas editor opened with ${onlyOn} 'Placeholders only' toggles on (expected 2)`); }
  else console.log("✓ waiting panel opens the atlas editor on 'Placeholders only'");
  // QA76 (C237, C238): placeholder spines say so aloud; the pitch sheet's tab says (placeholder).
  await p8.goto(`${BASE}/halls`);
  const spines = await p8.locator("a[href^='/works/'] .sr-only").allTextContents();
  await p8.goto(`${BASE}/pitch-room/placeholder-work-one`);
  const tab = await p8.title();
  if (!spines.length || !spines.every((t) => t.startsWith("by Itumeleng Ntseng. Placeholder. "))) { failures++; console.log(`✗ spoken spines: ${JSON.stringify(spines.slice(0, 2))}`); }
  else if (!/^Pitch sheet: Placeholder Work One \(placeholder\) · The Sojourner Library$/.test(tab)) { failures++; console.log(`✗ pitch sheet tab title '${tab}'`); }
  else console.log(`✓ placeholder spines say so (${spines.length}) and the sheet's tab says (placeholder)`);
  // QA77 (C240): Hours per book marks a placeholder book.
  await ctx8.addCookies([{ name: "soj_preview_sessions", value: encodeURIComponent(JSON.stringify([{ id: "qa-p", slug: "placeholder-work-two", position: 1, wordsRead: 200, activeMs: 300000, endedAt: Date.now() - 60000 }])), url: BASE }]);
  await p8.goto(`${BASE}/ledger`);
  const row = (await p8.locator("section[aria-labelledby='hours'] tbody tr").first().textContent()) ?? "";
  if (!row.startsWith("Placeholder Work Two · placeholder")) { failures++; console.log(`✗ hours per book row: '${row.slice(0, 80)}'`); }
  else console.log("✓ Hours per book marks a placeholder book");
  await ctx8.close();
}

// QA71 (C222): the family wall & timeline editor says what's still placeholder, and it follows a "Real" tick.
{
  const ctx5 = await browser.newContext();
  const p5 = await ctx5.newPage();
  await p5.goto(`${BASE}/writers-room/atlas`);
  const lines = await p5.locator("[data-placeholder-line]").allTextContents();
  if (lines.length !== 2 || !/^\d+ of \d+ people are still placeholders/.test(lines[0]) || !/places and \d+ of \d+ events are still placeholders/.test(lines[1])) { failures++; console.log(`✗ atlas placeholder lines: ${JSON.stringify(lines)}`); }
  else {
    const before = Number(lines[0].split(" ")[0]);
    await p5.locator("section[aria-labelledby='lineage-doc']").getByLabel("Real — in my own words (not a placeholder)").first().check();
    const after = (await p5.locator("[data-placeholder-line]").first().textContent()) ?? "";
    if (Number(after.split(" ")[0]) !== before - 1) { failures++; console.log(`✗ atlas placeholder line didn't follow the Real tick: '${after}'`); }
    else console.log(`✓ atlas editor counts placeholders live ('${after.split(" —")[0]}')`);
    // QA72 (C226): "Placeholders only" keeps the open person, then drops them once another is picked.
    const lin = p5.locator("section[aria-labelledby='lineage-doc']");
    await lin.getByLabel(/^Placeholders only/).check();
    const chips = () => lin.getByRole("group", { name: "People on the wall" }).locator("button[aria-pressed]");
    const withOpen = await chips().count();
    await chips().nth(1).click();
    const withoutOpen = await chips().count();
    if (withOpen !== before || withoutOpen !== before - 1) { failures++; console.log(`✗ placeholders only: ${withOpen} then ${withoutOpen} chips (expected ${before}, ${before - 1})`); }
    else {
      await p5.evaluate(axeSource);
      const bad = (await p5.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
      if (bad.length) { failures += bad.length; console.log(`✗ atlas 'Placeholders only': ${bad.map((v) => v.id).join(", ")}`); }
      else console.log("✓ atlas 'Placeholders only' steps through what's left");
    }
  }
  await ctx5.close();
}

// L10: a work's series label shows that series alone, marked in the series list
{
  const ctx10 = await browser.newContext({ viewport: { width: 375, height: 900 } });
  const p10 = await ctx10.newPage();
  await p10.goto(`${BASE}/writers-room`);
  const label = p10.locator("[data-work-series]").first();
  if (!(await label.count())) console.log("– Writer's Room series: no work on this shelf has a series (covered by unit tests and the ?series= route)");
  else {
    const name = new URL(await label.getAttribute("href"), BASE).searchParams.get("series") ?? "";
    await label.click();
    await p10.waitForURL(/series=/);
    const current = await p10.locator("[data-series-nav] [aria-current=page]").innerText();
    const rows = await p10.locator("#shelves ~ ul > li, section[aria-labelledby=shelves] > ul > li").count();
    const labels = await p10.locator("[data-work-series]").allInnerTexts();
    await p10.evaluate(axeSource);
    const bad = (await p10.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
    const over = await p10.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const same = labels.every((t) => t.toLowerCase().includes(name.toLowerCase()));
    if (!current.startsWith(name) || !rows || !same || bad.length || over > 0) { failures++; console.log(`✗ Writer's Room series: current "${current}" rows ${rows} same ${same} axe ${bad.map((v) => v.id).join(",")} overflow ${over}`); }
    else console.log(`✓ Writer's Room shows one series at a time ("${name}", ${rows} works), axe clean at 375px`);
  }
  await ctx10.close();
}

// L11: on the halls' shelves, a series' works stand together under one label with the series name
{
  const ctx11 = await browser.newContext({ viewport: { width: 375, height: 900 } });
  const p11 = await ctx11.newPage();
  await p11.goto(`${BASE}/halls`);
  const group = p11.locator("[data-series-group]").first();
  if (!(await group.count())) console.log("– Hall series shelves: no work on these shelves has a series (covered by unit tests)");
  else {
    const label = (await group.locator(":scope > span").first().innerText()).trim();
    const spines = await group.locator("ul > li a").count();
    const named = await group.locator("ul").getAttribute("aria-label");
    const wide = await group.evaluate((g) => { const l = g.querySelector(":scope > span"), u = g.querySelector("ul"); return Math.round(l.getBoundingClientRect().width - u.getBoundingClientRect().width); });
    await p11.evaluate(axeSource);
    const bad = (await p11.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
    const over = await p11.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (!label || spines < 1 || !named?.toLowerCase().includes(label.toLowerCase()) || wide > 0 || bad.length || over > 0) { failures++; console.log(`✗ Hall series shelves: label "${label}" spines ${spines} aria "${named}" label wider by ${wide} axe ${bad.map((v) => v.id).join(",")} overflow ${over}`); }
    else console.log(`✓ Hall shelves group a series under its label ("${label}", ${spines} works), axe clean at 375px`);
  }
  await ctx11.close();
}

// L12: a work in a series shows the works before and after it, and the link goes there and back
{
  const ctx12 = await browser.newContext({ viewport: { width: 375, height: 900 } });
  const p12 = await ctx12.newPage();
  await p12.goto(`${BASE}/halls?canon=all`);
  const hrefs = await p12.locator("[data-series-group] ul > li a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  if (!hrefs.length) console.log("– Series neighbours: no work on these shelves has a series (covered by unit tests)");
  else {
    await p12.goto(`${BASE}${hrefs[0]}`);
    const near = p12.locator("[data-series-near]");
    const line = (await near.count()) ? await near.innerText() : "";
    const nextLink = near.locator("li", { hasText: "Next in the series" }).locator("a");
    let back = "";
    if (await nextLink.count()) {
      await nextLink.click();
      await p12.waitForURL((u) => u.pathname !== hrefs[0]);
      back = (await p12.locator("[data-series-near] li", { hasText: "Before this in the series" }).locator("a").getAttribute("href")) ?? "";
    }
    await p12.evaluate(axeSource);
    const bad = (await p12.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
    const over = await p12.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (!line.includes("Book 1 of") || back !== hrefs[0] || bad.length || over > 0) { failures++; console.log(`✗ Series neighbours: "${line.slice(0, 80)}" back "${back}" axe ${bad.map((v) => v.id).join(",")} overflow ${over}`); }
    else console.log(`✓ A work in a series links to the next one, which links back ("${line.split("\n")[0]}"), axe clean at 375px`);
  }
  await ctx12.close();
}

// L13: on a work in a series, the reading-time box offers and answers "How long to finish the series?"
{
  const ctx13 = await browser.newContext({ viewport: { width: 375, height: 900 } });
  const p13 = await ctx13.newPage();
  await p13.goto(`${BASE}/halls?canon=all`);
  const href = await p13.locator("[data-series-group] ul > li a").first().getAttribute("href").catch(() => null);
  if (!href) console.log("– Series reading time: no work on these shelves has a series (covered by unit tests)");
  else {
    await p13.goto(`${BASE}${href}`);
    const chip = p13.getByRole("button", { name: "How long to finish the series?" });
    const offered = await chip.count();
    await p13.getByLabel("Your question").first().fill("Can I finish the series by Friday?");
    await p13.getByRole("button", { name: "Ring the bell" }).first().click();
    const slip = p13.locator("figure", { hasText: "You asked: Can I finish the series by Friday?" }).first();
    await slip.waitFor();
    const answer = ((await slip.locator("p").textContent()) ?? "").trim();
    let timeLeft = "";
    if (offered) {
      await chip.first().click();
      const s2 = p13.locator("figure", { hasText: "You asked: How long to finish the series?" }).first();
      await s2.waitFor();
      timeLeft = ((await s2.locator("p").textContent()) ?? "").trim();
    }
    const over = await p13.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const ok = offered && /^(Yes — .*you'll finish the \d+ works of .+ in time|Not the \d+ works of .+ at your usual pace\.)/.test(answer) && /^About .+ to finish the \d+ works of .+ at your pace of \d+ words a minute\.$/.test(timeLeft) && over <= 0;
    if (!ok) { failures++; console.log(`✗ Series reading time: chip ${offered} "${answer}" / "${timeLeft}" overflow ${over}`); }
    else console.log(`✓ The reading-time box answers for the whole series ("${timeLeft}")`);
  }
  await ctx13.close();
}

// L14: with one work of a series read to the end, the ledger's "Your series" sums the series and links the next work
{
  const ctx14 = await browser.newContext({ viewport: { width: 375, height: 900 }, acceptDownloads: true });
  const p14 = await ctx14.newPage();
  await p14.goto(`${BASE}/halls?canon=all`);
  const hrefs = await p14.locator("[data-series-group] ul > li a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  if (!hrefs.includes("/works/placeholder-work-one")) console.log("– Your series on the ledger: Placeholder Work One is in no series on these shelves (covered by unit tests)");
  else {
    await ctx14.addCookies([{ name: "soj_preview_sessions", value: encodeURIComponent(JSON.stringify([{ id: "qa-l14", slug: "placeholder-work-one", position: 6, wordsRead: 99999, activeMs: 600000, endedAt: Date.now() - 1000 }])), url: BASE }]);
    await p14.goto(`${BASE}/ledger`);
    const row = p14.locator("[data-your-series] [data-series-row]").first();
    await row.waitFor({ timeout: 5000 }).catch(() => {});
    const text = (await row.count()) ? (await row.innerText()).replace(/\s+/g, " ").trim() : "";
    const next = (await row.count()) ? await row.getByRole("link").first().getAttribute("href") : null;
    await p14.evaluate(axeSource);
    const bad = (await p14.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
    const over = await p14.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const ok = /1 of \d+ works finished · \d+% of its words read · about .+ left at your pace/.test(text) && /Next in the series: .+ · about /.test(text)
      && next && next !== "/works/placeholder-work-one" && hrefs.includes(next) && !bad.length && over <= 0;
    if (!ok) { failures++; console.log(`✗ Your series on the ledger: "${text}" next ${next} axe ${bad.map((v) => v.id).join(",")} overflow ${over}`); }
    else console.log(`✓ The ledger's Your series sums a series begun and links the next work ("${text}"), axe clean at 375px`);
    // L17: "Notes for this series" downloads one file of the reader's own notes across the series
    await p14.evaluate(() => localStorage.setItem("soj:ann:placeholder-work-one:1", JSON.stringify({ notes: [{ id: "qa-l17", anchor: 0, body: "QA note for the series file.", createdAt: Date.now() }], highlights: [] })));
    await p14.reload();
    const btn = p14.locator("[data-your-series] [data-series-notes] button").first();
    let md = "", name = "";
    if (await btn.count()) {
      const [dl] = await Promise.all([p14.waitForEvent("download"), btn.click()]);
      name = dl.suggestedFilename();
      md = readFileSync(await dl.path(), "utf8");
    }
    if (!/^sojourner-notes-series-[a-z0-9-]+-\d{4}-\d{2}-\d{2}\.md$/.test(name) || !/^Series: .+ — every work in series order\.$/m.test(md) || !md.includes("QA note for the series file.") || !md.includes("## Placeholder Work One")) { failures++; console.log(`✗ Notes for this series: file "${name}" ${md.slice(0, 200).replace(/\n/g, " / ")}`); }
    else console.log(`✓ Your series downloads the reader's notes for the whole series ("${name}")`);
  }
  await ctx14.close();
}

// L18: the work page's series box shows the reader's own progress in the series, linked to the ledger's Your series
{
  const ctx18 = await browser.newContext({ viewport: { width: 375, height: 900 } });
  const p18 = await ctx18.newPage();
  await p18.goto(`${BASE}/halls?canon=all`);
  const hrefs = await p18.locator("[data-series-group] ul > li a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  const other = hrefs.find((h) => h !== "/works/placeholder-work-one");
  if (!hrefs.includes("/works/placeholder-work-one") || !other) console.log("– Series progress on the work page: Placeholder Work One is in no series on these shelves (covered by unit tests)");
  else {
    await p18.goto(`${BASE}${other}`);
    const before = await p18.locator("[data-series-progress]").count();
    await ctx18.addCookies([{ name: "soj_preview_sessions", value: encodeURIComponent(JSON.stringify([{ id: "qa-l18", slug: "placeholder-work-one", position: 6, wordsRead: 99999, activeMs: 600000, endedAt: Date.now() - 1000 }])), url: BASE }]);
    await p18.goto(`${BASE}${other}`);
    const line = p18.locator("[data-series-progress] a");
    const text = (await line.count()) ? (await line.innerText()).replace(/\s+/g, " ").trim() : "";
    const href = (await line.count()) ? await line.getAttribute("href") : null;
    await p18.evaluate(axeSource);
    const bad = (await p18.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
    const over = await p18.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    let landed = false;
    if (href) { await line.click(); await p18.waitForURL(/\/ledger/); landed = (await p18.locator("#your-series").count()) > 0; }
    const ok = before === 0 && /^You've read 1 of \d+ · \d+% of its words/.test(text) && href === "/ledger#your-series" && landed && !bad.length && over <= 0;
    if (!ok) { failures++; console.log(`✗ Series progress on the work page: before ${before} "${text}" ${href} landed ${landed} axe ${bad.map((v) => v.id).join(",")} overflow ${over}`); }
    else console.log(`✓ The work page's series box shows the reader's progress, linked to Your series ("${text.split(" — ")[0]}"), none before it's begun, axe clean at 375px`);
  }
  await ctx18.close();
}

// L19: an open loan's due-date slip says what finishing before it's due asks, at the reader's pace
{
  const ctx19 = await browser.newContext({ viewport: { width: 375, height: 900 } });
  const p19 = await ctx19.newPage();
  const lines = {};
  for (const period of ["Two weeks", "An hour"]) {
    await p19.goto(`${BASE}/works/placeholder-work-two`);
    const back = p19.getByRole("button", { name: /^Return/ });
    if (await back.count()) { await back.first().click(); await p19.getByRole("button", { name: "Borrow this work" }).waitFor(); }
    await p19.getByLabel(new RegExp(`^${period}`)).check().catch(() => {});
    await p19.getByRole("button", { name: "Borrow this work" }).click();
    await p19.getByRole("link", { name: /^Start reading/ }).waitFor();
    const f = p19.locator("article[aria-label^='Date-due slip'] [data-finish-before-due]");
    lines[period] = (await f.count()) ? (await f.innerText()).trim() : "";
  }
  await p19.evaluate(axeSource);
  const bad = (await p19.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const over = await p19.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  // L20: the card's On loan now carries the same line under the loan
  await p19.goto(`${BASE}/card`);
  const onCard = p19.locator("section[aria-labelledby='on-loan'] li", { hasText: "Placeholder Work Two" }).locator("[data-finish-before-due]");
  const cardLine = (await onCard.count()) ? (await onCard.innerText()).trim() : "";
  await p19.evaluate(axeSource);
  const badCard = (await p19.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  if (cardLine !== lines["An hour"] || badCard.length) { failures++; console.log(`✗ The card's On loan now doesn't repeat the slip's line: "${cardLine}" vs "${lines["An hour"]}" axe ${badCard.map((v) => v.id).join(",")}`); }
  else console.log(`✓ The card's On loan now repeats the slip's line ("${cardLine}")`);
  const ok = /^About .+ a day (finishes it|to finish) before it's due \(\d+ days?, today counts\)/.test(lines["Two weeks"])
    && /^About .+ of reading (finishes it before it's due\.|is left — more than the .+ before it's due\.)/.test(lines["An hour"]) && !bad.length && over <= 0;
  if (!ok) { failures++; console.log(`✗ Finish before it's due on the slip: "${lines["Two weeks"]}" / "${lines["An hour"]}" axe ${bad.map((v) => v.id).join(",")} overflow ${over}`); }
  else console.log(`✓ The due-date slip says what finishing before it's due asks ("${lines["Two weeks"]}" / "${lines["An hour"]}"), axe clean at 375px`);
  await ctx19.close();
}

// L21: the ledger's Hours per book marks an open loan that won't finish before it's due (the slip's own verdict), linked to its loan desk
{
  const ctx21 = await browser.newContext({ viewport: { width: 375, height: 900 }, acceptDownloads: true });
  const p21 = await ctx21.newPage();
  // some slow reading in the book (62 wpm), so it has a row in Hours per book and an hour's loan won't fit
  await ctx21.addCookies([{ name: "soj_preview_sessions", value: encodeURIComponent(JSON.stringify([{ id: "qa-l21", slug: "placeholder-work-two", position: 1, wordsRead: 310, activeMs: 300000, endedAt: Date.now() - 1000 }])), url: BASE }]);
  await p21.goto(`${BASE}/works/placeholder-work-two`);
  await p21.getByLabel(/^An hour/).check().catch(() => {});
  await p21.getByRole("button", { name: "Borrow this work" }).click();
  await p21.getByRole("link", { name: /^Start reading/ }).waitFor();
  const slipEl = p21.locator("article[aria-label^='Date-due slip'] [data-finish-before-due]");
  const slip = (await slipEl.count()) ? (await slipEl.innerText()).trim() : "";
  const late = /is left — more than|more than your usual/.test(slip);
  // L23: beside Renew, what renewing would change (only when it won't fit as it stands)
  const rn = p21.locator("[data-renew-finish]");
  const renewLine = (await rn.count()) ? (await rn.innerText()).trim() : "";
  const renewOk = late ? /^Renewing makes it due back .+: about .+ (of reading (finishes it before it's due\.|is left — more than the .+ before it's due\.))$/.test(renewLine) : !renewLine;
  if (!renewOk) { failures++; console.log(`✗ Beside Renew, what renewing would change: "${renewLine}" (slip "${slip}")`); }
  else console.log(`✓ Beside Renew, the loan desk says what renewing would change ("${renewLine}")`);
  // L25: the librarian answers "Can I finish it before it's due?" with the slip's verdict and the desk's renewal line
  await p21.getByRole("button", { name: "Can I finish it before it's due?" }).click();
  const fig25 = p21.locator("figure", { hasText: "You asked: Can I finish it before it's due?" }).first();
  await fig25.waitFor();
  const said25 = ((await fig25.locator("p").textContent()) ?? "").trim();
  await p21.evaluate(axeSource);
  const bad25 = (await p21.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const over25 = await p21.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  // the minutes left can tick over between the page and the click, so compare the reading left and the renewed due date
  const ok25 = late
    ? said25.startsWith(`Not in the time left. ${slip.split(" is left")[0]} is left`) && said25.includes(renewLine.split(": ")[0]) && !said25.includes("Renew it for more time")
    : said25.startsWith("Yes. About ");
  if (!ok25 || bad25.length || over25 > 0) { failures++; console.log(`✗ Librarian, before it's due: "${said25}" slip "${slip}" axe ${bad25.map((v) => v.id).join(",")} overflow ${over25}`); }
  else console.log(`✓ The librarian answers "Can I finish it before it's due?" ("${said25}"), axe clean at 375px`);
  // L26: the reading room's librarian answers the same, from the page the reader is on; the proof copy doesn't offer it
  await p21.goto(`${BASE}/works/placeholder-work-two/read`);
  // scroll there first, as a reader does: the words passed on the way add the "How long is left in this book?" chip, which moves the others
  await p21.getByRole("heading", { name: "Ask the librarian" }).scrollIntoViewIfNeeded();
  await p21.getByRole("button", { name: "How long is left in this book?" }).waitFor();
  await p21.getByRole("button", { name: "Can I finish it before it's due?" }).click();
  const fig26 = p21.locator("figure", { hasText: "You asked: Can I finish it before it's due?" }).first();
  await fig26.waitFor();
  const said26 = ((await fig26.locator("p").textContent()) ?? "").trim();
  await p21.evaluate(axeSource);
  const bad26 = (await p21.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  await p21.goto(`${BASE}/works/placeholder-work-two/proof`);
  const askThere = await p21.getByRole("heading", { name: "Ask the librarian" }).count();
  const inProof = await p21.getByRole("button", { name: "Can I finish it before it's due?" }).count();
  if (!/^(Yes|Not in the time left)\. About .+ before it's due\./.test(said26) || (said26.startsWith("Not") && !said26.includes(renewLine.split(": ")[0])) || !askThere || inProof || bad26.length) { failures++; console.log(`✗ Reading room librarian, before it's due: "${said26}" vs "${said25}" proof ${askThere}/${inProof} axe ${bad26.map((v) => v.id).join(",")}`); }
  else console.log(`✓ The reading room's librarian answers it from the page the reader is on ("${said26.slice(0, 60)}…"); the proof copy doesn't offer it`);
  // L27: "Find in this work" at the top of the reading room's Contents; a hit in another chapter opens it at the paragraph
  await p21.goto(`${BASE}/works/placeholder-work-two/read?ch=1`);
  await p21.getByText("Contents", { exact: true }).first().click();
  await p21.getByRole("searchbox", { name: "Find in this work" }).fill("Manuscript  ARRIVES");
  await p21.getByRole("searchbox", { name: "Find in this work" }).press("Enter");
  await p21.locator("[data-find-hits] li").first().waitFor();
  const said27 = ((await p21.locator("[data-find-said]").textContent()) ?? "").trim();
  const hits27 = await p21.locator("[data-find-hits] li").count();
  await p21.evaluate(axeSource);
  const bad27 = (await p21.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const over27 = await p21.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await p21.locator("[data-find-hits] a", { hasText: "Chapter 3 · paragraph 5" }).click();
  await p21.waitForURL(/ch=3&para=4/);
  await p21.waitForFunction(() => document.activeElement?.getAttribute("data-para") === "4");
  const h27 = ((await p21.locator("h1").first().textContent()) ?? "").trim();
  // L30: the found words in that paragraph are marked for a moment, then the mark goes (nothing saved)
  const marks30 = await p21.locator("[data-para='4'] [data-find-mark]").allTextContents();
  const elsewhere30 = await p21.locator("[data-find-mark]").count();
  await p21.evaluate(axeSource);
  const bad30 = (await p21.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  await p21.waitForFunction(() => !document.querySelector("[data-find-mark]"), null, { timeout: 12000 });
  const left30 = await p21.evaluate(() => sessionStorage.getItem("soj:find-mark"));
  // and from a hit in the chapter already open
  await p21.getByText("Contents", { exact: true }).first().click();
  await p21.getByRole("searchbox", { name: "Find in this work" }).fill("the reading room");
  await p21.getByRole("searchbox", { name: "Find in this work" }).press("Enter");
  await p21.locator("[data-find-hits] button", { hasText: "paragraph 2" }).click();
  await p21.locator("[data-para='1'] [data-find-mark]").first().waitFor();
  const here30 = await p21.locator("[data-para='1'] [data-find-mark]").allTextContents();
  // L35: Previous / Next through the found places, across chapters, each marked; Close ends it
  const at35 = ((await p21.locator("[data-find-run-at]").textContent()) ?? "").trim();
  const m35 = /found place (\d+) of (\d+) · (Chapter \d+)$/.exec(at35); // L41: the bar names the chapter
  let k35 = m35 ? Number(m35[1]) : -1;
  const n35 = m35 ? Number(m35[2]) : -1, ch35 = new URL(p21.url()).searchParams.get("ch");
  let moved35 = false, marked35 = true;
  for (let step = 0; step < 40 && k35 > 0 && k35 < n35 && !moved35; step++) {
    await p21.locator("[data-find-run]").getByRole("button", { name: "Next" }).click();
    k35++;
    await p21.locator("[data-find-run-at]", { hasText: `found place ${k35} of ${n35}` }).waitFor();
    moved35 = new URL(p21.url()).searchParams.get("ch") !== ch35;
    if (!(await p21.locator("[data-find-mark]").first().waitFor({ timeout: 4000 }).then(() => true, () => false))) marked35 = false;
  }
  // L41: after crossing into the next chapter, the bar names it, as the chapter's heading does
  const bar41 = ((await p21.locator("[data-find-run-at]").textContent()) ?? "").trim(), h41 = ((await p21.locator("h1").first().textContent()) ?? "").trim();
  const named41 = moved35 && !!h41 && bar41.endsWith(` · ${h41}`) && !at35.endsWith(` · ${h41}`);
  await p21.evaluate(axeSource);
  const bad35 = (await p21.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const over35 = await p21.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await p21.locator("[data-find-run]").getByRole("button", { name: "Previous" }).click();
  await p21.locator("[data-find-run-at]", { hasText: `found place ${k35 - 1} of ${n35}` }).waitFor();
  // L37: "]" and "[" step through the found places from the keyboard; the Keys card lists them
  await p21.evaluate(() => (document.activeElement instanceof HTMLElement) && document.activeElement.blur());
  await p21.keyboard.press("]");
  const key37n = await p21.locator("[data-find-run-at]", { hasText: `found place ${k35} of ${n35}` }).waitFor({ timeout: 8000 }).then(() => true, () => false);
  await p21.evaluate(() => (document.activeElement instanceof HTMLElement) && document.activeElement.blur());
  await p21.keyboard.press("[");
  const key37p = await p21.locator("[data-find-run-at]", { hasText: `found place ${k35 - 1} of ${n35}` }).waitFor({ timeout: 8000 }).then(() => true, () => false);
  await p21.evaluate(() => (document.activeElement instanceof HTMLElement) && document.activeElement.blur());
  await p21.keyboard.press("?");
  const card37 = ((await p21.locator("dialog[open]").textContent()) ?? "");
  await p21.keyboard.press("Escape");
  if (!key37n || !key37p || !card37.includes("Previous or next found place")) { failures++; console.log(`✗ "[" and "]" for the found places: next ${key37n} previous ${key37p} card ${card37.includes("Previous or next found place")}`); }
  else console.log(`✓ "]" and "[" step through the found places from the keyboard, and the Keys card lists them`);
  await p21.locator("[data-find-run]").getByRole("button", { name: "Close" }).click();
  const gone35 = [await p21.locator("[data-find-run]").count(), await p21.evaluate(() => sessionStorage.getItem("soj:find-run"))];
  if (!named41) { failures++; console.log(`✗ The found-places bar names the chapter: "${at35}" then "${bar41}" in "${h41}"`); }
  else console.log(`✓ The found-places bar names the chapter it stands in ("${at35.split(" · ").pop()}", then "${bar41.split(" · ").pop()}" after crossing)`);
  if (!m35 || !moved35 || !marked35 || gone35[0] !== 0 || gone35[1] !== null || bad35.length || over35 > 0) { failures++; console.log(`✗ Stepping through found places: "${at35}" to ${k35} of ${n35} moved chapter ${moved35} marked ${marked35} gone ${JSON.stringify(gone35)} axe ${bad35.map((v) => v.id).join(",")} overflow ${over35}`); }
  else console.log(`✓ "${at35}": Next steps through the found places into the next chapter (to ${k35} of ${n35}), each marked; Previous steps back; Close ends it (axe clean, no sideways scroll at 375px)`);
  if (marks30.length !== 6 || !marks30.every((m) => m === "manuscript arrives") || elsewhere30 !== 6 || bad30.length || left30 !== null || here30.length !== 6 || !here30.every((m) => m === "the reading room")) { failures++; console.log(`✗ Find in this work's marks: ${JSON.stringify(marks30)} (${elsewhere30} on the page) here ${JSON.stringify(here30)} left ${left30} axe ${bad30.map((v) => v.id).join(",")}`); }
  else console.log(`✓ The paragraph a find opens marks its ${marks30.length} places for a moment, then clears; a hit in this chapter marks too (axe clean)`);
  await p21.goto(`${BASE}/works/placeholder-work-three/proof`);
  await p21.getByText("Contents", { exact: true }).first().click();
  await p21.getByRole("searchbox", { name: "Find in this work" }).fill("zebra");
  await p21.getByRole("searchbox", { name: "Find in this work" }).press("Enter");
  await p21.locator("[data-find-said]", { hasText: "isn't in this work" }).waitFor();
  // L32: the last searches, kept in this browser, offered as taps; a tap searches again; Clear removes them
  const recent32 = await p21.locator("[data-find-recent] button").allTextContents();
  await p21.locator("[data-find-recent] button", { hasText: "the reading room" }).click();
  await p21.locator("[data-find-said]", { hasText: "“the reading room” is in" }).waitFor();
  const moved32 = await p21.locator("[data-find-recent] button").allTextContents();
  await p21.evaluate(axeSource);
  const bad32 = (await p21.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  await p21.locator("[data-find-recent] button", { hasText: "Clear" }).click();
  const gone32 = [await p21.locator("[data-find-recent]").count(), await p21.evaluate(() => localStorage.getItem("soj:recent-finds")), await p21.evaluate(() => document.activeElement?.id)];
  const want32 = ["zebra", "the reading room", "Manuscript ARRIVES", "Clear recent searches"];
  if (JSON.stringify(recent32) !== JSON.stringify(want32) || moved32[0] !== "the reading room" || moved32[1] !== "zebra" || gone32[0] !== 0 || gone32[1] !== null || gone32[2] !== "find-in-work" || bad32.length) { failures++; console.log(`✗ Find in this work's recent searches: ${JSON.stringify(recent32)} then ${JSON.stringify(moved32)} gone ${JSON.stringify(gone32)} axe ${bad32.map((v) => v.id).join(",")}`); }
  else console.log(`✓ Find in this work offers the last searches as taps (kept in this browser), a tap searches again, and Clear removes them (axe clean)`);
  // L33: "/" opens the contents with the cursor in "Find in this work"; a "/" typed in the box stays text; Esc closes; the Keys card lists it
  await p21.keyboard.press("Escape");
  await p21.evaluate(() => (document.activeElement instanceof HTMLElement) && document.activeElement.blur());
  const shut33 = await p21.evaluate(() => !document.querySelector("details")?.open);
  await p21.keyboard.press("/");
  await p21.waitForFunction(() => document.activeElement?.id === "find-in-work");
  const open33 = await p21.evaluate(() => !!document.activeElement?.closest("details[open]"));
  await p21.keyboard.type("a/");
  const typed33 = await p21.getByRole("searchbox", { name: "Find in this work" }).inputValue();
  await p21.evaluate(axeSource);
  const bad33 = (await p21.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  await p21.keyboard.press("Escape");
  const back33 = await p21.evaluate(() => [!document.querySelector("details")?.open, document.activeElement?.tagName]);
  await p21.getByRole("button", { name: /Keys/ }).click();
  const card33 = ((await p21.locator("dialog[open]").textContent()) ?? "");
  await p21.keyboard.press("Escape");
  if (!shut33 || !open33 || !typed33.endsWith("a/") || back33[0] !== true || back33[1] !== "SUMMARY" || !card33.includes("Find in this work") || bad33.length) { failures++; console.log(`✗ "/" for Find in this work: shut ${shut33} open ${open33} typed "${typed33}" back ${JSON.stringify(back33)} card ${card33.includes("Find in this work")} axe ${bad33.map((v) => v.id).join(",")}`); }
  else console.log(`✓ "/" opens the contents with the cursor in Find in this work, a "/" in the box is typed, Esc closes back to Contents, and the Keys card lists it (axe clean)`);
  if (said27 !== "“Manuscript ARRIVES” is in 40 paragraphs across 4 chapters." || hits27 !== 40 || !h27.includes("Chapter 3") || bad27.length || over27 > 0) { failures++; console.log(`✗ Find in this work: "${said27}" ${hits27} hits, heading "${h27}" axe ${bad27.map((v) => v.id).join(",")} overflow ${over27}`); }
  else console.log(`✓ Find in this work: "${said27}"; a hit opens chapter 3 at paragraph 5 with focus there; the proof copy finds too (axe clean, no sideways scroll at 375px)`);
  // L39: "This chapter only" looks just in the chapter open in the reading room, and the count names it; the proof copy too
  await p21.goto(`${BASE}/works/placeholder-work-two/read?ch=2`);
  await p21.getByText("Contents", { exact: true }).first().click();
  await p21.getByLabel("This chapter only").check();
  await p21.getByRole("searchbox", { name: "Find in this work" }).fill("manuscript arrives");
  await p21.getByRole("searchbox", { name: "Find in this work" }).press("Enter");
  await p21.locator("[data-find-said]", { hasText: "paragraphs of" }).waitFor();
  const said39 = ((await p21.locator("[data-find-said]").textContent()) ?? "").trim();
  const items39 = await p21.locator("[data-find-hits] li").allTextContents();
  const links39 = await p21.locator("[data-find-hits] a").count();
  await p21.evaluate(axeSource);
  const bad39 = (await p21.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const over39 = await p21.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await p21.goto(`${BASE}/works/placeholder-work-three/proof?ch=1`);
  await p21.getByText("Contents", { exact: true }).first().click();
  await p21.getByLabel("This chapter only").check();
  await p21.getByRole("searchbox", { name: "Find in this work" }).fill("zebra");
  await p21.getByRole("searchbox", { name: "Find in this work" }).press("Enter");
  await p21.locator("[data-find-said]", { hasText: "isn't in" }).waitFor();
  const proof39 = ((await p21.locator("[data-find-said]").textContent()) ?? "").trim();
  if (said39 !== "“manuscript arrives” is in 10 paragraphs of Chapter 2." || items39.length !== 10 || !items39.every((t) => t.startsWith("Chapter 2 · ") && t.includes("this chapter")) || links39 || !/^“zebra” isn't in .+\.$/.test(proof39) || proof39.includes("this work") || bad39.length || over39 > 0) { failures++; console.log(`✗ Find in this work, this chapter only: "${said39}" ${items39.length} (${links39} links) proof "${proof39}" axe ${bad39.map((v) => v.id).join(",")} overflow ${over39}`); }
  else console.log(`✓ Find in this work, this chapter only: "${said39}", every place in that chapter; the proof copy says "${proof39}" (axe clean, no sideways scroll at 375px)`);
  // L40: the places stand under their chapters, each with its count; each line names its chapter to screen readers; Tab keeps reading order
  await p21.goto(`${BASE}/works/placeholder-work-two/read?ch=1`);
  await p21.getByText("Contents", { exact: true }).first().click();
  await p21.getByRole("searchbox", { name: "Find in this work" }).fill("manuscript arrives");
  await p21.getByRole("searchbox", { name: "Find in this work" }).press("Enter");
  await p21.locator("[data-find-group]").first().waitFor();
  const heads40 = await p21.locator("[data-find-group] > p").allTextContents();
  const named40 = await p21.getByRole("link", { name: "Chapter 3 · paragraph 1", exact: false }).count();
  const labelled40 = await p21.locator("[data-find-group] ol[aria-labelledby]").count();
  await p21.locator("[data-find-hits] li button, [data-find-hits] li a").first().focus();
  const tabbed40 = [];
  for (let k = 0; k < 14; k++) { tabbed40.push(await p21.evaluate(() => document.activeElement?.textContent ?? "")); await p21.keyboard.press("Tab"); }
  const order40 = tabbed40.filter((t) => !t.startsWith("Step through these")); // L42: a chapter's step button stands before its places
  await p21.evaluate(axeSource);
  const bad40 = (await p21.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const over40 = await p21.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const want40 = [1, 2, 3, 4].map((n) => `Chapter ${n} · 10 paragraphs`);
  const inOrder40 = order40.slice(0, 10).every((t, k) => t.startsWith(`Chapter 1 · paragraph ${k + 1}`)) && order40[10].startsWith("Chapter 2 · paragraph 1");
  if (JSON.stringify(heads40) !== JSON.stringify(want40) || named40 < 1 || labelled40 !== 4 || !inOrder40 || bad40.length || over40 > 0) { failures++; console.log(`✗ Find in this work by chapter: ${JSON.stringify(heads40)} named ${named40} labelled ${labelled40} order ${JSON.stringify(order40)} axe ${bad40.map((v) => v.id).join(",")} overflow ${over40}`); }
  else console.log(`✓ Find in this work groups its places under their chapters (${heads40.join(" / ")}), each line names its chapter to screen readers, and Tab keeps reading order (axe clean, no sideways scroll at 375px)`);
  // L42: a chapter's "Step through these" runs the found places over that chapter only, from its first, with no new search
  const sent42 = [];
  const listen42 = (r) => { if (r.method() === "POST" && (r.postData() ?? "").includes("manuscript arrives")) sent42.push(r.url()); };
  p21.on("request", listen42);
  await p21.locator("[data-find-group]").nth(1).getByRole("button", { name: /Step through these/ }).click();
  await p21.waitForURL(/ch=2&para=0/);
  await p21.locator("[data-find-run-at]", { hasText: "found place 1 of 10 · Chapter 2" }).waitFor({ timeout: 8000 }).catch(() => {});
  const bar42 = ((await p21.locator("[data-find-run-at]").textContent()) ?? "").trim();
  await p21.locator("[data-find-run]").getByRole("button", { name: "Next" }).click();
  await p21.locator("[data-find-run-at]", { hasText: "found place 2 of 10" }).waitFor({ timeout: 8000 }).catch(() => {});
  const bar42b = ((await p21.locator("[data-find-run-at]").textContent()) ?? "").trim();
  p21.off("request", listen42);
  await p21.evaluate(axeSource);
  const bad42 = (await p21.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  if (!bar42.endsWith("found place 1 of 10 · Chapter 2") || !bar42b.endsWith("found place 2 of 10 · Chapter 2") || sent42.length || /manuscript/i.test(p21.url()) || bad42.length) { failures++; console.log(`✗ Step through one chapter: "${bar42}" then "${bar42b}" sent ${sent42.length} url ${p21.url()} axe ${bad42.map((v) => v.id).join(",")}`); }
  else console.log(`✓ A chapter's "Step through these" runs the found places over that chapter only ("${bar42}"), Next steps within it; no new search, the words stay out of the address (axe clean)`);
  // L28: the Writer's Room finds a phrase across every work, with its sentence; each place opens in the proof copy at the paragraph
  await p21.goto(`${BASE}/writers-room`);
  await p21.getByRole("searchbox", { name: "Word or phrase" }).fill("manuscript ARRIVES");
  await p21.getByRole("searchbox", { name: "Word or phrase" }).press("Enter");
  await p21.locator("[data-room-find-lines] li").first().waitFor();
  const said28 = ((await p21.locator("[data-room-find-said]").textContent()) ?? "").trim();
  const first28 = ((await p21.locator("[data-room-find-lines] li").first().innerText()) ?? "").trim();
  const marked28 = ((await p21.locator("[data-room-find-lines] mark").first().textContent()) ?? "").trim();
  await p21.evaluate(axeSource);
  const bad28 = (await p21.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const over28 = await p21.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  // L34: how many times in each work, under the count
  const per34 = ((await p21.locator("[data-room-find-per-work]").innerText()) ?? "").replace(/\s+/g, " ").trim();
  const total34 = Number((/is found (\d+) times/.exec(said28) ?? [])[1] ?? -1);
  const sum34 = [...per34.matchAll(/ (\d+)(?= ·|$)/g)].reduce((n, m) => n + Number(m[1]), 0);
  // L43: how many times in each chapter of each work, under the per-work line
  const sumIn43 = (t) => [...t.matchAll(/ · (\d+)(?=,|$)/g)].reduce((n, m) => n + Number(m[1]), 0);
  const all43 = (await p21.locator("[data-room-find-per-chapter] li").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  // L29: the lines on screen download as a spreadsheet file
  const [dl29] = await Promise.all([p21.waitForEvent("download"), p21.locator("[data-room-find-csv]").click()]);
  const csv29 = readFileSync(await dl29.path(), "utf8").replace(/^\ufeff/, "").trimEnd().split("\r\n");
  const lines29 = await p21.locator("[data-room-find-lines] li").count();
  if (!/^writers-room-find-manuscript-arrives-\d{4}-\d{2}-\d{2}\.csv$/.test(dl29.suggestedFilename()) || csv29[0] !== "work,chapter,paragraph,sentence" || csv29.length !== lines29 + 4 || !csv29[1].startsWith("Placeholder Work One,Chapter 1,1,") || !/ found \d+ times in 3 works; \d+ sentences listed$/.test(csv29[csv29.length - 2]) || csv29[csv29.length - 1] !== per34.replace(/^By work: /, "")) { failures++; console.log(`✗ Find across your works download: ${dl29.suggestedFilename()} ${csv29.length} rows for ${lines29} lines; ${csv29[1]} … ${csv29[csv29.length - 1]}`); }
  else console.log(`✓ Find across your works downloads its ${lines29} lines as ${dl29.suggestedFilename()}, then the full count`);
  // L31: one work only, named in the count
  await p21.getByRole("combobox", { name: "Look in" }).selectOption("placeholder-work-three");
  await p21.getByRole("search", { name: "Find across your works" }).getByRole("button", { name: "Find", exact: true }).click();
  await p21.locator("[data-room-find-said]", { hasText: "in Placeholder Work Three" }).waitFor();
  const said31 = ((await p21.locator("[data-room-find-said]").textContent()) ?? "").trim();
  const only31 = await p21.locator("[data-room-find-lines] a").allTextContents();
  const per34one = await p21.locator("[data-room-find-per-work]").count();
  const one43 = (await p21.locator("[data-room-find-per-chapter] li").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  const total43 = Number((/is found (\d+) times/.exec(said31) ?? [])[1] ?? -1);
  if (all43.length !== 3 || !all43[0].startsWith("Placeholder Work One: Chapter 1 · ") || all43.reduce((n, t) => n + sumIn43(t), 0) !== total34 || one43.length !== 1 || !/^Chapter 1 · \d+(, Chapter \d+ · \d+)*$/.test(one43[0] ?? "") || sumIn43(one43[0] ?? "") !== total43) { failures++; console.log(`✗ Find across your works, by chapter: ${JSON.stringify(all43)} (of ${total34}); one work ${JSON.stringify(one43)} (of ${total43})`); }
  else console.log(`✓ Find across your works says how many times in each chapter of each work ("${all43[0]}"), and of the one work chosen ("${one43[0]}"), summing to the full counts`);
  // L44: a chapter count is a tap that searches again in just that work and chapter
  const go44 = p21.locator("[data-room-find-go='placeholder-work-three:2']");
  const text44 = ((await go44.innerText()) ?? "").replace(/\s+/g, " ").trim(), name44 = await go44.getAttribute("aria-label");
  await go44.focus(); await p21.keyboard.press("Enter");
  await p21.locator("[data-room-find-said]", { hasText: "Placeholder Work Three, Chapter 2" }).waitFor();
  const said44 = ((await p21.locator("[data-room-find-said]").textContent()) ?? "").trim();
  const pick44 = [await p21.getByRole("combobox", { name: "Look in" }).inputValue(), await p21.getByRole("combobox", { name: "Chapter" }).inputValue()];
  const lines44 = await p21.locator("[data-room-find-lines] a").allTextContents();
  const focus44 = await p21.evaluate(() => document.activeElement?.hasAttribute("data-room-find-said") ?? false);
  const [dl44] = await Promise.all([p21.waitForEvent("download"), p21.locator("[data-room-find-csv]").click()]);
  const csv44 = readFileSync(await dl44.path(), "utf8").replace(/^\ufeff/, "").trimEnd().split("\r\n");
  await p21.evaluate(axeSource);
  const bad44 = (await p21.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const n44 = Number((/ · (\d+)$/.exec(text44) ?? [])[1] ?? -1);
  if (!text44.startsWith("Chapter 2 · ") || name44 !== `${text44}: find in Placeholder Work Three, Chapter 2 only` || !said44.startsWith(`“manuscript ARRIVES” is found ${n44} time`) || pick44.join() !== "placeholder-work-three,2" || !lines44.length || !lines44.every((t) => t.startsWith("Placeholder Work Three · Chapter 2 ·")) || !focus44 || !/ in Placeholder Work Three, Chapter 2; \d+ sentences? listed"$/.test(csv44[csv44.length - 1]) || bad44.length) { failures++; console.log(`✗ A chapter count searching again: "${text44}" (${name44}) said "${said44}" pickers ${pick44} ${lines44.length} lines focus ${focus44} download ends ${csv44[csv44.length - 1]} axe ${bad44.map((v) => v.id).join(",")}`); }
  else console.log(`✓ A chapter count in Find across your works ("${text44}") searches again in just that work and chapter by keyboard ("${said44}"), both pickers set, the download follows (axe clean)`);
  await p21.getByRole("combobox", { name: "Chapter" }).selectOption("");
  // L46: only works shared with readers (none in the preview); not offered once a work is chosen
  const box46 = p21.getByRole("checkbox", { name: "Only works shared with readers" });
  const off46 = await box46.count();
  await p21.getByRole("combobox", { name: "Look in" }).selectOption("");
  await box46.check();
  await p21.getByRole("search", { name: "Find across your works" }).getByRole("button", { name: "Find", exact: true }).click();
  await p21.locator("[data-room-find-said]", { hasText: "shared with readers" }).waitFor();
  const said46 = ((await p21.locator("[data-room-find-said]").textContent()) ?? "").trim();
  const lines46 = await p21.locator("[data-room-find-lines] li").count();
  await p21.evaluate(axeSource);
  const bad46 = (await p21.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const over46 = await p21.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await box46.uncheck();
  await p21.getByRole("combobox", { name: "Look in" }).selectOption("placeholder-work-three");
  if (off46 !== 0 || said46 !== "“manuscript ARRIVES” isn't in any work shared with readers." || lines46 !== 0 || bad46.length || over46 > 0) { failures++; console.log(`✗ Find across your works, shared only: box with a work chosen ${off46} said "${said46}" ${lines46} lines axe ${bad46.map((v) => v.id).join(",")} overflow ${over46}`); }
  else console.log(`✓ Find across your works can look only in works shared with readers ("${said46}"); not offered once a work is chosen (axe clean, no sideways scroll at 375px)`);
  // L45: the last five searches, kept in this browser only, as taps that search again, with Clear
  const chips45 = await p21.locator("[data-room-find-recent] button:not(:has-text('Clear'))").allTextContents();
  await p21.getByRole("searchbox", { name: "Word or phrase" }).fill("placeholder");
  await p21.getByRole("searchbox", { name: "Word or phrase" }).press("Enter");
  await p21.locator("[data-room-find-said]", { hasText: "“placeholder”" }).waitFor();
  const chips45b = await p21.locator("[data-room-find-recent] button:not(:has-text('Clear'))").allTextContents();
  await p21.locator("[data-room-find-recent]").getByRole("button", { name: "manuscript ARRIVES", exact: true }).click();
  await p21.locator("[data-room-find-said]", { hasText: "“manuscript ARRIVES” is found" }).waitFor();
  const said45 = ((await p21.locator("[data-room-find-said]").textContent()) ?? "").trim();
  const chips45c = await p21.locator("[data-room-find-recent] button:not(:has-text('Clear'))").allTextContents();
  const kept45 = await p21.evaluate(() => [localStorage.getItem("soj:room-recent-finds"), localStorage.getItem("soj:recent-finds")]);
  await p21.evaluate(axeSource);
  const bad45 = (await p21.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const over45 = await p21.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await p21.locator("[data-room-find-recent]").getByRole("button", { name: "Clear recent searches" }).click();
  const gone45 = [await p21.locator("[data-room-find-recent]").count(), await p21.evaluate(() => localStorage.getItem("soj:room-recent-finds")), await p21.evaluate(() => document.activeElement?.id ?? "")];
  if (chips45.join("|") !== "manuscript ARRIVES" || chips45b.join("|") !== "placeholder|manuscript ARRIVES" || chips45c.join("|") !== "manuscript ARRIVES|placeholder" || !said45.includes("in Placeholder Work Three") || !kept45[0] || kept45[0] === kept45[1] || gone45.join("|") !== "0||find-across" || bad45.length || over45 > 0) { failures++; console.log(`✗ Recent searches in Find across your works: ${JSON.stringify([chips45, chips45b, chips45c])} said "${said45}" kept ${JSON.stringify(kept45)} gone ${JSON.stringify(gone45)} axe ${bad45.map((v) => v.id).join(",")} overflow ${over45}`); }
  else console.log(`✓ Find across your works keeps its last searches in this browser only (${JSON.stringify(chips45c)}), a tap searches again ("${said45}"), Clear empties them (axe clean, no sideways scroll at 375px)`);
  if (!/^(By work: )?Placeholder Work One \d+ · Placeholder Work Two \d+ · Placeholder Work Three \d+$/.test(per34) || sum34 !== total34 || per34one !== 0) { failures++; console.log(`✗ Find across your works, by work: "${per34}" sums ${sum34} of ${total34}; one work shows it ${per34one}`); }
  else console.log(`✓ Find across your works says how many times in each work ("${per34}"), summing to the full count; not when looking in one work`);
  if (!/^“manuscript ARRIVES” is found \d+ times in Placeholder Work Three(; \d+ sentences below)?\.$/.test(said31) || !only31.length || !only31.every((t) => t.startsWith("Placeholder Work Three"))) { failures++; console.log(`✗ Find across your works, one work: "${said31}" ${only31.length} lines`); }
  else console.log(`✓ Find across your works looks in one work only ("${said31}")`);
  // L36: one chapter of that work, named in the count; the download follows; Every chapter goes back
  await p21.getByRole("combobox", { name: "Chapter" }).selectOption({ label: "Chapter 2" });
  await p21.getByRole("search", { name: "Find across your works" }).getByRole("button", { name: "Find", exact: true }).click();
  await p21.locator("[data-room-find-said]", { hasText: "Placeholder Work Three, Chapter 2" }).waitFor();
  const said36 = ((await p21.locator("[data-room-find-said]").textContent()) ?? "").trim();
  const only36 = await p21.locator("[data-room-find-lines] a").allTextContents();
  const ch43 = await p21.locator("[data-room-find-per-chapter]").count();  // L43: hidden for one chapter
  if (ch43 !== 0) { failures++; console.log(`✗ Find across your works, one chapter still lists chapter counts (${ch43})`); }
  else console.log("✓ Find across your works hides the chapter counts when one chapter was looked in");
  await p21.evaluate(axeSource);
  const bad36 = (await p21.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const over36 = await p21.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const [dl36] = await Promise.all([p21.waitForEvent("download"), p21.locator("[data-room-find-csv]").click()]);
  const csv36 = readFileSync(await dl36.path(), "utf8").replace(/^\ufeff/, "").trimEnd().split("\r\n");
  await p21.getByRole("combobox", { name: "Look in" }).selectOption("placeholder-work-one");
  const reset36 = await p21.getByRole("combobox", { name: "Chapter" }).inputValue();
  await p21.getByRole("combobox", { name: "Look in" }).selectOption("placeholder-work-three");
  await p21.getByRole("search", { name: "Find across your works" }).getByRole("button", { name: "Find", exact: true }).click();
  await p21.locator("[data-room-find-said]", { hasText: /in Placeholder Work Three(;|\.)/ }).waitFor();
  if (!/^“manuscript ARRIVES” is found \d+ times in Placeholder Work Three, Chapter 2(; \d+ sentences below)?\.$/.test(said36) || !only36.length || !only36.every((t) => t.startsWith("Placeholder Work Three · Chapter 2 ·")) || !/ in Placeholder Work Three, Chapter 2; \d+ sentences? listed"$/.test(csv36[csv36.length - 1]) || reset36 !== "" || bad36.length || over36 > 0) { failures++; console.log(`✗ Find across your works, one chapter: "${said36}" ${only36.length} lines; download ends ${csv36[csv36.length - 1]}; reset "${reset36}" axe ${bad36.map((v) => v.id).join(",")} overflow ${over36}`); }
  else console.log(`✓ Find across your works looks in one chapter of a work ("${said36}"), the download follows, choosing another work goes back to every chapter (axe clean, no sideways scroll at 375px)`);
  await p21.locator("[data-room-find-lines] a").first().click();
  await p21.waitForURL(/\/works\/placeholder-work-three\/proof\?ch=1&para=0/);
  await p21.waitForFunction(() => document.activeElement?.getAttribute("data-para") === "0");
  // L38: the line opened starts the found places over that work's lines, with the words marked
  const run38 = await p21.locator("[data-find-run-at]").first().waitFor({ timeout: 8000 }).then(async () => ((await p21.locator("[data-find-run-at]").textContent()) ?? "").trim(), () => "");
  const mark38 = await p21.locator("[data-para='0'] [data-find-mark]").first().waitFor({ timeout: 6000 }).then(() => true, () => false);
  const m38 = /^“manuscript ARRIVES”: found place 1 of (\d+) · .+$/.exec(run38);
  let next38 = "";
  if (m38) {
    await p21.locator("[data-find-run]").getByRole("button", { name: "Next" }).click();
    await p21.locator("[data-find-run-at]", { hasText: "found place 2 of" }).waitFor({ timeout: 8000 }).catch(() => {});
    next38 = ((await p21.locator("[data-find-run-at]").textContent()) ?? "").trim();
    await p21.locator("[data-find-run]").getByRole("button", { name: "Close" }).click();
  }
  const url38 = p21.url();
  if (!m38 || Number(m38[1]) < 2 || !mark38 || !next38.includes("found place 2 of") || /manuscript/i.test(url38)) { failures++; console.log(`✗ A line from Find across your works: run "${run38}" marked ${mark38} next "${next38}" url ${url38}`); }
  else console.log(`✓ A line from Find across your works starts the found places in the proof copy ("${run38}", words marked), Next steps on; the words stay out of the address`);
  if (!/^“manuscript ARRIVES” is found \d+ times in 3 works; \d+ sentences below\.$/.test(said28) || !first28.startsWith("Placeholder Work One · Chapter 1 · paragraph 1") || marked28 !== "manuscript arrives" || bad28.length || over28 > 0) { failures++; console.log(`✗ Find across your works: "${said28}" first "${first28.slice(0, 80)}" marked "${marked28}" axe ${bad28.map((v) => v.id).join(",")} overflow ${over28}`); }
  else console.log(`✓ The Writer's Room finds a phrase across the works ("${said28}"), the words marked in each sentence; a place opens in the proof copy at its paragraph (axe clean, no sideways scroll at 375px)`);
  // L24: the card's On loan now says the same under that loan
  await p21.goto(`${BASE}/card`);
  const onCard24 = p21.locator("section[aria-labelledby='on-loan'] li", { hasText: "Placeholder Work Two" }).locator("[data-renew-finish]");
  const card24 = (await onCard24.count()) ? (await onCard24.innerText()).trim() : "";
  await p21.evaluate(axeSource);
  const bad24 = (await p21.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const same24 = late ? card24.split(": ")[0] === renewLine.split(": ")[0] && /^Renewing makes it due back .+: about /.test(card24) : !card24;
  if (!same24 || bad24.length) { failures++; console.log(`✗ The card's On loan now doesn't say what renewing would change like the loan desk: "${card24}" vs "${renewLine}" axe ${bad24.map((v) => v.id).join(",")}`); }
  else console.log(`✓ The card's On loan now says what renewing would change, as the loan desk does (axe clean)`);
  await p21.goto(`${BASE}/ledger`);
  const row = p21.locator("#hours ~ table tr", { hasText: "Placeholder Work Two" });
  const mark = row.locator("[data-wont-finish]");
  const rows = await row.count();
  // L22: the top tile counts it and leads down to Hours per book
  const tile = p21.locator("dl > div", { has: p21.locator("dt", { hasText: "Won't finish in time" }) });
  const tileText = (await tile.count()) ? (await tile.innerText()).replace(/\s+/g, " ").trim() : "";
  const tileHref = (await tile.locator("a").count()) ? await tile.locator("a").getAttribute("href") : null;
  const marked = await mark.count();
  const text = marked ? (await mark.innerText()).replace(/\s+/g, " ").trim() : "";
  await p21.evaluate(axeSource);
  const bad = (await p21.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const over = await p21.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  let landed = !late;
  if (late && marked) { await mark.getByRole("link").click(); await p21.waitForURL(/\/works\/placeholder-work-two#loan-desk$/); landed = (await p21.locator("#loan-desk").count()) > 0; }
  const ok = rows > 0 && slip && (late ? marked === 1 && text.includes(slip.replace(/ Renew it for more time\.$/, "")) && /Renew it at the loan desk/.test(text) : marked === 0)
    && (late ? /1 loan see Hours per book/.test(tileText) && tileHref === "#hours" : !tileText)
    && landed && !bad.length && over <= 0;
  if (!ok) { failures++; console.log(`✗ Won't finish in time in Hours per book: tile "${tileText}" ${tileHref} rows ${rows} slip "${slip}" marked ${marked} "${text}" landed ${landed} axe ${bad.map((v) => v.id).join(",")} overflow ${over}`); }
  else console.log(`✓ Hours per book ${late ? `(and the top tile, "${tileText}") marks a loan that won't finish before it's due ("${text.slice(0, 60)}…"), linked to its loan desk` : "leaves a loan that will finish unmarked"}, with the slip's verdict, axe clean at 375px`);
  await ctx21.close();
}

// L15: on a work in a series, the reading-time box offers and answers "What should I read next in the series?"
{
  const ctx15 = await browser.newContext({ viewport: { width: 375, height: 900 } });
  const p15 = await ctx15.newPage();
  await p15.goto(`${BASE}/halls?canon=all`);
  const href = await p15.locator("[data-series-group] ul > li a").first().getAttribute("href").catch(() => null);
  if (!href) console.log("– Next in the series: no work on these shelves has a series (covered by unit tests)");
  else {
    await p15.goto(`${BASE}${href}`);
    const chip = p15.getByRole("button", { name: "What should I read next in the series?" });
    const offered = await chip.count();
    let answer = "";
    if (offered) {
      await chip.first().click();
      const slip = p15.locator("figure", { hasText: "You asked: What should I read next in the series?" }).first();
      await slip.waitFor();
      answer = ((await slip.locator("p").textContent()) ?? "").trim();
    }
    const over = await p15.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const ok = offered && /^(This one: .+ is the first of the \d+ works of .+ you haven't finished\. About .+ at your pace\.|.+, the first of the \d+ works of .+ you haven't finished\. About .+ at your pace\.|You've read the whole series: all the \d+ works of .+\.)$/.test(answer) && over <= 0;
    if (!ok) { failures++; console.log(`✗ Next in the series: chip ${offered} "${answer}" overflow ${over}`); }
    else console.log(`✓ The reading-time box says what to read next in the series ("${answer}")`);
  }
  await ctx15.close();
}

// L16: with one work of a series read to the end and the next not begun, the front hall names the next work
{
  const ctx16 = await browser.newContext({ viewport: { width: 375, height: 900 } });
  const p16 = await ctx16.newPage();
  await p16.goto(`${BASE}/halls?canon=all`);
  const hrefs = await p16.locator("[data-series-group] ul > li a").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  if (!hrefs.includes("/works/placeholder-work-one")) console.log("– Next in your series on the front hall: Placeholder Work One is in no series on these shelves (covered by unit tests)");
  else {
    await p16.goto(`${BASE}/`);
    const before = await p16.locator("[data-next-in-series]").count();
    await ctx16.addCookies([{ name: "soj_preview_sessions", value: encodeURIComponent(JSON.stringify([{ id: "qa-l16", slug: "placeholder-work-one", position: 6, wordsRead: 99999, activeMs: 600000, endedAt: Date.now() - 1000 }])), url: BASE }]);
    await p16.goto(`${BASE}/?canon=all`);
    const line = p16.locator("[data-next-in-series]");
    const text = (await line.count()) ? (await line.innerText()).replace(/\s+/g, " ").trim() : "";
    const to = (await line.count()) ? await line.getByRole("link").getAttribute("href") : null;
    await p16.evaluate(axeSource);
    const bad = (await p16.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
    const over = await p16.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const ok = before === 0 && /^Next in your series .+: .+ · about .+ at your pace$/.test(text) && to && to !== "/works/placeholder-work-one" && hrefs.includes(to) && !bad.length && over <= 0;
    if (!ok) { failures++; console.log(`✗ Next in your series on the front hall: before ${before} "${text}" to ${to} axe ${bad.map((v) => v.id).join(",")} overflow ${over}`); }
    else console.log(`✓ The front hall names the next work in a series begun ("${text}"), axe clean at 375px`);
  }
  await ctx16.close();
}

// L3 (L1): "Send to Chainline" opens, passes axe, and downloads the edition + book.json zip.
{
  const ctx6 = await browser.newContext({ acceptDownloads: true, viewport: { width: 375, height: 900 } });
  const p6 = await ctx6.newPage();
  await p6.goto(`${BASE}/writers-room`);
  const send = p6.locator("summary", { hasText: "Send to Chainline" }).first();
  await send.click();
  const form = p6.locator("details[open] form").first();
  await form.getByRole("status").filter({ hasText: "Not sent to Chainline" }).waitFor(); // hydrated: the card is read from this browser
  await form.getByLabel("Subtitle").fill("QA subtitle");
  await p6.evaluate(axeSource);
  const bad = (await p6.evaluate(async () => await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  const overflow = await p6.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const [dl] = await Promise.all([p6.waitForEvent("download"), form.getByRole("button", { name: "Download for Chainline" }).click()]);
  const zip = readFileSync(await dl.path()).toString("latin1");
  const ok = /-for-chainline-\d{4}-\d{2}-\d{2}\.zip$/.test(dl.suggestedFilename()) && zip.includes("book.json") && zip.includes('"subtitle": "QA subtitle"')
    && zip.includes("placeholder: true") && zip.includes('"author": "Itumeleng Ntseng"');
  if (bad.length || overflow > 0 || !ok) { failures++; console.log(`✗ Send to Chainline: ${bad.map((v) => v.id).join(", ")} overflow ${overflow} zip ${ok ? "ok" : "wrong"} (${dl.suggestedFilename()})`); }
  else console.log(`✓ Send to Chainline downloads ${dl.suggestedFilename()} (edition + card), axe clean at 375px`);
  // L5: the next visit says when it was last sent and starts from that card
  await p6.reload();
  await p6.locator("summary", { hasText: "Send to Chainline" }).first().click();
  const again = p6.locator("details[open] form").first();
  await again.getByRole("status").filter({ hasText: "Last sent to Chainline" }).waitFor({ timeout: 5000 }).catch(() => {});
  const status = await again.getByRole("status").innerText();
  const kept = await again.getByLabel("Subtitle").inputValue();
  if (!status.includes("Last sent to Chainline") || kept !== "QA subtitle") { failures++; console.log(`✗ Send to Chainline remembers the last send: "${status}" subtitle "${kept}"`); }
  else console.log(`✓ Send to Chainline remembers the last send ("${status.slice(0, 40)}…") and its card`);
  // L6: the form says whether the zip brings a glossary (preview mode: glossaries aren't switched on)
  const gnote = await again.locator("[data-glossary-note]").innerText().catch(() => "");
  if (!/glossary/i.test(gnote)) { failures++; console.log(`✗ Send to Chainline's glossary line: "${gnote}"`); }
  else console.log(`✓ Send to Chainline says what glossary goes with the zip ("${gnote.slice(0, 50)}…")`);
  // L7: the card preview follows the form as it changes
  await again.getByLabel("Subtitle").fill("QA live subtitle");
  await again.getByLabel("Colour on Chainline's shelf").fill("#ffffff");
  const prev = again.locator("[data-card-preview] div").first();
  const prevText = await prev.innerText();
  const prevInk = await prev.evaluate((e) => getComputedStyle(e).color);
  const prevBg = await prev.evaluate((e) => getComputedStyle(e).backgroundColor);
  if (!prevText.includes("QA live subtitle") || prevInk !== "rgb(17, 17, 17)" || prevBg !== "rgb(255, 255, 255)") { failures++; console.log(`✗ Send to Chainline's card preview: "${prevText}" ${prevInk} on ${prevBg}`); }
  else console.log("✓ Send to Chainline's card preview follows the colour and subtitle live (dark title on a light field)");
  // L8: a colour that makes the small subtitle hard to read gets a warning, and a good one clears it
  const warn = again.locator("[data-contrast-warning]");
  const quiet = await warn.innerText();
  await again.getByLabel("Colour on Chainline's shelf").fill("#f31122");
  const loud = await warn.innerText();
  await p6.evaluate(axeSource);
  // the aria-hidden field is a faithful picture of the hard-to-read card the warning is about, so only it is left out
  const wAxe = (await p6.evaluate(async () => await axe.run({ include: [["body"]], exclude: [["[data-card-preview] > [aria-hidden]"]] }, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
  await again.getByLabel("Colour on Chainline's shelf").fill("#121212");
  const cleared = await warn.innerText();
  if (quiet !== "" || !loud.includes("hard to read") || cleared !== "" || wAxe.length) { failures++; console.log(`✗ Send to Chainline's subtitle warning: "${quiet}" / "${loud}" / "${cleared}" axe ${wAxe.map((v) => v.id + ": " + v.nodes.map((n) => n.target.join(" ") + " " + (n.any[0] ? n.any[0].message : "")).join(" | ")).join(",")}`); }
  else console.log("✓ Send to Chainline warns when the subtitle would be hard to read on the colour, and clears it (axe clean)");
  // L48: compare with the edition sent last time — the zip just downloaded is the same; an altered .md lists what differs
  {
    const pick = again.getByLabel("Compare with the edition you sent last time");
    const result = again.locator("[data-compare-result]");
    await pick.setInputFiles(await dl.path());
    await result.filter({ hasText: "That edition had" }).waitFor({ timeout: 10000 }).catch(() => {});
    const sameText = await result.innerText();
    const slugNow = new URL(await again.getAttribute("action"), BASE).pathname.split("/").pop();
    const nowMd = await p6.evaluate(async (u) => (await fetch(u)).text(), `/writers-room/export/${slugNow}`);
    const firstHead = /^## (.+)$/m.exec(nowMd)[1];
    const altered = nowMd.replace(`## ${firstHead}`, `## ${firstHead} (QA earlier title)`) + "\n## QA chapter since cut\n\nPlaceholder words for a chapter that has gone since.\n";
    await pick.setInputFiles({ name: "earlier-edition.md", mimeType: "text/markdown", buffer: Buffer.from(altered, "utf8") });
    await result.locator("li").first().waitFor({ timeout: 10000 }).catch(() => {});
    const diffText = await result.innerText();
    const kinds = await result.locator("li").evaluateAll((ls) => ls.map((l) => l.getAttribute("data-kind")));
    await p6.evaluate(axeSource);
    const cAxe = (await p6.evaluate(async () => await axe.run({ include: [["[data-edition-compare]"]] }, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
    const cOver = await p6.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const leaks = /Placeholder words for a chapter/.test(diffText);
    if (!/same, word for word/.test(sameText) || !/unchanged/.test(sameText) || !kinds.includes("renamed") || !kinds.includes("gone")
      || !/is gone \(it had 9 words\)/.test(diffText) || !/changes: chapter 1/.test(diffText) || leaks || cAxe.length || cOver > 0) {
      failures++; console.log(`✗ Send to Chainline's compare: "${sameText.slice(0, 120)}" / "${diffText.slice(0, 300)}" kinds ${kinds} axe ${cAxe.map((v) => v.id)} overflow ${cOver}`);
    } else console.log(`✓ Send to Chainline compares with the edition sent last time: the same zip changes nothing; an altered .md lists ${kinds.length} differences (titles and counts only, axe clean)`);
  }
  // L9: once one work in a series is sent, another in the same series offers its colour one click away
  const tags = await p6.locator("details[data-series]").evaluateAll((ds) => ds.map((d) => d.getAttribute("data-series")));
  const twin = tags.findIndex((t, i) => t && tags.indexOf(t) !== i);
  if (twin < 0) console.log("– Send to Chainline's series colour: no two works on this shelf share a series (covered by unit tests)");
  else {
    const first = tags.indexOf(tags[twin]);
    const d1 = p6.locator("details[data-series]").nth(first), d2 = p6.locator("details[data-series]").nth(twin);
    await p6.reload();
    await d1.locator("summary").click();
    await d1.getByRole("status").filter({ hasText: "sent to Chainline" }).first().waitFor();
    await d1.getByLabel("Colour on Chainline's shelf").fill("#2a5db0");
    await Promise.all([p6.waitForEvent("download"), d1.getByRole("button", { name: "Download for Chainline" }).click()]);
    await d1.locator("summary").click();
    await d2.locator("summary").click();
    const btn = d2.locator("[data-series-colour]");
    await btn.waitFor({ timeout: 5000 }).catch(() => {});
    const offered = await btn.count();
    if (offered) await btn.click();
    const got = await d2.getByLabel("Colour on Chainline's shelf").inputValue();
    const gone = await d2.locator("[data-series-colour]").count();
    await p6.evaluate(axeSource);
    const sAxe = (await p6.evaluate(async () => await axe.run({ include: [["body"]], exclude: [["[data-card-preview] > [aria-hidden]"]] }, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }))).violations.filter((v) => ["serious", "critical"].includes(v.impact));
    const sOver = await p6.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (!offered || got !== "#2a5db0" || gone || sAxe.length || sOver > 0) { failures++; console.log(`✗ Send to Chainline's series colour: offered ${offered} colour ${got} still offered ${gone} axe ${sAxe.map((v) => v.id).join(",")} overflow ${sOver}`); }
    else console.log("✓ Send to Chainline offers the colour last sent for the series on another work, one click away (axe clean at 375px)");
  }
  await ctx6.close();
}

// L58: in the Paged layout, on a touch screen, a tap on the text's right edge turns forward and its left edge back;
// a tap in the middle or a mouse click on the edge turns nothing
{
  const touch = await browser.newContext({ viewport: { width: 375, height: 900 }, hasTouch: true, isMobile: true });
  const tp = await touch.newPage();
  await tp.goto(`${BASE}/works/placeholder-work-one`);
  await tp.getByRole("button", { name: "Borrow this work" }).click();
  await tp.getByRole("link", { name: /^Start reading/ }).waitFor();
  await tp.evaluate(() => localStorage.setItem("soj:reader-settings", JSON.stringify({ theme: "sepia", layout: "paged", fontSize: 19 })));
  await tp.goto(`${BASE}/works/placeholder-work-one/read?ch=1`, { waitUntil: "networkidle" });
  const text = tp.locator("#chapter-text");
  await text.waitFor();
  const box = await text.boundingBox();
  const y = box.y + Math.min(box.height, 900 - box.y) / 2;
  const at = async () => { await tp.waitForTimeout(900); return text.evaluate((e) => Math.round(e.scrollLeft / e.clientWidth)); };
  const start = await at();
  await tp.touchscreen.tap(box.x + box.width - 6, y);
  const next = await at();
  await tp.touchscreen.tap(box.x + box.width / 2, y);
  const mid = await at();
  await tp.touchscreen.tap(box.x + 6, y);
  const back = await at();
  await tp.mouse.click(box.x + box.width - 6, y);
  const mouse = await at();
  const kept = await tp.evaluate(() => Object.keys(sessionStorage).filter((k) => /tap|edge/i.test(k)).concat(Object.keys(localStorage).filter((k) => /tap|edge/i.test(k))));
  await touch.close();
  if (start !== 0 || next !== 1 || mid !== 1 || back !== 0 || mouse !== 0 || kept.length) {
    failures++; console.log(`✗ Paged edge taps: start ${start}, right edge ${next}, middle ${mid}, left edge ${back}, mouse ${mouse}, kept ${JSON.stringify(kept)}`);
  } else console.log("✓ Paged layout on a touch screen: a tap on the right edge turns forward and the left edge back; the middle and a mouse click don't");
}

// L63: on a phone the reading settings sit in a panel; these steps open it first
const openSettings = async (pg) => { const t = pg.locator("[data-settings-toggle]"); if (await t.isVisible() && (await t.getAttribute("aria-expanded")) !== "true") await t.click(); };
// L59: Keep screen on takes the screen wake lock (a stand-in here), keeps the choice with the reader settings,
// takes it again when the tab comes back, says so where the browser can't; nothing goes to the server
{
  const fake = () => { window.__wake = { req: 0, rel: 0, live: null }; window.__vis = "visible";
    Object.defineProperty(document, "visibilityState", { get: () => window.__vis, configurable: true });
    const wl = { request: async () => { window.__wake.req++; const t = new EventTarget();
      t.release = async () => { if (t.done) return; t.done = true; window.__wake.rel++; t.dispatchEvent(new Event("release")); };
      window.__wake.live = t; return t; } };
    Object.defineProperty(Navigator.prototype, "wakeLock", { get: () => wl, configurable: true }); };
  const wctx = await browser.newContext({ viewport: { width: 375, height: 900 } });
  await wctx.addInitScript(fake);
  const wp = await wctx.newPage();
  const sent = [];
  wp.on("request", (r) => { if (/wake|screen/i.test(r.url() + (r.postData() ?? ""))) sent.push(r.url()); });
  await wp.goto(`${BASE}/works/placeholder-work-one`);
  await wp.getByRole("button", { name: "Borrow this work" }).click();
  await wp.getByRole("link", { name: /^Start reading/ }).waitFor();
  await wp.goto(`${BASE}/works/placeholder-work-one/read?ch=1`, { waitUntil: "networkidle" });
  await openSettings(wp);
  const sw = wp.locator("[data-screen-on]");
  const before = [await sw.textContent(), await sw.getAttribute("aria-pressed")];
  await sw.focus(); await wp.keyboard.press("Enter");
  await wp.waitForFunction(() => window.__wake.req === 1);
  await wp.getByText("The screen stays on while this chapter is open.").waitFor();
  const on = [await sw.textContent(), await sw.getAttribute("aria-pressed"), await wp.evaluate(() => JSON.parse(localStorage.getItem("soj:reader-settings")).keepScreenOn)];
  await wp.evaluate(axeSource);
  const ax = await wp.evaluate(async () => (await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] })).violations.map((v) => v.id));
  const wide = await wp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await wp.evaluate(() => { window.__vis = "hidden"; window.__wake.live.release(); document.dispatchEvent(new Event("visibilitychange"));
    window.__vis = "visible"; document.dispatchEvent(new Event("visibilitychange")); });
  await wp.waitForFunction(() => window.__wake.req === 2);
  await wp.reload({ waitUntil: "networkidle" });
  await openSettings(wp);
  await wp.waitForFunction(() => window.__wake.req === 1);
  const kept = [await sw.textContent(), await sw.getAttribute("aria-pressed")];
  await sw.click();
  await wp.waitForFunction(() => window.__wake.rel === 1);
  const off = [await sw.textContent(), await wp.evaluate(() => JSON.parse(localStorage.getItem("soj:reader-settings")).keepScreenOn)];
  await wctx.close();
  const nctx = await browser.newContext({ viewport: { width: 375, height: 900 } });
  await nctx.addInitScript(() => Object.defineProperty(Navigator.prototype, "wakeLock", { get: () => undefined, configurable: true }));
  const np = await nctx.newPage();
  await np.goto(`${BASE}/works/placeholder-work-one`);
  await np.getByRole("button", { name: "Borrow this work" }).click();
  await np.getByRole("link", { name: /^Start reading/ }).waitFor();
  await np.goto(`${BASE}/works/placeholder-work-one/read?ch=1`, { waitUntil: "networkidle" });
  await openSettings(np);
  await np.locator("[data-screen-on]").click();
  const cant = await np.getByText("This browser can't keep the screen on.").count();
  const cantPressed = await np.locator("[data-screen-on]").getAttribute("aria-pressed");
  await nctx.close();
  const good = JSON.stringify(before) === JSON.stringify(["Keep screen on", "false"]) && JSON.stringify(on) === JSON.stringify(["Screen kept on", "true", true])
    && !ax.length && wide <= 0 && JSON.stringify(kept) === JSON.stringify(["Screen kept on", "true"])
    && JSON.stringify(off) === JSON.stringify(["Keep screen on", false]) && !sent.length && cant === 1 && cantPressed === "false";
  if (!good) { failures++; console.log(`✗ Keep screen on: ${JSON.stringify({ before, on, ax, wide, kept, off, sent, cant, cantPressed })}`); }
  else console.log("✓ Keep screen on: takes the wake lock, again on coming back to the tab, kept with the reader settings, says so where the browser can't (axe clean at 375px, nothing sent)");
}

// L60: line spacing (Close, Standard, Open) kept with the reader settings; in the Paged layout the reader stays on the
// paragraph they were on as the pages reflow; no sideways scroll at Open with the largest text
{
  const lctx = await browser.newContext({ viewport: { width: 375, height: 900 } });
  const lp = await lctx.newPage();
  await lp.goto(`${BASE}/works/placeholder-work-one`);
  await lp.getByRole("button", { name: "Borrow this work" }).click();
  await lp.getByRole("link", { name: /^Start reading/ }).waitFor();
  await lp.evaluate(() => localStorage.setItem("soj:reader-settings", JSON.stringify({ theme: "dark", layout: "paged", fontSize: 28 })));
  await lp.goto(`${BASE}/works/placeholder-work-one/read?ch=1`, { waitUntil: "networkidle" });
  await openSettings(lp);
  const ls = lp.locator("[data-line-spacing]");
  const text = lp.locator("#chapter-text");
  const lh = () => text.evaluate((e) => Math.round(parseFloat(getComputedStyle(e).lineHeight) / parseFloat(getComputedStyle(e).fontSize) * 1000) / 1000);
  const first = () => text.evaluate((e) => { const l = e.getBoundingClientRect().left; return [...e.querySelectorAll("[data-para]")].find((p) => p.getBoundingClientRect().left >= l - 2 && p.getBoundingClientRect().right > 0)?.dataset.para; });
  const base = [await ls.textContent(), await lh()];
  await text.evaluate((e) => { e.scrollLeft = e.clientWidth * 2; });
  await lp.waitForTimeout(300);
  const was = await first();
  await ls.focus(); await lp.keyboard.press("Enter");
  await lp.waitForTimeout(500);
  const open = [await ls.textContent(), await lh(), await lp.getByText("Line spacing: Open").count()];
  const nowFirst = await first();
  const wide = await lp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await lp.evaluate(axeSource);
  const ax = await lp.evaluate(async () => (await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] })).violations.map((v) => v.id));
  await lp.reload({ waitUntil: "networkidle" });
  await openSettings(lp);
  const kept = [await ls.textContent(), await lh(), await lp.evaluate(() => JSON.parse(localStorage.getItem("soj:reader-settings")).lineSpacing)];
  await ls.click();
  const close = [await ls.textContent(), await lh()];
  await lctx.close();
  const good = base.join() === "Lines: Standard,1.625" && open.join() === "Lines: Open,1.95,1" && was !== undefined && nowFirst === was
    && wide <= 0 && !ax.length && kept.join() === "Lines: Open,1.95,open" && close.join() === "Lines: Close,1.45";
  if (!good) { failures++; console.log(`✗ Line spacing: ${JSON.stringify({ base, was, open, nowFirst, wide, ax, kept, close })}`); }
  else console.log(`✓ Line spacing: Close, Standard, Open kept with the reader settings; Paged stays on paragraph ${was} as the pages reflow (axe clean, no sideways scroll at Open with the largest text)`);
}

// L61: Full screen takes the reading room full screen and back (keyboard), isn't kept, and isn't offered where the
// browser can't; in the Paged layout the reader stays on their paragraph
{
  const fctx = await browser.newContext({ viewport: { width: 375, height: 900 } });
  const fp = await fctx.newPage();
  await fp.goto(`${BASE}/works/placeholder-work-one`);
  await fp.getByRole("button", { name: "Borrow this work" }).click();
  await fp.getByRole("link", { name: /^Start reading/ }).waitFor();
  await fp.evaluate(() => localStorage.setItem("soj:reader-settings", JSON.stringify({ theme: "dark", layout: "paged", fontSize: 24 })));
  await fp.goto(`${BASE}/works/placeholder-work-one/read?ch=1`, { waitUntil: "networkidle" });
  await openSettings(fp);
  const fb = fp.locator("[data-full-screen]");
  const shown = await fb.textContent();
  await fb.focus(); await fp.keyboard.press("Enter");
  await fp.waitForFunction(() => !!document.fullscreenElement && document.querySelector("[data-full-screen]")?.textContent === "Leave full screen");
  await fp.evaluate(axeSource);
  const ax = await fp.evaluate(async () => (await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] })).violations.map((v) => v.id));
  const wide = await fp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const focus = await fp.evaluate(() => document.activeElement?.hasAttribute("data-full-screen"));
  await fb.click();
  await fp.waitForFunction(() => !document.fullscreenElement && document.querySelector("[data-full-screen]")?.textContent === "Full screen");
  const kept = await fp.evaluate(() => Object.keys(localStorage).filter((k) => /full/i.test(k)).concat(/full/i.test(localStorage.getItem("soj:reader-settings") ?? "") ? ["settings"] : []));
  await fctx.close();
  const gctx = await browser.newContext({ viewport: { width: 375, height: 900 } });
  await gctx.addInitScript(() => Object.defineProperty(Document.prototype, "fullscreenEnabled", { get: () => false, configurable: true }));
  const gp = await gctx.newPage();
  await gp.goto(`${BASE}/works/placeholder-work-one`);
  await gp.getByRole("button", { name: "Borrow this work" }).click();
  await gp.getByRole("link", { name: /^Start reading/ }).waitFor();
  await gp.goto(`${BASE}/works/placeholder-work-one/read?ch=1`, { waitUntil: "networkidle" });
  await openSettings(gp);
  const none = await gp.locator("[data-full-screen]").count();
  await gctx.close();
  if (shown !== "Full screen" || ax.length || wide > 0 || !focus || kept.length || none !== 0) {
    failures++; console.log(`✗ Full screen: ${JSON.stringify({ shown, ax, wide, focus, kept, none })}`);
  } else console.log("✓ Full screen: the reading room goes full screen and back from the keyboard (axe clean at 375px), not kept, not offered where the browser can't");
}

// L62: the reading ruler sits behind the line clicked, ↓/↑ move it a line, the text keeps 4.5:1 over it on dark,
// sepia and light, it's kept with the reader settings and works in Paged; ↓ scrolls as usual with it off
{
  const rctx = await browser.newContext({ viewport: { width: 375, height: 900 } });
  const rp = await rctx.newPage();
  await rp.goto(`${BASE}/works/placeholder-work-one`);
  await rp.getByRole("button", { name: "Borrow this work" }).click();
  await rp.getByRole("link", { name: /^Start reading/ }).waitFor();
  await rp.goto(`${BASE}/works/placeholder-work-one/read?ch=1`, { waitUntil: "networkidle" });
  await openSettings(rp);
  const rb = rp.locator("[data-ruler-toggle]");
  const before = [await rb.textContent(), await rb.getAttribute("aria-pressed")];
  await rb.focus(); await rp.keyboard.press("Enter");
  const on = [await rb.textContent(), await rb.getAttribute("aria-pressed")];
  await rp.keyboard.press("Escape");
  const lineY = () => rp.evaluate(() => { const p = document.querySelector("#chapter-text [data-para] > p"); const r = document.createRange(); r.selectNodeContents(p);
    const q = [...r.getClientRects()].filter((x) => x.height > 2); const t = q[Math.min(2, q.length - 1)]; return t.top + t.height / 2; });
  const bandBox = () => rp.evaluate(() => { const e = document.querySelector("[data-ruler]"); if (!e) return null; const r = e.getBoundingClientRect(); return [r.top + scrollY, r.bottom + scrollY]; });
  const ratio = () => rp.evaluate(() => { const rgb = (c) => c.match(/\d+/g).slice(0, 3).map(Number);
    const L = (a) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(a[0]) + 0.7152 * f(a[1]) + 0.0722 * f(a[2]); };
    const x = L(rgb(getComputedStyle(document.querySelector("[data-ruler]")).backgroundColor)), y = L(rgb(getComputedStyle(document.querySelector("#chapter-text p")).color));
    return Math.round((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) * 100) / 100; });
  await rp.evaluate(() => window.scrollTo(0, 0));
  const y = await lineY();
  await rp.mouse.click(187, y); await rp.waitForTimeout(150);
  const clicked = await bandBox();
  const onLine = !!clicked && clicked[0] <= y + (await rp.evaluate(() => scrollY)) && y + (await rp.evaluate(() => scrollY)) <= clicked[1];
  const ratios = [];
  await openSettings(rp);
  for (const t of ["Sepia", "Light", "Dark"]) { await rp.getByRole("button", { name: t, exact: true }).click(); await rp.waitForTimeout(150); ratios.push(await ratio()); }
  await rp.keyboard.press("Escape");
  await rp.evaluate(() => document.activeElement?.blur());
  await rp.keyboard.press("ArrowDown"); await rp.waitForTimeout(150);
  const down = await bandBox();
  await rp.keyboard.press("ArrowUp"); await rp.waitForTimeout(150);
  const up = await bandBox();
  await rp.evaluate(axeSource);
  const ax = await rp.evaluate(async () => (await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] })).violations.map((v) => v.id + " " + v.nodes.map((n) => n.target.join(" ") + " " + n.failureSummary).join(" | ")));
  const wide = await rp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  // Paged, after a reload: the choice is kept, a click puts the band on this page's line
  await rp.evaluate(() => { const s = JSON.parse(localStorage.getItem("soj:reader-settings")); localStorage.setItem("soj:reader-settings", JSON.stringify({ ...s, layout: "paged" })); });
  await rp.reload({ waitUntil: "networkidle" });
  await openSettings(rp);
  const kept = await rb.getAttribute("aria-pressed");
  await rp.keyboard.press("Escape");
  const py = await lineY();
  await rp.mouse.click(187, py); await rp.waitForTimeout(150);
  const pagedBand = await bandBox();
  await rp.keyboard.press("ArrowDown"); await rp.waitForTimeout(150);
  const pagedDown = await bandBox();
  // off: no band, and ↓ is the browser's again
  await openSettings(rp); await rb.click(); await rp.waitForTimeout(150);
  const offBand = await bandBox();
  await rctx.close();
  const good = before.join() === "Reading ruler,false" && on.join() === "Ruler on,true" && onLine && Math.min(...ratios) >= 4.5
    && down && down[0] > clicked[0] + 10 && up && Math.abs(up[0] - clicked[0]) < 1 && !ax.length && wide <= 0
    && kept === "true" && pagedBand && pagedDown && pagedDown[0] > pagedBand[0] + 10 && offBand === null;
  if (!good) { failures++; console.log(`✗ Reading ruler: ${JSON.stringify({ before, on, y, clicked, onLine, ratios, down, up, ax, wide, kept, pagedBand, pagedDown, offBand })}`); }
  else console.log(`✓ Reading ruler: behind the line clicked, ↓/↑ a line, text at ${Math.min(...ratios)}:1 or better on dark, sepia and light, kept, works in Paged (axe clean at 375px)`);
}

// L63: on a phone the reading settings fold into one panel (Settings), so the tools take fewer rows; Esc closes it
// and hands focus back; on a wide screen everything shows as before
{
  const sctx = await browser.newContext({ viewport: { width: 375, height: 900 } });
  const sp = await sctx.newPage();
  await sp.goto(`${BASE}/works/placeholder-work-one`);
  await sp.getByRole("button", { name: "Borrow this work" }).click();
  await sp.getByRole("link", { name: /^Start reading/ }).waitFor();
  await sp.goto(`${BASE}/works/placeholder-work-one/read?ch=1`, { waitUntil: "networkidle" });
  const header = () => sp.evaluate(() => Math.round(document.querySelector("header").getBoundingClientRect().height));
  const toggle = sp.locator("[data-settings-toggle]");
  const closedH = await header();
  const hiddenTools = !(await sp.locator("[data-line-spacing]").isVisible()) && await sp.getByRole("button", { name: "Bookmark here" }).isVisible();
  await toggle.focus(); await sp.keyboard.press("Enter");
  const openTools = await sp.locator("[data-line-spacing]").isVisible() && (await toggle.getAttribute("aria-expanded")) === "true";
  await sp.evaluate(axeSource);
  const ax = await sp.evaluate(async () => (await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] })).violations.map((v) => v.id));
  const wide = await sp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await sp.locator("[data-line-spacing]").click();
  const stillOpen = await sp.locator("[data-line-spacing]").isVisible();
  await sp.keyboard.press("Escape");
  const closed = !(await sp.locator("[data-line-spacing]").isVisible()) && await sp.evaluate(() => document.activeElement?.hasAttribute("data-settings-toggle"));
  // a fix found by QA137: Bookmark here's hover (paper on ochre) was 3.6:1; it's timber-dark now
  await sp.getByRole("button", { name: "Bookmark here" }).hover();
  const hoverAx = await sp.evaluate(async () => (await axe.run("header", { runOnly: ["wcag2aa"] })).violations.map((v) => v.id));
  ax.push(...hoverAx);
  await sp.setViewportSize({ width: 1280, height: 900 });
  const desk = await sp.locator("[data-line-spacing]").isVisible() && !(await toggle.isVisible());
  await sctx.close();
  if (closedH > 130 || !hiddenTools || !openTools || ax.length || wide > 0 || !stillOpen || !closed || !desk) {
    failures++; console.log(`✗ Reading settings panel: ${JSON.stringify({ closedH, hiddenTools, openTools, ax, wide, stillOpen, closed, desk })}`);
  } else console.log(`✓ Reading settings fold into one panel on a phone (tools ${closedH}px tall, was about 210px); Esc closes it and returns focus; wide screens unchanged (axe clean)`);
}

// L64: "Reset reading settings" puts every setting back to the defaults in one tap, with Undo for a few seconds;
// kept in this browser only (no request goes to the server)
{
  const rctx = await browser.newContext({ viewport: { width: 375, height: 900 } });
  const changed = { theme: "light", layout: "paged", fontSize: 24, keepScreenOn: false, lineSpacing: "open", ruler: true, textWidth: "wide" };
  await rctx.addInitScript((c) => { if (!sessionStorage.getItem("qa64")) { sessionStorage.setItem("qa64", "1"); localStorage.setItem("soj:reader-settings", JSON.stringify(c)); } }, changed);
  const rp = await rctx.newPage();
  await rp.goto(`${BASE}/works/placeholder-work-one`);
  await rp.getByRole("button", { name: "Borrow this work" }).click();
  await rp.getByRole("link", { name: /^Start reading/ }).waitFor();
  await rp.goto(`${BASE}/works/placeholder-work-one/read?ch=1`, { waitUntil: "networkidle" });
  const kept = () => rp.evaluate(() => JSON.parse(localStorage.getItem("soj:reader-settings") || "null"));
  const before = await kept();
  await openSettings(rp);
  const posts = [];
  rp.on("request", (r) => { if (r.method() !== "GET") posts.push(r.url()); });
  const reset = rp.locator("[data-reset-settings]");
  await reset.focus(); await rp.keyboard.press("Enter");
  await rp.locator("[data-undo-reset]").waitFor();
  const afterReset = await kept();
  const said = (await rp.locator("[role=status]").allInnerTexts()).join(" | ");
  const focusStays = await rp.evaluate(() => document.activeElement?.hasAttribute("data-reset-settings"));
  const looksDefault = await rp.evaluate(() => [document.querySelector("[data-line-spacing]").textContent, document.querySelector("[data-ruler-toggle]").textContent]);
  await rp.evaluate(axeSource);
  const ax = await rp.evaluate(async () => (await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] })).violations.map((v) => v.id));
  await rp.locator("[data-undo-reset]").click();
  const afterUndo = await kept();
  const undoGone = !(await rp.locator("[data-undo-reset]").count()) && await rp.evaluate(() => document.activeElement?.hasAttribute("data-reset-settings"));
  await reset.click();
  await rp.waitForTimeout(8600);
  const expired = !(await rp.locator("[data-undo-reset]").count());
  await rp.reload({ waitUntil: "networkidle" });
  const afterReload = await kept();
  await rctx.close();
  const def = { theme: "dark", layout: "scroll", fontSize: 19, keepScreenOn: false, lineSpacing: "standard", ruler: false, textWidth: "standard" };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (!same(before, changed) || !same(afterReset, def) || !/Undo within 8 seconds/.test(said) || !focusStays || looksDefault[0] !== "Lines: Standard" || looksDefault[1] !== "Reading ruler"
    || ax.length || !same(afterUndo, changed) || !undoGone || !expired || !same(afterReload, def) || posts.length) {
    failures++; console.log(`✗ Reset reading settings: ${JSON.stringify({ before, afterReset, said, focusStays, looksDefault, ax, afterUndo, undoGone, expired, afterReload, posts })}`);
  } else console.log("✓ Reset reading settings: one tap back to the defaults, Undo restores them for 8 seconds, focus stays on the button; nothing sent to the server (axe clean at 375px)");
}

// L65: Width (the text's line length) on a wide screen: Standard → Wide → Narrow, kept with the reader settings;
// not shown on a phone, where the text is the screen's width
{
  const wctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const wp = await wctx.newPage();
  await wp.goto(`${BASE}/works/placeholder-work-one`);
  await wp.getByRole("button", { name: "Borrow this work" }).click();
  await wp.getByRole("link", { name: /^Start reading/ }).waitFor();
  await wp.goto(`${BASE}/works/placeholder-work-one/read?ch=1`, { waitUntil: "networkidle" });
  const mainW = () => wp.evaluate(() => Math.round(document.querySelector("main#main").getBoundingClientRect().width));
  const btnW = wp.locator("[data-text-width]");
  const w0 = await mainW();
  await btnW.focus(); await wp.keyboard.press("Enter");
  const w1 = await mainW(); const label1 = await btnW.innerText();
  await btnW.click();
  const w2 = await mainW();
  await wp.reload({ waitUntil: "networkidle" });
  const w3 = await mainW();
  const keptW = await wp.evaluate(() => JSON.parse(localStorage.getItem("soj:reader-settings") || "{}").textWidth);
  await wp.evaluate(axeSource);
  const ax = await wp.evaluate(async () => (await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] })).violations.map((v) => v.id));
  await wp.setViewportSize({ width: 375, height: 900 });
  await openSettings(wp);
  const phoneHidden = !(await btnW.isVisible());
  const wide = await wp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await wctx.close();
  if (w0 !== 768 || w1 !== 1024 || !/Wide/i.test(label1) || w2 !== 576 || w3 !== 576 || keptW !== "narrow" || ax.length || !phoneHidden || wide > 0) {
    failures++; console.log(`✗ Text width: ${JSON.stringify({ w0, w1, label1, w2, w3, keptW, ax, phoneHidden, wide })}`);
  } else console.log(`✓ Text width on a wide screen: Standard ${w0}px → Wide ${w1}px → Narrow ${w2}px, kept after a reload; not shown on a phone (axe clean, no sideways scroll)`);
}

await browser.close();
console.log(failures ? `\n${failures} problem(s)` : "\nAll clear");
process.exit(failures ? 1 : 0);
