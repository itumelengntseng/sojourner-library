// One script for the front room, sign-in, reader and desk. No libraries.
{
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
// CL43: minutes as "1 h 5 min" (the Library's form)
const hm = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
const nobr = t => String(t).replace(/ /g, "\u00a0");  // a time never breaks across lines
// CL46: a "Finish by" day as "Dec 25" (read as a calendar day, not a moment)
const goalDay = d => new Date(d + "T12:00:00").toLocaleDateString(undefined, {day: "numeric", month: "short"});
// CL53/CL54: how a book finished with a "Finish by" day went (CL52's result), "2 days before your day, Dec 25"
const byDay = (f, whose) => { const k = Math.abs(f.days_before), n = `${k} day${k === 1 ? "" : "s"}`;
  return f.days_before > 0 ? `${n} before ${whose} day, ${goalDay(f.date)}` : f.days_before === 0 ? `on ${whose} day, ${goalDay(f.date)}` : `${n} after ${whose} day, ${goalDay(f.date)}`; };
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
const api = async (url, body) => {
  const r = await fetch(url, body ? {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)} : {});
  let data = {}; try { data = await r.json(); } catch (e) {}
  return {status: r.status, data};
};
const toast = msg => { const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); t.textContent = msg; document.body.append(t); setTimeout(() => t.remove(), 3500); };

