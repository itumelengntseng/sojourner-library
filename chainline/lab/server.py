"""Step 2: open the room on your own device. Free, private, no accounts anywhere.

    python lab/server.py setup                 set your desk password
    python lab/server.py add "Name" email pw   add a test reader
    python lab/server.py run                   open the room at http://127.0.0.1:8737
    python lab/server.py run --lan             also reachable from your phone on the same Wi-Fi

Only Python's own library plus 'cryptography' is used here.
"""
import argparse
import csv
import datetime
import io
import getpass
import hashlib
import hmac
import json
import os
import random
import re
import secrets
import shutil
import sys
import threading
import time
import unicodedata
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "lab"))
DATA = ROOT / "data"
STATIC = ROOT / "lab" / "static"

try:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
except ImportError:
    sys.exit("Missing the 'cryptography' library. Run the install line in README.md first.")

import marks
from prepare import FONT_POOL, derive, permutation

PORT = 8737
SESSION_HOURS = 2
MAX_DEVICES = 3
PACE_BURST = 6          # pages a reader can turn quickly
PACE_SECONDS = 8        # then one page every 8 seconds
HOURLY_LIMIT = 150      # more pages than this in an hour pauses the account
PUBLIC_CODE = 0         # mark used for the free first pages
QUOTE_MAX = 280         # characters in a quote card
FINDS_AN_HOUR = 40      # "Find in this book" searches per reader per hour
FIND_SHOWN = 50         # pages listed for one search
FIND_MARKS_AN_HOUR = 80  # CL68: pages a reader may ask to have found words marked on, an hour
FIND_MARKS_AFTER = 600   # CL68: ...and only within 10 minutes of one of their searches
DESK_FIND_SHOWN = 200   # CL64: lines the desk lists for one search across the books
DESK_FIND_SENTENCE = 280  # CL64: characters of a sentence shown around the words
QUOTES_A_MONTH = 10     # quote cards per reader per calendar month
QUOTES_LISTED = 20      # CL90: the newest quote cards listed in Your room
BOOKMARKS_PER_BOOK = 20
BOOKMARK_NOTE_MAX = 80  # CL35: a reader's own note on a bookmark, plain text
RESET_DAYS = 3          # a password-reset link works once, for this many days
INVITE_DAYS = 7         # an invite link works once, for this many days
NOTICE_MAX = 280        # characters in the author's note on the shelf
ASK_NOTE_MAX = 200      # characters in a reader's note asking for a book
ASKS_OPEN_MAX = 10      # requests a reader can have waiting at once
ASK_BORROW_DAYS = 30    # "Borrow 30 days" from a request at the desk
READ_WPM = 230          # words a minute for "about N min" (the Library's default pace)
LOG_CSV_MAX_DAYS = 365  # the desk's activity download covers a year at most
REMOVE_EVERY_DAYS = 7  # a reader may free one device slot a week (the desk can always clear them)
UI_FONTS = {f"archivo-latin{x}-{w}-normal.woff2" for x in ("", "-ext") for w in (400, 600, 800)}

LOCK = threading.Lock()
READ_PAPERS, READ_SIZES, READ_SPACINGS = ("paper", "day", "night"), (16, 19, 21, 23, 26), ("close", "standard", "open")  # CL102
READ_WIDTHS = ("narrow", "standard", "wide")  # CL104
BEHIND_PROXY = False    # run --proxy: an HTTPS proxy (e.g. Caddy) on this machine forwards to the room


# ---------- storage ----------------------------------------------------------

def load(name, default):
    p = DATA / name
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default


def save(name, obj):
    p = DATA / name
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, indent=1), encoding="utf-8")
    tmp.replace(p)


def hash_pw(pw, salt=None):
    salt = salt or os.urandom(16)
    h = hashlib.scrypt(pw.encode(), salt=salt, n=2 ** 14, r=8, p=1)
    return salt.hex() + ":" + h.hex()


def check_pw(pw, stored):
    salt, h = stored.split(":")
    return hmac.compare_digest(hash_pw(pw, bytes.fromhex(salt)).split(":")[1], h)


def log(event, **kw):
    line = json.dumps({"t": time.strftime("%Y-%m-%d %H:%M:%S"), "event": event, **kw})
    with open(DATA / "room.log", "a", encoding="utf-8") as f:
        f.write(line + "\n")


def my_settings(rid):
    """CL102/CL103: (the reading settings the room keeps for a reader or None, whether they reset them since).
    A reset leaves only a marker {"reset": true}, so the reader's other devices drop their own settings too."""
    got = load("settings.json", {}).get(rid) or {}
    kept = {k: v for k, v in got.items() if k != "reset"}
    return (kept or None), bool(got.get("reset")) and not kept


def bookmark_note(text):
    """CL35: a reader's note on a bookmark: plain text, one line, at most BOOKMARK_NOTE_MAX characters."""
    if not isinstance(text, str):
        return None
    t = " ".join("".join(ch if ch.isprintable() else " " for ch in text).split())
    return t if len(t) <= BOOKMARK_NOTE_MAX else None


def notes_of(rid, slug):
    return load("bookmark_notes.json", {}).get(rid, {}).get(slug, {})


