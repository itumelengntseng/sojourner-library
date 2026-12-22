// One script for the front room, sign-in, reader and desk. No libraries.
{
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
const api = async (url, body) => {
  const r = await fetch(url, body ? {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)} : {});
  let data = {}; try { data = await r.json(); } catch (e) {}
  return {status: r.status, data};
};
const toast = msg => { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.append(t); setTimeout(() => t.remove(), 3500); };

// looks
const look = store("look") || "plinth";
document.documentElement.dataset.look = look;
document.querySelectorAll(".looks button").forEach(b => {
  b.setAttribute("aria-pressed", b.dataset.look === look);
  b.onclick = () => { store("look", b.dataset.look); location.reload(); };
});

const page = document.body.dataset.page;

// ---------- front room ----------
if (page === "front") {
  api("/api/shelf").then(({data}) => {
    $("#shelf").innerHTML = data.map(b => `<a class="book" href="/read?book=${encodeURIComponent(b.slug)}">
      <div class="cover" style="background-color:${esc(b.colour)}"><span>${esc(b.title)}</span><small>${esc(b.subtitle)}</small></div>
      <div class="label"><b>${esc(b.author)}</b>${esc(b.pages)} pages · first ${esc(b.free_pages)} free</div></a>`).join("")
      + `<div class="soon">The gallery wing and the screening room come in the next phase.</div>`;
  });
  api("/api/me").then(({data}) => {
    $("#who").innerHTML = data.reader ? `Reading as ${esc(data.reader)} · <a href="#" id="out">Sign out</a>` : `<a href="/login">Sign in</a>`;
    const o = $("#out"); if (o) o.onclick = async e => { e.preventDefault(); await api("/api/logout", {}); location.reload(); };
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

// ---------- reader ----------
if (page === "reader") {
  document.body.classList.add("reading");
  const book = new URLSearchParams(location.search).get("book");
  const key = "pos:" + book;
  let n = parseInt(store(key) || "0", 10), total = 1;
  const face = new FontFace("RoomSession", `url(/font/s?${Date.now()})`);
  const ready = face.load().then(f => document.fonts.add(f)).catch(() => toast("The reading font didn't load."));
  const paperModes = ["paper", "white", "night"];
  let mode = store("paper") || "paper";
  const setMode = m => { document.body.classList.remove("white", "night"); if (m !== "paper") document.body.classList.add(m); store("paper", m); };
  setMode(mode);
  $("#mode").onclick = () => { mode = paperModes[(paperModes.indexOf(mode) + 1) % 3]; setMode(mode); };

  const lines = gaps => {
    let x = 0; const stops = [];
    gaps.forEach(g => { x += g; stops.push(`transparent ${x - 1}px,#1b2459 ${x - 1}px ${x}px,transparent ${x}px`); });
    $("#lines").style.background = `linear-gradient(90deg,${stops.join(",")}) 0 0/${x}px 100%`;
  };

  async function show(i) {
    await ready;
    const {status, data} = await api(`/api/page?book=${encodeURIComponent(book)}&n=${i}`);
    if (status === 401) {
      $("#text").innerHTML = `<div class="gate card"><h2>The free pages end here.</h2><p>Sign in to keep reading.</p><a class="btn go" href="/login?next=${encodeURIComponent(location.pathname + location.search)}">Sign in</a></div>`;
      return;
    }
    if (status !== 200) { toast(data.message || data.error || "That page didn't open."); return; }
    n = data.n; total = data.total; store(key, n);
    $("#chapter").textContent = "";
    $("#text").innerHTML = data.paras.map(p => {
      const html = p.map(([t, em]) => em ? `<em>${esc(t)}</em>` : esc(t)).join("");
      return `<p${p.length === 1 && p[0][0] === "· · ·" ? ' class="break"' : ""}>${html}</p>`;
    }).join("");
    $("#where").textContent = `Page ${n + 1} of ${total}`;
    $("#mark").textContent = `Reader mark ${data.code}`;
    lines(data.lines);
    window.scrollTo(0, 0);
  }
  $("#prev").onclick = () => n > 0 && show(n - 1);
  $("#next").onclick = () => n < total - 1 && show(n + 1);
  addEventListener("keydown", e => { if (e.key === "ArrowRight") $("#next").click(); if (e.key === "ArrowLeft") $("#prev").click(); });
  addEventListener("contextmenu", e => e.preventDefault());
  addEventListener("dragstart", e => e.preventDefault());
  show(n);
}

// ---------- desk ----------
if (page === "desk") {
  const pattern = gaps => { let x = 0; return `<svg class="pat" viewBox="0 0 ${gaps.reduce((a, b) => a + b, 0)} 22" preserveAspectRatio="none">${gaps.map(g => { x += g; return `<rect x="${x - 2}" width="2" height="22" fill="#1b2459"/>`; }).join("")}</svg>`; };
  async function load() {
    const {status, data} = await api("/api/desk/readers");
    if (status === 401) { $("#in").hidden = false; $("#work").hidden = true; return; }
    $("#in").hidden = true; $("#work").hidden = false;
    $("#readers").innerHTML = data.length ? data.map(r => `<tr><td><b>${esc(r.name)}</b><br>${esc(r.email)}</td><td>${esc(String(r.code).padStart(4, "0"))}<br>${pattern(r.pattern)}</td>
      <td>${esc(r.status)}<br>${esc(r.devices)} of 3 devices</td>
      <td><div class="row"><button class="btn" data-id="${esc(r.id)}" data-s="${r.status === "active" ? "paused" : "active"}">${r.status === "active" ? "Pause" : "Reopen"}</button>
      <button class="btn" data-id="${esc(r.id)}" data-s="${esc(r.status)}" data-clear="1">Clear devices</button></div></td></tr>`).join("") : `<tr><td colspan="4">No readers yet. Add one below.</td></tr>`;
    document.querySelectorAll("#readers button").forEach(b => b.onclick = async () => { await api("/api/desk/status", {id: b.dataset.id, status: b.dataset.s, clear_devices: !!b.dataset.clear}); load(); });
    const lg = await api("/api/desk/log");
    $("#log").innerHTML = lg.data.slice(0, 25).map(l => `<tr><td>${esc(l.t)}</td><td>${esc(l.event)}</td><td>${esc(l.reader || "")}</td><td>${esc(l.page ?? "")}</td></tr>`).join("");
  }
  $("#inf").onsubmit = async e => { e.preventDefault(); const r = await api("/api/desk/login", {password: $("#dpw").value}); if (r.status === 200) load(); else $("#derr").textContent = r.data.error; };
  $("#add").onsubmit = async e => { e.preventDefault(); const r = await api("/api/desk/add", {name: $("#an").value, email: $("#ae").value, password: $("#ap").value}); $("#amsg").textContent = r.data.message; if (r.status === 200) { e.target.reset(); load(); } };
  $("#tr").onsubmit = async e => {
    e.preventDefault(); const r = await api("/api/desk/trace", {text: $("#tt").value});
    $("#tmsg").textContent = r.data.message || "";
    $("#tres").innerHTML = (r.data.matches || []).map(m => `<tr><td>${esc(m.name)}</td><td>${esc(m.code)}</td><td>${esc(m.agree)} of ${esc(m.of)} marks</td></tr>`).join("");
  };
  load();
}
}