// each book brings its own colour; its title is set in black or white, whichever reads better on it
const lum = hex => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ""); if (!m) return 0;
  const [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const inkOn = hex => { const L = lum(hex); return (1.05 / (L + 0.05)) >= ((L + 0.05) / 0.0575) ? "#fff" : "#111"; };
const colourOf = b => /^#[0-9a-f]{6}$/i.test(b.colour || "") ? b.colour : "#121212";
// L8: the subtitle is small type on the field, so it needs 4.5:1; say so when the colour falls short
const inkContrast = hex => { const L = lum(hex), I = inkOn(hex) === "#fff" ? 1 : lum("#111111"); return (Math.max(L, I) + 0.05) / (Math.min(L, I) + 0.05); };
const subtitleWarning = (hex, sub) => { if (!(sub || "").trim()) return ""; const r = inkContrast(colourOf({colour: hex}));
  return r < 4.5 ? `The subtitle may be hard to read on this colour (${(Math.floor(r * 10) / 10).toFixed(1)}:1 — small type needs 4.5:1). A little lighter or darker reads better.` : ""; };
const field = (b, tag = "div") => `<${tag} class="field" style="background:${colourOf(b)};color:${inkOn(colourOf(b))}">${esc(b.title)}${b.subtitle ? `<span>${esc(b.subtitle)}</span>` : ""}</${tag}>`;
const freeWords = b => (b.free_chapters || 1) > 1 ? `the first ${b.free_chapters} chapters` : "chapter one";
const facts = b => `${b.chapters.length} chapter${b.chapters.length === 1 ? "" : "s"} · ${freeWords(b)} free`;
const newWords = k => `${k} new chapter${k === 1 ? "" : "s"} since you last read`;
const savedPage = slug => parseInt(store("pos:" + slug) || "0", 10) || 0;
const who = () => api("/api/me").then(({data}) => {
  const w = $("#who"); if (!w) return data;
  w.innerHTML = data.reader ? `<a href="/room">Your room</a> · ${esc(data.reader)} · <a href="#" id="out">Sign out</a>` : `<a href="/login?next=${encodeURIComponent(location.pathname + location.search)}">Sign in</a>`;
  const o = $("#out"); if (o) o.onclick = async e => { e.preventDefault(); await api("/api/logout", {}); location.reload(); };
  return data;
});

const page = document.body.dataset.page;

// the author's note: one short line, written at the desk, on the shelf and in each reader's room
const notice = async el => {
  if (!el) return;
  const {data} = await api("/api/notice");
  if (!data.text) { el.hidden = true; el.innerHTML = ""; return; }
  const d = data.at ? new Date(data.at * 1000).toLocaleDateString(undefined, {day: "numeric", month: "short", year: "numeric"}) : "";
  el.innerHTML = `<h2 class="kicker">A note from the author</h2><p>${esc(data.text)}</p>${d ? `<p class="facts">${esc(d)}</p>` : ""}`;
  el.hidden = false;
};

// CL30: where a signed-in reader is in a book, in a few words for the shelf ("" when there's nothing to say).
// x is one book from /api/room: page (null if never opened), pct, finished, new_chapters, holding.
const whereMark = x => {
  if (!x) return "";
  const fresh = x.new_chapters > 0 ? newWords(x.new_chapters) : "";
  const shut = x.holding && x.holding.open === false;
  let at = "";
  if (x.finished !== undefined && x.finished !== null) at = "Finished";
  else if (x.page !== null && x.page !== undefined) at = shut && x.holding.kind === "ended" ? `${x.holding.label} · your place is kept` : `Continue · ${x.pct}%`;
  else if (shut) at = x.holding.label;
  return [at, fresh].filter(Boolean).join(" · ");
};
// CL66: a reader's last five searches, kept only in this browser (never sent to the room), offered as taps under
// "Find in this book" and "Find in your books", with one button to clear them
const RECENT_KEY = "chainline.recent-finds";
const recentFinds = (key = RECENT_KEY) => { try { const v = JSON.parse(store(key) || "[]"); return Array.isArray(v) ? v.filter(x => typeof x === "string").slice(0, 5) : []; } catch (e) { return []; } };
const keepFind = (text, key = RECENT_KEY) => { const t = text.split(/\s+/).filter(Boolean).join(" "); if (!t) return;
  store(key, JSON.stringify([t, ...recentFinds(key).filter(x => x.toLowerCase() !== t.toLowerCase())].slice(0, 5))); };
const drawRecent = (box, input, form, key = RECENT_KEY) => {
  if (!box) return;
  const list = recentFinds(key);
  box.hidden = !list.length;
  box.innerHTML = list.length ? `<span>Recent:</span>${list.map((t, i) => `<button type="button" class="btn small" data-i="${i}">${esc(t)}</button>`).join("")}<button type="button" class="clear">Clear<span class="sr"> recent searches</span></button>` : "";
  box.querySelectorAll("button[data-i]").forEach(b => b.onclick = () => { input.value = list[+b.dataset.i]; form.requestSubmit(); });
  const c = box.querySelector(".clear"); if (c) c.onclick = () => { try { localStorage.removeItem(key); } catch (e) {} drawRecent(box, input, form, key); input.focus(); };
};
// CL83: the desk's own last five searches across the books, in this browser only (apart from a reader's)
const DESK_RECENT_KEY = "chainline.desk-recent-finds";
window.chainline = Object.assign(window.chainline || {}, {whereMark, subtitleWarning}); // so the test room can check the rule

// ---------- front room: the shelf is the whole home page ----------
if (page === "front") {
  notice($("#notice"));
  Promise.all([api("/api/shelf"), who()]).then(async ([{data}, me]) => {
    const mine = me && me.reader ? (((await api("/api/room")).data || {}).books || []) : [];
    const where = slug => whereMark(mine.find(x => x.slug === slug));
    if (me && me.reader) { $("#sff").hidden = false; drawRecent($("#sfrecent"), $("#sft"), $("#sff")); }
    $("#shelf").innerHTML = data.length ? data.map(b => { const w = where(b.slug);
      return `<li><a class="work" href="/book?b=${encodeURIComponent(b.slug)}">${field(b)}
      <span class="plate"><b>${esc(b.title)}</b><span class="by">${esc(b.author)}</span><span class="facts">${esc(facts(b))}</span>${w ? `<span class="where">${esc(w)}</span>` : ""}</span></a></li>`; }).join("")
      : `<li>The shelf is empty. Import an edition, then run prepare.py.</li>`;
  });
}

// CL63: find across the shelf: one search over every book this reader may open (closed books: their free pages),
// answered book by book; "Open the pages" hands that book's own results to its Contents, so nothing is searched twice
// and the words never go into a web address
// CL73: under each book, the first two chapters where the words stand ("in Chapter 1, Chapter 3 and 2 more chapters")
// CL74: each chapter named is a link to the first found page in it (when that page is among the pages listed)
function chaptersLine(b, i) {
  const cs = b.chapters || [], more = (b.chapter_count || cs.length) - cs.length;
  if (!cs.length) return "";
  const one = c => {
    const at = (b.pages || []).findIndex(h => h.chapter === c);
    return at < 0 ? esc(c) : `<a href="/read?book=${encodeURIComponent(b.book)}&p=${b.pages[at].page + 1}" data-i="${i}" data-at="${at}">${esc(c)}<span class="sr"> in ${esc(b.title)}</span></a>`;
  };
  return `<br><span class="facts sfch">in ${cs.map(one).join(", ")}${more > 0 ? ` and ${more} more chapter${more === 1 ? "" : "s"}` : ""}</span>`;
}
if (page === "front") {
  $("#sff").onsubmit = async e => {
    e.preventDefault();
    const say = t => { $("#sfmsg").textContent = t; }, text = $("#sft").value.trim();
    $("#sflist").innerHTML = ""; say("Looking…");
    const {status, data} = await api("/api/find", {shelf: true, text});
    if (status !== 200) { say(data.message || data.error || "That search didn't work."); return; }
    keepFind(text); drawRecent($("#sfrecent"), $("#sft"), $("#sff"));
    const n = data.books.length;
    say(n ? `“${text}” is in ${n} book${n === 1 ? "" : "s"}.` : `“${text}” isn't in any book you can open.`);
    $("#sflist").innerHTML = data.books.map((b, i) => `<li><span><b>${esc(b.title)}</b> · ${esc(b.author)}<br><span class="facts">on ${esc(b.found)} page${b.found === 1 ? "" : "s"}${b.free_only ? " of its free pages" : ""}</span>${chaptersLine(b, i)}</span>
      <a class="btn small" data-i="${i}" href="/read?book=${encodeURIComponent(b.book)}">Open the pages<span class="sr"> in ${esc(b.title)}</span></a></li>`).join("");
    $("#sflist").querySelectorAll("a[data-i]").forEach(a => a.onclick = () => {
      const at = a.dataset.at === undefined ? {} : {at: +a.dataset.at};  // CL74: open at that found page
      try { sessionStorage.setItem("chainline.find", JSON.stringify({text, ...data.books[+a.dataset.i], ...at})); } catch (err) {}
    });
  };
}

// ---------- book page: one decision on one screen ----------
if (page === "book") {
  const slug = new URLSearchParams(location.search).get("b");
  Promise.all([api("/api/shelf"), who(), api("/api/progress"), api("/api/room")]).then(([{data}, me, prog, mine]) => {
    const held = ((mine.data.books || []).find(x => x.slug === slug) || {}).holding;
    const b = data.find(x => x.slug === slug);
    if (!b) { $("#piece").innerHTML = `<div><h1>No such book.</h1><p><a href="/">Back to the shelf</a></p></div>`; return; }
    document.title = `${b.title} · Chainline`;
    // a signed-in reader's place is kept by the room, so it follows them to any device
    const at = me.reader ? ((prog.data[slug] || {}).page || 0) : savedPage(slug), read = `/read?book=${encodeURIComponent(slug)}`;
    let go, alt = "";
    const shut = held && !held.open;
    if (shut && at < b.free_pages) go = at > 0 ? `Continue at page ${at + 1}` : `Read ${freeWords(b)} free`;
    else if (shut) { go = "See your room"; }
    else if (at > 0 && at < b.pages) go = `Continue at page ${at + 1}`;
    else if (me.reader) go = "Start reading";
    else { go = `Read ${freeWords(b)} free`; alt = `<p class="alt">Have an invitation? <a href="/login?next=${encodeURIComponent(read)}">Sign in</a> to read on after ${freeWords(b)}.</p>`; }
    $("#piece").innerHTML = `${field(b)}<div class="plate"><p class="kicker">${esc(b.kind === "book" ? "Book" : b.kind || "Book")}</p>
      <h1>${esc(b.title)}</h1>${b.subtitle ? `<p style="margin:0 0 6px">${esc(b.subtitle)}</p>` : ""}<span class="by">${esc(b.author)}</span>
      ${b.blurb ? `<p class="blurb">${esc(b.blurb)}</p>` : ""}<p class="facts" style="margin:0">${esc(facts(b))} · ${esc(b.pages)} pages</p>${held && held.kind !== "open" ? `<p style="margin:6px 0 0"><b>${esc(held.label)}</b></p>` : ""}${me.reader && (prog.data[slug] || {}).new_chapters ? `<p class="new" style="margin:6px 0 0"><b>${esc(newWords(prog.data[slug].new_chapters))}</b></p>` : ""}
      <p class="decide"><a class="btn go" href="${go === "See your room" ? "/room" : read}">${esc(go)}</a></p>${alt}<p class="alt"><a href="/">‹ The shelf</a></p></div>`;
  });
}

// ---------- sign in ----------
if (page === "login") {
  let dev = store("device"); if (!dev) { dev = crypto.getRandomValues(new Uint32Array(4)).join("-"); store("device", dev); }
  $("#f").onsubmit = async e => {
    e.preventDefault();
    const {status, data} = await api("/api/login", {email: $("#email").value, password: $("#pw").value, device: dev});
    if (status === 200) location.href = new URLSearchParams(location.search).get("next") || "/";
    else $("#err").textContent = data.error || "Couldn't sign in.";
  };
}

// ---------- welcome: an invited reader chooses a password ----------
if (page === "welcome") {
  const t = new URLSearchParams(location.search).get("t") || "";
  api(`/api/invite?t=${encodeURIComponent(t)}`).then(({status, data}) => {
    if (status !== 200) { $("#wl").textContent = data.error || "This invitation isn't right."; return; }
    const reset = data.kind === "reset";
    $("#wh").textContent = reset ? `A new password, ${data.name}` : `Welcome, ${data.name}`;
    $("#wl").textContent = reset ? "Choose a new password. Any device still signed in will be signed out." : "Choose a password, and your room opens.";
    $("#wf").hidden = false;
  });
  $("#wf").onsubmit = async e => {
    e.preventDefault();
    if ($("#wp").value !== $("#wp2").value) { $("#werr").textContent = "The two passwords don't match."; return; }
    const r = await api("/api/welcome", {token: t, password: $("#wp").value});
    if (r.status !== 200) { $("#werr").textContent = r.data.error || "That didn't work."; return; }
    let dev = store("device"); if (!dev) { dev = crypto.getRandomValues(new Uint32Array(4)).join("-"); store("device", dev); }
    const li = await api("/api/login", {email: r.data.email, password: $("#wp").value, device: dev});
    location.href = li.status === 200 ? "/room" : "/login";
  };
}

// ---------- reader ----------
if (page === "reader") {
  document.body.classList.add("reading");
  const book = new URLSearchParams(location.search).get("book");
  const key = "pos:" + book;
  let n = parseInt(store(key) || "0", 10), total = 1;
  const asked = parseInt(new URLSearchParams(location.search).get("p") || "", 10);  // ?p=12 opens page 12
  let furthest = -1;  // CL40: the furthest page a signed-in reader has reached in this book
  const progress = api("/api/progress").then(({data}) => (data && data[book]) || null);
  progress.then(p => { if (p) { furthest = Math.max(furthest, p.furthest); drawFar(); } });
  const place = Number.isFinite(asked) && asked > 0 ? Promise.resolve(n = asked - 1)
    : progress.then(p => { if (p) n = p.page; });
  function drawFar() {
    const el = $("#tofar"); if (!el) return;
    el.hidden = !(furthest > n);
    if (furthest > n) el.innerHTML = `<button type="button" class="btn small" id="tofarb">Back to your furthest page (${esc(furthest + 1)})</button>`;
    const b = $("#tofarb"); if (b) b.onclick = () => jump(furthest);
  }
  // CL96: after a jump (Go to page, a chapter, a bookmark or a found page), "Back to page 12" returns the reader
  // to where they were, like a finger kept in the book; it goes once they turn a page from there by hand.
  // Kept in this page only, never sent to the room.
  let backTo = null;
  function drawBack() {
    const el = $("#backto"), on = backTo !== null && shownPage >= 0 && backTo !== shownPage;
    const had = document.activeElement && document.activeElement.id === "backtob";
    el.hidden = !on;
    el.innerHTML = on ? `<button type="button" class="btn small" id="backtob">Back to page ${esc(backTo + 1)}</button>` : "";
    const b = $("#backtob"); if (b) b.onclick = async () => { const p = backTo; backTo = null; await show(p); drawBack(); $("#toc").focus(); };
    if (had && !on) $("#toc").focus();
  }
  async function jump(p) {
    if (backTo === null && shownPage >= 0) backTo = shownPage;  // a second jump keeps the first place
    await show(p); drawBack();
  }
  async function byHand(p) {  // a page turned by hand lets go of the kept place, once it opens
    const was = backTo; backTo = null;
    if (await show(p) !== "paced" && shownPage !== p) { backTo = was; drawBack(); }  // a closed page keeps it
  }
  const face = new FontFace("RoomSession", `url(/font/s?${Date.now()})`);
  const ready = face.load().then(f => document.fonts.add(f)).catch(() => toast("The reading font didn't load."));
  // paper, day (white) and night
  const paperModes = ["paper", "day", "night"], names = {paper: "Paper", day: "Day", night: "Night"};
  let mode = store("paper") === "white" ? "day" : (store("paper") || "paper");
  if (!paperModes.includes(mode)) mode = "paper";
  const setMode = m => { document.body.classList.remove("day", "night"); if (m !== "paper") document.body.classList.add(m); store("paper", m);
    $("#mode").textContent = names[m]; $("#mode").setAttribute("aria-label", `Paper colour: ${names[m]}. Change`); };
  setMode(mode);
  $("#mode").onclick = () => { mode = paperModes[(paperModes.indexOf(mode) + 1) % 3]; setMode(mode); };
  // text size: five steps, kept in this browser like the paper colour
  const SIZES = [16, 19, 21, 23, 26], sizeNames = ["Small", "Standard", "Large", "Larger", "Largest"];
  let size = SIZES.indexOf(parseInt(store("size") || "19", 10)); if (size < 0) size = 1;
  const setSize = (i, say) => { size = Math.max(0, Math.min(SIZES.length - 1, i)); store("size", String(SIZES[size]));
    $("#text").style.setProperty("--size", SIZES[size] + "px");
    $("#smaller").disabled = size === 0; $("#larger").disabled = size === SIZES.length - 1;
    $("#size").textContent = say ? `Text size: ${sizeNames[size]}` : ""; };
  setSize(size, false);
  $("#smaller").onclick = () => setSize(size - 1, true);
  $("#larger").onclick = () => setSize(size + 1, true);
  // CL99: line spacing in three steps, kept in this browser like the paper colour. Spacing only changes the look:
  // the room cuts the pages, so the page count and the gate are the same at every step.
  const SPACINGS = {close: [1.5, ".7em", "Close"], standard: [1.68, ".85em", "Standard"], open: [2.0, "1.15em", "Open"]};
  const spacingOrder = ["close", "standard", "open"];
  let spacing = spacingOrder.includes(store("spacing")) ? store("spacing") : "standard";
  const setSpacing = (k, say) => { spacing = k; store("spacing", k); const [lh, gap, name] = SPACINGS[k];
    $("#text").style.setProperty("--lh", String(lh)); $("#text").style.setProperty("--pgap", gap);
    $("#spacing").textContent = `Lines: ${name}`; $("#spacing").setAttribute("aria-label", `Lines: ${name}. Change line spacing`);
    if (say) $("#size").textContent = `Line spacing: ${name}`; };
  setSpacing(spacing, false);
  $("#spacing").onclick = () => setSpacing(spacingOrder[(spacingOrder.indexOf(spacing) + 1) % 3], true);
  // CL104: page width (the line length) on a wide screen, in three steps, kept like line spacing. On a phone the page
  // is the screen's width, so the button isn't shown there. Only the look changes: the room cuts the pages.
  const WIDTHS = {narrow: [560, "Narrow"], standard: [640, "Standard"], wide: [780, "Wide"]}, widthOrder = ["narrow", "standard", "wide"];
  let width = widthOrder.includes(store("width")) ? store("width") : "standard";
  const setWidth = (k, say) => { width = k; store("width", k); const [px, name] = WIDTHS[k];
    document.querySelector("main.reader").style.setProperty("--measure", px + "px");
    $("#widthb").textContent = `Width: ${name}`; $("#widthb").setAttribute("aria-label", `Width: ${name}. Change the page width`);
    if (say) $("#size").textContent = `Page width: ${name}`; };
  setWidth(width, false);
  $("#widthb").onclick = () => setWidth(widthOrder[(widthOrder.indexOf(width) + 1) % 3], true);
  // CL100: Full screen hides the browser's address bar and tabs, so a phone shows only the page. Not kept between
  // visits (a browser asks for a tap each time); not shown where the browser can't (iPhone Safari).
  const full = $("#full"), canFull = !!(document.fullscreenEnabled && document.documentElement.requestFullscreen);
  const drawFull = () => { const on = !!document.fullscreenElement; full.textContent = on ? "Leave full screen" : "Full screen"; };
  if (canFull) {
    full.hidden = false; drawFull();
    full.onclick = async () => {
      try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen({navigationUI: "hide"}); }
      catch (e) { $("#wakemsg").textContent = "This browser won't go full screen just now."; }
    };
    document.addEventListener("fullscreenchange", () => { drawFull(); full.focus(); });
  }
  // CL101: a reading ruler. Switched on, a faint band of the book's own colour sits behind the line the reader taps
  // or clicks (↑ and ↓ move it a line on a keyboard), so a reader who loses their line keeps their place. Not on a
  // marked word, a link or a button, not while quoting. The band is as light as it must be for the text to keep
  // 4.5:1 on paper, day and night. Off by default; the choice is kept in this browser, never sent to the room.
  var rulerOn = store("ruler") === "on", rulerLine = -1, rulerLines = [], rulerColour = "#1b2459";
  const ruler = $("#ruler"), rulerBtn = $("#rulerb");
  const rgbOf = c => { const m = /rgba?\(([^)]+)\)/.exec(c || ""); return m ? m[1].split(",").slice(0, 3).map(Number) : [0, 0, 0]; };
  const lumRgb = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lumRgb(a), y = lumRgb(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  function rulerBand() {  // the faintest band (5–16%) that still shows on the paper and keeps the text at 4.5:1 or better
    const cs = getComputedStyle(document.body), bg = rgbOf(cs.backgroundColor), ink = rgbOf(cs.color);
    const m = /^#([0-9a-f]{6})$/i.exec(rulerColour), own = m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : null;
    for (const col of [own, ink].filter(Boolean)) {  // the book's colour, or the text's own where that colour is lost on this paper
      for (let a = 0.05; a <= 0.165; a += 0.01) {
        const mix = bg.map((v, i) => Math.round(v * (1 - a) + col[i] * a));
        if (ratio(mix, ink) >= 4.5 && ratio(mix, bg) >= 1.12) return `rgb(${mix.join(",")})`;
      }
    }
    return "transparent";
  }
  function measureLines() {  // each line of text on the page, as [top, bottom] within the reading area
    const area = document.querySelector("main.reader").getBoundingClientRect(), out = [];
    $("#text").querySelectorAll("p").forEach(p => {
      const r = document.createRange(); r.selectNodeContents(p);
      [...r.getClientRects()].forEach(q => { if (q.height < 2) return;
        const top = q.top - area.top, bottom = q.bottom - area.top, last = out[out.length - 1];
        if (last && Math.abs(last[0] - top) < q.height / 2) { last[0] = Math.min(last[0], top); last[1] = Math.max(last[1], bottom); }
        else out.push([top, bottom]); });
    });
    return out;
  }
  function drawRuler() {
    rulerBtn.setAttribute("aria-pressed", String(rulerOn)); rulerBtn.textContent = rulerOn ? "Ruler on" : "Reading ruler";
    const line = rulerOn && rulerLine >= 0 ? rulerLines[rulerLine] : null;
    ruler.hidden = !line;
    if (!line) return;
    const pad = Math.max(2, (line[1] - line[0]) * 0.12);
    ruler.style.top = (line[0] - pad) + "px"; ruler.style.height = (line[1] - line[0] + 2 * pad) + "px";
    ruler.style.background = rulerBand();
  }
  function rulerReset() { rulerLine = -1; rulerLines = []; if (ruler) drawRuler(); }
  function rulerAt(y) {  // the line under a point, by its distance from the line's middle
    rulerLines = measureLines();
    const top = document.querySelector("main.reader").getBoundingClientRect().top, at = y - top;
    let best = -1, d = Infinity;
    rulerLines.forEach(([a, b], i) => { const x = at >= a && at <= b ? 0 : Math.min(Math.abs(at - a), Math.abs(at - b)); if (x < d) { d = x; best = i; } });
    rulerLine = d <= 24 ? best : rulerLine; drawRuler();
  }
  rulerBtn.onclick = () => { rulerOn = !rulerOn; store("ruler", rulerOn ? "on" : "off"); if (!rulerOn) rulerLine = -1; drawRuler(); };
  $("#text").addEventListener("click", e => {
    if (!rulerOn || e.target.closest("a, button, input, .gate") || document.body.classList.contains("quoting") || String(getSelection() || "") !== "") return;
    const edge = Math.min(innerWidth * 0.28, 140);
    if (e.pointerType && e.pointerType !== "mouse" && (e.clientX >= innerWidth - edge || e.clientX <= edge)) return;  // CL97's edge taps turn the page
    rulerAt(e.clientY);
  });
  addEventListener("keydown", e => {
    if (!rulerOn || (e.key !== "ArrowDown" && e.key !== "ArrowUp") || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.defaultPrevented) return;
    if (e.target.closest && e.target.closest("input, textarea, select, [contenteditable], button, a")) return;
    if (!$("#tocbox").hidden || !box.hidden || !$("#qcard").hidden || document.body.classList.contains("quoting")) return;
    rulerLines = measureLines(); if (!rulerLines.length) return;
    e.preventDefault();
    const top = -document.querySelector("main.reader").getBoundingClientRect().top;  // the window's top, in the area
    if (rulerLine < 0) rulerLine = Math.max(0, rulerLines.findIndex(([a]) => a >= top));
    else rulerLine = Math.max(0, Math.min(rulerLines.length - 1, rulerLine + (e.key === "ArrowDown" ? 1 : -1)));
    drawRuler();
    const r = ruler.getBoundingClientRect(), bar = document.querySelector(".bar").getBoundingClientRect().top;
    if (r.bottom > bar - 12) scrollBy(0, r.bottom - bar + 40); else if (r.top < 12) scrollBy(0, r.top - 40);
  });
  function rulerRefit() {  // after the text moves (size, spacing, a turned phone), keep the band on the nearest line
    if (rulerLine < 0) return drawRuler();
    const l = rulerLines[rulerLine]; rulerLines = measureLines();
    if (l && rulerLines.length) { const mid = (l[0] + l[1]) / 2, d = ([a, b]) => Math.abs((a + b) / 2 - mid);
      rulerLine = rulerLines.reduce((best, x, i) => d(x) < d(rulerLines[best]) ? i : best, 0); } else rulerLine = -1;
    drawRuler();
  }
  addEventListener("resize", rulerRefit);
  ["#mode", "#smaller", "#larger", "#spacing", "#widthb"].forEach(id => { const was = $(id).onclick; $(id).onclick = e => { was(e); rulerRefit(); }; });
  drawRuler();
  // CL102: a signed-in reader's reading settings (paper, text size, line spacing, ruler) follow them to their other
  // devices: the room keeps them, and a device opening the page starts from them. A visitor's stay in this browser.
  let syncOn = false, syncTimer = null;
  const syncSettings = () => { if (!syncOn) return; clearTimeout(syncTimer);
    syncTimer = setTimeout(() => api("/api/settings", {paper: mode, size: SIZES[size], spacing, ruler: rulerOn, width}), 400); };
  ["#mode", "#smaller", "#larger", "#spacing", "#rulerb", "#widthb"].forEach(id => { const was = $(id).onclick; $(id).onclick = e => { was(e); syncSettings(); }; });
  api("/api/settings").then(({data}) => {
    if (!data || !data.signed_in) return;
    let st = data.settings;
    if (!st && data.reset) st = {paper: "paper", size: 19, spacing: "standard", ruler: false, width: "standard"};  // CL103: reset elsewhere
    if (st) {
      if (paperModes.includes(st.paper) && st.paper !== mode) { mode = st.paper; setMode(mode); }
      if (SIZES.includes(st.size) && SIZES.indexOf(st.size) !== size) setSize(SIZES.indexOf(st.size), false);
      if (SPACINGS[st.spacing] && st.spacing !== spacing) setSpacing(st.spacing, false);
      if (WIDTHS[st.width] && st.width !== width) setWidth(st.width, false);
      if (typeof st.ruler === "boolean" && st.ruler !== rulerOn) { rulerOn = st.ruler; store("ruler", rulerOn ? "on" : "off"); if (!rulerOn) rulerLine = -1; }
      rulerRefit();
    }
    syncOn = true;
    // the first device: the room keeps what this browser has, unless it is only the defaults (CL103: after a
    // reset in Your room, opening a book doesn't put the defaults back into the room)
    if (!st && !data.reset && (mode !== "paper" || SIZES[size] !== 19 || spacing !== "standard" || rulerOn || width !== "standard")) syncSettings();
  });
  // CL98: "Keep the screen on": the browser's Screen Wake Lock, so a phone doesn't dim or lock mid-page.
  // Off by default; the choice is kept in this browser like the paper colour and never sent to the room.
  // The lock goes when the tab is hidden (the browser lets go of it) and is taken again on coming back.
  const canWake = !!(navigator.wakeLock && navigator.wakeLock.request);
  let wakeOn = canWake && store("wake") === "on", wakeLock = null;
  const drawWake = msg => { $("#wake").setAttribute("aria-pressed", String(wakeOn));
    $("#wake").textContent = wakeOn ? "Screen kept on" : "Keep the screen on";
    $("#wakemsg").textContent = msg !== undefined ? msg : ""; };
  async function takeWake(say) {
    if (!wakeOn || wakeLock || document.visibilityState !== "visible") return;
    try {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
      if (say) drawWake("The screen stays on while this page is open.");
    } catch (e) {
      wakeLock = null;
      if (say) { wakeOn = false; store("wake", "off"); drawWake("This browser won't keep the screen on just now."); }
    }
  }
  drawWake();
  $("#wake").onclick = async () => {
    if (!canWake) { wakeOn = false; drawWake("This browser can't keep the screen on."); return; }
    wakeOn = !wakeOn; store("wake", wakeOn ? "on" : "off"); drawWake();
    if (wakeOn) await takeWake(true);
    else { const l = wakeLock; wakeLock = null; if (l) try { await l.release(); } catch (e) {} drawWake("The screen dims as usual."); }
  };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") takeWake(false); });
  takeWake(false);
  api("/api/shelf").then(({data}) => { const b = data.find(x => x.slug === book); if (!b) return;
    $("#title").textContent = b.title; $("#by").textContent = b.author; $("#back").href = `/book?b=${encodeURIComponent(book)}`;
    document.title = `${b.title} · Chainline`; $("#h").textContent = `${b.title} by ${b.author}`; rulerColour = colourOf(b); drawRuler(); });

  const lines = gaps => {
    let x = 0; const stops = [];
    gaps.forEach(g => { x += g; stops.push(`transparent ${x - 1}px,#1b2459 ${x - 1}px ${x}px,transparent ${x}px`); });
    $("#lines").style.background = `linear-gradient(90deg,${stops.join(",")}) 0 0/${x}px 100%`;
  };

  let paceTimer = null;
  async function show(i) {
    clearTimeout(paceTimer);
    await ready;
    const {status, data} = await api(`/api/page?book=${encodeURIComponent(book)}&n=${i}`);
    if (status === 429 && data.error === "pace") {
      // the gate's pace limit: say so on the page and open it by itself when the wait is over
      const wait = Math.min(Math.max(+data.retry || 8, 1), 60);
      if (!$("#text p:nth-child(2)")) $("#text").innerHTML = `<p class="pacewait" role="status">Pages are turning faster than anyone reads. This page opens in ${esc(wait)} second${wait === 1 ? "" : "s"}.</p>`;
      else toast(`Pages are turning faster than anyone reads. The next page opens in ${wait} second${wait === 1 ? "" : "s"}.`);
      paceTimer = setTimeout(() => show(i), wait * 1000 + 300);
      return "paced";
    }
    if (status !== 200) $("#left").textContent = "";
    if (status === 401) {
      $("#text").innerHTML = `<div class="gate card"><h2>The free pages end here.</h2><p>Sign in to keep reading.</p><a class="btn go" href="/login?next=${encodeURIComponent(location.pathname + location.search)}">Sign in</a></div>`;
      return;
    }
    if (status === 403 && data.error === "closed") {
      $("#text").innerHTML = `<div class="gate"><h2>This book is closed to you for now.</h2><p>${esc(data.message)}</p>
        <form id="askf" class="card"><h3 class="mini" style="margin-top:0">Ask the author for this book</h3>
        <label for="askn">A note to the author (optional)</label><textarea id="askn" rows="2" maxlength="200"></textarea>
        <p id="askmsg" aria-live="polite"></p><button class="btn go">Ask the author</button></form>
        <p><a class="btn" href="/room">Your room</a></p></div>`;
      $("#askf").onsubmit = async e => {
        e.preventDefault();
        const r = await api("/api/ask", {book, note: $("#askn").value});
        $("#askmsg").textContent = r.data.message || r.data.error || "That didn't send.";
        if (r.status === 200) e.target.querySelector("button").disabled = true;
      };
      return;
    }
    if (status !== 200) { toast(data.message || data.error || "That page didn't open."); return; }
    n = data.n; total = data.total; store(key, n);
    if (foundRun && foundRun.pages[foundRun.i] !== n) dropFound();  // CL71: a page outside the found ones ends the run
    if (furthest >= 0) furthest = Math.max(furthest, n);
    drawFar();
    $("#chapter").textContent = data.chapter || "";
    // CL47: with a "Finish by" day, say whether today's reading keeps the reader on track
    const keep = t => t.replace(/ /g, "\u00a0");  // a date or a time never breaks across lines
    const track = data.track ? (data.track.on_track ? `On track for ${keep(goalDay(data.track.date))}` : `About ${keep(hm(data.track.more_min))} more today to stay on track for ${keep(goalDay(data.track.date))}`) : "";
    $("#left").textContent = [data.left_min ? `About ${data.left_min} min left in this chapter` : "", track].filter(Boolean).join(" · ");
    gloss = data.gloss || [];
    quoting(false);
    closeGloss();
    $("#text").innerHTML = data.paras.map(p => {
      const html = p.map(([t, em, g]) => { const w = g === undefined ? esc(t) : `<button type="button" class="gl" data-g="${esc(g)}">${esc(t)}</button>`;
        return em ? `<em>${w}</em>` : w; }).join("");
      return `<p${p.length === 1 && p[0][0] === "· · ·" ? ' class="break"' : ""}>${html}</p>`;
    }).join("");
    if (n === total - 1) endOfBook(data.finished_by);
    if (!$("#bm").hidden) drawMark();
    $("#where").textContent = `Page ${n + 1} of ${total}`;
    $("#mark").textContent = `Reader mark ${data.code}`;
    lines(data.lines);
    window.scrollTo(0, 0);
    shownPage = n; drawBack(); rulerReset();
    if (pendingMark && pendingMark.p === n) { const m = pendingMark; pendingMark = null; markFound(m.p, m.text); }  // CL74
  }
  let shownPage = -1, pendingMark = null;
  // bookmarks: kept by the room, so they follow a signed-in reader to any device
  let marks = [], marknotes = {};
  const drawMark = () => {
    const on = marks.includes(n); $("#bm").setAttribute("aria-pressed", on); $("#bm").textContent = on ? "Bookmarked" : "Bookmark";
    // CL37: the note on this page's bookmark, written right here (also in Your room)
    const f = $("#bmnote"), was = f.dataset.p;
    f.hidden = !on;
    if (on && was !== String(n)) { $("#bmtext").value = marknotes[n] || ""; $("#bmmsg").textContent = ""; }
    f.dataset.p = on ? String(n) : "";
  };
  $("#bmnote").onsubmit = async e => {
    e.preventDefault();
    const r = await api("/api/bookmarks", {book, n, note: $("#bmtext").value});
    if (r.status === 200) { marknotes = r.data.notes || {}; $("#bmtext").value = r.data.note; $("#bmmsg").textContent = r.data.note ? "Note saved." : "Note cleared."; }
    else $("#bmmsg").textContent = r.data.error || "That didn't save.";
  };
  api(`/api/bookmarks?book=${encodeURIComponent(book)}`).then(({data}) => { if (!data.signed_in) return; $("#findf").hidden = false; $("#toc").setAttribute("aria-keyshortcuts", "/"); drawRecent($("#findrecent"), $("#findt"), $("#findf")); handedFind(); marks = data.pages; marknotes = data.notes || {}; $("#bm").hidden = false; drawMark(); });
  $("#bm").onclick = async () => {
    const r = await api("/api/bookmarks", {book, n, on: !marks.includes(n)});
    if (r.status === 200) { marks = r.data.pages; marknotes = r.data.notes || {}; drawMark(); } else toast(r.data.message || r.data.error || "That didn't save.");
  };

  // contents: every chapter, the free ones marked, jump to any you may open
  async function openContents() {
    const {status, data} = await api(`/api/contents?book=${encodeURIComponent(book)}`);
    if (status !== 200) { toast("The contents didn't open."); return; }
    let cur = -1; data.chapters.forEach((c, i) => { if (c.start <= n) cur = i; });
    $("#toclist").innerHTML = data.chapters.map((c, i) => `<li><button type="button" class="tocitem" data-p="${esc(c.start)}"${c.open ? "" : " disabled"}${i === cur ? ' aria-current="true"' : ""}>
      <span class="tt">${esc(c.title)}</span><span class="tm">page ${esc(c.start + 1)}${c.minutes ? ` · about ${esc(c.minutes)} min` : ""}${c.new ? " · new" : ""}${c.free ? " · free" : ""}${c.open ? "" : ` · ${esc(c.why)}`}${i === cur ? " · you are here" : ""}</span></button></li>`).join("");
    const chapterAt = p => { let t = ""; data.chapters.forEach(c => { if (c.start <= p) t = c.title; }); return t; };
    $("#tocmarks").innerHTML = marks.length ? `<h3 class="tocsub">Your bookmarks</h3><ol>${marks.map(p => `<li><button type="button" class="tocitem" data-p="${esc(p)}">
      <span class="tt">Page ${esc(p + 1)}</span><span class="tm">${esc(chapterAt(p))}</span>${marknotes[p] ? `<span class="tm marknote">“${esc(marknotes[p])}”</span>` : ""}</button></li>`).join("")}</ol><p class="tm">Write a note on a bookmark under the page's running head, or in <a href="/room#marks">Your room</a>.</p><h3 class="tocsub">Chapters</h3>` : "";
    document.querySelectorAll(".tocitem").forEach(b => b.onclick = () => { closeContents(); jump(+b.dataset.p); });
    // CL95: go straight to a page by its number; a page this reader can't open says which chapter and why
    $("#gopof").textContent = `(1–${data.pages})`; $("#gopmsg").textContent = ""; $("#gopn").value = "";
    $("#gopf").onsubmit = e => {
      e.preventDefault();
      const say = t => { $("#gopmsg").textContent = t; }, raw = $("#gopn").value.trim(), want = Number(raw);
      if (!/^[0-9]+$/.test(raw) || want < 1 || want > data.pages) { say(`Type a page number from 1 to ${data.pages}.`); $("#gopn").focus(); return; }
      let ch = data.chapters[0]; data.chapters.forEach(c => { if (c.start <= want - 1) ch = c; });
      if (ch && !ch.open) { say(`Page ${want} is in ${ch.title}, which ${ch.why === "sign in" ? "opens when you sign in" : "opens with the book"}.`); return; }
      closeContents(); jump(want - 1);
    };
    $("#tocbox").hidden = false;
    (document.querySelector(".tocitem[aria-current]") || $("#tocclose")).focus();
  }
  // CL62: find words in this book: the room answers with page numbers, never text; the words aren't kept
  $("#findf").onsubmit = async e => {
    e.preventDefault();
    const say = t => { $("#findmsg").textContent = t; }, text = $("#findt").value.trim();
    $("#findlist").innerHTML = ""; say("Looking…");
    const {status, data} = await api("/api/find", $("#findhere").checked ? {book, text, near: n} : {book, text});  // CL76
    if (status !== 200) { say(data.message || data.error || "That search didn't work."); return; }
    keepFind(text); drawRecent($("#findrecent"), $("#findt"), $("#findf"));
    drawFind(text, data);
  };
  function drawFind(text, data) {
    const say = t => { $("#findmsg").textContent = t; };
    const where = (data.chapter ? ` in ${data.chapter}` : "") + (data.free_only ? " in the free pages" : ""), many = data.found > data.pages.length;
    const none = data.chapter ? `in ${data.chapter}${data.free_only ? " (in the free pages)" : ""}` : data.free_only ? "in the free pages" : "in this book";  // CL76
    say(data.found ? `“${text}” is on ${data.found} page${data.found === 1 ? "" : "s"}${where}${many ? `; the first ${data.pages.length} are below` : ""}.` : `“${text}” isn't ${none}.`);
    // CL77: the pages grouped under their chapters ("Placeholder chapter 2 · 4 pages"), counted from every page found
    const groups = []; data.pages.forEach(h => { const g = groups[groups.length - 1]; if (g && g.chapter === h.chapter) g.pages.push(h); else groups.push({chapter: h.chapter, pages: [h]}); });
    const total = (data.by_chapter || []).slice(); let at = 0;
    groups.forEach(g => { while (at < total.length && total[at].chapter !== g.chapter) at++; g.found = at < total.length ? total[at++].pages : g.pages.length; });
    // CL79: "Step through these" runs the found-pages bar over one chapter's listed pages, from its first (no new search)
    $("#findlist").innerHTML = groups.map((g, gi) => `<li class="findgroup"><h3 class="tocsub" id="findg${gi}">${esc(g.chapter)} · ${esc(g.found)} page${g.found === 1 ? "" : "s"}</h3>${g.pages.length > 1 ? `<button type="button" class="btn small findstep" data-g="${gi}">Step through these<span class="sr"> ${esc(g.pages.length)} pages in ${esc(g.chapter)}</span></button>` : ""}<ol aria-labelledby="findg${gi}">${g.pages.map(h =>
      `<li><button type="button" class="tocitem" data-p="${esc(h.page)}"><span class="tt">Page ${esc(h.page + 1)}<span class="sr">, ${esc(h.chapter)}</span></span>${h.count > 1 ? `<span class="tm">${esc(h.count)} times</span>` : ""}</button></li>`).join("")}</ol></li>`).join("");
    $("#findlist").querySelectorAll("button.findstep").forEach(b => b.onclick = async () => {
      const g = groups[+b.dataset.g]; closeContents();
      foundRun = {text, pages: g.pages.map(h => h.page), chapters: g.pages.map(h => h.chapter), i: 0}; drawFound();
      await jump(g.pages[0].page); markFound(g.pages[0].page, text);
    });
    $("#findlist").querySelectorAll("button.tocitem").forEach((b, i) => b.onclick = async () => {
      closeContents(); const p = +b.dataset.p;
      foundRun = {text, pages: data.pages.map(h => h.page), chapters: data.pages.map(h => h.chapter), i}; drawFound();  // CL71: step through the found pages from here
      await jump(p); markFound(p, text);
    });
  }
  // CL71: "Found page 2 of 3 · Previous · Next · Close" under the running head, through the pages that search found
  function drawFound() {
    const r = foundRun; $("#foundbar").hidden = !r; if (!r) return;
    const ch = r.chapters && r.chapters[r.i];  // CL78: the chapter of the found page it stands on
    $("#foundat").textContent = `“${r.text}”: found page ${r.i + 1} of ${r.pages.length}${ch ? ` · ${ch}` : ""}`;
    $("#foundprev").disabled = r.i === 0; $("#foundnext").disabled = r.i >= r.pages.length - 1;
  }
  function dropFound() { const had = document.activeElement && document.activeElement.closest("#foundbar"); foundRun = null; drawFound(); if (had) $("#toc").focus(); }
  async function stepFound(d) {
    const r = foundRun; if (!r) return;
    const i = r.i + d; if (i < 0 || i >= r.pages.length) return;
    r.i = i; drawFound(); await jump(r.pages[i]); if (foundRun === r) markFound(r.pages[i], r.text);
  }
  $("#foundprev").onclick = () => stepFound(-1);
  $("#foundnext").onclick = () => stepFound(1);
  $("#foundclose").onclick = dropFound;
  // CL72: while the found-pages bar shows, "n" steps to the next found page and Shift+N to the one before,
  // but not while typing in a field, making a quote, with Contents or a card open, or with Ctrl/Cmd/Alt held
  addEventListener("keydown", e => {
    if (!foundRun || (e.key !== "n" && e.key !== "N") || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    if (e.target.closest && e.target.closest("input, textarea, select, [contenteditable]")) return;
    if (!$("#tocbox").hidden || !box.hidden || !$("#qcard").hidden || document.body.classList.contains("quoting")) return;
    const back = e.shiftKey || e.key === "N";
    e.preventDefault(); stepFound(back ? -1 : 1);
  });
  // CL68: on the page a find opens, the found words are marked for a moment. The copy is scrambled, so the room
  // says where they stand on this reader's own copy (positions only); the marks go after a few seconds
  let markTimer = 0, foundRun = null;
  async function markFound(p, text) {
    const {status, data} = await api("/api/find/marks", {book, n: p, text});
    if (status !== 200 || n !== p || !(data.marks || []).length) return;
    const ps = [...$("#text").children];
    for (const [pi, a, z] of [...data.marks].reverse()) {  // from the end, so earlier offsets stay right
      const el = ps[pi]; if (!el) continue;
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [];
      let at = 0; for (let t = walk.nextNode(); t; t = walk.nextNode()) { nodes.push([t, at]); at += t.length; }
      for (const [t, from] of nodes.reverse()) {
        const s0 = Math.max(a, from) - from, e0 = Math.min(z, from + t.length) - from;
        if (e0 <= s0) continue;
        const r = document.createRange(); r.setStart(t, s0); r.setEnd(t, e0);
        const m = document.createElement("mark"); m.className = "findmark"; r.surroundContents(m);
      }
    }
    clearTimeout(markTimer);
    markTimer = setTimeout(() => { $("#text").querySelectorAll("mark.findmark").forEach(m => { const par = m.parentNode; m.replaceWith(...m.childNodes); par.normalize(); }); }, 6000);
  }
  // CL63: results handed over from "Find in your books" on the shelf open here, in Contents, without a second search
  async function handedFind() {
    let h = null; try { h = JSON.parse(sessionStorage.getItem("chainline.find") || "null"); sessionStorage.removeItem("chainline.find"); } catch (err) {}
    if (!h || h.book !== book || !Array.isArray(h.pages)) return;
    if (Number.isInteger(h.at) && h.pages[h.at]) {
      // CL74: a chapter tapped on the shelf: the page opens at that found page (its number is in the address, the
      // words are not), with the found-pages bar running from there
      const p = h.pages[h.at].page;
      foundRun = {text: h.text, pages: h.pages.map(x => x.page), chapters: h.pages.map(x => x.chapter), i: h.at}; drawFound();
      if (shownPage === p) markFound(p, h.text); else pendingMark = {p, text: h.text};  // marked once the page shows
      return;
    }
    await openContents();
    $("#findt").value = h.text; drawFind(h.text, h); drawRecent($("#findrecent"), $("#findt"), $("#findf"));
    ($("#findlist button") || $("#findt")).focus();
  }
  function closeContents() { $("#tocbox").hidden = true; $("#toc").focus(); }
  $("#toc").onclick = openContents;
  $("#tocclose").onclick = closeContents;
  addEventListener("keydown", e => { if (e.key === "Escape" && !$("#tocbox").hidden) closeContents(); });
  // CL69: "/" opens Contents with the cursor in "Find in this book" (signed-in readers), but not while typing
  // in a field, making a quote, or with the meaning or quote card open
  addEventListener("keydown", async e => {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    if (e.target.closest && e.target.closest("input, textarea, select, [contenteditable]")) return;
    if ($("#findf").hidden || !box.hidden || !$("#qcard").hidden || document.body.classList.contains("quoting")) return;
    e.preventDefault();
    if ($("#tocbox").hidden) await openContents();
    if ($("#tocbox").hidden) return;
    $("#findt").focus(); $("#findt").select();
  });

  // the last page opens the next book in the reader's chosen order
  // CL52: for a reader who had a "Finish by" day, whether they finished by it
  const finishedBy = f => !f ? "" : f.days_before > 0 ? `Finished ${f.days_before} day${f.days_before === 1 ? "" : "s"} before ${goalDay(f.date)}.`
    : f.days_before === 0 ? `Finished on your day, ${goalDay(f.date)}.` : `Finished ${-f.days_before} day${f.days_before === -1 ? "" : "s"} after ${goalDay(f.date)}, the day you set.`;
  async function endOfBook(fin) {
    const [{data: sg}, {data: shelf}] = await Promise.all([api("/api/saga"), api("/api/shelf")]);
    const o = chosenOrder(sg), list = sg[o] || [], i = list.indexOf(book), next = shelf.find(b => b.slug === list[i + 1]);
    const here = shelf.find(b => b.slug === book) || {title: "this book"};
    const way = o === "lived" ? "in the order it happens" : "in the order it was written";
    const aside = document.createElement("aside"); aside.className = "next";
    aside.innerHTML = `<p class="kicker">The end of ${esc(here.title)}</p>` + (fin ? `<p class="finby"><b>${esc(finishedBy(fin))}</b></p>` : "") + (next
      ? `<p>Next, ${esc(way)}: <b>${esc(next.title)}</b> by ${esc(next.author)}.</p><p><a class="btn go" href="/book?b=${encodeURIComponent(next.slug)}">Open ${esc(next.title)}</a></p>`
      : `<p>This is the last book ${esc(way)}.</p>`) + `<p class="alt"><a href="/saga">Both ways: the saga map</a></p>`;
    $("#text").append(aside);
  }

  // glossary: tap a marked word to see the author's meaning
  let gloss = [];
  const box = document.createElement("div");
  box.className = "glossbox"; box.id = "glossbox"; box.hidden = true; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Meaning");
  document.body.append(box);
  let opener = null;
  function closeGloss() { box.hidden = true; if (opener) { opener.setAttribute("aria-expanded", "false"); opener = null; } }
  $("#text").addEventListener("click", e => {
    const b = e.target.closest(".gl"); if (!b) return;
    const g = gloss[+b.dataset.g]; if (!g) return;
    if (opener === b) { closeGloss(); b.focus(); return; }
    closeGloss(); opener = b; b.setAttribute("aria-expanded", "true");
    box.innerHTML = `<p class="gw">${esc(g.word)}</p><p class="gm">${esc(g.meaning)}</p><button type="button" class="btn small" id="gclose">Close</button>`;
    box.hidden = false; $("#gclose").onclick = () => { const o = opener; closeGloss(); o && o.focus(); }; $("#gclose").focus();
  });
  addEventListener("keydown", e => { if (e.key === "Escape" && !box.hidden) { const o = opener; closeGloss(); o && o.focus(); } });
  // quote cards: select up to 280 characters, the room checks them, the card is drawn here
  const quoting = on => { document.body.classList.toggle("quoting", on); $("#quote").hidden = on; $("#qhelp").hidden = !on; $("#qacts").hidden = !on;
    if (!on) { $("#qmsg").textContent = ""; getSelection().removeAllRanges(); } };
  $("#quote").onclick = () => quoting(true);
  $("#qcancel").onclick = () => quoting(false);
  const wrap = (ctx, text, width) => { const out = []; let line = "";
    for (const w of text.split(" ")) { const t = line ? line + " " + w : w; if (ctx.measureText(t).width > width && line) { out.push(line); line = w; } else line = t; }
    if (line) out.push(line); return out; };
  async function card(q) {
    await Promise.all([ready, document.fonts.load("800 60px Archivo"), document.fonts.load("400 30px Archivo")]).catch(() => {});
    const W = 1080, H = 1350, c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d"), colour = /^#[0-9a-f]{6}$/i.test(q.colour) ? q.colour : "#121212";
    x.fillStyle = "#f6f2e8"; x.fillRect(0, 0, W, H);
    let gx = 0; x.fillStyle = "rgba(27,36,89,.08)";                       // chain lines spell the reader's mark
    while (gx < W) { for (const g of q.lines) { gx += g * 2; if (gx > W) break; x.fillRect(gx - 2, 0, 2, H); } }
    x.fillStyle = colour; x.fillRect(0, 0, W, 300);
    x.fillStyle = inkOn(colour); x.font = "800 60px Archivo, Arial, sans-serif";
    wrap(x, q.title, W - 160).slice(0, 2).forEach((l, i, a) => x.fillText(l, 80, 300 - 60 - (a.length - 1 - i) * 66));
    x.fillStyle = "#1c1a14"; let size = 50, lines;
    do { x.font = `400 ${size}px RoomSession`; lines = wrap(x, "“" + q.quote + "”", W - 160); size -= 2; } while (lines.length * size * 1.45 > 640 && size > 28);
    lines.forEach((l, i) => x.fillText(l, 80, 400 + size + i * size * 1.45));
    x.font = "800 34px Archivo, Arial, sans-serif"; x.fillText(q.title, 80, H - 200, W - 160);
    x.font = "400 34px Archivo, Arial, sans-serif"; x.fillText(q.author, 80, H - 150, W - 160);
    x.fillStyle = "#555"; x.font = "400 28px Archivo, Arial, sans-serif"; x.fillText("Read chapter one free in Chainline", 80, H - 80, W - 160);
    return c.toDataURL("image/png");
  }
  $("#qmake").onclick = async () => {
    const sel = getSelection(), t = $("#text");
    if (!sel.rangeCount || !t.contains(sel.anchorNode) || !t.contains(sel.focusNode) || !sel.toString().trim()) { $("#qmsg").textContent = "Select some words on the page first."; return; }
    const {status, data} = await api("/api/quote", {book, n, text: sel.toString()});
    if (status !== 200) { $("#qmsg").textContent = data.message || data.error || "That didn't work."; return; }
    const url = await card(data);
    $("#qimg").src = url; $("#qimg").alt = `Quote card from ${data.title} by ${data.author}`;
    $("#qsave").href = url; $("#qsave").download = `quote-${book}.png`;
    $("#qleft").textContent = `${data.left} more card${data.left === 1 ? "" : "s"} this month.`;
    quoting(false); $("#qcard").hidden = false; $("#qsave").focus();
  };
  $("#qclose").onclick = () => { $("#qcard").hidden = true; $("#quote").focus(); };
  addEventListener("keydown", e => { if (e.key === "Escape" && !$("#qcard").hidden) $("#qclose").click(); });
  $("#prev").onclick = () => n > 0 && byHand(n - 1);
  $("#next").onclick = () => n < total - 1 && byHand(n + 1);
  addEventListener("keydown", e => {
    if (e.target.closest && e.target.closest("input, textarea, select")) return; // typing a note doesn't turn the page
    if (e.key === "ArrowRight") $("#next").click(); if (e.key === "ArrowLeft") $("#prev").click();
  });
  // CL97: on a touch screen, a tap on the page's right edge turns to the next page and on its left edge back,
  // as in an e-reader; not on a marked word, link or button, not while quoting or with text selected, and never
  // with a mouse (the buttons and arrow keys stay). A tap is a turn by hand. Nothing is stored.
  let tapAt = null;
  const pageArea = document.querySelector("main.reader");  // the text and the paper margins beside it
  pageArea.addEventListener("pointerdown", e => { tapAt = e.pointerType === "mouse" || !e.isPrimary ? null : [e.clientX, e.clientY]; });
  pageArea.addEventListener("pointercancel", () => { tapAt = null; });
  pageArea.addEventListener("pointerup", e => {
    const at = tapAt; tapAt = null;
    if (!at || e.pointerType === "mouse" || Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 12) return;
    if (e.target !== pageArea && !(e.target.closest && e.target.closest("#text"))) return;  // not the running head or the tools
    if (e.target.closest && e.target.closest("a, button, input, textarea, select, label, .gate")) return;
    if (document.body.classList.contains("quoting") || String(getSelection() || "") !== "") return;
    if (!$("#tocbox").hidden || !$("#qcard").hidden || !box.hidden) return;
    const edge = Math.min(innerWidth * 0.28, 140);
    if (e.clientX >= innerWidth - edge) { e.preventDefault(); $("#next").click(); }
    else if (e.clientX <= edge) { e.preventDefault(); $("#prev").click(); }
  });
  addEventListener("contextmenu", e => e.preventDefault());
  addEventListener("dragstart", e => e.preventDefault());
  place.finally(() => show(n));
}

// ---------- both ways: the saga map ----------
const ORDERS = {lived: "The order it happens", written: "The order it was written"};
const chosenOrder = sg => sg.chosen || store("order") || "written";
if (page === "saga") {
  who();
  async function drawSaga(note) {
    const [{data: sg}, {data: shelf}] = await Promise.all([api("/api/saga"), api("/api/shelf")]);
    const by = Object.fromEntries(shelf.map(b => [b.slug, b])), mine = chosenOrder(sg);
    $("#saga").innerHTML = ["lived", "written"].map(o => `<section class="way"><h2>${esc(ORDERS[o])}</h2>
      ${sg[o + "_set"] ? "" : `<p class="alt">The author hasn't set this order yet, so it follows the shelf for now.</p>`}
      <ol>${sg[o].map(sl => by[sl]).filter(Boolean).map(b => `<li><span class="sw" style="background:${colourOf(b)}" aria-hidden="true"></span>
        <a href="/book?b=${encodeURIComponent(b.slug)}"><b>${esc(b.title)}</b></a><span class="by">${esc(b.author)}</span></li>`).join("")}</ol>
      <button class="btn${mine === o ? " go" : ""}" data-o="${o}" aria-pressed="${mine === o}">${mine === o ? "Reading this way" : "Read this way"}</button></section>`).join("");
    $("#smsg").textContent = note || "";
    document.querySelectorAll("button[data-o]").forEach(btn => btn.onclick = async () => {
      store("order", btn.dataset.o);
      await api("/api/saga/choose", {order: btn.dataset.o});
      drawSaga(`You'll read ${ORDERS[btn.dataset.o].toLowerCase().replace("the order", "in the order")}.`);
    });
  }
  drawSaga();
}