class Room:
    def __init__(self):
        self.master = (DATA / "keys" / "master.key").read_bytes()
        self.mark_key = derive(self.master, "marks")
        self.sign_key = derive(self.master, "sessions")
        self.shelf = load("shelf.json", [])
        self.metas = {b["slug"]: b for b in self.shelf}
        # each book carries the twin pairs its own voice uses (worked out by prepare.py)
        self.swaps = {b["slug"]: marks.Swaps(b.get("swaps", [])) for b in self.shelf}
        self.perms = [permutation(self.master, k) for k in range(FONT_POOL)]
        # each book's glossary (written by the author): marked words a reader can tap
        self.gloss = {b["slug"]: gloss_finder(b.get("glossary", {})) for b in self.shelf}
        self.sessions = {}   # sid -> {reader, font, exp, device}
        self.buckets = {}    # reader or ip -> [tokens, last time]
        self.hourly = {}     # reader -> list of times
        self.finds = {}      # reader -> list of search times (CL62)
        self.find_marks = {} # reader -> list of times a found page was marked (CL68)
        self.keys = {}       # book -> page key, derived once
        self.words = {}      # page id -> (words, canon words), kept in memory for tracing

    # pages -------------------------------------------------------------
    def page(self, slug, n):
        key = self.keys.get(slug)
        if key is None:
            key = self.keys[slug] = derive(self.master, f"book:{slug}")
        blob = (DATA / "books" / slug / f"{n:04d}.bin").read_bytes()
        plain = AESGCM(key).decrypt(blob[:12], blob[12:], f"{slug}:{n}".encode())
        return json.loads(plain)

    def scramble(self, paras, font):
        if font is None:  # accessible mode: real text
            return paras
        perm = self.perms[font]
        return [[["".join(perm.get(c, c) for c in run[0]), *run[1:]] for run in p] for p in paras]

    def scramble_text(self, text, font):
        if font is None:
            return text
        perm = self.perms[font]
        return "".join(perm.get(c, c) for c in text)

    # pace --------------------------------------------------------------
    def pace_ok(self, who):
        now = time.time()
        tokens, last = self.buckets.get(who, [PACE_BURST, now])
        tokens = min(PACE_BURST, tokens + (now - last) / PACE_SECONDS)
        if tokens < 1:
            self.buckets[who] = [tokens, now]
            return False
        self.buckets[who] = [tokens - 1, now]
        return True

    def pace_wait(self, who):
        """Whole seconds until this reader (or visitor) may turn the next page."""
        tokens, _ = self.buckets.get(who, [PACE_BURST, time.time()])
        return max(1, int(-(-(1 - tokens) * PACE_SECONDS // 1)))

    def too_fast_this_hour(self, rid):
        now = time.time()
        times = [t for t in self.hourly.get(rid, []) if now - t < 3600] + [now]
        self.hourly[rid] = times
        return len(times) > HOURLY_LIMIT

    # sessions ----------------------------------------------------------
    def sign(self, sid):
        return sid + "." + hmac.new(self.sign_key, sid.encode(), hashlib.sha256).hexdigest()[:32]

    def unsign(self, token):
        if not token or "." not in token:
            return None
        sid, sig = token.rsplit(".", 1)
        good = hmac.new(self.sign_key, sid.encode(), hashlib.sha256).hexdigest()[:32]
        return sid if hmac.compare_digest(sig, good) else None


ROOM = None


def readers():
    return load("readers.json", {})


def handle(device):
    """A short public name for a device id, so the id itself never leaves the device."""
    return hashlib.sha256(("device|" + device).encode()).hexdigest()[:10]


def device_label(ua):
    ua = ua or ""
    kind = ("iPad" if "iPad" in ua else "iPhone" if "iPhone" in ua else "Android phone" if "Android" in ua and "Mobile" in ua
            else "Android tablet" if "Android" in ua else "Mac" if "Macintosh" in ua else "Windows PC" if "Windows" in ua
            else "Linux PC" if "Linux" in ua else "Device")
    app = ("Edge" if "Edg/" in ua else "Firefox" if "Firefox/" in ua else "Chrome" if "Chrome/" in ua
           else "Safari" if "Safari/" in ua else "")
    return f"{kind} · {app}" if app else kind


def progress_of(rid):
    """This reader's place in each book: {slug: {page, furthest, at}}."""
    return load("progress.json", {}).get(rid, {})


def same_origin(origin, host):
    """A POST from the room's own pages. Browsers send Origin on every POST from a page;
    a request with none (curl, the tests) is let through, as cookies are SameSite=Strict.
    The host must match exactly: "evil-example.com" is not "example.com"."""
    if origin is None:
        return True
    u = urlparse(origin.strip())
    return u.scheme in ("http", "https") and bool(u.netloc) and u.netloc.lower() == host.strip().lower()


def chapter_index(slug, n):
    """The 0-based place of page n's chapter in the book."""
    raw = chapter_pages(slug)
    return sorted(set(raw)).index(raw[n])


def save_place(rid, slug, n):
    count = len(ROOM.metas[slug]["chapters"])
    at_ch = chapter_index(slug, n)
    with LOCK:
        allp = load("progress.json", {})
        mine = allp.setdefault(rid, {})
        old = mine.get(slug, {})
        # "known": how many chapters the book had when the reader last read into its newest part.
        # It moves on once they open a page in a chapter they hadn't had before.
        known = old.get("known", count) if old else count
        if at_ch >= known:
            known = count
        now = int(time.time())
        mine[slug] = {"page": n, "furthest": max(n, old.get("furthest", 0)), "at": now, "known": min(known, count)}
        # "finished": the day the reader first reached the book's last page; kept from then on
        finished = old.get("finished") or (now if n == ROOM.metas[slug]["pages"] - 1 else None)
        if finished:
            mine[slug]["finished"] = finished
        save("progress.json", allp)


def finished_at(rid, places):
    """When this reader first reached the last page of each book they have finished: {slug: time}.
    Places saved before the room kept the day are dated from the first last-page visit in room.log."""
    out, missing = {}, {}
    for slug, p in places.items():
        if slug not in ROOM.metas:
            continue
        last = ROOM.metas[slug]["pages"] - 1
        if p.get("finished"):
            out[slug] = p["finished"]
        elif p.get("furthest", p.get("page", 0)) >= last:
            missing[slug] = last
    if missing:
        log_p = DATA / "room.log"
        lines = log_p.read_text(encoding="utf-8").splitlines() if log_p.exists() else []
        for line in lines:
            if rid not in line or '"page"' not in line:
                continue
            try:
                e = json.loads(line)
            except ValueError:
                continue
            slug = e.get("book")
            if e.get("event") == "page" and e.get("reader") == rid and slug in missing and slug not in out \
                    and e.get("page", -1) >= missing[slug]:
                try:
                    out[slug] = int(time.mktime(time.strptime(e["t"], "%Y-%m-%d %H:%M:%S")))
                except (KeyError, ValueError):
                    pass
        for slug in missing:  # finished, but before the log began: the day isn't known
            out.setdefault(slug, places[slug].get("at") or 0)
    return out


def note_read(rid):
    """CL39: a note to one reader goes once they have seen it in Your room and then open a page."""
    with LOCK:
        notes = load("reader_notes.json", {})
        n = notes.get(rid)
        if not n or not n.get("seen"):
            return
        notes.pop(rid)
        save("reader_notes.json", notes)
    log("reader_note_read", reader=rid)


def new_chapters(place, slug):
    """Chapters added (by a re-imported edition) since this reader last read the book."""
    if not place or "known" not in place or slug not in ROOM.metas:
        return 0
    return max(0, len(ROOM.metas[slug]["chapters"]) - place["known"])


# ---------- web --------------------------------------------------------------

class Handler(BaseHTTPRequestHandler):
    server_version = "Room"

    def log_message(self, *a):
        pass

    # helpers
    def cookie(self, name):
        c = cookies.SimpleCookie(self.headers.get("Cookie", ""))
        return c[name].value if name in c else None

    def send(self, code, body, ctype="application/json", extra=None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body)
        if isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "font-src 'self'; img-src 'self' data:; frame-ancestors 'none'")
        if BEHIND_PROXY:
            self.send_header("Strict-Transport-Security", "max-age=31536000")
        for k, v in (extra or {}).items():
            if k == "Set-Cookie" and BEHIND_PROXY:
                v += "; Secure"  # over HTTPS, cookies never travel in the clear
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def body(self):
        n = int(self.headers.get("Content-Length", 0) or 0)
        if n > 200_000:
            return {}
        try:
            return json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            return {}

    def session(self):
        sid = ROOM.unsign(self.cookie("room"))
        s = ROOM.sessions.get(sid) if sid else None
        if not s or s["exp"] < time.time():
            return None, None
        r = readers().get(s["reader"])
        if not r or r.get("status") != "active" or r.get("session") != sid:
            return None, None
        return sid, s

    def is_desk(self):
        sid = ROOM.unsign(self.cookie("desk"))
        return bool(sid and ROOM.sessions.get(sid, {}).get("desk"))

    def ip(self):
        """The visitor's address. Behind the local HTTPS proxy, it's the one the proxy saw."""
        if BEHIND_PROXY and self.client_address[0] in ("127.0.0.1", "::1"):
            fwd = (self.headers.get("X-Forwarded-For") or "").split(",")[-1].strip()
            if fwd:
                return fwd[:64]
        return self.client_address[0]

    def static(self, name, ctype):
        p = STATIC / name
        self.send(200, p.read_bytes(), ctype)

    # routes
    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        path = u.path
        pages = {"/": "index.html", "/book": "book.html", "/room": "room.html", "/saga": "saga.html", "/welcome": "welcome.html", "/privacy": "privacy.html", "/read": "reader.html", "/login": "login.html", "/desk": "desk.html"}
        if path in pages:
            return self.static(pages[path], "text/html; charset=utf-8")
        if path in ("/room.css", "/room.js"):
            return self.static(path[1:], "text/css" if path.endswith("css") else "text/javascript")
        if path == "/api/shelf":
            return self.send(200, [{k: b[k] for k in ("slug", "title", "subtitle", "author", "colour", "blurb",
                                                       "pages", "chapters", "free_pages", "kind")}
                                   | {"free_chapters": b.get("free_chapters", 1)} for b in ROOM.shelf])
        if path == "/api/progress":
            sid, s = self.session()
            if not s:
                return self.send(200, {})
            last = {k: ROOM.metas[k]["pages"] - 1 for k in ROOM.metas}  # a re-import may shorten a book
            return self.send(200, {k: {"page": min(v["page"], last[k]), "furthest": min(v.get("furthest", v["page"]), last[k]),
                                       "new_chapters": new_chapters(v, k)}
                                   for k, v in progress_of(s["reader"]).items() if k in ROOM.metas})
        if path == "/api/room":
            return self.your_room()
        if path == "/api/room/export":
            return self.export_mine()
        if path == "/api/bookmarks":
            sid, s = self.session()
            if not s:
                return self.send(200, {"signed_in": False, "pages": []})
            slug = q.get("book", "")
            return self.send(200, {"signed_in": True, "pages": load("bookmarks.json", {}).get(s["reader"], {}).get(slug, []),
                                   "notes": notes_of(s["reader"], slug)})
        if path == "/api/contents":
            return self.contents(q.get("book", ""))
        if path == "/api/saga":
            sid, s = self.session()
            chosen = readers()[s["reader"]].get("order") if s else None
            return self.send(200, {**saga(), "chosen": chosen})
        if path == "/api/settings":  # CL102: a signed-in reader's reading settings, the same on every device
            sid, s = self.session()
            if not s:
                return self.send(200, {"signed_in": False, "settings": None})
            kept, was_reset = my_settings(s["reader"])
            return self.send(200, {"signed_in": True, "settings": kept, "reset": was_reset})
        if path == "/api/me":
            sid, s = self.session()
            if not s:
                return self.send(200, {"reader": None})
            r = readers()[s["reader"]]
            return self.send(200, {"reader": r["name"], "code": r["code"], "devices": len(r["devices"]),
                                   "accessible": bool(r.get("accessible"))})
        if path.startswith("/fonts/"):
            # the room's own label type (Archivo, OFL), so pages need no internet
            name = path[len("/fonts/"):]
            if name in UI_FONTS:
                return self.send(200, (ROOT / "fonts" / name).read_bytes(), "font/woff2")
            return self.send(404, {"error": "not found"})
        if path == "/font/literata":
            # plain Literata for headings and the reading page's furniture (never the book text)
            return self.send(200, (DATA / "fonts" / "base.ttf").read_bytes(), "font/ttf")
        if path.startswith("/font/"):
            return self.font()
        if path == "/api/page":
            return self.serve_page(q)
        if path == "/api/desk/readers":
            if not self.is_desk():
                return self.send(401, {"error": "desk"})
            rs = readers()
            return self.send(200, [{"id": k, "name": v["name"], "email": v["email"], "code": v["code"],
                                    "accessible": bool(v.get("accessible")),
                                    "holdings": {b["slug"]: holding(v, b["slug"]) for b in ROOM.shelf},
                                    "status": v["status"], "devices": len(v["devices"]), "pattern": marks.chain_gaps(v["code"])}
                                   for k, v in rs.items()])
        if path == "/api/desk/backup":
            if not self.is_desk():
                return self.send(401, {"error": "desk"})
            return self.send(200, backup_status())
        if path == "/api/desk/pulse":
            if not self.is_desk():
                return self.send(401, {"error": "desk"})
            return self.send(200, pulse())
        if path == "/api/desk/reader":
            if not self.is_desk():
                return self.send(401, {"error": "desk"})
            return self.reader_detail(q.get("id", ""))
        if path == "/api/notice":
            n = load("notice.json", {})
            return self.send(200, {"text": n.get("text", ""), "at": n.get("at")})
        if path == "/api/desk/requests":
            if not self.is_desk():
                return self.send(401, {"error": "desk"})
            rs, titles = readers(), {b["slug"]: b["title"] for b in ROOM.shelf}
            return self.send(200, [{"id": k, "reader": v["reader"], "name": rs.get(v["reader"], {}).get("name", "A reader"),
                                    "email": rs.get(v["reader"], {}).get("email", ""), "book": v["book"],
                                    "title": titles.get(v["book"], v["book"]), "note": v.get("note", ""), "at": v["at"],
                                    "holding": holding(rs[v["reader"]], v["book"])["label"] if v["reader"] in rs else ""}
                                   for k, v in sorted(load("requests.json", {}).items(), key=lambda kv: kv[1]["at"])
                                   if v["status"] == "open"])
        if path == "/api/desk/answers":  # CL41: readers' answers to the author's notes, newest first, last 30 days
            if not self.is_desk():
                return self.send(401, {"error": "desk"})
            rs, since = readers(), time.time() - 30 * 86400
            out = [{"reader": k, "name": rs[k]["name"], **a} for k, v in load("note_answers.json", {}).items() if k in rs for a in v if a["at"] >= since]
            return self.send(200, sorted(out, key=lambda a: -a["at"]))
        if path == "/api/desk/invites":
            if not self.is_desk():
                return self.send(401, {"error": "desk"})
            now = time.time()
            return self.send(200, [{"id": k[:12], "name": v["name"], "email": v["email"], "exp": v["exp"], "kind": v.get("kind", "invite")}
                                   for k, v in load("invites.json", {}).items() if not v.get("used") and v["exp"] > now])
        if path == "/api/invite":
            inv = find_invite(q.get("t", ""))
            if not inv:
                return self.send(404, {"error": "This invitation has been used, has run out, or isn't right. Ask the author for a new one."})
            return self.send(200, {"name": inv[1]["name"], "kind": inv[1].get("kind", "invite")})
        if path == "/api/desk/log.csv":
            if not self.is_desk():
                return self.send(401, {"error": "desk"})
            return self.log_csv(q)
        if path == "/api/desk/log":
            if not self.is_desk():
                return self.send(401, {"error": "desk"})
            # the newest 60 events (of one kind, if asked), named as in the download
            rows = log_rows(q.get("event", "").strip(), reader=q.get("reader", "").strip())
            return self.send(200, [dict(zip(LOG_COLUMNS, r)) for r in reversed(rows[-60:])])
        return self.send(404, {"error": "not found"})

    def do_POST(self):
        path = urlparse(self.path).path
        b = self.body()
        if not same_origin(self.headers.get("Origin"), self.headers.get("Host", "")):
            return self.send(403, {"error": "origin"})
        if path == "/api/login":
            return self.login(b)
        if path == "/api/find":
            return self.find(b)
        if path == "/api/find/marks":
            return self.find_marks(b)
        if path == "/api/logout":
            sid, s = self.session()
            if s:
                ROOM.sessions.pop(sid, None)
            return self.send(200, {"ok": True}, extra={"Set-Cookie": "room=; Max-Age=0; Path=/"})
        if path == "/api/saga/choose":
            sid, s = self.session()
            if b.get("order") not in ("lived", "written"):
                return self.send(400, {"error": "Choose lived or written."})
            if not s:
                return self.send(200, {"ok": True, "kept": "browser"})
            with LOCK:
                rs = readers()
                rs[s["reader"]]["order"] = b["order"]
                save("readers.json", rs)
            return self.send(200, {"ok": True, "kept": "room"})
        if path == "/api/bookmarks":
            sid, s = self.session()
            if not s:
                return self.send(401, {"error": "signin", "message": "Sign in to keep bookmarks."})
            slug = b.get("book")
            meta = ROOM.metas.get(slug)
            try:
                n = int(b.get("n", -1))
            except (TypeError, ValueError):
                n = -1
            if not meta or not 0 <= n < meta["pages"]:
                return self.send(404, {"error": "No such page."})
            if "note" in b and "on" not in b:  # CL35: write or clear the note on a bookmark the reader keeps
                note = bookmark_note(b.get("note"))
                if note is None:
                    return self.send(400, {"error": f"A note is plain text, up to {BOOKMARK_NOTE_MAX} characters."})
                with LOCK:
                    if n not in load("bookmarks.json", {}).get(s["reader"], {}).get(slug, []):
                        return self.send(404, {"error": "Bookmark this page first."})
                    alln = load("bookmark_notes.json", {})
                    mine_n = alln.setdefault(s["reader"], {}).setdefault(slug, {})
                    if note:
                        mine_n[str(n)] = note
                    else:
                        mine_n.pop(str(n), None)
                    save("bookmark_notes.json", alln)
                return self.send(200, {"note": note, "notes": mine_n})
            with LOCK:
                allb = load("bookmarks.json", {})
                mine = allb.setdefault(s["reader"], {}).setdefault(slug, [])
                if b.get("on"):
                    if n not in mine:
                        if len(mine) >= BOOKMARKS_PER_BOOK:
                            return self.send(429, {"error": f"Up to {BOOKMARKS_PER_BOOK} bookmarks a book. Remove one first."})
                        mine.append(n)
                        mine.sort()
                elif n in mine:
                    mine.remove(n)
                    alln = load("bookmark_notes.json", {})  # a removed bookmark takes its note with it
                    if alln.get(s["reader"], {}).get(slug, {}).pop(str(n), None) is not None:
                        save("bookmark_notes.json", alln)
                save("bookmarks.json", allb)
            return self.send(200, {"pages": mine, "notes": notes_of(s["reader"], slug)})
        if path == "/api/ask":
            return self.ask(b)
        if path == "/api/room/answer":
            return self.answer_note(b)
        if path == "/api/settings":
            return self.set_settings(b)
        if path == "/api/settings/reset":  # CL103: the reader clears the reading settings the room keeps
            return self.reset_settings()
        if path == "/api/room/goal":  # CL45: "Finish by <date>" on a book
            return self.set_goal(b)
        if path == "/api/welcome":
            return self.welcome(b)
        if path == "/api/quote":
            return self.quote(b)
        if path == "/api/room/password":
            return self.change_password(b)
        if path == "/api/room/remove-device":
            return self.remove_device(b)
        if path == "/api/desk/login":
            desk = load("desk.json", None)
            if desk and check_pw(b.get("password", ""), desk["pw"]):
                sid = secrets.token_urlsafe(18)
                ROOM.sessions[sid] = {"desk": True, "exp": time.time() + 3600 * SESSION_HOURS}
                return self.send(200, {"ok": True}, extra={
                    "Set-Cookie": f"desk={ROOM.sign(sid)}; HttpOnly; SameSite=Strict; Path=/"})
            time.sleep(1)
            return self.send(401, {"error": "Wrong desk password."})
        if not self.is_desk():
            return self.send(401, {"error": "desk"})
        if path == "/api/desk/add":
            msg = add_reader(b.get("name", ""), b.get("email", ""), b.get("password", ""))
            return self.send(200 if msg.startswith("Added") else 400, {"message": msg})
        if path == "/api/desk/status":
            status = b.get("status", "active")
            if status not in ("active", "paused"):
                return self.send(400, {"error": "A reader is active or paused."})
            with LOCK:
                rs = readers()
                if b.get("id") not in rs:
                    return self.send(404, {"error": "No such reader."})
                r = rs[b["id"]]
                was = r["status"]
                r["status"] = status
                if b.get("clear_devices"):
                    r["devices"] = []
                    r["device_info"] = {}
                r["session"] = None
                save("readers.json", rs)
            # logged, so the desk's activity download shows who paused or reopened a reader, and when
            if was != status:
                log("reader_paused" if status == "paused" else "reader_reopened", reader=b["id"])
            if b.get("clear_devices"):
                log("devices_cleared", reader=b["id"])
            return self.send(200, {"ok": True})
        if path == "/api/desk/invite":
            name, email = str(b.get("name", "")).strip()[:80], str(b.get("email", "")).strip().lower()[:200]
            if not name or "@" not in email:
                return self.send(400, {"error": "Give a name and an email."})
            if any(r["email"] == email for r in readers().values()):
                return self.send(400, {"error": "That email already has an account."})
            token = secrets.token_urlsafe(24)
            with LOCK:
                inv = load("invites.json", {})
                inv[invite_key(token)] = {"name": name, "email": email, "exp": int(time.time() + INVITE_DAYS * 86400)}
                save("invites.json", inv)
            log("invited", email=email)
            return self.send(200, {"link": f"/welcome?t={token}", "days": INVITE_DAYS,
                                   "message": f"Send {name} this link. It works once, for {INVITE_DAYS} days."})
        if path == "/api/desk/reset":
            rs = readers()
            r = rs.get(b.get("id"))
            if not r:
                return self.send(404, {"error": "No such reader."})
            token = secrets.token_urlsafe(24)
            with LOCK:
                inv = load("invites.json", {})
                for v in inv.values():  # an older reset link for this reader stops working
                    if v.get("kind") == "reset" and v.get("reader") == b["id"] and not v.get("used"):
                        v["used"] = "replaced"
                inv[invite_key(token)] = {"kind": "reset", "reader": b["id"], "name": r["name"], "email": r["email"],
                                          "exp": int(time.time() + RESET_DAYS * 86400)}
                save("invites.json", inv)
            log("reset_link", reader=b["id"])
            return self.send(200, {"link": f"/welcome?t={token}",
                                   "message": f"Send {r['name']} this link to choose a new password. It works once, for {RESET_DAYS} days."})
        if path == "/api/desk/invite/cancel":
            with LOCK:
                inv = load("invites.json", {})
                for k in [k for k in inv if k[:12] == str(b.get("id", ""))]:
                    inv[k]["used"] = "cancelled"
                save("invites.json", inv)
            return self.send(200, {"ok": True})
        if path == "/api/desk/card":
            return self.edit_card(b)
        if path == "/api/desk/request":
            return self.answer_request(b)
        if path == "/api/desk/reader-note":  # CL39: a short note to one reader, at the top of their room
            rid = str(b.get("id") or "")
            if rid not in readers():
                return self.send(404, {"error": "No such reader."})
            text = re.sub(r"\s+", " ", str(b.get("text") or "")).strip()
            if len(text) > NOTICE_MAX:
                return self.send(400, {"error": f"Keep the note to {NOTICE_MAX} characters."})
            with LOCK:
                notes = load("reader_notes.json", {})
                if text:
                    notes[rid] = {"text": text, "at": int(time.time())}
                else:
                    notes.pop(rid, None)
                save("reader_notes.json", notes)
            log("reader_note_set" if text else "reader_note_cleared", reader=rid, length=len(text))
            name = readers()[rid]["name"]
            return self.send(200, {"ok": True, "message": f"Your note waits at the top of {name}'s room until they next open a page after seeing it." if text else f"The note to {name} is cleared."})
        if path == "/api/desk/quiet-note":  # CL42: one note for every reader gone quiet on a book
            return self.quiet_note(b)
        if path == "/api/desk/notice":
            text = re.sub(r"\s+", " ", str(b.get("text") or "")).strip()
            if len(text) > NOTICE_MAX:
                return self.send(400, {"error": f"Keep the note to {NOTICE_MAX} characters."})
            with LOCK:
                save("notice.json", {"text": text, "at": int(time.time())} if text else {})
            log("notice_set" if text else "notice_cleared", length=len(text))
            return self.send(200, {"ok": True, "message": "Your note is on the shelf and in every reader's room." if text else "The note is cleared."})
        if path == "/api/desk/holding":
            kind, slug = b.get("kind"), b.get("book")
            until = str(b.get("until") or "")
            if kind not in ("own", "borrow", "none", "open-all") or (kind != "open-all" and slug not in ROOM.metas):
                return self.send(400, {"error": "Choose a book and own, borrow or none."})
            if kind == "borrow" and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", until):
                return self.send(400, {"error": "A borrow needs an end date."})
            with LOCK:
                rs = readers()
                if b.get("id") not in rs:
                    return self.send(404, {"error": "No such reader."})
                r = rs[b["id"]]
                if kind == "open-all":
                    r.pop("holdings", None)
                else:
                    hs = r.setdefault("holdings", {})
                    if kind == "none":
                        hs.pop(slug, None)
                    else:
                        hs[slug] = {"kind": kind, **({"until": until} if kind == "borrow" else {})}
                save("readers.json", rs)
            log("holding", reader=b["id"], book=slug or "", kind=kind, until=until if kind == "borrow" else "")
            return self.send(200, {"ok": True})
        if path == "/api/desk/holding-all":
            return self.holding_all(b)
        if path == "/api/desk/accessible":
            with LOCK:
                rs = readers()
                if b.get("id") not in rs:
                    return self.send(404, {"error": "No such reader."})
                rs[b["id"]]["accessible"] = bool(b.get("on"))
                save("readers.json", rs)
            log("accessible_on" if b.get("on") else "accessible_off", reader=b["id"])
            return self.send(200, {"ok": True})
        if path == "/api/desk/find":  # CL64
            one = b.get("book") or None
            if one is not None and (not isinstance(one, str) or one not in ROOM.metas):
                return self.send(404, {"error": "No such book."})
            ch = desk_find_chapter(one, b.get("chapter"))
            if ch is False:
                return self.send(404, {"error": "No such chapter."})
            got = desk_find(b.get("text"), one, ch, b.get("paid") is True)
            if got is None:
                return self.send(400, {"error": "Write a word or a short phrase, 2 to 60 characters."})
            return self.send(200, got)
        if path == "/api/desk/find.csv":  # CL65: the same lines as a spreadsheet file
            one = b.get("book") or None
            if one is not None and (not isinstance(one, str) or one not in ROOM.metas):
                return self.send(404, {"error": "No such book."})
            ch = desk_find_chapter(one, b.get("chapter"))
            if ch is False:
                return self.send(404, {"error": "No such chapter."})
            got = desk_find(b.get("text"), one, ch, b.get("paid") is True)
            if got is None:
                return self.send(400, {"error": "Write a word or a short phrase, 2 to 60 characters."})
            body, name = desk_find_csv(b["text"], got)
            return self.send(200, body, "text/csv; charset=utf-8",
                             extra={"Content-Disposition": f'attachment; filename="{name}"', "X-Rows": str(len(got["lines"]))})
        if path == "/api/desk/trace":
            return self.send(200, trace(b.get("text", "")))
        return self.send(404, {"error": "not found"})

    # actions
    def login(self, b):
        email = (b.get("email") or "").strip().lower()
        device = (b.get("device") or "")[:64]
        with LOCK:
            rs = readers()
            rid, r = next(((k, v) for k, v in rs.items() if v["email"] == email), (None, None))
            if not r or not check_pw(b.get("password", ""), r["pw"]):
                time.sleep(1)
                return self.send(401, {"error": "That email and password don't match a reader."})
            if r["status"] != "active":
                return self.send(403, {"error": "This account is paused. The author can reopen it."})
            if device not in r["devices"]:
                if len(r["devices"]) >= MAX_DEVICES:
                    log("device_refused", reader=rid)
                    return self.send(403, {"error": f"This account already reads on {MAX_DEVICES} devices. "
                                                     "Ask the author to clear one."})
                r["devices"].append(device)
            info = r.setdefault("device_info", {}).setdefault(device, {"first": int(time.time())})
            info["label"] = device_label(self.headers.get("User-Agent"))
            info["last"] = int(time.time())
            sid = secrets.token_urlsafe(18)
            if r.get("session"):
                ROOM.sessions.pop(r["session"], None)  # one device reads at a time
            r["session"] = sid
            save("readers.json", rs)
        ROOM.sessions[sid] = {"reader": rid, "font": random.randrange(FONT_POOL),
                              "exp": time.time() + 3600 * SESSION_HOURS, "device": device}
        log("login", reader=rid, devices=len(r["devices"]))
        return self.send(200, {"ok": True, "name": r["name"]}, extra={
            "Set-Cookie": f"room={ROOM.sign(sid)}; HttpOnly; SameSite=Strict; Path=/; Max-Age={3600 * SESSION_HOURS}"})

    def quote(self, b):
        """A quote card: the reader's own selection, checked against the page they were
        served, at most QUOTE_MAX characters, QUOTES_A_MONTH a month, logged with their mark."""
        sid, s = self.session()
        if not s:
            return self.send(401, {"error": "signin", "message": "Sign in to make quote cards."})
        slug = b.get("book", "")
        meta = ROOM.metas.get(slug)
        try:
            n = int(b.get("n", -1))
        except (TypeError, ValueError):
            n = -1
        if not meta or not 0 <= n < meta["pages"]:
            return self.send(404, {"error": "No such page."})
        rid = s["reader"]
        me = readers()[rid]
        if n >= meta.get("free_pages", 0) and not holding(me, slug)["open"]:
            return self.send(403, {"error": "closed", "message": holding(me, slug)["message"]})
        font = None if me.get("accessible") else s["font"]
        inv = {} if font is None else {v: k for k, v in ROOM.perms[font].items()}
        squash = lambda t: " ".join(t.replace(marks.NBSP, " ").split())
        real = squash("".join(inv.get(c, c) for c in str(b.get("text", ""))[:4000]))
        if not real:
            return self.send(400, {"error": "Select a few words first."})
        if len(real) > QUOTE_MAX:
            return self.send(400, {"error": f"A quote card holds up to {QUOTE_MAX} characters; this is {len(real)}."})
        page = ROOM.page(slug, n)
        mine = marks.mark_page(page["paras"], ROOM.mark_key, me["code"], f"{slug}:{n}", ROOM.swaps[slug],
                               every=bool(me.get("accessible")))
        text = squash(" ".join("".join(run[0] for run in para) for para in mine))
        if real not in text:
            return self.send(400, {"error": "That selection isn't on this page."})
        month = time.strftime("%Y-%m")
        with LOCK:
            qs = load("quotes.json", {})
            used = [q for q in qs.get(rid, []) if q.get("month") == month]
            if len(used) >= QUOTES_A_MONTH:
                return self.send(429, {"error": f"You've made {QUOTES_A_MONTH} quote cards this month. More next month."})
            qs.setdefault(rid, []).append({"month": month, "book": slug, "page": n, "chars": len(real),
                                           "at": int(time.time())})
            save("quotes.json", qs)
        log("quote", reader=rid, mark=f"{me['code']:04d}", book=slug, page=n, chars=len(real))
        return self.send(200, {"quote": ROOM.scramble_text(real, font), "left": QUOTES_A_MONTH - len(used) - 1,
                               "title": meta["title"], "author": meta["author"], "colour": meta.get("colour", "#121212"),
                               "lines": marks.chain_gaps(me["code"])})

    def contents(self, slug):
        """The book's chapters with the page each starts on, and whether this visitor may open it."""
        meta = ROOM.metas.get(slug)
        if not meta:
            return self.send(404, {"error": "No such book."})
        sid, s = self.session()
        h = holding(readers()[s["reader"]], slug) if s else None
        raw = chapter_pages(slug)
        starts = {}
        for n, c in enumerate(raw):
            starts.setdefault(c, n)
        free = meta.get("free_pages", 0)
        place = progress_of(s["reader"]).get(slug) if s else None
        known = place["known"] if new_chapters(place, slug) else None
        out = []
        words = page_words(slug)
        for i, c in enumerate(sorted(starts)):
            start = starts[c]
            ok = start < free or bool(h and h["open"])
            why = "" if ok else ("sign in" if not s else "needs the book")
            out.append({"title": meta["chapters"][i] if i < len(meta["chapters"]) else f"Chapter {i + 1}",
                        "start": start, "free": start < free, "open": ok, "why": why, "new": known is not None and i >= known,
                        "minutes": minutes(sum(w for w, ch in zip(words, raw) if ch == c))})
        return self.send(200, {"chapters": out, "pages": meta["pages"]})

    def find(self, b):
        """CL62: find words in a book, over the pages this reader may open. Replies with page numbers, chapters and
        how many times, never the book's text. A POST, so the words stay out of any web address or server log; the
        room logs that a search was made, not what for. CL63: with "shelf": true instead of a book, it looks in every
        book on the shelf (one search against the same hourly limit) and answers book by book."""
        sid, s = self.session()
        shelf = b.get("shelf") is True
        if not s:
            return self.send(401, {"error": "signin", "message": f"Sign in to find words in {'your books' if shelf else 'this book'}."})
        slug = b.get("book")
        meta = ROOM.metas.get(slug) if isinstance(slug, str) else None
        if not meta and not shelf:
            return self.send(404, {"error": "No such book."})
        text = " ".join(b["text"].split()) if isinstance(b.get("text"), str) else ""
        want = find_tokens(text)
        if len(text) > 60 or sum(map(len, want)) < 2:
            return self.send(400, {"error": "Write a word or a short phrase, 2 to 60 characters."})
        # CL76: "This chapter only": the chapter of page `near` (the page the reader is on), one book only
        near = b.get("near")
        if near is not None and (shelf or isinstance(near, bool) or not isinstance(near, int) or not 0 <= near < meta["pages"]):
            return self.send(400, {"error": "No such page."})
        rid, now = s["reader"], time.time()
        with LOCK:
            times = [t for t in ROOM.finds.get(rid, []) if now - t < 3600]
            if len(times) >= FINDS_AN_HOUR:
                return self.send(429, {"error": f"That's {FINDS_AN_HOUR} searches this hour. Try again in {max(1, int((3600 - now + times[0]) // 60))} min."})
            ROOM.finds[rid] = times + [now]
        r = readers()[rid]
        if not shelf:
            hits, whole = find_for(r, slug, want)
            here = None
            if near is not None:
                raw = chapter_pages(slug)
                hits = [h for h in hits if raw[h["page"]] == raw[near]]
                at = sorted(set(raw)).index(raw[near])
                here = meta["chapters"][at] if at < len(meta["chapters"]) else f"Chapter {at + 1}"
            log("find", reader=rid, book=slug, pages=len(hits))
            got = {"pages": hits[:FIND_SHOWN], "found": len(hits), "free_only": not whole, "by_chapter": find_by_chapter(hits)}
            return self.send(200, got | ({"chapter": here} if here else {}))
        books = []
        for bk in ROOM.shelf:
            hits, whole = find_for(r, bk["slug"], want)
            if hits:
                chs = list(dict.fromkeys(h["chapter"] for h in hits))  # CL73: where the words stand, in reading order
                books.append({"book": bk["slug"], "title": bk["title"], "author": bk["author"],
                              "pages": hits[:FIND_SHOWN], "found": len(hits), "free_only": not whole,
                              "chapters": chs[:2], "chapter_count": len(chs), "by_chapter": find_by_chapter(hits)})
        log("find", reader=rid, book="(shelf)", pages=sum(x["found"] for x in books))
        return self.send(200, {"books": books, "searched": len(ROOM.shelf)})

    def find_marks(self, b):
        """CL68: where the words a reader just searched for stand on one page of their own copy (their word swaps and
        marks applied, as served), so the reading page can mark them for a moment. Positions only, never text; only on
        a page that reader may open, within 10 minutes of a search of theirs; not logged."""
        sid, s = self.session()
        if not s:
            return self.send(401, {"error": "signin"})
        slug = b.get("book")
        meta = ROOM.metas.get(slug) if isinstance(slug, str) else None
        n = b.get("n")
        if not meta or not isinstance(n, int) or isinstance(n, bool) or not 0 <= n < meta["pages"]:
            return self.send(404, {"error": "No such page."})
        text = " ".join(b["text"].split()) if isinstance(b.get("text"), str) else ""
        want = find_tokens(text)
        if len(text) > 60 or sum(map(len, want)) < 2:
            return self.send(400, {"error": "Write a word or a short phrase, 2 to 60 characters."})
        rid, now = s["reader"], time.time()
        me = readers()[rid]
        if n >= meta.get("free_pages", 0) and not holding(me, slug)["open"]:
            return self.send(403, {"error": "closed"})
        with LOCK:
            if not any(now - t < FIND_MARKS_AFTER for t in ROOM.finds.get(rid, [])):
                return self.send(403, {"error": "find first"})
            times = [t for t in ROOM.find_marks.get(rid, []) if now - t < 3600]
            if len(times) >= FIND_MARKS_AN_HOUR:
                return self.send(429, {"error": "too many"})
            ROOM.find_marks[rid] = times + [now]
        every = bool(me.get("accessible"))
        paras = marks.mark_page(ROOM.page(slug, n)["paras"], ROOM.mark_key, me["code"], f"{slug}:{n}", ROOM.swaps[slug], every=every)
        k, at = find_matcher(slug, want)
        out = []
        for pi, para in enumerate(paras):
            spans = find_spans("".join(run[0] for run in para))
            words = [w for w, _, _ in spans]
            out += [[pi, spans[i][1], spans[i + k - 1][2]] for i in range(len(words) - k + 1) if at(words, i)]
        return self.send(200, {"marks": out})

    def your_room(self):
        sid, s = self.session()
        if not s:
            return self.send(401, {"error": "signin"})
        r = readers()[s["reader"]]
        mine = progress_of(s["reader"])
        asked = {v["book"]: v["at"] for v in load("requests.json", {}).values() if v["reader"] == s["reader"] and v["status"] == "open"}
        done = finished_at(s["reader"], mine)
        with LOCK:  # CL45: a "Finish by" date goes once the book is finished
            goals = load("goals.json", {})
            my_goals = goals.get(s["reader"], {})
            gone = [k for k in my_goals if done.get(k) or k not in ROOM.metas]
            if gone:
                for k in gone:
                    my_goals.pop(k)
                if not my_goals:
                    goals.pop(s["reader"], None)
                save("goals.json", goals)
        my_results = load("goal_results.json", {}).get(s["reader"], {})
        pace = recent_pace(s["reader"])  # CL56: minutes a reading day, the last 14 days
        read_how = how_read(s["reader"], done)  # CL106
        books = []
        for b in ROOM.shelf:
            p = mine.get(b["slug"])
            if p:
                p = {**p, "page": min(p["page"], b["pages"] - 1)}
            books.append({"slug": b["slug"], "title": b["title"], "author": b["author"], "colour": b.get("colour"),
                          "pages": b["pages"], "page": p["page"] if p else None,
                          "pct": round(100 * (p["page"] + 1) / b["pages"]) if p else 0, "at": p["at"] if p else None,
                          "holding": {k: v for k, v in holding(r, b["slug"]).items() if k != "message"},
                          "asked": asked.get(b["slug"]), "new_chapters": new_chapters(mine.get(b["slug"]), b["slug"]),
                          "finished": done.get(b["slug"]),
                          "how_read": read_how.get(b["slug"]),  # CL106: days, pages and minutes it took this reader
                          # CL54: for a book finished with a "Finish by" day, how it went (CL52's result)
                          "finished_by": my_results.get(b["slug"]) if done.get(b["slug"]) else None,
                          # CL43: partway through (opened, not finished): about how long is left in the book
                          "left_min": book_minutes_left(b["slug"], p["page"]) if p and not done.get(b["slug"]) else None,
                          "goal": goal_view(my_goals[b["slug"]], b["slug"], p["page"] if p else 0) if b["slug"] in my_goals else None,
                          # CL48: on track today for that day, with the reading page's own figures (CL47)
                          "track": on_track(my_goals[b["slug"]], b["slug"], p["page"] if p else 0, today_pages(s["reader"], b["slug"]))
                          if b["slug"] in my_goals else None,
                          # CL56: a passed day: a new day at the reader's recent pace
                          "suggest": suggest_day(b["slug"], p["page"] if p else 0, pace)
                          if b["slug"] in my_goals and my_goals[b["slug"]] < time.strftime("%Y-%m-%d") and not done.get(b["slug"]) else None})
        marks_all = load("bookmarks.json", {}).get(s["reader"], {})
        bookmarks = []
        for b in ROOM.shelf:  # CL33: every bookmark, by book, with the chapter it sits in
            pages = [n for n in marks_all.get(b["slug"], []) if isinstance(n, int) and 0 <= n < b["pages"]]
            if pages:
                notes = notes_of(s["reader"], b["slug"])
                raw = chapter_pages(b["slug"])
                pos = {c: i for i, c in enumerate(sorted(set(raw)))}
                ch = lambda n: b["chapters"][pos[raw[n]]] if pos[raw[n]] < len(b["chapters"]) else f"Chapter {pos[raw[n]] + 1}"
                bookmarks.append({"slug": b["slug"], "title": b["title"], "author": b["author"],
                                  "marks": [{"page": n, "chapter": ch(n), "note": notes.get(str(n), "")} for n in pages]})
        # CL90: the quote cards this reader made (where, never what: the room doesn't keep the words), newest first
        month = time.strftime("%Y-%m")
        my_quotes = load("quotes.json", {}).get(s["reader"], [])
        used = sum(1 for q in my_quotes if isinstance(q, dict) and q.get("month") == month)
        quotes = {"made": quote_cards(my_quotes), "this_month": used, "left": max(0, QUOTES_A_MONTH - used), "a_month": QUOTES_A_MONTH}
        info = r.get("device_info", {})
        devices = [{"handle": handle(d), "label": info.get(d, {}).get("label", "A device"),
                    "last": info.get(d, {}).get("last"), "current": d == s.get("device")} for d in r["devices"]]
        last = r.get("removed_at", 0)
        wait = max(0, int(last + REMOVE_EVERY_DAYS * 86400 - time.time()))
        days, per_day, _, words = reading_days(s["reader"])
        pages = sum(per_day.values())
        # CL51: the days a reader met their "Finish by" share, per book with a day running
        met, summary = goal_marks(s["reader"], my_goals, days)
        reading = {"days": [{"day": d, "pages": per_day[d], "goal": met[d]} for d in days], "pages": pages,
                   "minutes": minutes(words) if pages else 0, **summary}
        with LOCK:  # CL39: the author's note to this reader, now seen
            notes = load("reader_notes.json", {})
            mine_note = notes.get(s["reader"])
            if mine_note and not mine_note.get("seen"):
                mine_note["seen"] = int(time.time())
                save("reader_notes.json", notes)
        for_you = {"text": mine_note["text"], "at": mine_note["at"], "answered": bool(mine_note.get("answered"))} if mine_note else None
        return self.send(200, {"reader": r["name"], "accessible": bool(r.get("accessible")), "books": books, "bookmarks": bookmarks, "quotes": quotes, "note_for_you": for_you,
                               "devices": devices, "max": MAX_DEVICES,
                               "reading": reading,
                               "reading_settings": my_settings(s["reader"])[0],  # CL103
                               "remove_wait_days": -(-wait // 86400)})

    def export_mine(self):
        """A reader's own record, as a file: everything the room keeps about them, and nothing about anyone else."""
        sid, s = self.session()
        if not s:
            return self.send(401, {"error": "signin"})
        rid = s["reader"]
        r = readers()[rid]
        info = r.get("device_info", {})
        events = []
        p = DATA / "room.log"
        if p.exists():
            for line in p.read_text(encoding="utf-8").splitlines():
                if rid in line:
                    try:
                        e = json.loads(line)
                    except ValueError:
                        continue
                    if e.get("reader") == rid:
                        events.append({k: v for k, v in e.items() if k != "reader"})
        out = {
            "exported": time.strftime("%Y-%m-%d %H:%M:%S"), "room": "Chainline",
            "you": {"name": r["name"], "email": r["email"], "reader_mark": f"{r['code']:04d}", "status": r["status"],
                    "accessible_mode": bool(r.get("accessible")), "reading_order": r.get("order")},
            "devices": [{"label": info.get(d, {}).get("label", "A device"), "first": info.get(d, {}).get("first"),
                         "last": info.get(d, {}).get("last")} for d in r["devices"]],
            "places": progress_of(rid),
            "holdings": r.get("holdings", "every book open (no holdings set)"),
            "quote_cards": load("quotes.json", {}).get(rid, []),
            "bookmarks": load("bookmarks.json", {}).get(rid, {}),
            "bookmark_notes": load("bookmark_notes.json", {}).get(rid, {}),
            "reading_settings": my_settings(rid)[0],
            "reading_settings_reset": my_settings(rid)[1],  # CL103: reset to the room's defaults, none kept since
            "finish_by": load("goals.json", {}).get(rid, {}),
            "finished_by_your_day": load("goal_results.json", {}).get(rid, {}),
            "how_you_read_finished_books": how_read(rid, finished_at(rid, load("progress.json", {}).get(rid, {}))),  # CL106
            "finish_by_marks_last_14_days": export_marks(rid),
            "note_from_the_author": {k: v for k, v in load("reader_notes.json", {}).get(rid, {}).items() if k in ("text", "at")} or None,
            "answers_to_the_author": load("note_answers.json", {}).get(rid, []),
            "book_requests": [{k: v for k, v in x.items() if k != "reader"} for x in load("requests.json", {}).values() if x["reader"] == rid],
            "activity": events,
            "not_included": "Your password is kept only as a scrambled hash, so it isn't in this file.",
        }
        log("data_exported", reader=rid)
        return self.send(200, json.dumps(out, indent=1, ensure_ascii=False), "application/json; charset=utf-8",
                         extra={"Content-Disposition": f'attachment; filename="chainline-my-data-{time.strftime("%Y-%m-%d")}.json"'})

    def log_csv(self, q):
        """The room's activity log for a date range (both days included), as a spreadsheet file for the desk."""
        today = datetime.date.today()
        try:
            to = datetime.date.fromisoformat(q["to"]) if q.get("to") else today
            frm = datetime.date.fromisoformat(q["from"]) if q.get("from") else to - datetime.timedelta(days=29)
        except ValueError:
            return self.send(400, {"error": "Dates are written like 2026-12-22."})
        if frm > to:
            return self.send(400, {"error": "The first day comes after the last."})
        if (to - frm).days > LOG_CSV_MAX_DAYS:
            return self.send(400, {"error": f"Choose {LOG_CSV_MAX_DAYS + 1} days at most."})
        rid = q.get("reader", "").strip()
        r = readers().get(rid) if rid else None
        if rid and not r:
            return self.send(404, {"error": "No such reader."})
        rows = log_rows(q.get("event", "").strip(), frm.isoformat(), to.isoformat() + " 99", rid)

        cell = csv_cell
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(LOG_COLUMNS)
        for row in rows:
            w.writerow([cell(v) for v in row])
        who = f"reader-{r['code']:04d}-" if r else ""
        name = f"chainline-activity-{who}{frm.isoformat()}-to-{to.isoformat()}.csv"
        return self.send(200, "\ufeff" + buf.getvalue(), "text/csv; charset=utf-8",
                         extra={"Content-Disposition": f'attachment; filename="{name}"', "X-Rows": str(len(rows))})

    def holding_all(self, b):
        """CL34: give or lend one book to every reader at once. Readers with no holdings set already
        read every book, so they are left alone (a holding would close their other books); so are
        readers who own it, and (for a lend) readers whose running borrow ends later."""
        kind, slug, until = b.get("kind"), b.get("book"), str(b.get("until") or "")
        if kind not in ("own", "borrow") or slug not in ROOM.metas:
            return self.send(400, {"error": "Choose a book, and give or lend."})
        today = time.strftime("%Y-%m-%d")
        if kind == "borrow":
            try:
                datetime.date.fromisoformat(until)
            except ValueError:
                return self.send(400, {"error": "A lend needs an end date."})
            if until < today:
                return self.send(400, {"error": "Choose an end date from today on."})
        done, every, owns, longer = [], 0, 0, 0
        with LOCK:
            rs = readers()
            for rid, r in rs.items():
                hs = r.get("holdings")
                if hs is None:
                    every += 1
                    continue
                h = hs.get(slug) or {}
                if h.get("kind") == "own":
                    owns += 1
                    continue
                if kind == "borrow" and h.get("kind") == "borrow" and h.get("until", "") >= until:
                    longer += 1
                    continue
                hs[slug] = {"kind": kind, **({"until": until} if kind == "borrow" else {})}
                done.append(rid)
            if done:
                save("readers.json", rs)
        for rid in done:
            log("holding", reader=rid, book=slug, kind=kind, until=until if kind == "borrow" else "", via="every reader")
        verb = f"Lent to {len(done)} reader{'s' if len(done) != 1 else ''} until {until}" if kind == "borrow" \
            else f"Given to {len(done)} reader{'s' if len(done) != 1 else ''}"
        rest = [x for x in (f"{every} already read every book" if every else "", f"{owns} {'owns' if owns == 1 else 'own'} it already" if owns else "",
                            f"{longer} {'has' if longer == 1 else 'have'} a longer borrow" if longer else "") if x]
        return self.send(200, {"ok": True, "changed": len(done), "every": every, "owns": owns, "longer": longer,
                               "message": verb + (f" (left alone: {', '.join(rest)})" if rest else "") + "."})

    def reader_detail(self, rid):
        """One reader at a glance, for the desk: pages a day (14 days), books, quote cards, devices."""
        r = readers().get(rid)
        if not r:
            return self.send(404, {"error": "No such reader."})
        days, per_day, refused, _ = reading_days(rid)
        mine = progress_of(rid)
        done, goals = finished_at(rid, mine), load("goals.json", {}).get(rid, {})
        results = load("goal_results.json", {}).get(rid, {})  # CL53: how each "Finish by" day went
        marks57, summary57 = goal_marks(rid, goals, days)  # CL57: their "Finish by" marks, as their own strip shows them
        books = []
        for b in ROOM.shelf:
            pr = mine.get(b["slug"])
            at = min(pr["page"], b["pages"] - 1) if pr else None
            going = pr is not None and not done.get(b["slug"])  # CL46: begun, not finished
            books.append({"title": b["title"], "holding": holding(r, b["slug"])["label"],
                          "finished": bool(done.get(b["slug"])),
                          "finished_by": results.get(b["slug"]) if done.get(b["slug"]) else None,
                          "left_min": book_minutes_left(b["slug"], at) if going else None,
                          "goal": goal_view(goals[b["slug"]], b["slug"], at) if going and b["slug"] in goals else None,
                          # CL50: and whether today is on track, with the reader's own figures (CL47/CL48)
                          "track": on_track(goals[b["slug"]], b["slug"], at, today_pages(rid, b["slug"])) if going and b["slug"] in goals else None,
                          "page": min(pr["page"], b["pages"] - 1) + 1 if pr else None, "furthest": min(pr.get("furthest", 0), b["pages"] - 1) + 1 if pr else None,
                          "pages": b["pages"]})
        month = time.strftime("%Y-%m")
        all_quotes = load("quotes.json", {}).get(rid, [])
        quotes = [x for x in all_quotes if isinstance(x, dict) and x.get("month") == month]
        info = r.get("device_info", {})
        titles = {b["slug"]: b["title"] for b in ROOM.shelf}
        asks = sorted((v for v in load("requests.json", {}).values() if v["reader"] == rid and v["status"] == "open"),
                      key=lambda v: v["at"])
        marks = load("bookmarks.json", {}).get(rid, {})
        return self.send(200, {
            "id": rid, "name": r["name"], "email": r["email"], "code": f"{r['code']:04d}", "status": r["status"],
            "requests": [{"book": titles.get(v["book"], v["book"]), "at": v["at"], "note": v.get("note", "")} for v in asks],
            "bookmarks": sum(len(v) for k, v in marks.items() if k in titles),
            "bookmarks_by_book": [{"title": titles[k], "count": len(v)} for k, v in marks.items() if k in titles and v],
            "accessible": bool(r.get("accessible")),
            "note": load("reader_notes.json", {}).get(rid),
            "answers": load("note_answers.json", {}).get(rid, [])[-3:][::-1],
            "days": [{"day": d, "pages": per_day[d], "goal": marks57[d]} for d in days], "refused": refused, **summary57,
            "books": books, "quotes_this_month": len(quotes), "quotes_left": max(0, QUOTES_A_MONTH - len(quotes)),
            "quotes": quote_cards(all_quotes),  # CL91: which passages they made cards from (where, never the words)
            "devices": [{"label": info.get(d, {}).get("label", "A device"), "last": info.get(d, {}).get("last")} for d in r["devices"]]})

    def quiet_note(self, b):
        """CL42: leave one note for every reader in a book's "Gone quiet" list (as CL39 does for one).
        A reader who already has a note waiting keeps it unless the desk confirms: "replace" replaces theirs,
        "keep" leaves theirs and notes only the others; with neither, the desk is asked first (409)."""
        slug = str(b.get("book") or "")
        if slug not in ROOM.metas:
            return self.send(404, {"error": "No such book."})
        text = re.sub(r"\s+", " ", str(b.get("text") or "")).strip()
        if not text:
            return self.send(400, {"error": "Write the note first."})
        if len(text) > NOTICE_MAX:
            return self.send(400, {"error": f"Keep the note to {NOTICE_MAX} characters."})
        mode = str(b.get("existing") or "")
        bk = next((x for x in pulse()["books"] if x["slug"] == slug), {})
        people = readers()
        quiet = [q["reader"] for q in bk.get("quiet", []) if q["reader"] in people]
        if not quiet:
            return self.send(400, {"error": "Nobody has gone quiet on this book."})
        with LOCK:
            notes = load("reader_notes.json", {})
            waiting = [rid for rid in quiet if rid in notes]
            if waiting and mode not in ("replace", "keep"):
                return self.send(409, {"error": "confirm", "readers": len(quiet), "waiting": len(waiting),
                                       "names": [people[r]["name"] for r in waiting],
                                       "message": f"{len(waiting)} of the {len(quiet)} already {'has' if len(waiting) == 1 else 'have'} a note from you waiting."})
            to = [rid for rid in quiet if mode == "replace" or rid not in notes]
            if not to:
                return self.send(200, {"ok": True, "count": 0, "kept": len(quiet),
                                       "message": "Everyone gone quiet on this book already has a note from you waiting; nothing changed."})
            now = int(time.time())
            for rid in to:
                notes[rid] = {"text": text, "at": now}
            save("reader_notes.json", notes)
        kept = len(quiet) - len(to)
        log("reader_note_set_quiet", book=slug, readers=to, count=len(to), replaced=len(waiting) if mode == "replace" else 0, kept=kept, length=len(text))
        title = ROOM.metas[slug]["title"]
        msg = f"Your note waits in the rooms of {len(to)} reader{'' if len(to) == 1 else 's'} gone quiet on {title}."
        if kept:
            msg += f" {kept} kept the note already waiting for them."
        return self.send(200, {"ok": True, "count": len(to), "kept": kept, "message": msg})

    def set_settings(self, b):
        """CL102: keep a signed-in reader's reading settings (paper colour, text size, line spacing, ruler and, since
        CL104, page width), so a new device starts from them. Only these five, each checked; anything else is ignored. Not logged."""
        sid, s = self.session()
        if not s:
            return self.send(401, {"error": "signin"})
        got = {}
        if b.get("paper") in READ_PAPERS:
            got["paper"] = b["paper"]
        if isinstance(b.get("size"), int) and not isinstance(b.get("size"), bool) and b["size"] in READ_SIZES:
            got["size"] = b["size"]
        if b.get("spacing") in READ_SPACINGS:
            got["spacing"] = b["spacing"]
        if isinstance(b.get("ruler"), bool):
            got["ruler"] = b["ruler"]
        if b.get("width") in READ_WIDTHS:
            got["width"] = b["width"]
        if not got:
            return self.send(400, {"error": "Nothing to keep."})
        with LOCK:
            allset = load("settings.json", {})
            mine = {**{k: v for k, v in allset.get(s["reader"], {}).items() if k != "reset"}, **got}
            allset[s["reader"]] = mine
            save("settings.json", allset)
        return self.send(200, {"ok": True, "settings": mine})

    def reset_settings(self):
        """CL103: a signed-in reader removes the reading settings the room keeps for them, without asking the
        author. Logged that it happened, never with the values."""
        sid, s = self.session()
        if not s:
            return self.send(401, {"error": "signin"})
        with LOCK:
            allset = load("settings.json", {})
            had = bool(my_settings(s["reader"])[0])
            allset[s["reader"]] = {"reset": True}  # no values: a marker so other devices drop theirs on opening a book
            save("settings.json", allset)
        log("reading_settings_reset", reader=s["reader"], had=had)
        return self.send(200, {"ok": True, "settings": None,
                               "message": "Reset to the room's defaults. The room keeps no reading settings for you now."})

    def set_goal(self, b):
        """CL45: a reader sets (or clears, with an empty date) the day they want to finish a book by."""
        sid, s = self.session()
        if not s:
            return self.send(401, {"error": "signin", "message": "Sign in to set a date."})
        rid, slug = s["reader"], str(b.get("book") or "")
        if slug not in ROOM.metas:
            return self.send(404, {"error": "No such book."})
        day = str(b.get("date") or "").strip()
        if day:
            try:
                d = datetime.date.fromisoformat(day)
            except ValueError:
                return self.send(400, {"error": "Choose a date."})
            today = datetime.date.fromisoformat(time.strftime("%Y-%m-%d"))
            if d < today:
                return self.send(400, {"error": "Choose today or a day ahead."})
            if (d - today).days > GOAL_MAX_DAYS:
                return self.send(400, {"error": "Choose a day within a year."})
            day = d.isoformat()
        with LOCK:
            goals = load("goals.json", {})
            mine = goals.setdefault(rid, {})
            if day:
                mine[slug] = day
            else:
                mine.pop(slug, None)
            if not mine:
                goals.pop(rid, None)
            save("goals.json", goals)
        # CL61: the date goes in the log, so days already read keep the share they were read against
        log("goal_set" if day else "goal_cleared", reader=rid, book=slug, **({"date": day} if day else {}))
        place = progress_of(rid).get(slug)
        g = goal_view(day, slug, place["page"] if place else 0) if day else None
        return self.send(200, {"ok": True, "goal": g})

    def answer_note(self, b):
        """CL41: a reader answers the author's note to them, once, in a few words."""
        sid, s = self.session()
        if not s:
            return self.send(401, {"error": "signin", "message": "Sign in to answer."})
        rid = s["reader"]
        text = re.sub(r"\s+", " ", str(b.get("text") or "")).strip()
        if not text:
            return self.send(400, {"error": "Write a few words first."})
        if len(text) > ASK_NOTE_MAX:
            return self.send(400, {"error": f"Keep the answer to {ASK_NOTE_MAX} characters."})
        with LOCK:
            notes = load("reader_notes.json", {})
            n = notes.get(rid)
            if not n:
                return self.send(404, {"error": "There is no note to answer."})
            if n.get("answered"):
                return self.send(400, {"error": "You have answered this note already."})
            n["answered"] = int(time.time())
            save("reader_notes.json", notes)
            ans = load("note_answers.json", {})
            ans[rid] = (ans.get(rid, []) + [{"note": n["text"], "text": text, "at": n["answered"]}])[-20:]
            save("note_answers.json", ans)
        log("note_answered", reader=rid, length=len(text))
        return self.send(200, {"ok": True, "message": "Your answer is with the author."})

    def ask(self, b):
        """A reader asks the author for a book that is closed to them. One open request a book."""
        sid, s = self.session()
        if not s:
            return self.send(401, {"error": "signin", "message": "Sign in to ask for a book."})
        slug = b.get("book")
        if slug not in ROOM.metas:
            return self.send(404, {"error": "No such book."})
        rid = s["reader"]
        if holding(readers()[rid], slug)["open"]:
            return self.send(400, {"error": "You can already read this book."})
        note = re.sub(r"\s+", " ", str(b.get("note") or "")).strip()
        if len(note) > ASK_NOTE_MAX:
            return self.send(400, {"error": f"Keep the note to {ASK_NOTE_MAX} characters."})
        with LOCK:
            reqs = load("requests.json", {})
            mine = [v for v in reqs.values() if v["reader"] == rid and v["status"] == "open"]
            same = next((v for v in mine if v["book"] == slug), None)
            if same:
                return self.send(200, {"ok": True, "at": same["at"], "message": "You've already asked for this book. The author will see it at the desk."})
            if len(mine) >= ASKS_OPEN_MAX:
                return self.send(429, {"error": f"You have {ASKS_OPEN_MAX} requests waiting. The author will answer them first."})
            at = int(time.time())
            reqs[secrets.token_hex(6)] = {"reader": rid, "book": slug, "note": note, "at": at, "status": "open"}
            save("requests.json", reqs)
        log("asked", reader=rid, book=slug)
        return self.send(200, {"ok": True, "at": at, "message": "Asked. The author will see your request at the desk."})

    def answer_request(self, b):
        """The desk answers a request: own, borrow for 30 days, or dismiss."""
        action = b.get("action")
        if action not in ("own", "borrow", "dismiss"):
            return self.send(400, {"error": "Choose own, borrow or dismiss."})
        with LOCK:
            reqs = load("requests.json", {})
            req = reqs.get(str(b.get("id", "")))
            if not req or req["status"] != "open":
                return self.send(404, {"error": "That request has already been answered."})
            rs = readers()
            r = rs.get(req["reader"])
            until = ""
            if r is None:
                req["status"] = "dismissed"
            elif action != "dismiss" and r.get("holdings") is not None:
                # a reader with no holdings already reads every book; nothing to grant
                until = time.strftime("%Y-%m-%d", time.localtime(time.time() + ASK_BORROW_DAYS * 86400))
                r["holdings"][req["book"]] = {"kind": "own"} if action == "own" else {"kind": "borrow", "until": until}
                save("readers.json", rs)
            req["status"] = {"own": "granted_own", "borrow": "granted_borrow", "dismiss": "dismissed"}[action]
            req["done_at"] = int(time.time())
            save("requests.json", reqs)
        log("request_" + req["status"], reader=req["reader"], book=req["book"], until=until if action == "borrow" else "")
        title = ROOM.metas.get(req["book"], {}).get("title", req["book"])
        msg = {"own": f"{title} is theirs now.", "borrow": f"{title} is lent until {until}.", "dismiss": "Dismissed."}[action]
        return self.send(200, {"ok": True, "message": msg})

    def edit_card(self, b):
        """The desk edits a book's card. The title, text and author stay as imported."""
        slug = b.get("book")
        if slug not in ROOM.metas:
            return self.send(404, {"error": "No such book."})
        colour = str(b.get("colour", "")).strip().lower()
        if not re.fullmatch(r"#[0-9a-f]{6}", colour):
            return self.send(400, {"error": "Choose a colour like #c8102e."})
        squash = lambda t, n: " ".join(str(t or "").split())[:n]
        try:
            free = int(b.get("free_chapters", 1))
        except (TypeError, ValueError):
            return self.send(400, {"error": "Free chapters must be a number."})
        meta = ROOM.metas[slug]
        free = max(1, min(free, len(meta["chapters"])))
        raw = chapter_pages(slug)
        order = sorted(set(raw))
        free_pages = next((n for n, c in enumerate(raw) if c not in order[:free]), len(raw))
        change = {"colour": colour, "subtitle": squash(b.get("subtitle"), 120), "blurb": squash(b.get("blurb"), 600),
                  "free_chapters": free, "free_pages": free_pages}
        if change["blurb"] != meta.get("blurb"):
            change["blurb_status"] = "set at the desk" if change["blurb"] else "yours to write"
        with LOCK:
            src = ROOT / "books" / slug / "book.json"  # the book's own card, so prepare.py keeps the change
            if src.exists():
                card = json.loads(src.read_text(encoding="utf-8"))
                card.update(change)
                src.write_text(json.dumps(card, indent=1, ensure_ascii=False), encoding="utf-8")
            locked = DATA / "books" / slug / "meta.json"
            m = json.loads(locked.read_text(encoding="utf-8"))
            m.update(change)
            locked.write_text(json.dumps(m, indent=1), encoding="utf-8")
            meta.update(change)
            save("shelf.json", ROOM.shelf)
        log("card_changed", book=slug)
        return self.send(200, {"ok": True, "free_pages": free_pages,
                               "message": f"Saved. {'Chapter one is' if free == 1 else f'The first {free} chapters are'} free ({free_pages} pages)."})

    def welcome(self, b):
        """An invited reader sets their own password; the invitation is then used up."""
        token, pw = str(b.get("token", "")), str(b.get("password", ""))
        if len(pw) < 8 or len(pw) > 200:
            return self.send(400, {"error": "Choose a password of at least 8 characters."})
        hit = find_invite(token)
        if not hit:
            time.sleep(1)
            return self.send(404, {"error": "This invitation has been used, has run out, or isn't right. Ask the author for a new one."})
        key, v = hit
        if v.get("kind") == "reset":
            with LOCK:
                rs = readers()
                r = rs.get(v.get("reader"))
                if not r:
                    return self.send(404, {"error": "This account no longer exists."})
                r["pw"] = hash_pw(pw)
                old = r.get("session")
                r["session"] = None  # every session ends; the reader signs in afresh
                save("readers.json", rs)
                inv = load("invites.json", {})
                inv[key]["used"] = int(time.time())
                save("invites.json", inv)
            ROOM.sessions.pop(old, None)
            log("password_reset", reader=v["reader"])
            return self.send(200, {"ok": True, "email": r["email"], "name": r["name"]})
        msg = add_reader(v["name"], v["email"], pw)  # refuses a second use: the email then has an account
        if not msg.startswith("Added"):
            return self.send(400, {"error": msg})
        with LOCK:
            inv = load("invites.json", {})
            inv[key]["used"] = int(time.time())
            save("invites.json", inv)
        log("invite_used", email=v["email"])
        return self.send(200, {"ok": True, "email": v["email"], "name": v["name"]})

    def change_password(self, b):
        sid, s = self.session()
        if not s:
            return self.send(401, {"error": "signin"})
        new = str(b.get("new", ""))
        if len(new) < 8:
            return self.send(400, {"error": "Choose a new password of at least 8 characters."})
        if len(new) > 200:
            return self.send(400, {"error": "That password is too long."})
        with LOCK:
            rs = readers()
            r = rs[s["reader"]]
            if not check_pw(str(b.get("current", "")), r["pw"]):
                ok = False
            else:
                ok = True
                r["pw"] = hash_pw(new)
                r["session"] = sid  # this device stays signed in; any other is signed out
                save("readers.json", rs)
        if not ok:
            time.sleep(1)
            return self.send(403, {"error": "Your current password isn't right."})
        log("password_changed", reader=s["reader"])
        return self.send(200, {"ok": True, "message": "Your password is changed."})

    def remove_device(self, b):
        sid, s = self.session()
        if not s:
            return self.send(401, {"error": "signin"})
        with LOCK:
            rs = readers()
            r = rs[s["reader"]]
            dev = next((d for d in r["devices"] if handle(d) == b.get("handle")), None)
            if not dev:
                return self.send(404, {"error": "That device isn't on this account."})
            if time.time() - r.get("removed_at", 0) < REMOVE_EVERY_DAYS * 86400:
                return self.send(429, {"error": "You can remove one device a week. The author can clear devices sooner."})
            r["devices"].remove(dev)
            r.get("device_info", {}).pop(dev, None)
            r["removed_at"] = int(time.time())
            current = dev == s.get("device")
            if current:
                r["session"] = None
            save("readers.json", rs)
        log("device_removed", reader=s["reader"])
        if current:
            ROOM.sessions.pop(sid, None)
            return self.send(200, {"ok": True, "signed_out": True}, extra={"Set-Cookie": "room=; Max-Age=0; Path=/"})
        return self.send(200, {"ok": True})

    def font(self):
        sid, s = self.session()
        if s and readers()[s["reader"]].get("accessible"):
            # accessible mode: the plain reading font, so a screen reader hears real words
            return self.send(200, (DATA / "fonts" / "base.ttf").read_bytes(), "font/ttf")
        if s:
            k = s["font"]
        else:
            k = public_font(self.ip())
        return self.send(200, (DATA / "fonts" / f"room{k:02d}.ttf").read_bytes(), "font/ttf")

    def serve_page(self, q):
        slug = q.get("book", "")
        meta = ROOM.metas.get(slug)
        try:
            n = int(q.get("n", "0"))
        except ValueError:
            n = -1
        if not meta or not 0 <= n < meta["pages"]:
            return self.send(404, {"error": "No such page."})
        sid, s = self.session()
        if s:
            rid = s["reader"]
            me = readers()[rid]
            code, who = me["code"], rid
            every = bool(me.get("accessible"))
            font = None if every else s["font"]
            if n >= meta.get("free_pages", 0):
                h = holding(me, slug)
                if not h["open"]:
                    log("closed", reader=rid, book=slug, page=n)
                    return self.send(403, {"error": "closed", "message": h["message"]})
        else:
            if n >= meta.get("free_pages", 0):
                return self.send(401, {"error": "signin", "message": "Sign in to keep reading."})
            rid, code, font, who = None, PUBLIC_CODE, public_font(self.ip()), self.ip()
            every = False
        with LOCK:
            if not ROOM.pace_ok(who):
                log("too_fast", reader=rid or who, page=n)
                return self.send(429, {"error": "pace", "message": "Pages are turning faster than anyone reads. Wait a few seconds.",
                                       "retry": ROOM.pace_wait(who)})
            if rid and ROOM.too_fast_this_hour(rid):
                rs = readers()
                rs[rid]["status"] = "paused"
                rs[rid]["session"] = None
                save("readers.json", rs)
                log("paused_for_speed", reader=rid)
                return self.send(403, {"error": "paused", "message": "This account read faster than a person can, so it is paused for the author to check."})
        page = ROOM.page(slug, n)
        page_id = f"{slug}:{n}"
        paras = marks.mark_page(page["paras"], ROOM.mark_key, code, page_id, ROOM.swaps[slug], every=every)
        paras, used = mark_glossary(paras, *ROOM.gloss[slug])
        paras = ROOM.scramble(paras, font)
        gloss = [{"word": ROOM.scramble_text(w, font), "meaning": ROOM.scramble_text(m, font)} for w, m in used]
        log("page", reader=rid or "public", book=slug, page=n)
        track, finished_by = None, None
        if rid:
            save_place(rid, slug, n)
            note_read(rid)
            day = load("goals.json", {}).get(rid, {}).get(slug)
            if day and n == meta["pages"] - 1:  # CL52: the last page: did they finish by their day?
                finished_by = finish_result(rid, slug, day)
            elif day:  # CL47: on track today for the "Finish by" day?
                track = on_track(day, slug, n, today_pages(rid, slug))
            if n == meta["pages"] - 1 and not finished_by:
                finished_by = load("goal_results.json", {}).get(rid, {}).get(slug)
        return self.send(200, {"n": n, "total": meta["pages"], "chapter": page["chapter"], "paras": paras, "gloss": gloss,
                               "lines": marks.chain_gaps(code), "code": f"{code:04d}", "accessible": every,
                               "left_min": chapter_minutes_left(slug, n), "track": track, "finished_by": finished_by})


def invite_key(token):
    """Invitations are kept by a hash of their token, so the file alone can't be used to sign up."""
    return hashlib.sha256(("invite|" + token).encode()).hexdigest()


def find_invite(token):
    if not token or len(token) > 100:
        return None
    k = invite_key(token)
    v = load("invites.json", {}).get(k)
    if not v or v.get("used") or v["exp"] < time.time():
        return None
    return k, v


def gloss_finder(words):
    """A pattern that finds the glossary's words as whole words (any case; a phrase may be
    joined by ordinary or no-break spaces), longest first, plus a lookup by lower case."""
    if not words:
        return None, {}
    keys = sorted(words, key=len, reverse=True)
    alt = "|".join(r"[ \u00a0]+".join(re.escape(part) for part in k.split()) for k in keys)
    pat = re.compile(r"(?<![\w'’])(" + alt + r")(?![\w'’])", re.IGNORECASE | re.UNICODE)
    return pat, {" ".join(k.lower().split()): (k, words[k]) for k in keys}


def mark_glossary(paras, pat, lookup):
    """Split runs so each glossary word is its own run [text, italic, n], where n points
    into the list of (word, meaning) this page uses. Text is unchanged, so marks and
    tracing are untouched."""
    if not pat:
        return paras, []
    used, index = [], {}
    out = []
    for para in paras:
        new = []
        for run in para:
            text, em = run[0], run[1]
            last = 0
            for m in pat.finditer(text):
                key = " ".join(m.group(1).replace(marks.NBSP, " ").lower().split())
                if key not in lookup:
                    continue
                if m.start() > last:
                    new.append([text[last:m.start()], em])
                if key not in index:
                    index[key] = len(used)
                    used.append(lookup[key])
                new.append([m.group(1), em, index[key]])
                last = m.end()
            if last < len(text):
                new.append([text[last:], em])
        out.append(new)
    return out, used


def holding(r, slug, today=None):
    """What a reader holds of a book. Readers with no holdings at all (from before
    holdings, or never set at the desk) read every book; once the desk sets any holding,
    a reader reads past chapter one only in books they own or have on a running borrow."""
    today = today or time.strftime("%Y-%m-%d")
    hs = r.get("holdings")
    if hs is None:
        return {"kind": "open", "open": True, "label": "Open (no holdings set)"}
    h = hs.get(slug)
    if not h:
        return {"kind": "none", "open": False, "label": "Chapter one only",
                "message": "The free pages are open to everyone. Ask the author to lend or give you this book to read on."}
    if h.get("kind") == "own":
        return {"kind": "own", "open": True, "label": "Yours"}
    until = h.get("until", "")
    if until >= today:
        return {"kind": "borrow", "open": True, "until": until, "label": f"Borrowed until {until}"}
    return {"kind": "ended", "open": False, "until": until, "label": f"Borrow ended {until}",
            "message": f"Your borrow of this book ended on {until}. Your place is kept; ask the author to lend it again."}


def saga():
    """The two orders through the saga from saga.json (set by the author). A list that
    isn't set yet falls back to the shelf order; books it leaves out follow at the end."""
    p = ROOT / "saga.json"
    try:
        raw = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
    except ValueError:
        raw = {}
    shelf = [b["slug"] for b in ROOM.shelf]
    out = {}
    for order in ("lived", "written"):
        given = [x for x in raw.get(order, []) if isinstance(x, str) and x in ROOM.metas]
        given = list(dict.fromkeys(given))
        out[order] = given + [x for x in shelf if x not in given]
        out[order + "_set"] = bool(given)
    return out



def quote_cards(cards, limit=QUOTES_LISTED):
    """CL90/CL91: a reader's quote cards, newest first, as where they came from (book, page, chapter, when).
    The room never keeps a card's words. A card whose book left the shelf, or whose page a re-import took away, is skipped."""
    by_slug = {b["slug"]: b for b in ROOM.shelf}
    made = []
    for x in sorted((q for q in cards if isinstance(q, dict)), key=lambda q: q.get("at", 0), reverse=True):
        if len(made) >= limit:
            break
        b = by_slug.get(x.get("book"))
        n = x.get("page")
        if not b or not isinstance(n, int) or isinstance(n, bool) or not 0 <= n < b["pages"]:
            continue
        raw = chapter_pages(b["slug"])
        pos = {c: i for i, c in enumerate(sorted(set(raw)))}
        chap = b["chapters"][pos[raw[n]]] if pos[raw[n]] < len(b["chapters"]) else f"Chapter {pos[raw[n]] + 1}"
        made.append({"slug": b["slug"], "title": b["title"], "page": n, "chapter": chap, "at": x.get("at"), "chars": x.get("chars")})
    return made

def chapter_pages(slug):
    """Which chapter each page of a book belongs to (cached)."""
    key = "ch:" + slug
    if key not in ROOM.words:
        ROOM.words[key] = [ROOM.page(slug, n)["ch"] for n in range(ROOM.metas[slug]["pages"])]
    return ROOM.words[key]


def find_tokens(text):
    """CL62: the words of a text for finding: small letters, accents and apostrophe styles evened out,
    hyphens and dashes as spaces."""
    t = unicodedata.normalize("NFKD", text.replace(marks.NBSP, " ").replace("\u2019", "'").replace("\u2018", "'").lower())
    t = "".join(c for c in t if not unicodedata.combining(c))
    return re.findall(r"[^\W_]+(?:'[^\W_]+)*", t)


def find_matcher(slug, want):
    """CL62/CL64: a test of whether these words stand at position i of a list of a paragraph's words, in order.
    The last word may be the start of a longer one (3 letters or more). A word that has a twin in this book finds
    both forms, because readers' copies differ in which they show."""
    twin = lambda w: ROOM.swaps[slug].canon(w)
    head, tail = [twin(w) for w in want[:-1]], want[-1]
    ends = lambda w: twin(w) == twin(tail) or (len(tail) >= 3 and w.startswith(tail))
    k = len(want)
    return k, lambda p, i: ends(p[i + k - 1]) and all(twin(p[i + j]) == head[j] for j in range(k - 1))


def find_by_chapter(hits):
    """CL77: the found pages counted chapter by chapter, in reading order, from every page found (not only those listed):
    [{"chapter": title, "pages": n}]. A chapter is a run of pages under one title."""
    out = []
    for h in hits:
        if out and out[-1]["chapter"] == h["chapter"]:
            out[-1]["pages"] += 1
        else:
            out.append({"chapter": h["chapter"], "pages": 1})
    return out


def find_pages(slug, want, upto):
    """CL62: [(page, times)] where these words stand together, in order, inside one paragraph, on the first `upto`
    pages (see find_matcher)."""
    if not want:
        return []
    key = "find:" + slug
    if key not in ROOM.words:
        ROOM.words[key] = [[find_tokens("".join(run[0] for run in para)) for para in ROOM.page(slug, n)["paras"]]
                           for n in range(ROOM.metas[slug]["pages"])]
    k, at = find_matcher(slug, want)
    out = []
    for n, paras in enumerate(ROOM.words[key][:upto]):
        c = sum(1 for p in paras for i in range(len(p) - k + 1) if at(p, i))
        if c:
            out.append((n, c))
    return out


def find_spans(text):
    """CL64: the words of a paragraph as find_tokens gives them, each with where it stands in the paragraph."""
    norm, idx = [], []
    for i, ch in enumerate(text):
        ch = {marks.NBSP: " ", "\u2019": "'", "\u2018": "'"}.get(ch, ch)
        for c in unicodedata.normalize("NFKD", ch.lower()):
            if not unicodedata.combining(c):
                norm.append(c)
                idx.append(i)
    return [(m.group(), idx[m.start()], idx[m.end() - 1] + 1) for m in re.finditer(r"[^\W_]+(?:'[^\W_]+)*", "".join(norm))]


SENTENCE_END = re.compile(r"[.!?\u2026]+[\"'\u201d\u2019)\]]*(?=\s|$)")


def sentence_around(text, a, z, most=DESK_FIND_SENTENCE):
    """CL64: the sentence of a paragraph that holds text[a:z], cut to about `most` characters around it,
    with where the words stand in what is returned."""
    start = 0
    for m in SENTENCE_END.finditer(text, 0, a):
        start = m.end()
    m = SENTENCE_END.search(text, z)
    end = m.end() if m else len(text)
    while start < a and text[start].isspace():
        start += 1
    lead, tail = "", ""
    if end - start > most:
        room = max(0, most - (z - a)) // 2
        if a - start > room:
            cut = text.rfind(" ", start, a - room) + 1 or a - room
            start, lead = max(cut, start), "\u2026"
        if end - z > room:
            cut = text.find(" ", z + room, end)
            end, tail = (cut if cut != -1 else end), ("\u2026" if cut != -1 else "")
    body = text[start:end].strip()
    off = text[start:end].index(body[:1]) if body else 0
    return lead + body + tail, len(lead) + (a - start - off), len(lead) + (z - start - off)


def csv_cell(v):
    """A spreadsheet would run a cell that starts like a formula: keep it as text."""
    v = str(v)
    return "'" + v if v[:1] in ("=", "+", "-", "@", "\t", "\r") else v


def desk_find_csv(text, got):
    """CL65: the desk's find lines as a spreadsheet file: book, page, chapter, sentence, then the full count."""
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["book", "page", "chapter", "sentence"])
    for l in got["lines"]:
        w.writerow([csv_cell(v) for v in (l["title"], l["page"] + 1, l["chapter"], l["sentence"])])
    words = " ".join(text.split())
    w.writerow([])
    where = got["book"] if got.get("book") else f"{got['books']} book{'' if got['books'] == 1 else 's'}"
    if got.get("book") and got.get("chapter"):  # CL75: and the one chapter
        where += f", {got['chapter']}"
    if got.get("paid"):  # CL84
        where = f"the paid chapters of {where}"
    w.writerow([csv_cell(f"\u201c{words}\u201d found {got['found']} time{'' if got['found'] == 1 else 's'} in {where}; "
                         f"{len(got['lines'])} sentence{'' if len(got['lines']) == 1 else 's'} listed")])
    if not got.get("book") and got.get("per_book"):  # CL70: and how many times in each book
        w.writerow([csv_cell(per_book_line(got["per_book"]))])
    stem = re.sub(r"[^a-z0-9]+", "-", "-".join(find_tokens(words)))[:40].strip("-") or "words"
    return "\ufeff" + buf.getvalue(), f"chainline-find-{stem}-{datetime.date.today().isoformat()}.csv"


def per_book_line(per_book):
    """CL70: "Title 120 · Other title 3", the times the words stand in each book with a hit, in shelf order."""
    return " \u00b7 ".join(f"{b['title']} {b['found']}" for b in per_book)


def desk_find_chapter(book, chapter):
    """CL75: the one chapter of a book the desk's find looks in: None (every chapter), its index (0 = the first),
    or False when it can't be (no book chosen, not a whole number, or a chapter the book doesn't have)."""
    if chapter is None or chapter == "":
        return None
    if not book or isinstance(chapter, bool) or not isinstance(chapter, (int, str)):
        return False
    try:
        c = int(chapter)
    except ValueError:
        return False
    return c if 0 <= c < len(set(chapter_pages(book))) and str(c) == str(chapter).strip() else False


def desk_find(text, book=None, chapter=None, paid=False):
    """CL64: the desk finds a word or phrase in every book (the desk may read everything), with the sentence around
    each place, so the author can see how a word is used from one book to the next. Read-only, not logged."""
    want = find_tokens(" ".join(text.split()) if isinstance(text, str) else "")
    if not isinstance(text, str) or len(" ".join(text.split())) > 60 or sum(map(len, want)) < 2:
        return None
    lines, found, per_book = [], 0, []
    for bk in ROOM.shelf:
        slug = bk["slug"]
        if book and slug != book:  # CL67: one book only
            continue
        before = found
        by_ch = {}  # CL80: times in each chapter of this book, from the full count, in reading order (CL81: by index)
        k, at = find_matcher(slug, want)
        raw = chapter_pages(slug)
        order = {c: i for i, c in enumerate(sorted(set(raw)))}
        for n, _ in find_pages(slug, want, bk["pages"]):
            ch = order[raw[n]]
            if chapter is not None and ch != chapter:  # CL75: one chapter of that book only
                continue
            if paid and n < bk.get("free_pages", 0):  # CL84: leave out the pages anyone may read
                continue
            chapter_name = bk["chapters"][ch] if ch < len(bk["chapters"]) else f"Chapter {ch + 1}"
            for para in ROOM.page(slug, n)["paras"]:
                ptext = "".join(run[0] for run in para).replace(marks.NBSP, " ")
                spans = find_spans(ptext)
                words, seen = [w for w, _, _ in spans], set()
                for i in range(len(words) - k + 1):
                    if not at(words, i):
                        continue
                    found += 1
                    by_ch.setdefault(ch, [chapter_name, 0])[1] += 1
                    sent, ma, mz = sentence_around(ptext, spans[i][1], spans[i + k - 1][2])
                    if sent in seen or len(lines) >= DESK_FIND_SHOWN:
                        continue
                    seen.add(sent)
                    lines.append({"book": slug, "title": bk["title"], "page": n, "chapter": chapter_name,
                                  "sentence": sent, "at": [ma, mz]})
        if found > before:  # CL70: how many times in each book, from the full count, in shelf order
            per_book.append({"book": slug, "title": bk["title"], "found": found - before,
                             "chapters": [{"chapter": name, "index": i, "found": n} for i, (name, n) in sorted(by_ch.items())]})
    named = None
    if book and chapter is not None:  # CL75: the chapter looked in, by its name
        names = ROOM.metas[book]["chapters"]
        named = names[chapter] if chapter < len(names) else f"Chapter {chapter + 1}"
    return {"lines": lines, "found": found, "books": len(per_book), "per_book": per_book,
            "book": ROOM.metas[book]["title"] if book else None, "chapter": named, "paid": bool(paid)}


def find_for(reader, slug, want):
    """CL62/CL63: one book's hits for a reader, over the pages they may open (the free pages without the book):
    ([{page, count, chapter}], whether the whole book was searched)."""
    meta = ROOM.metas[slug]
    whole = holding(reader, slug)["open"]
    upto = meta["pages"] if whole else min(meta["pages"], meta.get("free_pages", 0))
    raw = chapter_pages(slug)
    at = {c: i for i, c in enumerate(sorted(set(raw)))}
    name = lambda n: meta["chapters"][at[raw[n]]] if at[raw[n]] < len(meta["chapters"]) else f"Chapter {at[raw[n]] + 1}"
    return [{"page": n, "count": k, "chapter": name(n)} for n, k in find_pages(slug, want, upto)], whole


def reading_days(rid):
    """One reader's last 14 days from room.log: (days, pages a day, times the gate refused them, words on those pages)."""
    days = [time.strftime("%Y-%m-%d", time.localtime(time.time() - 86400 * k)) for k in range(13, -1, -1)]
    per_day, refused, words = {d: 0 for d in days}, 0, 0
    p = DATA / "room.log"
    if p.exists():
        for line in p.read_text(encoding="utf-8").splitlines():
            if rid not in line:
                continue
            try:
                e = json.loads(line)
            except ValueError:
                continue
            if e.get("reader") != rid:
                continue
            d = e.get("t", "")[:10]
            if d not in per_day:
                continue
            if e.get("event") == "page":
                per_day[d] += 1
                slug, n = e.get("book"), e.get("page")
                if slug in ROOM.metas and isinstance(n, int) and 0 <= n < ROOM.metas[slug]["pages"]:
                    words += page_words(slug)[n]
            elif e.get("event") in ("too_fast", "device_refused", "paused_for_speed", "closed"):
                refused += 1
    return days, per_day, refused, words


def read_spans(events, ends, page_counts):
    """CL106, pure: from one reader's page events [(time, book, page)] and the day each book was finished ({book: day},
    "\uffff" when the day isn't known), each book's first day, last day (the finishing day, or the first day when it
    isn't known), the days between (both counted) and the different pages read up to the finishing day."""
    first, pages = {}, {}
    for t, slug, n in events:
        d = str(t)[:10]
        if slug not in ends or len(d) != 10 or d > ends[slug] or not isinstance(n, int) or isinstance(n, bool) or not 0 <= n < page_counts.get(slug, 0):
            continue
        try:
            datetime.date.fromisoformat(d)
        except ValueError:
            continue
        first[slug] = min(first.get(slug, d), d)
        pages.setdefault(slug, set()).add(n)
    out = {}
    for slug, d0 in first.items():
        last = ends[slug] if ends[slug] != "\uffff" else d0
        days = (datetime.date.fromisoformat(last) - datetime.date.fromisoformat(d0)).days + 1
        out[slug] = {"from": d0, "to": last, "days": max(1, days), "pages": pages[slug]}
    return out


def how_read(rid, finished):
    """CL106: for each book a reader has finished, how they read it, from room.log: the days from their first page in
    it to the day they finished, the different pages they read, and about how many minutes those pages take.
    Nothing is kept: worked out each time from the log."""
    ends = {slug: (time.strftime("%Y-%m-%d", time.localtime(at)) if isinstance(at, (int, float)) and at > 1 else "\uffff")
            for slug, at in finished.items() if at and slug in ROOM.metas}
    events = []
    p = DATA / "room.log"
    if ends and p.exists():
        for line in p.read_text(encoding="utf-8").splitlines():
            if rid not in line or '"page"' not in line:
                continue
            try:
                e = json.loads(line)
            except ValueError:
                continue
            if e.get("event") == "page" and e.get("reader") == rid:
                events.append((e.get("t", ""), e.get("book"), e.get("page")))
    spans = read_spans(events, ends, {slug: ROOM.metas[slug]["pages"] for slug in ends})
    return {slug: {"days": x["days"], "pages": len(x["pages"]), "minutes": minutes(sum(page_words(slug)[n] for n in x["pages"])),
                   "from": x["from"], "to": x["to"]} for slug, x in spans.items()}


LOG_COLUMNS = ["time", "event", "reader", "email", "book", "page", "details"]


def log_rows(event="", lo="", hi="\uffff", reader=""):
    """room.log as rows for the desk, oldest first: readers by name and email, books by title.
    Only one kind of event if asked, only one reader's if asked (CL32),
    and only times from lo to hi (as text, "2026-12-22 ...")."""
    rs, titles = readers(), {b["slug"]: b["title"] for b in ROOM.shelf}
    rows = []
    p = DATA / "room.log"
    if not p.exists():
        return rows
    for line in p.read_text(encoding="utf-8").splitlines():
        try:
            e = json.loads(line)
        except ValueError:
            continue
        t = str(e.get("t", ""))
        if not lo <= t <= hi or (event and e.get("event") != event) or (reader and e.get("reader") != reader):
            continue
        rid = e.get("reader", "")
        r = rs.get(rid)
        book = e.get("book", "")
        page = e["page"] + 1 if isinstance(e.get("page"), int) else ""  # as readers count pages: the first is page 1
        rest = "; ".join(f"{k}={v}" for k, v in e.items() if k not in ("t", "event", "reader", "book", "page") and v != "")
        rows.append([t, e.get("event", ""), r["name"] if r else ("free-sample visitor" if rid == "public" else rid),
                     r["email"] if r else "", titles.get(book, book), page, rest])
    return rows


def page_words(slug):
    """How many words each page of a book holds (cached), for reading-time estimates."""
    key = "words:" + slug
    if key not in ROOM.words:
        ROOM.words[key] = [sum(len(run[0].split()) for para in ROOM.page(slug, n)["paras"] for run in para)
                           for n in range(ROOM.metas[slug]["pages"])]
    return ROOM.words[key]


def minutes(words):
    """Minutes to read this many words at an ordinary pace (as the Library's engine: 230 a minute), at least 1."""
    return max(1, -(-words // READ_WPM))


def book_minutes_left(slug, n):
    """CL43: about how long from the top of page n to the end of the book (the same pace as the contents)."""
    w = page_words(slug)
    return minutes(sum(w[n:]))


GOAL_MAX_DAYS = 366     # CL45: "Finish by" at most a year ahead


def goal_view(day, slug, page, today=None):
    """CL45: a "Finish by" date seen from today: the days left (today counts), and about how many minutes a day
    finish the book from `page` (at least 1), or that the day has passed."""
    t0 = datetime.date.fromisoformat(today or time.strftime("%Y-%m-%d"))
    d = datetime.date.fromisoformat(day)
    days = (d - t0).days + 1
    left = book_minutes_left(slug, min(max(0, page), ROOM.metas[slug]["pages"] - 1))
    return {"date": day, "days": max(0, days), "passed": days < 1, "left_min": left,
            "per_day": -(-left // days) if days >= 1 else None}


def today_pages(rid, slug, today=None):
    """CL47: the distinct pages of one book a reader has opened today (from room.log)."""
    today, seen = today or time.strftime("%Y-%m-%d"), set()
    p = DATA / "room.log"
    if p.exists():
        for line in p.read_text(encoding="utf-8").splitlines():
            if not line.startswith('{"t": "' + today) or rid not in line:
                continue
            try:
                e = json.loads(line)
            except ValueError:
                continue
            if e.get("event") == "page" and e.get("reader") == rid and e.get("book") == slug and isinstance(e.get("page"), int):
                seen.add(e["page"])
    return seen


def on_track(day, slug, page, pages_today, today=None):
    """CL47: today's share of a "Finish by" day is (time left now + time read today) over the days left, today
    counting, so it holds still while the reader reads. On track once today's reading reaches it."""
    g = goal_view(day, slug, page, today)
    if g["passed"]:
        return None
    w = page_words(slug)
    read = minutes(sum(w[k] for k in pages_today if 0 <= k < len(w))) if pages_today else 0
    share = -(-(g["left_min"] + read) // g["days"])
    # CL60: once today's share is met, tomorrow's: the time left now over the days left from tomorrow
    met = read >= share
    return {"date": day, "on_track": met, "more_min": max(0, share - read), "share_min": share, "read_min": read,
            "tomorrow_min": -(-g["left_min"] // (g["days"] - 1)) if met and g["days"] > 1 else None}


def recent_pace(rid):
    """CL56: a reader's minutes a reading day over the last 14 days (Your reading's own figures), or 0."""
    _, per_day, _, words = reading_days(rid)
    read_on = sum(1 for v in per_day.values() if v)
    return -(-minutes(words) // read_on) if read_on else 0


def suggest_day(slug, page, pace, today=None):
    """CL56: the first day that finishes the book from `page` at `pace` minutes a day (today counts), within a year.
    {date, per_day}, where per_day is CL45's own figure for that day; None without a pace."""
    if pace < 1:
        return None
    t0 = datetime.date.fromisoformat(today or time.strftime("%Y-%m-%d"))
    left = book_minutes_left(slug, min(max(0, page), ROOM.metas[slug]["pages"] - 1))
    n = min(max(1, -(-left // pace)), GOAL_MAX_DAYS + 1)
    day = (t0 + datetime.timedelta(days=n - 1)).isoformat()
    return {"date": day, "per_day": goal_view(day, slug, page, t0.isoformat())["per_day"]}


def export_marks(rid):
    """CL58: Your reading's "Finish by" marks (CL51) for "Download my data": the days a day ran, and the run."""
    days = reading_days(rid)[0]
    marks, summary = goal_marks(rid, load("goals.json", {}).get(rid, {}), days)
    return {"days": {d: v for d, v in marks.items() if v}, **summary}


def goal_marks(rid, goals, days):
    """CL51/CL57: for each day of the strip, the books whose "Finish by" share was met or missed that day
    ({"met": [titles], "missed": [titles]}, or None when no day ran), and the run of days:
    goal_met_days, goal_run_days, goal_streak (met days in a row back from today; today in progress doesn't break it)."""
    met = {d: {"met": [], "missed": []} for d in days}
    for b in ROOM.shelf:
        if b["slug"] in goals:
            for d, v in goal_days(rid, b["slug"], goals[b["slug"]], days).items():
                met[d]["met" if v["met"] else "missed"].append(b["title"])
    streak, today_s = 0, days[-1]
    for d in reversed(days):
        g = met[d]
        if g["met"] and not g["missed"]:
            streak += 1
        elif d != today_s or not (g["met"] or g["missed"]):
            break
    summary = {"goal_met_days": sum(1 for d in days if met[d]["met"] and not met[d]["missed"]),
               "goal_run_days": sum(1 for d in days if met[d]["met"] or met[d]["missed"]), "goal_streak": streak}
    return {d: (v if v["met"] or v["missed"] else None) for d, v in met.items()}, summary


def goal_days(rid, slug, day, days, today=None):
    """CL51: for each of `days` (the "Your reading" strip) from the day a "Finish by" day was set up to
    today and the day itself: did that day's reading of the book reach that day's share? The share is CL47's,
    seen from the end of that day: (time left from the place the reader ended the day at + time read that day)
    over the days left, that day counting. Today's entry is the reading page's own verdict. {day: {...}}.
    CL61: each day is judged by the day in force when it ended, so moving the day keeps the marks already made;
    clearing it starts afresh. A log line from before CL61 has no date, so nothing before it can be judged."""
    today = today or time.strftime("%Y-%m-%d")
    force, pages, last = {}, {}, {}  # force: the date it was set on -> the "Finish by" day from then on
    p = DATA / "room.log"
    if p.exists():
        for line in p.read_text(encoding="utf-8").splitlines():
            if rid not in line or slug not in line:
                continue
            try:
                e = json.loads(line)
            except ValueError:
                continue
            if e.get("reader") != rid or e.get("book") != slug:
                continue
            d = str(e.get("t", ""))[:10]
            if e.get("event") == "goal_set":
                if not e.get("date"):
                    force.clear()
                force[d] = e.get("date")
            elif e.get("event") in ("goal_cleared", "goal_finished"):
                force.clear()
            elif e.get("event") == "page" and isinstance(e.get("page"), int):
                pages.setdefault(d, set()).add(e["page"])
                last[d] = e["page"]
    w, top = page_words(slug), ROOM.metas[slug]["pages"] - 1
    force = force or {today: day}
    force[max(force)] = day  # what the room holds now
    out, ended = {}, sorted(last.items())
    for d in sorted(days):
        # where the reader ended day d: their last page that day, else where they ended the day before
        prior = [n for k, n in ended if k <= d]
        place = prior[-1] if prior else 0
        since = [k for k in force if k <= d]
        goal = force[max(since)] if since else None  # None: not set yet, or set before the log kept the date
        if not goal or d > today or d > goal:
            continue
        left = book_minutes_left(slug, min(max(0, place), top))
        seen = pages.get(d, set())
        read = minutes(sum(w[k] for k in seen if 0 <= k < len(w))) if seen else 0
        share = -(-(left + read) // ((datetime.date.fromisoformat(goal) - datetime.date.fromisoformat(d)).days + 1))
        out[d] = {"met": read >= share, "read_min": read, "share_min": share}
    return out


def finish_result(rid, slug, day, today=None):
    """CL52: a reader reached the last page of a book with a "Finish by" day: keep how it went (the day, the day
    they finished, how many days before it; negative = after), and clear the day. {date, on, days_before}."""
    on = today or time.strftime("%Y-%m-%d")
    res = {"date": day, "on": on,
           "days_before": (datetime.date.fromisoformat(day) - datetime.date.fromisoformat(on)).days}
    with LOCK:
        goals = load("goals.json", {})
        mine = goals.get(rid, {})
        mine.pop(slug, None)
        if not mine:
            goals.pop(rid, None)
        save("goals.json", goals)
        results = load("goal_results.json", {})
        results.setdefault(rid, {})[slug] = res
        save("goal_results.json", results)
    log("goal_finished", reader=rid, book=slug, days_before=res["days_before"])
    return res


def chapter_minutes_left(slug, n):
    """About how long from the top of page n to the end of its chapter."""
    raw, w = chapter_pages(slug), page_words(slug)
    return minutes(sum(w[k] for k in range(n, len(raw)) if raw[k] == raw[n]))


PULSE_WEEKS = 8


def pulse_over_time(events, today, weeks=PULSE_WEEKS):
    """CL31: is a book being read now? From (day "YYYY-MM-DD", reader, book) page events:
    readers active in the last 7 and 30 days (today included), overall and per book, and pages
    read in each of the last `weeks` weeks (oldest first; the last week ends today)."""
    t0 = datetime.date.fromisoformat(today)
    seen7, seen30, books = set(), set(), {}
    for day, reader, book in events:
        try:
            ago = (t0 - datetime.date.fromisoformat(day)).days
        except (TypeError, ValueError):
            continue
        if ago < 0:
            continue
        b = books.setdefault(book, {"r7": set(), "r30": set(), "weeks": [0] * weeks})
        if ago < 7:
            seen7.add(reader); b["r7"].add(reader)
        if ago < 30:
            seen30.add(reader); b["r30"].add(reader)
        if ago // 7 < weeks:
            b["weeks"][weeks - 1 - ago // 7] += 1
    starts = [(t0 - datetime.timedelta(days=7 * (weeks - 1 - i) + 6)).isoformat() for i in range(weeks)]
    return {"active7": len(seen7), "active30": len(seen30), "week_starts": starts,
            "books": {k: {"active7": len(v["r7"]), "active30": len(v["r30"]), "weeks": v["weeks"]} for k, v in books.items()}}


def finish_times(events, lasts, today):
    """CL36: how long a book takes readers. From (time "YYYY-MM-DD HH:MM:SS", reader, book, page) page
    events and each book's last page index: per book, readers whose first visit to the last page fell in
    the last 30 days (today included), and the median days from a reader's first page of the book to
    that first last-page visit, over every reader the log saw finish it."""
    first, done = {}, {}
    for t, reader, book, page in events:
        try:
            ts = datetime.datetime.strptime(t, "%Y-%m-%d %H:%M:%S")
        except (TypeError, ValueError):
            continue
        k = (reader, book)
        if k not in first or ts < first[k]:
            first[k] = ts
        if book in lasts and isinstance(page, int) and page >= lasts[book] and (k not in done or ts < done[k]):
            done[k] = ts
    t0 = datetime.date.fromisoformat(today)
    out = {}
    for (reader, book), end in done.items():
        b = out.setdefault(book, {"finished30": 0, "spans": []})
        if 0 <= (t0 - end.date()).days < 30:
            b["finished30"] += 1
        b["spans"].append((end - first[(reader, book)]).total_seconds() / 86400)
    res = {}
    for book, b in out.items():
        sp = sorted(b["spans"])
        mid = len(sp) // 2
        med = sp[mid] if len(sp) % 2 else (sp[mid - 1] + sp[mid]) / 2
        res[book] = {"finished30": b["finished30"], "finishers": len(sp), "median_days": round(med, 1)}
    return res


QUIET_DAYS = 14


def quiet_readers(events, lasts, today, days=QUIET_DAYS):
    """CL38: readers gone quiet on a book. From (time, reader, book, page) page events and each book's
    last page index: per book, readers whose latest page of it is `days` or more days before today and who
    never reached its last page, with their furthest page and the day they last read it (longest quiet first)."""
    latest, far = {}, {}
    for t, reader, book, page in events:
        if not isinstance(page, int):
            continue
        try:
            d = datetime.date.fromisoformat(str(t)[:10])
        except ValueError:
            continue
        k = (reader, book)
        latest[k] = max(latest.get(k, d), d)
        far[k] = max(far.get(k, -1), page)
    t0 = datetime.date.fromisoformat(today)
    out = {}
    for (reader, book), d in latest.items():
        if book not in lasts or far[(reader, book)] >= lasts[book] or (t0 - d).days < days:
            continue
        out.setdefault(book, []).append({"reader": reader, "furthest": far[(reader, book)], "last": d.isoformat(), "days": (t0 - d).days})
    for v in out.values():
        v.sort(key=lambda x: (-x["days"], x["reader"]))
    return out


def back_after_notes(notes, events):
    """CL44: per book, readers sent a "Gone quiet" note (CL42) and how many of them read a page of that
    book after it (the same second counts). `notes` are (time, book, [readers]) and `events` (time, reader, book, page) page events,
    times as "YYYY-MM-DD HH:MM:SS" (they sort as text). A reader's earliest note on a book counts."""
    first = {}
    for t, book, rids in notes:
        for r in rids if isinstance(rids, list) else []:
            k = (r, book)
            if k not in first or str(t) < first[k]:
                first[k] = str(t)
    back = set()
    for t, reader, book, _ in events:
        k = (reader, book)
        if k in first and str(t) >= first[k]:
            back.add(k)
    out = {}
    for (r, book) in first:
        o = out.setdefault(book, {"noted": 0, "back": 0})
        o["noted"] += 1
        o["back"] += (r, book) in back
    return out


FINISH_SOON_DAYS = 7    # CL49: the Pulse lists "Finish by" days falling within this many days (today counts)


def finishing_soon(timed, people, today):
    """CL49: per book, the readers whose "Finish by" day falls within FINISH_SOON_DAYS (today counts), not passed,
    book not finished, each with the day, the minutes a day it needs and whether today is on track (CL47's figures,
    from the pages of that book they opened today in room.log). Soonest day first."""
    seen = {}
    for t, rid, slug, page in timed:
        if t.startswith(today) and isinstance(page, int):
            seen.setdefault((rid, slug), set()).add(page)
    out, runs = {}, {}
    for rid, mine in load("goals.json", {}).items():
        if rid not in people:
            continue
        places = progress_of(rid)
        done = finished_at(rid, places)
        for slug, day in mine.items():
            if slug not in ROOM.metas or done.get(slug):
                continue
            pl = places.get(slug)
            at = min(pl["page"], ROOM.metas[slug]["pages"] - 1) if pl else 0
            g = goal_view(day, slug, at, today)
            if g["passed"] or g["days"] > FINISH_SOON_DAYS:
                continue
            tr = on_track(day, slug, at, seen.get((rid, slug), set()), today)
            if rid not in runs:  # CL59: the run of met days, as the reader's own strip counts it (CL51)
                live = {k: v for k, v in mine.items() if k in ROOM.metas and not done.get(k)}
                runs[rid] = goal_marks(rid, live, reading_days(rid)[0])[1]
            out.setdefault(slug, []).append({"reader": rid, "name": people[rid]["name"], "date": day, "days": g["days"],
                                             "per_day": g["per_day"], "left_min": g["left_min"], "page": at + 1 if pl else None,
                                             "on_track": tr["on_track"], "more_min": tr["more_min"], **runs[rid]})
    for v in out.values():
        v.sort(key=lambda x: (x["date"], x["name"]))
    return out


def goal_tally(results, goals, today, days=30):
    """CL55: per book, the "Finish by" days readers met and missed in the last `days` days (today included).
    A kept result (CL52) counts by the day the book was finished: met when on or before the day, missed after it.
    A day still set and not finished counts as missed once it has passed (within the same window)."""
    t0 = datetime.date.fromisoformat(today)
    out = {}
    ago = lambda d: (t0 - datetime.date.fromisoformat(d)).days
    for mine in results.values():
        for slug, r in mine.items():
            try:
                if not 0 <= ago(r["on"]) < days:
                    continue
            except (KeyError, TypeError, ValueError):
                continue
            b = out.setdefault(slug, {"met": 0, "missed": 0})
            b["met" if r.get("days_before", -1) >= 0 else "missed"] += 1
    for mine in goals.values():
        for slug, day in mine.items():
            try:
                if not 1 <= ago(day) <= days:  # passed (yesterday or before), within the window
                    continue
            except (TypeError, ValueError):
                continue
            out.setdefault(slug, {"met": 0, "missed": 0})["missed"] += 1
    return out


QUOTED_TOP = 5  # CL92: the most quoted pages listed per book on the Pulse


def most_quoted(cards_by_reader, pages_by_book, people, top=QUOTED_TOP):
    """CL92: per book, the pages readers make quote cards from: total cards and readers, and the top pages
    ({page (0-based), cards, readers}), most cards first, then the earlier page. From where the room keeps each
    card (book, page), never its words. Cards on a page the book no longer has, or by a reader no longer on the
    desk, are left out. Pure."""
    per = {}
    for rid, cards in (cards_by_reader or {}).items():
        if rid not in people or not isinstance(cards, list):
            continue
        for c in cards:
            if not isinstance(c, dict):
                continue
            slug, n = c.get("book"), c.get("page")
            if slug not in pages_by_book or not isinstance(n, int) or isinstance(n, bool) or not 0 <= n < pages_by_book[slug]:
                continue
            per.setdefault(slug, {}).setdefault(n, []).append(rid)
    out = {}
    for slug, pages in per.items():
        ranked = sorted(pages.items(), key=lambda kv: (-len(kv[1]), kv[0]))[:top]
        out[slug] = {"cards": sum(len(v) for v in pages.values()), "readers": len({r for v in pages.values() for r in v}),
                     "pages": [{"page": n, "cards": len(v), "readers": len(set(v))} for n, v in ranked]}
    return out


def pulse():
    """Where signed-in readers stop: each reader's furthest page per book (from room.log),
    counted by chapter; and (CL31) who is reading now and pages per week.
    Free-sample visitors aren't counted: they can't be told apart."""
    far, events, timed, qnotes = {}, [], [], []
    p = DATA / "room.log"
    if p.exists():
        for line in p.read_text(encoding="utf-8").splitlines():
            try:
                e = json.loads(line)
            except ValueError:
                continue
            if e.get("event") == "reader_note_set_quiet" and e.get("book") in ROOM.metas:  # CL44
                qnotes.append((str(e.get("t", "")), e["book"], e.get("readers")))
                continue
            if e.get("event") != "page" or e.get("reader") in (None, "public") or e.get("book") not in ROOM.metas:
                continue
            k = (e["reader"], e["book"])
            far[k] = max(far.get(k, -1), int(e.get("page", 0)))
            events.append((str(e.get("t", ""))[:10], e["reader"], e["book"]))
            timed.append((str(e.get("t", "")), e["reader"], e["book"], e.get("page")))
    now = pulse_over_time(events, time.strftime("%Y-%m-%d"))
    lasts = {b["slug"]: b["pages"] - 1 for b in ROOM.shelf}
    took = finish_times(timed, lasts, time.strftime("%Y-%m-%d"))
    quiet = quiet_readers(timed, lasts, time.strftime("%Y-%m-%d"))
    returns = back_after_notes(qnotes, timed)
    people = load("readers.json", {})
    finishing = finishing_soon(timed, people, time.strftime("%Y-%m-%d"))
    tally = goal_tally(load("goal_results.json", {}), load("goals.json", {}), time.strftime("%Y-%m-%d"))  # CL55
    quoted = most_quoted(load("quotes.json", {}), {b["slug"]: b["pages"] for b in ROOM.shelf}, people)  # CL92
    out = []
    for b in ROOM.shelf:
        slug, last = b["slug"], b["pages"] - 1
        raw = chapter_pages(slug)
        pos = {c: i for i, c in enumerate(sorted(set(raw)))}  # a chapter with no pages has no title on the shelf
        chs = [pos[c] for c in raw]
        titles = b["chapters"]
        stopped, reached = [0] * len(titles), [0] * len(titles)
        finished = 0
        mine = [min(v, last) for (r, s), v in far.items() if s == slug]
        for v in mine:
            if v >= last:
                finished += 1
            else:
                stopped[chs[v]] += 1
            for c in range(chs[v] + 1):
                reached[c] += 1
        t = now["books"].get(slug, {"active7": 0, "active30": 0, "weeks": [0] * PULSE_WEEKS})
        out.append({"slug": slug, "title": b["title"], "author": b["author"], "readers": len(mine), "finished": finished,
                    "active7": t["active7"], "active30": t["active30"], "weeks": t["weeks"],
                    **took.get(slug, {"finished30": 0, "finishers": 0, "median_days": None}),
                    "notes_back": returns.get(slug, {"noted": 0, "back": 0}),
                    "quiet": [{"reader": q["reader"], "name": people[q["reader"]]["name"], "page": min(q["furthest"], last) + 1,
                               "chapter": titles[chs[min(q["furthest"], last)]] if chs[min(q["furthest"], last)] < len(titles) else "",
                               "last": q["last"], "days": q["days"]}
                              for q in quiet.get(slug, []) if q["reader"] in people],
                    "finishing": finishing.get(slug, []),
                    "finish_by_30": tally.get(slug, {"met": 0, "missed": 0}),
                    "quoted": {**quoted[slug], "pages": [{**q, "page": q["page"] + 1, "chapter": titles[chs[q["page"]]] if chs[q["page"]] < len(titles) else ""}
                                                         for q in quoted[slug]["pages"]]} if slug in quoted else None,
                    "chapters": [{"title": t, "stopped": stopped[i], "reached": reached[i]} for i, t in enumerate(titles)]})
    return {"books": out, "active7": now["active7"], "active30": now["active30"], "week_starts": now["week_starts"]}


def public_font(ip):
    return int(hashlib.sha256(ip.encode()).hexdigest(), 16) % FONT_POOL


# ---------- tracing ----------------------------------------------------------

def trace(text):
    """Find which reader's copy a leaked passage came from."""
    text = text.strip()
    if len(text.split()) < 8:
        return {"message": "Paste at least a few sentences.", "matches": []}
    candidates = [text] + ["".join({v: k for k, v in p.items()}.get(c, c) for c in text) for p in ROOM.perms]
    best = None
    for cand in candidates:
        hit = locate(cand)
        if hit and (not best or hit["aligned"] > best["aligned"]):
            best = hit
    if not best:
        return {"message": "This passage doesn't match any page in the room.", "matches": []}
    obs, obs_all = best["obs"], best["obs_all"]
    nbsp_seen = any(v == 1 for kind, _site, v in obs_all if kind == "s")
    use = [o for o in obs if o[0] == "w" or nbsp_seen]
    use_all = [o for o in obs_all if o[0] == "w" or nbsp_seen]
    note = "" if nbsp_seen else "The spaces look retyped or cleaned, so only the word marks count. "
    if not use and not use_all:
        return {"message": note + f"Found the passage on page {best['n'] + 1}, but it holds no marks to read.",
                "matches": []}
    rs = readers()
    people = [("public", "Free sample readers", PUBLIC_CODE, False)] + [
        (k, v["name"], v["code"], bool(v.get("accessible"))) for k, v in rs.items()]
    scores = []
    for rid, name, code, every in people:
        # a reader in accessible mode has a mark at every space, so read them all
        mine = use_all if every else use
        agree = sum(1 for kind, site, v in mine if marks.bit(ROOM.mark_key, code, best["page_id"], site) == v)
        scores.append({"id": rid, "name": name, "code": f"{code:04d}", "agree": agree, "of": len(mine)})
    fits = lambda x: x["of"] > 0 and x["agree"] == x["of"]
    scores.sort(key=lambda s: (-fits(s), -s["agree"] / max(1, s["of"]), -s["of"]))
    top = scores[0]
    alone = fits(top) and sum(1 for x in scores if fits(x)) == 1
    if alone and top["of"] >= 12:
        verdict = f"{top['name']} fits every mark, and the chance of that by luck is below 1 in 4,000."
    elif alone:
        verdict = (f"{top['name']} fits all {top['of']} marks, but that's too few to be sure. "
                   "A longer passage will settle it.")
    else:
        verdict = "No single reader fits every mark yet. A longer passage will narrow it."
    return {"message": note + f"Found on page {best['n'] + 1} of {best['title']}. {top['of']} marks read. " + verdict,
            "matches": scores[:5]}


def locate(text):
    toks = text.replace("\n", " ").split(" ")
    words, spaces = [], []
    for t in toks:
        if not t:
            continue
        # split on no-break spaces but remember them
        sub = t.split(marks.NBSP)
        for k, piece in enumerate(sub):
            if piece:
                words.append(piece)
                spaces.append(1 if k < len(sub) - 1 else 0)
    if len(words) < 8:
        return None
    for meta in ROOM.shelf:
        sw = ROOM.swaps[meta["slug"]]
        canon = [sw.canon(marks.split_word(w)[1]) for w in words]
        for n in range(meta["pages"]):
            pid = f"{meta['slug']}:{n}"
            if pid not in ROOM.words:
                pw0 = marks.page_words(ROOM.page(meta["slug"], n)["paras"])
                ROOM.words[pid] = (pw0, [sw.canon(marks.split_word(w)[1]) for w, _ in pw0])
            pw, pcanon = ROOM.words[pid]
            if canon[0] not in pcanon:
                continue
            for start in range(len(pcanon) - 5):
                if pcanon[start:start + 6] != canon[:6]:
                    continue
                obs, obs_all, j = [], [], 0
                while j < len(words) and start + j < len(pw) and pcanon[start + j] == canon[j]:
                    w = marks.split_word(words[j])[1]
                    hit = sw.find(w)
                    if hit:
                        # which swap site is this? count twins before it on the page
                        site = sum(1 for x, _ in pw[:start + j] if sw.find(marks.split_word(x)[1]))
                        obs.append(("w", f"w{site}", hit[1]))
                        obs_all.append(("w", f"w{site}", hit[1]))
                    after = pw[start + j][1]
                    if j < len(words) - 1 and after is not None:
                        obs_all.append(("s", f"s{after}", spaces[j]))
                        if marks.is_space_site(ROOM.mark_key, f"{meta['slug']}:{n}", after):
                            obs.append(("s", f"s{after}", spaces[j]))
                    j += 1
                if j >= 8:
                    return {"n": n, "title": meta["title"], "page_id": f"{meta['slug']}:{n}", "aligned": j, "obs": obs,
                            "obs_all": obs_all}
    return None


# ---------- command line -----------------------------------------------------

def add_reader(name, email, pw):
    name, email = name.strip(), email.strip().lower()
    if not name or "@" not in email or len(pw) < 8:
        return "Give a name, an email and a password of at least 8 characters."
    with LOCK:
        rs = readers()
        if any(r["email"] == email for r in rs.values()):
            return "That email already has an account."
        used = {r["code"] for r in rs.values()} | {PUBLIC_CODE}
        code = next(c for c in iter(lambda: secrets.randbelow(4095) + 1, None) if c not in used)
        rid = secrets.token_hex(4)
        rs[rid] = {"name": name, "email": email, "pw": hash_pw(pw), "code": code,
                   "status": "active", "devices": [], "session": None}
        save("readers.json", rs)
    return f"Added {name} with reader mark {code:04d}."


def backup(folder, with_key=False):
    """A dated zip of data/. The master key stays out unless asked for: a backup with
    the key can open every page, so it belongs offline (see DEPLOY.md)."""
    import zipfile
    if not DATA.exists():
        return "There's no data/ folder to back up yet."
    folder.mkdir(parents=True, exist_ok=True)
    name = folder / f"chainline-backup-{time.strftime('%Y%m%d-%H%M%S')}{'-WITH-KEY' if with_key else ''}.zip"
    n = 0
    with LOCK, zipfile.ZipFile(name, "w", zipfile.ZIP_DEFLATED) as z:
        for p in sorted(DATA.rglob("*")):
            rel = p.relative_to(DATA)
            if p.is_dir() or p.suffix == ".tmp" or (rel.parts[0] == "keys" and not with_key):
                continue
            z.write(p, "data/" + rel.as_posix())
            n += 1
    try:
        os.chmod(name, 0o600)
    except OSError:
        pass
    # CL88: a small note for the desk (when, how many files, how big; nothing about readers)
    with LOCK:
        save("backup.json", {"at": int(time.time()), "files": n, "bytes": name.stat().st_size,
                             "with_key": bool(with_key), "name": name.name})
    return f"Backed up {n} files to {name}" + ("" if with_key else " (without the master key).")


BACKUP_STALE_DAYS = 2


def backup_status(now=None):
    """CL88: the desk's backup line. The newest backup this room made, and whether it is too old."""
    now = now or time.time()
    b = load("backup.json", None)
    if not isinstance(b, dict) or not isinstance(b.get("at"), int):
        return {"last": None, "stale": True, "days": BACKUP_STALE_DAYS}
    last = {k: b[k] for k in ("at", "files", "bytes", "with_key") if k in b}
    ck = b.get("checked")  # CL89: set by check-backup on this same zip; a newer backup starts without it
    checked = {"at": ck["at"], "ok": bool(ck.get("ok"))} if isinstance(ck, dict) and isinstance(ck.get("at"), int) else None
    rm = ck.get("room") if checked else None  # CL94: whether the room had moved on since that check's backup
    if checked and isinstance(rm, dict) and isinstance(rm.get("moved"), bool):
        checked["room"] = {k: rm[k] for k in ROOM_NOTE_KEYS if k in rm and isinstance(rm[k], (bool, int))}
    return {"last": last, "checked": checked,
            "stale": now - b["at"] > BACKUP_STALE_DAYS * 86400, "days": BACKUP_STALE_DAYS}


ROOM_NOTE_KEYS = ("moved", "readers_added", "readers_gone", "places", "log_lines", "quotes", "books_changed")


def record_check(src, ok, room=None):
    """CL89: when check-backup has just checked the newest backup this room made (same file name and
    size as the note backup wrote), note when and whether it restores, for the desk. Nothing else is
    kept: no reader data, no paths. Any other zip (an older backup, one from another room) changes
    nothing. Returns True when the note was updated."""
    src = Path(src)
    b = load("backup.json", None) if DATA.exists() else None
    if not isinstance(b, dict) or not src.is_file() or src.name != b.get("name") or src.stat().st_size != b.get("bytes"):
        return False
    with LOCK:
        ck = {"at": int(time.time()), "ok": bool(ok)}
        if isinstance(room, dict):  # CL94: whether the room had moved on since, counts only
            ck["room"] = {k: (bool(v) if k == "moved" else int(v)) for k, v in room.items()
                          if k in ROOM_NOTE_KEYS and isinstance(v, (bool, int))}
        save("backup.json", {**b, "checked": ck})
    return True


def check_backup(src, key_file=None, against_room=False, report=None):
    """CL86: prove a backup can be restored. Opens the zip in a temporary folder (the live data/ is
    never read or written) and says what it holds. With the key (in the zip, or --key <file>) it also
    unlocks the first page of every book, to show the key and the pages belong together. Returns
    (ok, lines); no reader names, emails or book text are printed. With against_room, a dict given as
    report gets report["room"] = room_note(...) for the desk (CL94)."""
    import tempfile
    import zipfile
    src = Path(src)
    if not src.is_file():
        return False, [f"There's no file at {src}."]
    try:
        z = zipfile.ZipFile(src)
    except (zipfile.BadZipFile, OSError):
        return False, ["This isn't a readable zip, so it can't be restored. Use another backup."]
    with z:
        names = [n for n in z.namelist() if not n.endswith("/")]
        if not names or any(not n.startswith("data/") or ".." in Path(n).parts or n.startswith("/") for n in names):
            return False, ["This zip isn't a Chainline backup: everything in one sits under data/."]
        if sum(z.getinfo(n).file_size for n in names) > 4_000_000_000:
            return False, ["This zip is too large to be a Chainline backup."]
        try:
            bad = z.testzip()
        except Exception:  # zlib errors, cut-short files: any of them means the zip doesn't read back
            bad = "a file in it"
        if bad:
            return False, [f"This backup is damaged ({bad} doesn't read back whole), so it can't be restored. Use another backup."]
        tmp = Path(tempfile.mkdtemp(prefix="chainline-check-"))
        try:
            z.extractall(tmp)
            ok, lines = _check_backup_folder(tmp / "data", key_file)
            if against_room:  # CL93: and the room as it stands, read only
                d = room_diff(tmp / "data", DATA)
                lines += compare_backup_with_room(tmp / "data", DATA, d)
                if report is not None:
                    report["room"] = room_note(d)
            return ok, lines
        except Exception as e:  # damaged while unpacking
            return False, [f"This backup is damaged ({type(e).__name__}), so it can't be restored. Use another backup."]
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


def _check_backup_folder(d, key_file):
    lines, ok = [], True

    def js(name, default):
        f = d / name
        if not f.exists():
            return default
        try:
            return json.loads(f.read_text(encoding="utf-8"))
        except ValueError:
            nonlocal ok
            ok = False
            lines.append(f"  ✗ {name} is in the backup but doesn't read: it can't be restored as it is.")
            return default
    plural = lambda n, w: f"{n:,} {w}{'' if n == 1 else 's'}"
    readers = js("readers.json", None)
    shelf = js("shelf.json", None)
    progress = js("progress.json", {})
    if readers is None or shelf is None:
        missing = [n for n, v in (("readers.json", readers), ("shelf.json", shelf)) if v is None]
        ok = False
        lines.append(f"  ✗ The backup has no {' or '.join(missing)}, so the room can't open from it.")
    readers = readers if isinstance(readers, dict) else {}
    shelf = shelf if isinstance(shelf, list) else []
    active = sum(1 for r in readers.values() if isinstance(r, dict) and r.get("status", "active") == "active")
    places = sum(len(v) for v in progress.values() if isinstance(v, dict)) if isinstance(progress, dict) else 0
    log = d / "room.log"
    log_lines = sum(1 for _ in log.open(encoding="utf-8", errors="replace")) if log.exists() else 0
    lines.append(f"  Readers: {readers and len(readers) or 0} ({active} active); reading places kept: {places:,}; "
                 f"activity log: {plural(log_lines, 'line')}.")
    lines.append(f"  Desk password: {'set' if (d / 'desk.json').exists() else 'not in the backup (run setup again after restoring)'}.")
    books = []
    for b in shelf:
        slug = b.get("slug") if isinstance(b, dict) else None
        if not slug:
            continue
        n = len(list((d / "books" / slug).glob("*.bin"))) if (d / "books" / slug).is_dir() else 0
        books.append((slug, b.get("pages"), n))
    short = [s for s, want, n in books if isinstance(want, int) and n != want]
    lines.append(f"  Books: {len(books)}, locked pages: {sum(n for _, _, n in books):,}"
                 + (f" (missing pages in: {', '.join(short)})" if short else "") + ".")
    if short:
        ok = False
    fonts = len(list((d / "fonts").glob("room*.ttf"))) if (d / "fonts").is_dir() else 0
    lines.append(f"  Reading fonts: {fonts}" + ("" if fonts >= FONT_POOL else
                 " (rebuild them after restoring: python lab/prepare.py)") + ".")
    key = None
    kf = d / "keys" / "master.key"
    if kf.exists():
        key, where = kf.read_bytes(), "in this backup"
    elif key_file:
        try:
            key, where = Path(key_file).read_bytes(), "from the file you gave"
        except OSError:
            ok = False
            lines.append(f"  ✗ The key file {key_file} can't be read.")
    if key is None:
        if not key_file:
            lines.append("  Master key: not in this backup (as it should be for nightly backups). To restore, use "
                         "restore <zip> --key <your offline master.key>; to prove the key fits, run this again with --key <file>.")
    else:
        bad = []
        for slug, _, n in books:
            if not n:
                continue
            blob = (d / "books" / slug / "0000.bin").read_bytes()
            try:
                AESGCM(derive(key, f"book:{slug}")).decrypt(blob[:12], blob[12:], f"{slug}:0".encode())
            except Exception:  # wrong key or a damaged page
                bad.append(slug)
        if bad:
            ok = False
            lines.append(f"  ✗ Master key {where} doesn't unlock the pages of: {', '.join(bad)}. It isn't this room's key.")
        else:
            lines.append(f"  Master key {where}: it unlocks the first page of every book.")
    lines.insert(0, "This backup can be restored." if ok else "This backup can't be restored as it is.")
    return ok, lines


def _room_counts(d):
    """CL93: what a data/ folder holds, in counts only: readers (ids), reading places, log lines, quote cards,
    and each book's pages. Read only; a file that doesn't read counts as empty."""
    def js(name, default):
        try:
            v = json.loads((d / name).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return default
        return v if isinstance(v, type(default)) else default
    readers, progress, quotes, shelf = js("readers.json", {}), js("progress.json", {}), js("quotes.json", {}), js("shelf.json", [])
    log = d / "room.log"
    try:
        log_n = sum(1 for _ in log.open(encoding="utf-8", errors="replace")) if log.exists() else 0
    except OSError:
        log_n = 0
    return {"readers": set(readers), "places": sum(len(v) for v in progress.values() if isinstance(v, dict)),
            "log": log_n, "quotes": sum(len(v) for v in quotes.values() if isinstance(v, list)),
            "books": {b["slug"]: b.get("pages") for b in shelf if isinstance(b, dict) and isinstance(b.get("slug"), str)}}


def room_diff(then_dir, now_dir):
    """CL93/CL94: the backup against the room as it stands, as counts only (no names, emails or book
    text). None when the room has no data yet."""
    if not (now_dir / "readers.json").exists() and not (now_dir / "shelf.json").exists():
        return None
    a, b = _room_counts(then_dir), _room_counts(now_dir)
    new_books = sorted(set(b["books"]) - set(a["books"]))
    old_books = sorted(set(a["books"]) - set(b["books"]))
    paged = [s for s in sorted(set(a["books"]) & set(b["books"])) if a["books"][s] != b["books"][s]]
    d = {"then": a, "now": b, "added": len(b["readers"] - a["readers"]), "gone": len(a["readers"] - b["readers"]),
         "new_books": new_books, "old_books": old_books, "paged": paged}
    d["moved"] = bool(d["added"] or d["gone"] or a["places"] != b["places"] or a["log"] != b["log"]
                      or a["quotes"] != b["quotes"] or new_books or old_books or paged)
    return d


def room_note(d):
    """CL94: what the desk keeps of a comparison: yes/no and counts only, never names or slugs."""
    if d is None:
        return None
    a, b = d["then"], d["now"]
    return {"moved": d["moved"], "readers_added": d["added"], "readers_gone": d["gone"],
            "places": b["places"] - a["places"], "log_lines": b["log"] - a["log"], "quotes": b["quotes"] - a["quotes"],
            "books_changed": len(d["new_books"]) + len(d["old_books"]) + len(d["paged"])}


def compare_backup_with_room(then_dir, now_dir, diff=None):
    """CL93: the backup against the room as it stands, in counts only (no names, emails or book text):
    readers added since or no longer in the room, reading places, log lines, quote cards, books and pages.
    Ends with whether the room has moved on since, so Itu knows to back up again."""
    d = diff if diff is not None else room_diff(then_dir, now_dir)
    if d is None:
        return ["  Against the room as it stands: this room has no data yet, so there is nothing to compare."]
    a, b = d["then"], d["now"]
    plural = lambda n, w: f"{n:,} {w}{'' if n == 1 else 's'}"
    out = ["  Against the room as it stands:",
           f"    Readers: then {len(a['readers']):,}, now {len(b['readers']):,} ({d['added']:,} added since, {d['gone']:,} no longer in the room).",
           f"    Reading places: then {a['places']:,}, now {b['places']:,} · activity log: then {plural(a['log'], 'line')}, now {b['log']:,} · "
           f"quote cards: then {a['quotes']:,}, now {b['quotes']:,}."]
    paged = [f"{s} {a['books'][s]} → {b['books'][s]}" for s in d["paged"]]
    book_line = f"    Books: then {len(a['books'])}, now {len(b['books'])}"
    extra = [x for x in (d["new_books"] and f"added since: {', '.join(d['new_books'])}",
                         d["old_books"] and f"no longer on the shelf: {', '.join(d['old_books'])}",
                         paged and f"pages changed: {', '.join(paged)}") if x]
    out.append(book_line + (f" ({'; '.join(extra)})" if extra else "") + ".")
    out.append("  The room has moved on since this backup: back up again to keep what has changed."
               if d["moved"] else "  The room hasn't changed since this backup.")
    return out


def restore(src, key_file=None):
    """CL87: the restore drill in one step. Checks the backup first (check_backup), then unpacks it into
    data/ only when this room has no data at all, and puts the key in place. It never overwrites or
    deletes anything: a room that already has a data/ folder with files in it is refused."""
    import tempfile
    import zipfile
    if DATA.exists() and any(p.is_file() for p in DATA.rglob("*")):
        return False, ["This room already has a data/ folder with files in it, so restore won't touch it.",
                       "Restore into a fresh copy of chainline/ (or move data/ aside yourself first)."]
    ok, lines = check_backup(src, key_file)
    if not ok:
        return False, lines + ["Nothing was restored."]
    with zipfile.ZipFile(src) as z:
        has_key = "data/keys/master.key" in z.namelist()
        if not has_key and not key_file:
            return False, lines + ["Nothing was restored: the room can't open its pages without the master key. "
                                   "Run this again with --key <your offline master.key>."]
        tmp = Path(tempfile.mkdtemp(prefix="chainline-restore-", dir=str(DATA.parent)))
        try:
            z.extractall(tmp)
            staged = tmp / "data"
            if not has_key:
                (staged / "keys").mkdir(parents=True, exist_ok=True)
                (staged / "keys" / "master.key").write_bytes(Path(key_file).read_bytes())
            try:
                os.chmod(staged / "keys" / "master.key", 0o600)
            except OSError:
                pass
            if DATA.exists():  # it holds only empty folders (checked above); rmdir can never remove a file
                for d in sorted((x for x in DATA.rglob("*") if x.is_dir()), key=lambda x: len(x.parts), reverse=True):
                    d.rmdir()
                DATA.rmdir()
            staged.rename(DATA)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    return True, lines + ["Restored into data/." + ("" if has_key else " The key you gave is in data/keys/master.key."),
                          "Next: python lab/server.py run, then sign in as a test reader, read a page, and trace it at the desk."]


def main():
    ap = argparse.ArgumentParser(description="Your private reading room.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("setup")
    a = sub.add_parser("add")
    a.add_argument("name")
    a.add_argument("email")
    a.add_argument("password")
    r = sub.add_parser("run")
    r.add_argument("--lan", action="store_true")
    r.add_argument("--port", type=int, default=PORT)
    r.add_argument("--proxy", action="store_true",
                   help="online, behind an HTTPS proxy on this machine (see DEPLOY.md): secure cookies, HSTS")
    bk = sub.add_parser("backup", help="zip data/ (readers, progress, logs, locked pages) into a folder")
    bk.add_argument("folder")
    bk.add_argument("--with-key", action="store_true", help="also include the master key (keep that zip offline)")
    ck = sub.add_parser("check-backup", help="prove a backup zip can be restored, without touching data/")
    ck.add_argument("zip")
    ck.add_argument("--key", help="your offline copy of master.key, to prove it unlocks this backup's pages")
    rs = sub.add_parser("restore", help="restore a backup zip into this room, only when it has no data yet")
    rs.add_argument("zip")
    rs.add_argument("--key", help="your offline copy of master.key, if the backup leaves it out")
    args = ap.parse_args()

    if args.cmd == "restore":
        ok, lines = restore(args.zip, args.key)
        print("\n".join(lines))
        sys.exit(0 if ok else 1)
    if args.cmd == "check-backup":
        rep = {}
        ok, lines = check_backup(args.zip, args.key, against_room=True, report=rep)
        if record_check(args.zip, ok, rep.get("room")):
            lines.append("This is the newest backup from this room: the desk now shows it as checked.")
        print("\n".join(lines))
        sys.exit(0 if ok else 1)
    if args.cmd == "backup":
        print(backup(Path(args.folder), args.with_key))
        return

    if not (DATA / "shelf.json").exists():
        sys.exit("Lock the books first: python lab/prepare.py")
    if args.cmd == "setup":
        pw = getpass.getpass("Choose a desk password (8+ characters): ")
        if len(pw) < 8:
            sys.exit("Too short.")
        save("desk.json", {"pw": hash_pw(pw)})
        print("Desk password set.")
        return
    if args.cmd == "add":
        print(add_reader(args.name, args.email, args.password))
        return
    global ROOM, BEHIND_PROXY
    ROOM = Room()
    BEHIND_PROXY = args.proxy
    if args.proxy and args.lan:
        sys.exit("Use --proxy (online, behind HTTPS) or --lan (home Wi-Fi), not both.")
    host = "0.0.0.0" if args.lan else "127.0.0.1"
    print(f"The room is open at http://127.0.0.1:{args.port}  (desk: /desk). Press Ctrl+C to close it.")
    if args.lan:
        print("Also open on your Wi-Fi. Only use this on a network you trust.")
    ThreadingHTTPServer((host, args.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