// ---------- your room: books, progress, devices ----------
if (page === "room") {
  who();
  const when = t => t ? new Date(t * 1000).toLocaleDateString(undefined, {day: "numeric", month: "short", year: "numeric"}) : "";
  // CL103: the reading settings the room keeps for this reader (CL102), in words, with a way to clear them
  const SET_WORDS = {paper: {paper: "Paper", day: "Day paper", night: "Night paper"},
    size: {16: "Small text", 19: "Standard text", 21: "Large text", 23: "Larger text", 26: "Largest text"},
    spacing: {close: "Close lines", standard: "Standard lines", open: "Open lines"},
    width: {narrow: "Narrow page", standard: "Standard width", wide: "Wide page"}};
  const settingsWords = st => [st.paper && SET_WORDS.paper[st.paper], st.size && SET_WORDS.size[st.size],
    st.spacing && SET_WORDS.spacing[st.spacing], st.width && SET_WORDS.width[st.width], typeof st.ruler === "boolean" ? (st.ruler ? "Ruler on" : "Ruler off") : ""].filter(Boolean);
  // CL105: and changes them there, so a reader sets up how their books open on every device before opening one
  const SET_DEFAULTS = {paper: "paper", size: 19, spacing: "standard", width: "standard", ruler: false};
  const setPick = (key, label, st) => `<label for="rs-${key}">${label}</label><select id="rs-${key}" name="${key}">${Object.entries(SET_WORDS[key]).map(([v, w]) =>
    `<option value="${esc(v)}"${String((st || {})[key] ?? SET_DEFAULTS[key]) === v ? " selected" : ""}>${esc(w)}</option>`).join("")}</select>`;
  const settingsForm = st => `<form id="rsform" class="card rsform" style="max-width:420px"><p class="facts">Choose how your books open on every device you sign in on.</p>
      ${setPick("paper", "Paper", st)}${setPick("size", "Text size", st)}${setPick("spacing", "Line spacing", st)}${setPick("width", "Page width (on a wide screen)", st)}
      <p class="row"><input type="checkbox" id="rs-ruler"${(st || {}).ruler ? " checked" : ""}><label for="rs-ruler" style="margin:0">Reading ruler on</label></p>
      <p class="row" style="margin-top:8px"><button class="btn small" type="submit">Save my reading settings</button></p></form>`;
  const settingsLine = st => st && settingsWords(st).length
    ? `<p>The room keeps these for you, so a new device opens your books the same way: <b id="rswords">${esc(settingsWords(st).join(" · "))}</b>.</p>
      <p><button class="btn small" type="button" id="rsreset">Reset to the room's defaults</button></p>
      <p class="facts">Clears them in the room and in this browser; your other devices go back to the defaults the next time they open a book.</p>`
    : `<p>The room keeps no reading settings for you: each device opens your books in Paper, Standard text, Standard lines, Standard width, ruler off, until you change one on a reading page.</p>`;
  // CL106: how a finished book was read: "Read over 9 days · 24 pages · about 2 h" (from the room's log)
  const howRead = h => !h ? "" : `<br><span class="facts howread">${h.days === 1 ? "Read in one day" : `Read over ${esc(h.days)} days`} · ${esc(h.pages)} page${h.pages === 1 ? "" : "s"} · about ${esc(nobr(hm(h.minutes)))}</span>`;
  async function draw(note, focusGoal) {
    const {status, data} = await api("/api/room");
    if (status === 401) { $("#yours").innerHTML = `<h1 style="margin-top:28px">Your room</h1><p>Sign in to see your books and devices.</p><p><a class="btn go" href="/login?next=/room">Sign in</a></p>`; return; }
    const started = data.books.filter(b => b.page !== null), rest = data.books.filter(b => b.page === null);
    const finished = data.books.filter(b => b.finished).sort((a, b) => b.finished - a.finished);
    const topDay = Math.max(1, ...data.reading.days.map(x => x.pages));
    const goalRun = data.reading.goal_run_days || 0;  // CL51: days with a "Finish by" day running
    const marksN = (data.bookmarks || []).reduce((a, b) => a + b.marks.length, 0);
    const dayName = d => new Date(d + "T12:00:00").toLocaleDateString(undefined, {day: "numeric", month: "short"});
    // CL45: "Finish by <date>" on a book being read (or one with a date set), kept by the room
    const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    // CL48: and whether today is on track, with the reading page's own figures (CL47)
    const trackLine = t => !t ? "" : t.on_track ? " On track today." : ` About ${esc(nobr(hm(t.more_min)))} more today to stay on track.`;
    const goalLine = (g, t) => !g ? "" : g.passed ? `${esc(dayName(g.date))} has passed: choose a new day, or clear it.`
      // CL60: today's share met: what's left is spread from tomorrow, so the line gives that figure alone
      : t && t.tomorrow_min ? `On track today. From tomorrow, about ${esc(nobr(hm(t.tomorrow_min)))} a day to finish by ${esc(dayName(g.date))} (${esc(g.days - 1)} day${g.days === 2 ? "" : "s"}).`
      : `About ${esc(hm(g.per_day))} a day to finish by ${esc(dayName(g.date))} (${esc(g.days)} day${g.days === 1 ? "" : "s"}, today counts).${trackLine(t)}`;
    const goalForm = b => b.finished || (b.page === null && !b.goal) ? "" : `<form class="goal" data-goal="${esc(b.slug)}">
      <label for="g-${esc(b.slug)}">Finish by<span class="sr"> (${esc(b.title)})</span></label>
      <span class="row"><input type="date" id="g-${esc(b.slug)}" value="${esc(b.goal ? b.goal.date : "")}" min="${iso(new Date())}" max="${iso(new Date(Date.now() + 365 * 86400000))}">
      <button class="btn small" type="submit">Set<span class="sr"> the day to finish ${esc(b.title)}</span></button>${b.goal ? `<button class="btn small" type="button" data-goalclear>Clear<span class="sr"> the day to finish ${esc(b.title)}</span></button>` : ""}</span>
      <span class="facts goalline" aria-live="polite">${goalLine(b.goal, b.track)}</span>${b.suggest ? `
      <span class="row"><button class="btn small" type="button" data-goalsuggest="${esc(b.suggest.date)}">Finish by ${esc(dayName(b.suggest.date))}<span class="sr"> (${esc(b.title)})</span></button>
      <span class="facts">about ${esc(hm(b.suggest.per_day))} a day, your pace over the last 14 days</span></span>` : ""}</form>`;
    const row = b => `<tr><td><a href="/book?b=${encodeURIComponent(b.slug)}"><b>${esc(b.title)}</b></a><br>${esc(b.author)}</td>
      <td>${b.holding && b.holding.kind !== "open" ? `<b>${esc(b.holding.label)}</b><br>` : ""}${b.asked ? `Asked the author on ${esc(when(b.asked))}<br>`
        : b.holding && !b.holding.open ? `<button class="btn small" data-ask="${esc(b.slug)}">Ask the author<span class="sr"> for ${esc(b.title)}</span></button><br>` : ""}${b.page === null ? "Not started" : `${esc(b.pct)}% · page ${esc(b.page + 1)} of ${esc(b.pages)}`}${b.left_min ? `<br><span class="facts left">About ${esc(hm(b.left_min))} left in the book</span>` : ""}${goalForm(b)}${b.new_chapters ? `<br><b class="new">${esc(newWords(b.new_chapters))}</b>` : ""}
      ${b.page === null ? "" : `<br><span class="bar-pct" aria-hidden="true"><span style="width:${Math.max(2, Math.min(100, b.pct))}%"></span></span>`}</td>
      <td><a class="btn small" href="/read?book=${encodeURIComponent(b.slug)}">${b.page === null ? "Start" : "Continue"}<span class="sr"> ${esc(b.title)}</span></a></td></tr>`;
    const dev = d => `<tr><td><b>${esc(d.label)}</b>${d.current ? " · this device" : ""}<br>${d.last ? "Last signed in " + esc(when(d.last)) : ""}</td>
      <td><button class="btn small" data-h="${esc(d.handle)}"${data.remove_wait_days ? " disabled" : ""}>Remove<span class="sr"> ${esc(d.label)}</span></button></td></tr>`;
    $("#yours").innerHTML = `<h1 style="margin-top:28px">Your room</h1><p class="kicker">${esc(data.reader)}</p>${data.note_for_you ? `<aside class="notice" id="foryou" aria-labelledby="foryouh"><h2 class="kicker" id="foryouh">A note for you from the author</h2><p>${esc(data.note_for_you.text)}</p><p class="facts">${esc(new Date(data.note_for_you.at * 1000).toLocaleDateString(undefined, {day: "numeric", month: "short", year: "numeric"}))} · Itumeleng Ntseng</p>${data.note_for_you.answered ? '<p class="facts" id="ansdone">You answered this note.</p>' : `<form id="ansf" class="ansf"><label for="anstext">Answer the author (once, up to 200 characters)</label><textarea id="anstext" rows="2" maxlength="200"></textarea><p class="row" style="margin-top:8px"><button class="btn small" type="submit">Send my answer</button></p></form>`}<p id="ansmsg" tabindex="-1" aria-live="polite"></p></aside>` : ""}<aside class="notice" id="notice" hidden></aside>
      <section class="desk-like"><h2 id="bookshead" tabindex="-1">Your books</h2><div class="scroll"><table class="stack"><thead><tr><th>Book</th><th>Where you are</th><th><span class="sr">Read</span></th></tr></thead>
      <tbody>${started.concat(rest).map(row).join("")}</tbody></table></div></section>
      ${finished.length ? `<section class="desk-like" id="finished"><h2>Finished · ${esc(finished.length)} book${finished.length === 1 ? "" : "s"}</h2>
      <ul class="finished">${finished.map(b => `<li><span class="field" aria-hidden="true" style="background:${colourOf(b)}"></span><span class="fin"><b>${esc(b.title)}</b> · ${esc(b.author)}<br>${b.finished > 1 ? `Finished on ${esc(when(b.finished))}` : "Finished"}${b.finished_by ? `<span class="byday"> · ${esc(byDay(b.finished_by, "your"))}</span>` : ""}${howRead(b.how_read)}</span>
        <a class="btn small" href="/read?book=${encodeURIComponent(b.slug)}&amp;p=1">Read again<span class="sr"> ${esc(b.title)} from the start</span></a></li>`).join("")}</ul></section>` : ""}
      ${marksN ? `<section class="desk-like" id="marks"><h2>Your bookmarks · ${esc(marksN)}</h2><p id="marksmsg" tabindex="-1" aria-live="polite"></p>
      ${data.bookmarks.map(b => `<h3 class="mini">${esc(b.title)} <span class="by">· ${esc(b.author)}</span></h3><ul class="plain marks">${b.marks.map(m => `<li>
        <a href="/read?book=${encodeURIComponent(b.slug)}&amp;p=${esc(m.page + 1)}">Page ${esc(m.page + 1)}<span class="sr"> of ${esc(b.title)}</span></a> · ${esc(m.chapter)}
        <button type="button" class="btn small" data-unmark="${esc(b.slug)}" data-p="${esc(m.page)}">Remove<span class="sr"> the bookmark on page ${esc(m.page + 1)} of ${esc(b.title)}</span></button>
        <form class="marknote row" data-note="${esc(b.slug)}" data-p="${esc(m.page)}"><label for="mn-${esc(b.slug)}-${esc(m.page)}">Your note<span class="sr"> on page ${esc(m.page + 1)} of ${esc(b.title)}</span></label>
        <input id="mn-${esc(b.slug)}-${esc(m.page)}" maxlength="80" value="${esc(m.note || "")}" autocomplete="off"><button type="submit" class="btn small">Save<span class="sr"> the note on page ${esc(m.page + 1)} of ${esc(b.title)}</span></button></form></li>`).join("")}</ul>`).join("")}</section>` : ""}
      ${(data.quotes && (data.quotes.made.length || data.quotes.this_month)) ? `<section class="desk-like" id="quotes"><h2>Your quote cards</h2>
      <p>${esc(data.quotes.this_month)} made this month · ${esc(data.quotes.left)} of ${esc(data.quotes.a_month)} left${data.quotes.left ? "" : " until next month"}. The room keeps where each card came from, not its words: open the page to make the card again or read on.</p>
      ${data.quotes.made.length ? `<ul class="plain quotes">${data.quotes.made.map(x => `<li><a href="/read?book=${encodeURIComponent(x.slug)}&amp;p=${esc(x.page + 1)}">${esc(x.title)}, page ${esc(x.page + 1)}<span class="sr">: open it</span></a> · ${esc(x.chapter)}${x.at ? ` · ${esc(when(x.at))}` : ""}</li>`).join("")}</ul>` : ""}</section>` : ""}
      <section class="desk-like" id="reading"><h2>Your reading · the last 14 days</h2>${data.reading.pages
        ? `<p>${esc(data.reading.pages)} page${data.reading.pages === 1 ? "" : "s"}, about ${esc(data.reading.minutes)} minute${data.reading.minutes === 1 ? "" : "s"} of reading.</p>
        <div class="strip" aria-hidden="true">${data.reading.days.map(x => `<span title="${esc(dayName(x.day))}: ${esc(x.pages)}"><i style="height:${x.pages ? Math.max(6, 100 * x.pages / topDay) : 0}%"></i></span>`).join("")}</div>
        ${goalRun ? `<div class="strip-met" aria-hidden="true">${data.reading.days.map(x => `<span>${!x.goal ? "" : !x.goal.missed.length ? "<b title=\"Share met\">●</b>" : "<b class=\"no\">○</b>"}</span>`).join("")}</div>` : ""}
        <p class="strip-ends" aria-hidden="true"><span>${esc(dayName(data.reading.days[0].day))}</span><span>Today</span></p>
        ${goalRun ? `<p class="facts" id="goalmet"><span aria-hidden="true">● met · ○ not met: </span>Your “Finish by” share met on ${esc(data.reading.goal_met_days)} of ${esc(data.reading.goal_run_days)} day${data.reading.goal_run_days === 1 ? "" : "s"}${data.reading.goal_streak > 1 ? ` · ${esc(data.reading.goal_streak)} days in a row` : ""}.</p>` : ""}
        <ol class="days sr">${data.reading.days.map(x => `<li>${esc(dayName(x.day))}: ${esc(x.pages)} page${x.pages === 1 ? "" : "s"}${!x.goal ? "" : x.goal.missed.length ? `; “Finish by” share not met for ${esc(x.goal.missed.join(", "))}` : "; “Finish by” share met"}</li>`).join("")}</ol>`
        : "<p>No pages read in the last 14 days.</p>"}</section>
      <section class="desk-like" id="rsettings"><h2>Your reading settings</h2>${settingsLine(data.reading_settings)}${settingsForm(data.reading_settings)}
      <p id="rsmsg" tabindex="-1" aria-live="polite"></p></section>
      <section class="desk-like"><h2>Your devices · ${esc(data.devices.length)} of ${esc(data.max)}</h2>
      <p>Your place in each book follows you to any of these. Removing one frees its place for a new device${data.remove_wait_days ? `; you can remove another in ${esc(data.remove_wait_days)} day${data.remove_wait_days === 1 ? "" : "s"}` : "; you can remove one a week"}.</p>
      <div class="scroll"><table class="stack"><thead><tr><th>Device</th><th><span class="sr">Remove</span></th></tr></thead><tbody>${data.devices.map(dev).join("")}</tbody></table></div>
      <p id="dmsg" aria-live="polite">${esc(note || "")}</p></section>
      <section class="desk-like"><h2>Reading with a screen reader</h2><p>${data.accessible
        ? "Accessible mode is on for you: pages come as real text, so your screen reader reads them aloud."
        : "Pages are drawn in a protected font that screen readers can't read. If you use one, ask the author to switch on accessible mode for your account."}</p></section>
      <section class="desk-like"><h2>Your data</h2><p>Everything the room keeps about you, in one file. <a href="/privacy">What it keeps, and why</a>.</p>
      <p><a class="btn small" href="/api/room/export" download>Download my data</a></p></section>
      <section class="desk-like"><h2>Your password</h2><form id="pwf" class="card" style="max-width:420px">
      <label for="pwc">Current password</label><input id="pwc" type="password" autocomplete="current-password" required>
      <label for="pwn">New password</label><input id="pwn" type="password" autocomplete="new-password" minlength="8" required>
      <label for="pwr">New password again</label><input id="pwr" type="password" autocomplete="new-password" minlength="8" required>
      <p id="pwmsg" aria-live="polite"></p><button class="btn go">Change password</button></form></section>`;
    notice($("#notice"));
    if (focusGoal) {  // put focus back on the day's field in the same step the page is drawn
      const again = document.querySelector(`form[data-goal="${CSS.escape(focusGoal)}"] input`);
      if (again) again.focus();
    }
    $("#rsform").onsubmit = async e => {  // CL105: kept by the room for every device, and in this browser now
      e.preventDefault();
      const body = {paper: $("#rs-paper").value, size: +$("#rs-size").value, spacing: $("#rs-spacing").value, width: $("#rs-width").value, ruler: $("#rs-ruler").checked};
      const r = await api("/api/settings", body);
      if (r.status !== 200) { $("#rsmsg").textContent = r.data.error || "That didn't save."; $("#rsmsg").focus(); return; }
      const local = {paper: body.paper, size: String(body.size), spacing: body.spacing, width: body.width, ruler: body.ruler ? "on" : "off"};
      Object.entries(local).forEach(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) {} });
      await draw();
      $("#rsmsg").textContent = "Saved. Your books open this way on every device you sign in on."; $("#rsmsg").focus();
    };
    if ($("#rsreset")) $("#rsreset").onclick = async () => {  // CL103
      const r = await api("/api/settings/reset", {});
      if (r.status !== 200) { $("#rsmsg").textContent = r.data.error || "That didn't work."; $("#rsmsg").focus(); return; }
      ["paper", "size", "spacing", "ruler", "width"].forEach(k => { try { localStorage.removeItem(k); } catch (e) {} });
      await draw();
      $("#rsmsg").textContent = r.data.message; $("#rsmsg").focus();
    };
    if ($("#ansf")) $("#ansf").onsubmit = async e => {  // CL41: answer the author's note, once
      e.preventDefault();
      const r = await api("/api/room/answer", {text: $("#anstext").value});
      $("#ansmsg").textContent = r.data.message || r.data.error || "That didn't send.";
      if (r.status === 200) { $("#ansf").outerHTML = '<p class="facts" id="ansdone">You answered this note.</p>'; }
      $("#ansmsg").focus();
    };
    $("#pwf").onsubmit = async e => {
      e.preventDefault();
      if ($("#pwn").value !== $("#pwr").value) { $("#pwmsg").textContent = "The two new passwords don't match."; return; }
      const r = await api("/api/room/password", {current: $("#pwc").value, new: $("#pwn").value});
      $("#pwmsg").textContent = r.data.message || r.data.error || "That didn't work.";
      if (r.status === 200) e.target.reset();
    };
    document.querySelectorAll("form[data-goal]").forEach(f => {  // CL45
      const send = async date => {
        const r = await api("/api/room/goal", {book: f.dataset.goal, date});
        if (r.status !== 200) { f.querySelector(".goalline").textContent = r.data.error || r.data.message || "That didn't save."; return; }
        await draw(date ? "" : "The day is cleared.", f.dataset.goal);
      };
      f.onsubmit = e => { e.preventDefault(); send(f.querySelector("input").value); };
      const c = f.querySelector("button[data-goalclear]");
      if (c) c.onclick = () => send("");
      const sg = f.querySelector("button[data-goalsuggest]");  // CL56: one tap to the suggested day
      if (sg) sg.onclick = () => send(sg.dataset.goalsuggest);
    });
    document.querySelectorAll("button[data-ask]").forEach(b => b.onclick = async () => {
      const r = await api("/api/ask", {book: b.dataset.ask});
      draw(r.data.message || r.data.error || "That didn't send.");
    });
    document.querySelectorAll("form[data-note]").forEach(f => f.onsubmit = async e => {  // CL35: a note of the reader's own
      e.preventDefault();
      const note = f.querySelector("input").value;
      const r = await api("/api/bookmarks", {book: f.dataset.note, n: +f.dataset.p, note});
      $("#marksmsg").textContent = r.status === 200 ? (r.data.note ? "Note saved." : "Note cleared.") : (r.data.error || "That didn't save.");
    });
    document.querySelectorAll("button[data-unmark]").forEach(b => b.onclick = async () => {
      const r = await api("/api/bookmarks", {book: b.dataset.unmark, n: +b.dataset.p, on: false});
      await draw();
      const msg = r.status === 200 ? "Bookmark removed." : (r.data.error || "That didn't work.");
      const after = $("#marks") ? $("#marksmsg") : $("#bookshead");
      if ($("#marks")) $("#marksmsg").textContent = msg; else toast(msg);
      after.focus();
    });
    document.querySelectorAll("button[data-h]").forEach(b => b.onclick = async () => {
      const r = await api("/api/room/remove-device", {handle: b.dataset.h});
      if (r.data.signed_out) { location.href = "/"; return; }
      draw(r.status === 200 ? "Removed." : (r.data.error || "That didn't work."));
    });
  }
  draw();
}

// ---------- desk ----------
if (page === "desk") {
  const isoDay = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  let logReader = ""; // CL32: recent activity for one reader only, when the desk asks
  const pattern = gaps => { let x = 0; return `<svg class="pat" aria-hidden="true" viewBox="0 0 ${gaps.reduce((a, b) => a + b, 0)} 22" preserveAspectRatio="none">${gaps.map(g => { x += g; return `<rect x="${x - 2}" width="2" height="22" fill="#1b2459"/>`; }).join("")}</svg>`; };
  async function load() {
    const {status, data} = await api("/api/desk/readers");
    if (status === 401) { $("#in").hidden = false; $("#work").hidden = true; return; }
    $("#in").hidden = true; $("#work").hidden = false;
    $("#readers").innerHTML = data.length ? data.map(r => `<tr><td><b>${esc(r.name)}</b><br>${esc(r.email)}</td><td>${esc(String(r.code).padStart(4, "0"))}<br>${pattern(r.pattern)}</td>
      <td>${esc(r.status)}<br>${esc(r.devices)} of 3 devices${r.accessible ? "<br>Accessible mode (real text)" : ""}</td>
      <td><div class="row"><button class="btn small" data-id="${esc(r.id)}" data-s="${r.status === "active" ? "paused" : "active"}">${r.status === "active" ? "Pause" : "Reopen"}</button>
      <button class="btn small" data-id="${esc(r.id)}" data-s="${esc(r.status)}" data-clear="1">Clear devices</button>
      <button class="btn small" data-reset="${esc(r.id)}" data-name="${esc(r.name)}">Reset link<span class="sr"> for ${esc(r.name)}</span></button>
      <button class="btn small" data-acc="${esc(r.id)}" data-on="${r.accessible ? "" : "1"}">${r.accessible ? "Accessible mode off" : "Accessible mode on"}</button></div></td></tr>`).join("") : `<tr><td colspan="4">No readers yet. Add one below.</td></tr>`;
    document.querySelectorAll("#readers button[data-id]").forEach(b => b.onclick = async () => { await api("/api/desk/status", {id: b.dataset.id, status: b.dataset.s, clear_devices: !!b.dataset.clear}); load(); });
    document.querySelectorAll("#readers button[data-reset]").forEach(b => b.onclick = async () => {
      const r = await api("/api/desk/reset", {id: b.dataset.reset});
      $("#imsg").textContent = r.data.message || r.data.error || "";
      if (r.status === 200) { const l = $("#ilink"); l.hidden = false; l.value = location.origin + r.data.link; l.focus(); l.select(); load(); }
    });
    document.querySelectorAll("#readers button[data-acc]").forEach(b => b.onclick = async () => { await api("/api/desk/accessible", {id: b.dataset.acc, on: !!b.dataset.on}); load(); });
    // holdings: pick a reader, then own / borrow until / none per book
    const pick = $("#hr"), keep = pick.value;
    pick.innerHTML = data.map(r => `<option value="${esc(r.id)}">${esc(r.name)} · ${esc(r.email)}</option>`).join("");
    if (data.some(r => r.id === keep)) pick.value = keep;
    const shelfNow = (await api("/api/shelf")).data || [], titleOf = slug => (shelfNow.find(x => x.slug === slug) || {}).title || slug;
    const drawHold = () => {
      const r = data.find(x => x.id === pick.value); if (!r) { $("#hold").innerHTML = ""; return; }
      const soon = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
      $("#hold").innerHTML = Object.entries(r.holdings).map(([slug, h]) => `<tr><td><b>${esc(titleOf(slug))}</b></td><td>${esc(h.label)}</td>
        <td><div class="row"><select aria-label="Holding for ${esc(titleOf(slug))}" data-k="${esc(slug)}"><option value="own"${h.kind === "own" ? " selected" : ""}>Own</option>
        <option value="borrow"${h.kind === "borrow" ? " selected" : ""}>Borrow until</option><option value="none"${["none", "ended", "open"].includes(h.kind) ? " selected" : ""}>None (chapter one only)</option></select>
        <input type="date" aria-label="Borrow until, ${esc(titleOf(slug))}" data-u="${esc(slug)}" value="${esc(h.until || soon)}" style="width:auto"></div></td>
        <td><button class="btn small" data-save="${esc(slug)}">Save<span class="sr"> ${esc(titleOf(slug))}</span></button></td></tr>`).join("");
      document.querySelectorAll("#hold button[data-save]").forEach(btn => btn.onclick = async () => {
        const k = btn.dataset.save, kind = document.querySelector(`select[data-k="${CSS.escape(k)}"]`).value;
        const res = await api("/api/desk/holding", {id: r.id, book: k, kind, until: document.querySelector(`input[data-u="${CSS.escape(k)}"]`).value});
        $("#hmsg").textContent = res.status === 200 ? "Saved." : (res.data.error || "That didn't save."); load();
      });
    };
    pick.onchange = drawHold; drawHold();
    // CL34: one book to every reader at once
    const sh0 = shelfNow, hab = $("#hab"), keepHab = hab.value;
    hab.innerHTML = sh0.map(b => `<option value="${esc(b.slug)}">${esc(b.title)}</option>`).join("");
    if (sh0.some(b => b.slug === keepHab)) hab.value = keepHab;
    if (!$("#hau").value) $("#hau").value = isoDay(new Date(Date.now() + 30 * 864e5));
    $("#hak").onchange = () => { $("#hau").disabled = $("#hak").value === "own"; };
    $("#hallf").onsubmit = async e => {
      e.preventDefault();
      const kind = $("#hak").value, title = hab.options[hab.selectedIndex] ? hab.options[hab.selectedIndex].text : "this book";
      if (!confirm(kind === "own" ? `Give ${title} to every reader?` : `Lend ${title} to every reader until ${$("#hau").value}?`)) return;
      const res = await api("/api/desk/holding-all", {book: hab.value, kind, until: $("#hau").value});
      $("#hamsg").textContent = res.data.message || res.data.error || "That didn't save."; load();
    };
    $("#hopen").onclick = async () => { const res = await api("/api/desk/holding", {id: pick.value, kind: "open-all"}); $("#hmsg").textContent = res.status === 200 ? "Every book is open to this reader." : res.data.error; load(); };
    // one reader at a glance
    const rd = $("#rd"), keepR = rd.value;
    rd.innerHTML = data.map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join("");
    if (data.some(r => r.id === keepR)) rd.value = keepR;
    const drawReader = async () => {
      if (!rd.value) { $("#rdetail").innerHTML = ""; return; }
      const {status, data: d} = await api(`/api/desk/reader?id=${encodeURIComponent(rd.value)}`);
      if (status !== 200) { $("#rdetail").textContent = "That reader didn't open."; return; }
      const top = Math.max(1, ...d.days.map(x => x.pages)), total = d.days.reduce((a, x) => a + x.pages, 0);
      const fmt = s => new Date(s + "T12:00:00").toLocaleDateString(undefined, {day: "numeric", month: "short"});
      $("#rdetail").innerHTML = `<p class="facts" style="margin-top:12px"><b>${esc(d.name)}</b> · ${esc(d.email)} · mark ${esc(d.code)} · ${esc(d.status)}${d.accessible ? " · accessible mode" : ""}</p>
        <h3 class="mini">Pages a day, last 14 days · ${esc(total)} in all${d.refused ? ` · ${esc(d.refused)} refused by the gate` : ""}</h3>
        <ol class="bars">${d.days.map(x => `<li><span class="ct">${esc(fmt(x.day))}</span><span class="bt" aria-hidden="true"><span style="width:${x.pages ? Math.max(3, 100 * x.pages / top) : 0}%"></span></span><span class="bn">${esc(x.pages)} page${x.pages === 1 ? "" : "s"}${!x.goal ? "" : x.goal.missed.length ? ` <span class="mk">○<span class="sr"> “Finish by” share not met for ${esc(x.goal.missed.join(", "))}</span></span>` : ` <span class="mk">●<span class="sr"> “Finish by” share met</span></span>`}</span></li>`).join("")}</ol>
        ${d.goal_run_days ? `<p class="facts" id="rdgoal">● met · ○ not met: their “Finish by” share met on ${esc(d.goal_met_days)} of ${esc(d.goal_run_days)} day${d.goal_run_days === 1 ? "" : "s"}${d.goal_streak > 1 ? ` · ${esc(d.goal_streak)} days in a row` : ""}.</p>` : ""}
        <h3 class="mini">A note to ${esc(d.name)}</h3>
        <form id="rnform"><p class="facts" style="margin:0 0 6px">${d.note ? (d.note.seen ? `Seen ${esc(new Date(d.note.seen * 1000).toLocaleDateString(undefined, {day: "numeric", month: "short"}))}; it goes when they next open a page.` : "Waiting: they haven't opened Your room since.") : "Shown at the top of their room until they next open a page after seeing it."}</p>
          <label for="rntext">Your note to ${esc(d.name)} (up to 280 characters)</label><textarea id="rntext" maxlength="280" rows="2">${esc(d.note ? d.note.text : "")}</textarea>
          <p class="row" style="margin-top:8px"><button class="btn go" type="submit">Leave the note</button>${d.note ? '<button class="btn" type="button" id="rnclear">Clear it</button>' : ""}</p><p id="rnmsg" tabindex="-1" aria-live="polite"></p></form>
        ${d.answers.length ? `<h3 class="mini">Their answers to your notes</h3><ul class="plain">${d.answers.map(a => `<li>“${esc(a.text)}” · ${esc(new Date(a.at * 1000).toLocaleDateString(undefined, {day: "numeric", month: "short"}))}<br><span class="facts">to your note “${esc(a.note)}”</span></li>`).join("")}</ul>` : ""}
        <h3 class="mini">Books</h3><ul class="plain">${d.books.map(b => `<li><b>${esc(b.title)}</b> · ${esc(b.holding)} · ${b.page ? `at page ${esc(b.page)} of ${esc(b.pages)}, furthest ${esc(b.furthest)}` : "not opened"}${b.finished ? ` · finished${b.finished_by ? ` <span class="byday">${esc(byDay(b.finished_by, "their"))}</span>` : ""}` : ""}${b.left_min != null ? ` · about ${esc(hm(b.left_min))} left` : ""}${b.goal ? `<br><span class="goal">Finish by ${esc(goalDay(b.goal.date))}: ${b.goal.passed ? "the day has passed" : `about ${esc(hm(b.goal.per_day))} a day for ${esc(b.goal.days)} day${b.goal.days === 1 ? "" : "s"}${b.track ? (b.track.on_track ? " · on track today" : ` · ${esc(nobr(hm(b.track.more_min)))} more today to stay on track`) : ""}`}</span>` : ""}</li>`).join("")}</ul>
        <h3 class="mini">Asking for · ${esc(d.requests.length)} open</h3><ul class="plain">${d.requests.map(x => `<li><b>${esc(x.book)}</b> · asked ${esc(new Date(x.at * 1000).toLocaleDateString(undefined, {day: "numeric", month: "short"}))}${x.note ? ` · “${esc(x.note)}”` : ""}</li>`).join("") || "<li>No requests waiting.</li>"}</ul>
        <h3 class="mini">Bookmarks · ${esc(d.bookmarks)}</h3>${d.bookmarks_by_book.length ? `<ul class="plain">${d.bookmarks_by_book.map(x => `<li><b>${esc(x.title)}</b> · ${esc(x.count)}</li>`).join("")}</ul>` : "<p>None yet.</p>"}
        <h3 class="mini">Quote cards this month</h3><p>${esc(d.quotes_this_month)} made · ${esc(d.quotes_left)} left</p>
        ${(d.quotes || []).length ? `<p class="facts" style="margin:0 0 4px">Where their cards came from, newest first (the room keeps the page, never the words):</p><ul class="plain" id="rdquotes">${d.quotes.map(x => `<li><b>${esc(x.title)}</b>${nobr(` · page ${esc(x.page + 1)} ·`)} ${esc(x.chapter)}${x.at ? nobr(` · ${esc(new Date(x.at * 1000).toLocaleDateString(undefined, {day: "numeric", month: "short", year: "numeric"}))}`) : ""}</li>`).join("")}</ul>` : ""}
        <h3 class="mini">Devices · ${esc(d.devices.length)} of 3</h3><ul class="plain">${d.devices.map(v => `<li>${esc(v.label)}${v.last ? ` · last signed in ${esc(new Date(v.last * 1000).toLocaleDateString())}` : ""}</li>`).join("") || "<li>None yet</li>"}</ul>
        <h3 class="mini">Activity</h3><p><a id="rdlog" href="/api/desk/log.csv?${new URLSearchParams({reader: d.id, from: isoDay(new Date(Date.now() - 29 * 86400000)), to: isoDay(new Date())})}" download>Download ${esc(d.name)}'s activity, the last 30 days</a> · <a href="#lshow" id="rdshow">Show it in recent activity</a></p>`;
      const sendNote = async text => {  // CL39
        const res = await api("/api/desk/reader-note", {id: d.id, text});
        await drawReader();
        $("#rnmsg").textContent = res.data.message || res.data.error || "That didn't save."; $("#rnmsg").focus();
      };
      $("#rnform").onsubmit = e => { e.preventDefault(); sendNote($("#rntext").value); };
      if ($("#rnclear")) $("#rnclear").onclick = () => sendNote("");
      $("#rdshow").onclick = e => { e.preventDefault(); logReader = d.id; $("#lwho").textContent = `Showing ${d.name} only · `; $("#lall").hidden = false; drawLog(); $("#log").scrollIntoView(); };
    };
    rd.onchange = drawReader; drawReader();
    // book cards
    const sh = (await api("/api/shelf")).data || [], cb = $("#cb"), keepBook = cb.value;
    cb.innerHTML = sh.map(b => `<option value="${esc(b.slug)}">${esc(b.title)}</option>`).join("");
    if (sh.some(b => b.slug === keepBook)) cb.value = keepBook;
    // CL67: "Find across the books" may look in one book only
    const dfb = $("#dfb"), keepFindBook = dfb.value;
    dfb.innerHTML = `<option value="">Every book</option>` + sh.map(b => `<option value="${esc(b.slug)}">${esc(b.title)}</option>`).join("");
    if (sh.some(b => b.slug === keepFindBook)) dfb.value = keepFindBook;
    // CL75: with one book chosen, its chapters (every chapter, or one)
    const fillDfc = keep => {
      const b = sh.find(x => x.slug === dfb.value), cs = (b && b.chapters) || [], dfc = $("#dfc");
      $("#dfcw").hidden = cs.length < 2;
      dfc.innerHTML = `<option value="">Every chapter</option>` + cs.map((c, i) => `<option value="${i}">${esc(c)}</option>`).join("");
      if (keep !== undefined && keep !== "" && +keep < cs.length && cs.length > 1) dfc.value = keep;
    };
    // CL84: "Paid chapters only" is for whole books: it steps aside when one chapter is chosen
    const paidToo = () => { $("#dfpaidw").hidden = !$("#dfcw").hidden && $("#dfc").value !== ""; };
    fillDfc($("#dfc").value); paidToo(); dfb.onchange = () => { fillDfc(); paidToo(); }; $("#dfc").onchange = paidToo;
    drawRecent($("#dfrecent"), $("#dft"), $("#dff"), DESK_RECENT_KEY);  // CL83
    const fillCard = () => { const b = sh.find(x => x.slug === cb.value); if (!b) return;
      $("#cc").value = colourOf(b); $("#cs").value = b.subtitle || ""; $("#cbl").value = b.blurb || ""; $("#cf").value = b.free_chapters || 1; $("#cf").max = b.chapters.length; };
    const warnCard = () => { $("#ccwarn").textContent = subtitleWarning($("#cc").value, $("#cs").value); };
    $("#cc").oninput = warnCard; $("#cs").oninput = warnCard;
    cb.onchange = () => { fillCard(); warnCard(); }; fillCard(); warnCard();
    const nt = await api("/api/notice");
    if (document.activeElement !== $("#nt")) $("#nt").value = nt.data.text || "";
    $("#ntnow").textContent = nt.data.text ? "Readers see this note now." : "No note is showing.";
    const rq = await api("/api/desk/requests");
    const day = t => new Date(t * 1000).toLocaleDateString(undefined, {day: "numeric", month: "short"});
    $("#requests").innerHTML = (rq.data || []).map(x => `<tr><td><b>${esc(x.name)}</b><br>${esc(x.email)}</td><td><b>${esc(x.title)}</b><br>${esc(x.holding)} · asked ${esc(day(x.at))}${x.note ? `<br>“${esc(x.note)}”` : ""}</td>
      <td><div class="row"><button class="btn small" data-rq="${esc(x.id)}" data-a="own">Own<span class="sr">: give ${esc(x.title)} to ${esc(x.name)}</span></button>
      <button class="btn small" data-rq="${esc(x.id)}" data-a="borrow">Borrow 30 days<span class="sr">: lend ${esc(x.title)} to ${esc(x.name)}</span></button>
      <button class="btn small" data-rq="${esc(x.id)}" data-a="dismiss">Dismiss<span class="sr"> ${esc(x.name)}'s request</span></button></div></td></tr>`).join("") || `<tr><td colspan="3">No requests waiting.</td></tr>`;
    document.querySelectorAll("button[data-rq]").forEach(b => b.onclick = async () => {
      const r = await api("/api/desk/request", {id: b.dataset.rq, action: b.dataset.a});
      $("#rqmsg").textContent = r.data.message || r.data.error || ""; load();
    });
    const an = await api("/api/desk/answers");  // CL41
    $("#answers").innerHTML = (an.data || []).map(a => `<li><b>${esc(a.name)}</b> · ${esc(day(a.at))}: “${esc(a.text)}”<br><span class="facts">to your note “${esc(a.note)}”</span></li>`).join("") || "<li>No answers in the last 30 days.</li>";
    const iv = await api("/api/desk/invites");
    $("#invites").innerHTML = (iv.data || []).map(i => `<tr><td><b>${esc(i.name)}</b>${i.kind === "reset" ? " · password reset" : ""}<br>${esc(i.email)}</td><td>${esc(new Date(i.exp * 1000).toLocaleDateString(undefined, {day: "numeric", month: "short"}))}</td>
      <td><button class="btn small" data-inv="${esc(i.id)}">Cancel<span class="sr"> the invitation for ${esc(i.name)}</span></button></td></tr>`).join("") || `<tr><td colspan="3">No invitations waiting.</td></tr>`;
    document.querySelectorAll("button[data-inv]").forEach(b => b.onclick = async () => { await api("/api/desk/invite/cancel", {id: b.dataset.inv}); load(); });
    const bk = (await api("/api/desk/backup")).data || {};  // CL88
    const bkb = n => n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
    const bkAt = t => { const d = new Date(t * 1000), today = new Date(); const yd = new Date(today); yd.setDate(today.getDate() - 1);
      const tm = d.toLocaleTimeString(undefined, {hour: "2-digit", minute: "2-digit"});
      return d.toDateString() === today.toDateString() ? `today ${tm}` : d.toDateString() === yd.toDateString() ? `yesterday ${tm}`
        : `${d.toLocaleDateString(undefined, {day: "numeric", month: "short", year: "numeric"})} ${tm}`; };
    // CL94: whether the room had moved on since that backup when it was checked (counts only)
    const bkN = (n, one, many) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
    const bkRoom = r => {
      if (!r || typeof r.moved !== "boolean") return ".";
      if (!r.moved) return ", and the room hadn't changed since that backup.";
      const m = x => Math.abs(Number(x) || 0), parts = [];
      if (m(r.readers_added)) parts.push(bkN(m(r.readers_added), "reader added", "readers added"));
      if (m(r.readers_gone)) parts.push(bkN(m(r.readers_gone), "reader no longer in the room", "readers no longer in the room"));
      if (m(r.log_lines)) parts.push(bkN(m(r.log_lines), "log line", "log lines") + (r.log_lines < 0 ? " fewer" : " more"));
      if (m(r.places)) parts.push(bkN(m(r.places), "reading place", "reading places") + (r.places < 0 ? " fewer" : " more"));
      if (m(r.quotes)) parts.push(bkN(m(r.quotes), "quote card", "quote cards") + (r.quotes < 0 ? " fewer" : " more"));
      if (m(r.books_changed)) parts.push(bkN(m(r.books_changed), "book changed", "books changed"));
      return `; <span class="warn">the room had moved on since${parts.length ? ` (${esc(parts.join(", "))})` : ""}, so back up again.</span>`;
    };
    $("#bkline").innerHTML = bk.last
      ? `Last backup: ${esc(bkAt(bk.last.at))}, ${esc(bk.last.files)} file${bk.last.files === 1 ? "" : "s"}, ${esc(bkb(bk.last.bytes || 0))}${bk.last.with_key ? " · with the master key (keep that zip offline)" : ""}.`
        + (bk.stale ? ` <span class="warn">That is more than ${esc(bk.days)} days ago: make one now.</span>` : "")
        + (bk.checked ? (bk.checked.ok ? ` Checked ${esc(bkAt(bk.checked.at))}: it restores${bkRoom(bk.checked.room)}`
            : ` <span class="warn">Checked ${esc(bkAt(bk.checked.at))}: it can't be restored as it is. Make a new backup and check that one.</span>`)
          : ` Not checked yet: run <code>python lab/server.py check-backup &lt;zip&gt;</code> on it.`)  // CL89
      : `<span class="warn">No backup has been made from this room yet.</span> Make one with <code>python lab/server.py backup &lt;folder&gt;</code>.`;
    const pl = await api("/api/desk/pulse");
    const pd = pl.data || {}, starts = pd.week_starts || [];
    const wk = d => new Date(d + "T12:00:00").toLocaleDateString(undefined, {day: "numeric", month: "short"});
    const ppl = n => `${n} reader${n === 1 ? "" : "s"}`;
    // CL31: is a book being read now? readers in the last 7 and 30 days, and pages a week for 8 weeks
    const weeks = bk => { const top = Math.max(1, ...bk.weeks);
      return bk.weeks.some(Boolean) ? `<p class="kicker" style="margin:10px 0 4px">Pages a week · the last ${bk.weeks.length} weeks</p>
        <div class="strip weeks" aria-hidden="true">${bk.weeks.map((n, i) => `<span title="Week from ${esc(wk(starts[i]))}: ${esc(n)}"><i style="height:${n ? Math.max(6, 100 * n / top) : 0}%"></i></span>`).join("")}</div>
        <p class="strip-ends" aria-hidden="true"><span>${esc(wk(starts[0]))}</span><span>This week</span></p>
        <ol class="sr">${bk.weeks.map((n, i) => `<li>Week from ${esc(wk(starts[i]))}: ${esc(n)} page${n === 1 ? "" : "s"}</li>`).join("")}</ol>`
        : `<p class="facts">No pages read in the last ${bk.weeks.length} weeks.</p>`; };
    // CL38: readers gone quiet on this book (no page in 14+ days, not finished), each one click from the One reader view
    const quiet = bk => (bk.quiet || []).length ? `<p class="kicker" style="margin:10px 0 4px">Gone quiet · ${esc(bk.quiet.length)} (no page in 14 days or more, not finished)</p>
      <ul class="plain quiet">${bk.quiet.map(q => `<li><span><b>${esc(q.name)}</b> · stopped at page ${esc(q.page)}${q.chapter ? `, ${esc(q.chapter)}` : ""} · last read ${esc(wk(q.last))}, ${esc(q.days)} days ago</span>
        <button type="button" class="btn small" data-oner="${esc(q.reader)}">See ${esc(q.name)}<span class="sr"> in One reader</span></button></li>`).join("")}</ul>
      <form class="qnote" data-qbook="${esc(bk.slug)}" data-qn="${esc(bk.quiet.length)}"><label for="qn-${esc(bk.slug)}">A note for everyone gone quiet on ${esc(bk.title)} (up to 280 characters)</label>
        <textarea id="qn-${esc(bk.slug)}" rows="2" maxlength="280"></textarea>
        <p class="row" style="margin-top:8px"><button class="btn small go" type="submit">Leave this note for all ${esc(bk.quiet.length)}</button></p>
        <div class="qconfirm" hidden></div><p class="qmsg" tabindex="-1" aria-live="polite"></p></form>` : "";
    // CL49: readers whose "Finish by" day falls in the next 7 days, and whether today is on track
    const soon = bk => (bk.finishing || []).length ? `<p class="kicker" style="margin:10px 0 4px">Finishing soon · ${esc(bk.finishing.length)} (a "Finish by" day in the next 7 days)</p>
      <ul class="plain soon">${bk.finishing.map(f => `<li><span><b>${esc(f.name)}</b> · finish by ${esc(nobr(goalDay(f.date)))}${f.days === 1 ? " (today)" : ` (${esc(f.days)} days)`} · about ${esc(nobr(hm(f.per_day)))} a day · ${f.on_track ? "on track today" : `${esc(nobr(hm(f.more_min)))} more today to stay on track`}${f.goal_run_days ? ` · <span class="run">share met on ${esc(f.goal_met_days)} of ${esc(f.goal_run_days)} day${f.goal_run_days === 1 ? "" : "s"}${f.goal_streak > 1 ? `, ${esc(f.goal_streak)} in a row` : ""}</span>` : ""}</span>
        <button type="button" class="btn small" data-oner="${esc(f.reader)}">See ${esc(f.name)}<span class="sr"> in One reader</span></button></li>`).join("")}</ul>` : "";
    // CL92: the pages readers make quote cards from (where, never the words)
    const quoted = bk => bk.quoted ? `<p class="kicker" style="margin:10px 0 4px">Most quoted · ${esc(bk.quoted.cards)} card${bk.quoted.cards === 1 ? "" : "s"} from ${esc(ppl(bk.quoted.readers))}</p>
      <ol class="plain quoted">${bk.quoted.pages.map(q => `<li><b>${esc(nobr(`page ${q.page}`))}</b>${q.chapter ? ` · ${esc(q.chapter)}` : ""}${nobr(` · ${q.cards} card${q.cards === 1 ? "" : "s"}`)}${nobr(` · ${ppl(q.readers)}`)}</li>`).join("")}</ol>` : "";
    // CL36: how long a book takes readers, from first page to last
    const days = d => d < 1 ? "under a day" : `${d} day${d === 1 ? "" : "s"}`;
    const took = bk => `${esc(bk.finished30)} finished in the last 30 days · ${bk.finishers
      ? `from first page to last took ${esc(days(bk.median_days))} (median of ${esc(ppl(bk.finishers))})` : "nobody has finished it since the log began"}`;
    $("#pulsenow").textContent = `Reading now: ${ppl(pd.active7 || 0)} in the last 7 days · ${ppl(pd.active30 || 0)} in the last 30.`;
    $("#pulse").innerHTML = (pd.books || []).map(bk => {
      const top = Math.max(1, ...bk.chapters.map(c => c.stopped));
      return `<div class="pulse"><h3>${esc(bk.title)} <span class="by">· ${esc(bk.author)}</span></h3>
        <p class="facts">${esc(bk.readers)} reader${bk.readers === 1 ? "" : "s"} · ${esc(bk.finished)} finished · ${esc(bk.active7)} reading in the last 7 days · ${esc(bk.active30)} in the last 30</p>
        <p class="facts">${took(bk)}</p>
        ${bk.finish_by_30 && (bk.finish_by_30.met || bk.finish_by_30.missed) ? `<p class="facts finish-by-30">“Finish by” days in the last 30 days: ${esc(bk.finish_by_30.met)} met · ${esc(bk.finish_by_30.missed)} missed</p>` : ""}
        ${bk.notes_back && bk.notes_back.noted ? `<p class="facts notes-back">After your notes to readers gone quiet: ${esc(bk.notes_back.back)} of ${esc(ppl(bk.notes_back.noted))} came back and read on</p>` : ""}
        ${quoted(bk)}
        ${soon(bk)}
        ${quiet(bk)}
        ${weeks(bk)}
        ${bk.readers ? `<ol class="bars">${bk.chapters.map((c, i) => `<li><span class="ct">${esc(i + 1)}. ${esc(c.title)}</span>
          <span class="bt" aria-hidden="true"><span style="width:${c.stopped ? Math.max(3, 100 * c.stopped / top) : 0}%"></span></span>
          <span class="bn">${esc(c.stopped)} stopped · ${esc(c.reached)} reached</span></li>`).join("")}</ol>` : ""}</div>`;
    }).join("") || "<p>No books on the shelf.</p>";
    // CL42: one note for every reader gone quiet on a book; a note already waiting is replaced only after a confirm
    document.querySelectorAll("form[data-qbook]").forEach(f => {
      const msg = f.querySelector(".qmsg"), conf = f.querySelector(".qconfirm");
      const send = async existing => {
        const r = await api("/api/desk/quiet-note", {book: f.dataset.qbook, text: f.querySelector("textarea").value, existing});
        if (r.status === 409) {
          conf.hidden = false; msg.textContent = "";
          conf.innerHTML = `<p class="warn" style="margin:8px 0">${esc(r.data.message)} (${esc(r.data.names.join(", "))})</p>
            <p class="row"><button class="btn small" type="button" data-qx="replace">Replace theirs too</button>${r.data.waiting < r.data.readers ? '<button class="btn small" type="button" data-qx="keep">Keep theirs, note the others</button>' : '<button class="btn small" type="button" data-qx="cancel">Leave theirs as they are</button>'}</p>`;
          conf.querySelectorAll("button[data-qx=cancel]").forEach(x => x.onclick = () => { conf.hidden = true; conf.innerHTML = ""; msg.textContent = "Nothing changed."; msg.focus(); });
          conf.querySelectorAll("button[data-qx=replace], button[data-qx=keep]").forEach(x => x.onclick = () => send(x.dataset.qx));
          conf.querySelector("button").focus();
          return;
        }
        conf.hidden = true; conf.innerHTML = "";
        msg.textContent = r.status === 200 ? r.data.message : (r.data.error || "The note didn't save.");
        if (r.status === 200) { f.querySelector("textarea").value = ""; drawReader && drawReader(); }
        msg.focus();
      };
      f.onsubmit = e => { e.preventDefault(); send(""); };
    });
    document.querySelectorAll("button[data-oner]").forEach(b => b.onclick = () => {
      const rd = $("#rd"); rd.value = b.dataset.oner; rd.dispatchEvent(new Event("change")); rd.focus();
    });
    drawLog();
  }
  // recent activity: readers by name and books by title, one kind of event if chosen (as the download reads it)
  $("#lshow").innerHTML = $("#lev").innerHTML;
  async function drawLog() {
    const ev = $("#lshow").value, qs = new URLSearchParams();
    if (ev) qs.set("event", ev);
    if (logReader) qs.set("reader", logReader);
    const lg = await api("/api/desk/log" + (qs.toString() ? "?" + qs : ""));
    $("#log").innerHTML = (lg.data || []).map(l => `<tr><td>${esc(l.time)}</td><td>${esc(l.event)}${l.details ? `<br><span class="by">${esc(l.details)}</span>` : ""}</td>
      <td>${esc(l.reader || "")}${l.email ? `<br>${esc(l.email)}` : ""}</td><td>${esc(l.book || "")}${l.page !== "" && l.page !== undefined ? ` · page ${esc(l.page)}` : ""}</td></tr>`).join("")
      || `<tr><td colspan="4">${ev || logReader ? "No events like that yet." : "Nothing has happened yet."}</td></tr>`;
  }
  $("#lshow").onchange = drawLog;
  $("#lall").onclick = () => { logReader = ""; $("#lwho").textContent = ""; $("#lall").hidden = true; drawLog(); };
  $("#lto").value = isoDay(new Date()); $("#lfrom").value = isoDay(new Date(Date.now() - 29 * 86400000));
  $("#logf").onsubmit = async e => {
    e.preventDefault();
    const qs = new URLSearchParams({from: $("#lfrom").value, to: $("#lto").value, event: $("#lev").value});
    const r = await fetch("/api/desk/log.csv?" + qs, {credentials: "same-origin"});
    if (r.status !== 200) { $("#lmsg").textContent = (await r.json().catch(() => ({}))).error || "The activity couldn't be read."; return; }
    const rows = r.headers.get("X-Rows") || "0", name = (/filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") || "") || [])[1] || "chainline-activity.csv";
    const a = document.createElement("a"); a.href = URL.createObjectURL(await r.blob()); a.download = name; document.body.append(a); a.click(); a.remove();
    $("#lmsg").textContent = `Downloaded ${name}: ${rows} event${rows === "1" ? "" : "s"}.`;
  };
  $("#in").onsubmit = async e => { e.preventDefault(); const r = await api("/api/desk/login", {password: $("#dpw").value}); if (r.status === 200) load(); else $("#derr").textContent = r.data.error; };
  $("#ntf").onsubmit = async e => {
    e.preventDefault();
    const clear = e.submitter && e.submitter.id === "ntclear";
    const r = await api("/api/desk/notice", {text: clear ? "" : $("#nt").value});
    $("#ntmsg").textContent = r.data.message || r.data.error || ""; if (r.status === 200) { if (clear) $("#nt").value = ""; load(); }
  };
  $("#cardf").onsubmit = async e => {
    e.preventDefault();
    const r = await api("/api/desk/card", {book: $("#cb").value, colour: $("#cc").value, subtitle: $("#cs").value, blurb: $("#cbl").value, free_chapters: +$("#cf").value});
    $("#cmsg").textContent = r.data.message || r.data.error || ""; if (r.status === 200) load();
  };
  $("#inv").onsubmit = async e => {
    e.preventDefault();
    const r = await api("/api/desk/invite", {name: $("#iname").value, email: $("#iemail").value});
    $("#imsg").textContent = r.data.message || r.data.error || "";
    if (r.status === 200) { const l = $("#ilink"); l.hidden = false; l.value = location.origin + r.data.link; l.select(); e.target.querySelector("#iname").value = ""; $("#iemail").value = ""; load(); }
  };
  $("#add").onsubmit = async e => { e.preventDefault(); const r = await api("/api/desk/add", {name: $("#an").value, email: $("#ae").value, password: $("#ap").value}); $("#amsg").textContent = r.data.message; if (r.status === 200) { e.target.reset(); load(); } };
  // CL64: find a word or phrase across every book, with the sentence around each place
  $("#dff").onsubmit = async e => {
    e.preventDefault();
    const text = $("#dft").value.trim(); $("#dfres").innerHTML = ""; $("#dfper").hidden = true; $("#dfch").hidden = true; $("#dfmsg").textContent = "Looking…"; $("#dfcsv").hidden = true;
    const one = $("#dfb").value, ch = one && !$("#dfcw").hidden ? $("#dfc").value : "", paid = $("#dfpaid").checked && ch === "";
    $("#dfpaidw").hidden = ch !== "";  // a chapter count's tap chooses a chapter too
    const r = await api("/api/desk/find", {text, book: one, chapter: ch, paid});
    if (r.status !== 200) { $("#dfmsg").textContent = r.data.error || "That search didn't work."; return; }
    keepFind(text, DESK_RECENT_KEY); drawRecent($("#dfrecent"), $("#dft"), $("#dff"), DESK_RECENT_KEY);  // CL83
    const d = r.data, n = d.lines.length;
    const one_ = d.book && d.chapter ? `${d.book}, ${d.chapter}` : d.book;  // CL75: a book, or one chapter of it
    const where = (d.paid ? "the paid chapters of " : "") + (one_ || `${d.books} book${d.books === 1 ? "" : "s"}`);  // CL84
    $("#dfmsg").textContent = d.found ? `“${text}” is found ${d.found} time${d.found === 1 ? "" : "s"} in ${where}${n < d.found ? `; ${n} sentence${n === 1 ? "" : "s"} below` : ""}.` : `“${text}” isn't in ${d.paid ? "the paid chapters of " : ""}${one_ || "any book"}.`;
    // CL70: how many times in each book with a hit (from the full count, not the lines below), in shelf order
    const per = d.book ? [] : d.per_book || [];
    $("#dfper").hidden = per.length < 1;
    // CL82: each book's count is a tap that looks again in just that book
    $("#dfper").innerHTML = per.length ? `<span class="sr">By book: </span>` + per.map(b => `<button type="button" class="dfbk dfgo" data-dfbook="${esc(b.book)}" aria-label="${esc(b.title)} ${esc(b.found)}: find in ${esc(b.title)} only">${esc(b.title)} <b>${esc(b.found)}</b></button>`).join('<span aria-hidden="true"> · </span>') : "";
    document.querySelectorAll("#dfper button[data-dfbook]").forEach(bt => bt.onclick = () => {
      const dfb = $("#dfb");
      if (![...dfb.options].some(o => o.value === bt.dataset.dfbook)) return;
      dfb.value = bt.dataset.dfbook; dfb.onchange();
      $("#dff").requestSubmit(); $("#dfmsg").setAttribute("tabindex", "-1"); $("#dfmsg").focus();
    });
    // CL80: how many times in each chapter of each book with a hit (from the full count), not when one chapter was chosen
    const chs = d.chapter ? [] : (d.per_book || []).filter(b => (b.chapters || []).length);
    $("#dfch").hidden = !chs.length;
    // CL81: each chapter count is a tap that looks again in just that book and chapter
    $("#dfch").innerHTML = chs.length ? `<p class="sr" id="dfchh">By chapter</p><ul aria-labelledby="dfchh">${chs.map(b => `<li><b>${esc(b.title)}</b>: ${b.chapters.map(c => `<button type="button" class="dfbk dfgo" data-dfgo="${esc(b.book)}" data-ch="${esc(c.index)}" aria-label="${esc(c.chapter)} · ${esc(c.found)}: find in ${esc(b.title)}, ${esc(c.chapter)} only">${esc(c.chapter)} · ${esc(c.found)}</button>`).join('<span aria-hidden="true">, </span>')}</li>`).join("")}</ul>` : "";
    document.querySelectorAll("#dfch button[data-dfgo]").forEach(bt => bt.onclick = () => {
      const dfb = $("#dfb");
      if (![...dfb.options].some(o => o.value === bt.dataset.dfgo)) return;
      dfb.value = bt.dataset.dfgo; dfb.onchange();
      $("#dfc").value = bt.dataset.ch;
      $("#dff").requestSubmit(); $("#dfmsg").setAttribute("tabindex", "-1"); $("#dfmsg").focus();
    });
    $("#dfres").innerHTML = d.lines.map(l => { const [a, z] = l.at, t = l.sentence;
      return `<tr><td><b>${esc(l.title)}</b><br><span class="by">page ${esc(l.page + 1)} · ${esc(l.chapter)}</span></td><td>${esc(t.slice(0, a))}<mark>${esc(t.slice(a, z))}</mark>${esc(t.slice(z))}</td></tr>`; }).join("");
    $("#dfcsv").hidden = !n; $("#dfcsv").dataset.text = text; $("#dfcsv").dataset.book = one; $("#dfcsv").dataset.chapter = ch; $("#dfcsv").dataset.paid = paid ? "1" : "";
  };
  // CL65: the same lines as a spreadsheet file (book, page, chapter, sentence, then the full count)
  $("#dfcsv").onclick = async () => {
    const r = await fetch("/api/desk/find.csv", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({text: $("#dfcsv").dataset.text || "", book: $("#dfcsv").dataset.book || "", chapter: $("#dfcsv").dataset.chapter || "", paid: $("#dfcsv").dataset.paid === "1"})});
    if (r.status !== 200) { $("#dfmsg").textContent = (await r.json().catch(() => ({}))).error || "The lines couldn't be downloaded."; return; }
    const rows = r.headers.get("X-Rows") || "0", name = (/filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") || "") || [])[1] || "chainline-find.csv";
    const a = document.createElement("a"); a.href = URL.createObjectURL(await r.blob()); a.download = name; document.body.append(a); a.click(); a.remove();
    $("#dfmsg").textContent = `Downloaded ${name}: ${rows} line${rows === "1" ? "" : "s"}.`;
  };
  $("#tr").onsubmit = async e => {
    e.preventDefault(); const r = await api("/api/desk/trace", {text: $("#tt").value});
    $("#tmsg").textContent = r.data.message || "";
    $("#tres").innerHTML = (r.data.matches || []).map(m => `<tr><td>${esc(m.name)}</td><td>${esc(m.code)}</td><td>${esc(m.agree)} of ${esc(m.of)} marks</td></tr>`).join("");
  };
  load();
}
}
