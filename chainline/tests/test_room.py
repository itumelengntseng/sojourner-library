"""End-to-end check of Chainline on a placeholder book, in a throwaway copy.

    python chainline/tests/test_room.py            (from the repo root)
    python chainline/tests/test_room.py --books chainline/books   (your real shelf, also in a copy)
    python chainline/tests/test_room.py --shots some/folder        (also save 375px screenshots of each page)

It never touches chainline/data: keys and readers are made fresh in a temp folder.
"""
import csv
import http.cookiejar
import io
import json
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
REPO = HERE.parent
results = []
skipped = []
WELCOME = []  # an invite link for the browser check
ROOM_DIR = []  # CL103: the test room's folder, for reading room.log in the browser check
GLOSS_SAMPLE = "Sample meaning for the test only"
SHOTS = sys.argv[sys.argv.index("--shots") + 1] if "--shots" in sys.argv else None  # save page screenshots here


def check(name, ok, detail=""):
    results.append((name, ok))
    print(("PASS " if ok else "FAIL ") + name + (f"  ({detail})" if detail else ""))


def placeholder_edition(path, title="Placeholder Edition", count=3):
    """A clearly-labelled placeholder in the Library's edition format. Not prose."""
    twins = ["somebody", "someone", "anybody", "anyone", "toward"]
    chapters = []
    for c in range(1, count + 1):
        paras = []
        for p in range(1, 41):
            w = twins[(c + p) % len(twins)]
            paras.append(f"Placeholder paragraph {p} of chapter {c}. This line stands in for the "
                         f"manuscript, and {w} reading it should see plain words in a calm room, with "
                         f"spaces and twin words that mark each copy for the author's desk to trace.")
        chapters.append(f"## Placeholder chapter {c}\n\n" + "\n\n".join(paras))
    path.write_text(f'---\ntitle: "{title}"\nauthor: "Itumeleng Ntseng"\n'
                    f'exported: 2026-12-22T00:00:00.000Z\npart: shelved\nchapters: {count}\n---\n'
                    f"# {title}\n\n" + "\n\n".join(chapters) + "\n", encoding="utf-8")


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def axe_source():
    for p in (REPO / "library" / "node_modules" / "axe-core" / "axe.min.js",):
        if p.exists():
            return p.read_text(encoding="utf-8")
    return None


def pages_check(base, slug, b_pages):
    """The Plinth pages at phone width: no sideways scroll, axe clean.
    Needs Python Playwright and axe-core (library/node_modules, after npm ci)."""
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        skipped.append("page checks (no Playwright)")
        return
    axe = axe_source()
    if not axe:
        skipped.append("page checks (no axe-core: run npm ci in library/)")
        return
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={"width": 375, "height": 812}, bypass_csp=True, accept_downloads=True)
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: print("   page error:", e))
        pg.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())

        def look(path, name, ready=None):
            pg.goto(base + path, wait_until="networkidle")
            if ready:
                pg.wait_for_selector(ready, timeout=10000)
            wide = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            if wide > 0:
                culprits = pg.evaluate("""[...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1)
                    .slice(-3).map(e => e.tagName + '.' + e.className + '#' + e.id)""")
                print("   wider than the screen:", culprits)
            pg.add_script_tag(content=axe)
            res = pg.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']}))
                .violations.map(v => v.id + ' (' + v.nodes.length + ')')""")
            if SHOTS:
                pg.screenshot(path=str(Path(SHOTS) / (name.replace(" ", "-").replace("(", "").replace(")", "") + ".png")), full_page=True)
            check(f"{name} at 375px: no sideways scroll, axe clean", wide <= 0 and not res,
                  f"{wide}px over" if wide > 0 else ", ".join(res))
            # and on a computer screen
            pg.set_viewport_size({"width": 1280, "height": 900})
            wide2 = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            res2 = pg.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa']})).violations.map(v => v.id)""")
            pg.set_viewport_size({"width": 375, "height": 812})
            if wide2 > 0 or res2:
                check(f"{name} at 1280px", False, f"{wide2}px over, " + ", ".join(res2))

        look("/", "front room", ".work")
        pg.wait_for_selector("#notice:not([hidden])")
        check("the front room shows the author's note above the shelf", "Placeholder note from the test." in pg.inner_text("#notice"))
        n_fields = pg.evaluate("document.querySelectorAll('.shelf .field').length")
        check("the front room is the shelf, one colour field per book", n_fields >= 1)
        look(f"/book?b={slug}", "book page", ".decide")
        decisions = pg.evaluate("document.querySelectorAll('main .btn.go').length")
        below = pg.evaluate("(() => { const r = document.querySelector('.decide').getBoundingClientRect(); return r.bottom > innerHeight; })()")
        check("the book page holds one decision, on the first screen", decisions == 1 and not below,
              pg.inner_text(".decide"))
        look(f"/read?book={slug}", "reading page", ".text p:nth-child(2)")
        bg = pg.evaluate("getComputedStyle(document.body).backgroundColor")
        pg.click("#mode")
        day = pg.evaluate("getComputedStyle(document.body).backgroundColor")
        pg.click("#mode")
        night = pg.evaluate("getComputedStyle(document.body).backgroundColor")
        pg.click("#mode")
        check("the reading page turns paper, day and night", len({bg, day, night}) == 3 and pg.inner_text("#mode") == "Paper",
              f"{bg} / {day} / {night}")
        fs = lambda: pg.evaluate("getComputedStyle(document.querySelector('.text p')).fontSize")
        base_fs = fs()
        pg.click("#larger"); pg.click("#larger"); pg.click("#larger")
        big = fs()
        top_off = pg.is_disabled("#larger")
        wide_big = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        pg.reload(wait_until="networkidle")
        pg.wait_for_selector(".text p:nth-child(2)")
        pg.add_script_tag(content=axe)  # the reload dropped it; later checks use it
        kept = fs()
        for _ in range(4):
            pg.click("#smaller")
        small, bottom_off = fs(), pg.is_disabled("#smaller")
        pg.click("#larger")
        check("the reader sets the text size (16–26px); it's kept, with no sideways scroll at the largest",
              (base_fs, big, kept, small) == ("19px", "26px", "26px", "16px") and top_off and bottom_off and wide_big <= 0 and fs() == "19px",
              f"{base_fs} {big} {kept} {small} {wide_big}px over")
        # CL99: line spacing in three steps (Close, Standard, Open), kept in this browser; the page count stays
        lh = lambda: pg.evaluate("(() => { const p = document.querySelector('.text p'); return Math.round(parseFloat(getComputedStyle(p).lineHeight) / parseFloat(getComputedStyle(p).fontSize) * 100) / 100; })()")
        sp_where = pg.inner_text("#where")
        sp_base = (pg.inner_text("#spacing"), lh())
        pg.focus("#spacing"); pg.keyboard.press("Enter")
        sp_open = (pg.inner_text("#spacing"), lh(), pg.inner_text("#size"), pg.get_attribute("#spacing", "aria-label"))
        for _ in range(3):
            pg.click("#larger")
        sp_wide = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        sp_axe = pg.evaluate("""async () => (await axe.run('main', {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa']})).violations.map(v => v.id)""")
        pg.reload(wait_until="networkidle")
        pg.wait_for_selector(".text p:nth-child(2)")
        pg.add_script_tag(content=axe)
        sp_kept = (pg.inner_text("#spacing"), lh(), pg.inner_text("#where"), pg.evaluate("localStorage.getItem('spacing')"))
        pg.click("#spacing")
        sp_close = (pg.inner_text("#spacing"), lh())
        pg.click("#spacing")
        for _ in range(4):
            pg.click("#smaller")
        pg.click("#larger")
        check("the reader sets line spacing (Close, Standard, Open); it's kept in this browser, the page count stays, no sideways scroll at Open with the largest text (axe clean)",
              sp_base == ("Lines: Standard", 1.68) and sp_open == ("Lines: Open", 2.0, "Line spacing: Open", "Lines: Open. Change line spacing")
              and sp_wide <= 0 and not sp_axe and sp_kept == ("Lines: Open", 2.0, sp_where, "open")
              and sp_close == ("Lines: Close", 1.5) and pg.inner_text("#spacing") == "Lines: Standard" and fs() == "19px",
              f"{sp_base} {sp_open} {sp_wide} {sp_axe} {sp_kept} {sp_where!r} {sp_close}")
        if pg.query_selector(".text .gl"):
            pg.click(".text .gl")
            opened = pg.is_visible("#glossbox") and pg.evaluate("document.activeElement.id") == "gclose"
            res = pg.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
            pg.keyboard.press("Escape")
            check("tapping a marked word opens its meaning; Esc closes it", opened and not res and not pg.is_visible("#glossbox"),
                  ", ".join(res))
            if SHOTS:
                pg.click(".text .gl")
                pg.screenshot(path=str(Path(SHOTS) / "glossary.png"))
                pg.keyboard.press("Escape")
        pg.click("#toc")
        pg.wait_for_selector("#tocbox:not([hidden]) .tocitem")
        res = pg.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        items = pg.eval_on_selector_all(".tocitem", "els => els.map(e => [e.disabled, e.hasAttribute('aria-current')])")
        if SHOTS:
            pg.screenshot(path=str(Path(SHOTS) / "contents.png"))
        pg.keyboard.press("Escape")
        check("the contents drawer marks where you are and what needs signing in; Esc closes it",
              not res and items[:2] == [[False, True], [True, False]] and pg.is_hidden("#tocbox"), f"{items} {res}")
        left = pg.inner_text("#left")
        toc_tm = pg.eval_on_selector_all(".tocitem .tm", "els => els.map(e => e.textContent)")
        check("the reading page says how long is left in the chapter, and the contents give each chapter's minutes",
              left.startswith("About ") and left.endswith(" min left in this chapter")
              and toc_tm and all(" · about " in t and " min" in t for t in toc_tm), f"{left} | {toc_tm[:2]}")
        by = pg.inner_text("#by")
        check("the reading page names the author", by == "Itumeleng Ntseng", by)
        # CL95: Contents' "Go to page": a number goes straight there; a closed page says which chapter and why
        pg.click("#toc")
        pg.wait_for_selector("#tocbox:not([hidden]) .tocitem")
        gop_of = pg.inner_text("#gopof")
        pg.fill("#gopn", "abc"); pg.press("#gopn", "Enter")
        gop_bad = pg.inner_text("#gopmsg")
        pg.fill("#gopn", "9"); pg.press("#gopn", "Enter")
        gop_closed = pg.inner_text("#gopmsg")
        gop_axe = pg.evaluate("""async () => (await axe.run('#tocbox', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        gop_wide = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        gop_from = pg.inner_text("#where").split()[1]
        gop_hidden_before = pg.is_hidden("#backto")
        pg.fill("#gopn", "3"); pg.press("#gopn", "Enter")
        pg.wait_for_function("document.querySelector('#where').textContent.startsWith('Page 3 of')")
        gop_where = pg.inner_text("#where")
        check("Contents' Go to page goes straight to a page by number; a closed page says its chapter and why; a bad number says the range (axe clean, no sideways scroll at 375px)",
              gop_of.startswith("(1–") and gop_bad.startswith("Type a page number from 1 to ")
              and gop_closed == "Page 9 is in Placeholder chapter 2, which opens when you sign in."
              and gop_where.startswith("Page 3 of") and pg.is_hidden("#tocbox") and not gop_axe and gop_wide <= 0,
              f"{gop_of!r} {gop_bad!r} {gop_closed!r} {gop_where!r} {gop_axe} {gop_wide}")
        # CL96: after the jump, "Back to page N" returns to where the reader was; a page turned by hand lets it go
        pg.wait_for_selector("#backto:not([hidden]) #backtob")
        bt_label = pg.inner_text("#backtob")
        bt_axe = pg.evaluate("""async () => (await axe.run('main', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        bt_wide = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        pg.focus("#backtob"); pg.keyboard.press("Enter")
        pg.wait_for_function(f"document.querySelector('#where').textContent.startsWith('Page {gop_from} of')")
        bt_gone = pg.is_hidden("#backto")
        bt_focus = pg.evaluate("document.activeElement.id")
        pg.click("#toc"); pg.wait_for_selector("#tocbox:not([hidden]) .tocitem")
        pg.fill("#gopn", "3"); pg.press("#gopn", "Enter")
        pg.wait_for_selector("#backto:not([hidden]) #backtob")
        pg.click("#next")
        pg.wait_for_function("document.querySelector('#where').textContent.startsWith('Page 4 of')")
        bt_hand = pg.is_hidden("#backto")
        kept = pg.evaluate("Object.keys(localStorage).concat(Object.keys(sessionStorage)).filter(k => /back/i.test(k))")
        check("after a jump, Back to page N returns the reader there by keyboard and goes; a page turned by hand lets it go (kept in the page only; axe clean, no sideways scroll at 375px)",
              gop_hidden_before and bt_label == f"Back to page {gop_from}" and bt_gone and bt_focus == "toc"
              and bt_hand and not kept and not bt_axe and bt_wide <= 0,
              f"{gop_hidden_before} {bt_label!r} {gop_from} {bt_gone} {bt_focus} {bt_hand} {kept} {bt_axe} {bt_wide}")
        # CL97: on a touch screen, a tap on the page's right edge turns forward and on its left edge back;
        # a tap in the middle or a mouse click on the edge turns nothing
        tctx = browser.new_context(viewport={"width": 375, "height": 812}, has_touch=True, is_mobile=True, bypass_csp=True)
        tp = tctx.new_page()
        tp.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
        tp.goto(base + f"/read?book={slug}&p=2", wait_until="networkidle")
        tp.wait_for_function("document.querySelector('#where').textContent.startsWith('Page 2 of')", timeout=75000)
        tbox = tp.eval_on_selector("#text", "e => { const r = e.getBoundingClientRect(); return [r.top, Math.min(r.bottom, innerHeight)]; }")
        ty = (tbox[0] + tbox[1]) / 2
        tw = lambda: tp.inner_text("#where").split()[1]
        tp.touchscreen.tap(368, ty)
        tp.wait_for_function("document.querySelector('#where').textContent.startsWith('Page 3 of')", timeout=75000)
        t_next = tw()
        tp.touchscreen.tap(187, ty); tp.wait_for_timeout(500)
        t_mid = tw()
        tp.touchscreen.tap(6, ty)
        tp.wait_for_function("document.querySelector('#where').textContent.startsWith('Page 2 of')", timeout=75000)
        t_back = tw()
        tp.mouse.click(368, ty); tp.wait_for_timeout(500)
        t_mouse = tw()
        t_kept = tp.evaluate("Object.keys(sessionStorage)")
        tctx.close()
        check("on a touch screen a tap on the page's right edge turns forward and on its left edge back; the middle and a mouse click don't",
              (t_next, t_mid, t_back, t_mouse) == ("3", "3", "2", "2") and not t_kept, f"{t_next} {t_mid} {t_back} {t_mouse} {t_kept}")
        # CL98: "Keep the screen on" takes the browser's Screen Wake Lock, keeps the choice in this browser,
        # takes the lock again when the reader comes back to the tab, and says so where the browser can't
        fake_wake = """(() => { window.__wake = {req: 0, rel: 0, live: null}; window.__vis = 'visible';
          Object.defineProperty(document, 'visibilityState', {get: () => window.__vis, configurable: true});
          const wl = {request: async type => { if (type !== 'screen') throw new Error('type');
            window.__wake.req++; const t = new EventTarget(); t.released = false;
            t.release = async () => { if (t.released) return; t.released = true; window.__wake.rel++; t.dispatchEvent(new Event('release')); };
            window.__wake.live = t; return t; }};
          Object.defineProperty(Navigator.prototype, 'wakeLock', {get: () => wl, configurable: true}); })()"""
        wctx = browser.new_context(viewport={"width": 375, "height": 812}, bypass_csp=True)
        wctx.add_init_script(fake_wake)
        wp = wctx.new_page()
        sent = []
        wp.on("request", lambda r: sent.append(r.url + " " + (r.post_data or "")))
        wp.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
        wp.goto(base + f"/read?book={slug}&p=2", wait_until="networkidle")
        wp.wait_for_function("document.querySelector('#where').textContent.startsWith('Page 2 of')", timeout=75000)
        w_before = (wp.inner_text("#wake"), wp.get_attribute("#wake", "aria-pressed"), wp.evaluate("window.__wake.req"))
        wp.focus("#wake"); wp.keyboard.press("Enter")
        wp.wait_for_function("window.__wake.req === 1")
        w_on = (wp.inner_text("#wake"), wp.get_attribute("#wake", "aria-pressed"), wp.inner_text("#wakemsg"), wp.evaluate("localStorage.getItem('wake')"))
        wp.add_script_tag(content=axe)
        w_axe = wp.evaluate("""async () => (await axe.run('main', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        w_wide = wp.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        # QA133: the switch reads on day and night paper too
        for _ in range(2):
            wp.click("#mode")
            w_axe += wp.evaluate("""async () => (await axe.run('.wakerow', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id + ' ' + document.body.className)""")
        wp.click("#mode")
        # the tab is hidden (the browser lets go of the lock), then shown again: the lock is taken again
        wp.evaluate("window.__vis = 'hidden'; window.__wake.live.release(); document.dispatchEvent(new Event('visibilitychange'))")
        wp.evaluate("window.__vis = 'visible'; document.dispatchEvent(new Event('visibilitychange'))")
        wp.wait_for_function("window.__wake.req === 2")
        # the choice is kept in this browser: a new visit takes the lock by itself
        wp.reload(wait_until="networkidle")
        wp.wait_for_function("window.__wake.req === 1")
        w_kept = (wp.inner_text("#wake"), wp.get_attribute("#wake", "aria-pressed"))
        wp.click("#wake")
        wp.wait_for_function("window.__wake.rel === 1")
        w_off = (wp.inner_text("#wake"), wp.get_attribute("#wake", "aria-pressed"), wp.inner_text("#wakemsg"), wp.evaluate("localStorage.getItem('wake')"))
        w_sent = [u for u in sent if "wake" in u.lower()]
        wctx.close()
        nctx = browser.new_context(viewport={"width": 375, "height": 812}, bypass_csp=True)
        nctx.add_init_script("Object.defineProperty(Navigator.prototype, 'wakeLock', {get: () => undefined, configurable: true})")
        np_ = nctx.new_page()
        np_.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
        np_.goto(base + f"/read?book={slug}&p=2", wait_until="networkidle")
        np_.wait_for_function("document.querySelector('#where').textContent.startsWith('Page 2 of')", timeout=75000)
        np_.click("#wake")
        w_cant = (np_.inner_text("#wakemsg"), np_.get_attribute("#wake", "aria-pressed"), np_.evaluate("localStorage.getItem('wake')"))
        nctx.close()
        check("Keep the screen on takes the screen wake lock, again on coming back to the tab, keeps the choice in this browser and says so where it can't (keyboard, axe clean at 375px, nothing sent)",
              w_before == ("Keep the screen on", "false", 0)
              and w_on == ("Screen kept on", "true", "The screen stays on while this page is open.", "on")
              and not w_axe and w_wide <= 0 and w_kept == ("Screen kept on", "true")
              and w_off == ("Keep the screen on", "false", "The screen dims as usual.", "off")
              and not w_sent and w_cant == ("This browser can't keep the screen on.", "false", None),
              f"{w_before} {w_on} {w_axe} {w_wide} {w_kept} {w_off} {w_sent} {w_cant}")
        # CL101: the reading ruler sits behind the line clicked, moves with the arrow keys, keeps 4.5:1 on every paper,
        # isn't moved while quoting, goes with a turned page, and the choice is kept in this browser
        rctx = browser.new_context(viewport={"width": 375, "height": 812}, bypass_csp=True)
        rp = rctx.new_page()
        rp.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
        rp.goto(base + f"/read?book={slug}&p=2", wait_until="networkidle")
        rp.wait_for_function("document.querySelector('#where').textContent.startsWith('Page 2 of')", timeout=75000)
        r_before = (rp.inner_text("#rulerb"), rp.get_attribute("#rulerb", "aria-pressed"), rp.is_hidden("#ruler"))
        rp.focus("#rulerb"); rp.keyboard.press("Enter")
        r_on = (rp.inner_text("#rulerb"), rp.get_attribute("#rulerb", "aria-pressed"), rp.is_hidden("#ruler"))
        # the second line of the first paragraph
        rp.evaluate("window.scrollTo(0, 0)"); rp.wait_for_timeout(200)
        line2 = rp.evaluate("""(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#text p'));
            const q = [...r.getClientRects()].filter(x => x.height > 2); const tops = [...new Set(q.map(x => Math.round(x.top)))];
            const t = q.find(x => Math.round(x.top) === tops[1]); return [t.top + t.height / 2, tops.length]; })()""")
        rp.mouse.click(187, line2[0])
        band = lambda: rp.eval_on_selector("#ruler", "e => { const r = e.getBoundingClientRect(); return [r.top + scrollY, r.bottom + scrollY, !e.hidden]; }")
        r_click = band()
        on_line = r_click[2] and r_click[0] <= line2[0] + rp.evaluate('scrollY') <= r_click[1] and (r_click[1] - r_click[0]) < 60
        contrast = rp.evaluate("""(() => { const rgb = c => c.match(/\\d+/g).slice(0, 3).map(Number);
            const L = a => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(a[0]) + 0.7152 * f(a[1]) + 0.0722 * f(a[2]); };
            const x = L(rgb(getComputedStyle(document.querySelector('#ruler')).backgroundColor)), y = L(rgb(getComputedStyle(document.querySelector('#text p')).color));
            return Math.round((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) * 100) / 100; })()""")
        ratios = [contrast]
        bands = [rp.eval_on_selector("#ruler", "e => getComputedStyle(e).backgroundColor")]
        for _ in range(3):
            rp.click("#mode")
            ratios.append(rp.evaluate(contrast_js := """(() => { const rgb = c => c.match(/\\d+/g).slice(0, 3).map(Number);
            const L = a => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(a[0]) + 0.7152 * f(a[1]) + 0.0722 * f(a[2]); };
            const x = L(rgb(getComputedStyle(document.querySelector('#ruler')).backgroundColor)), y = L(rgb(getComputedStyle(document.querySelector('#text p')).color));
            return Math.round((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) * 100) / 100; })()"""))
            bands.append(rp.eval_on_selector("#ruler", "e => getComputedStyle(e).backgroundColor"))
        rp.mouse.move(5, 5); rp.focus("body"); rp.evaluate("document.activeElement.blur()")
        rp.keyboard.press("ArrowDown")
        r_down = band()
        rp.keyboard.press("ArrowUp")
        r_up = band()
        rp.click("#quote")
        rp.evaluate("window.scrollTo(0, 0)"); rp.wait_for_timeout(200)
        rp.mouse.click(187, line2[0] + 120)
        r_quoting = band()
        rp.click("#qcancel") if rp.is_visible("#qcancel") else rp.click("#quote")
        rp.add_script_tag(content=axe)
        r_axe = rp.evaluate("""async () => (await axe.run('main', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        r_wide = rp.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        rp.click("#next")
        rp.wait_for_function("document.querySelector('#where').textContent.startsWith('Page 3 of')", timeout=75000)
        r_turned = rp.is_hidden("#ruler")
        rp.reload(wait_until="networkidle")
        rp.wait_for_function("document.querySelector('#where').textContent.startsWith('Page ')", timeout=75000)
        r_kept = (rp.inner_text("#rulerb"), rp.evaluate("localStorage.getItem('ruler')"))
        rctx.close()
        check("the reading ruler sits behind the line clicked, moves a line with ↓/↑, keeps 4.5:1 on paper, day and night, isn't moved while quoting, goes with a turned page, and is kept in this browser (axe clean at 375px)",
              r_before == ("Reading ruler", "false", True) and r_on == ("Ruler on", "true", True) and line2[1] >= 3 and on_line
              and min(ratios) >= 4.5 and len(set(bands[:3])) == 3 and bands[3] == bands[0]
              and r_down[0] > r_click[0] + 10 and abs(r_up[0] - r_click[0]) < 1 and abs(r_quoting[0] - r_click[0]) < 1
              and not r_axe and r_wide <= 0 and r_turned and r_kept == ("Ruler on", "on"),
              f"{r_before} {r_on} {line2} {r_click} {ratios} {bands} {r_down} {r_up} {r_quoting} {r_axe} {r_wide} {r_turned} {r_kept}")
        # CL100: Full screen asks the browser for full screen and comes back; it's not shown where the browser can't
        fctx = browser.new_context(viewport={"width": 375, "height": 812}, bypass_csp=True)
        fp = fctx.new_page()
        fp.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
        fp.goto(base + f"/read?book={slug}&p=2", wait_until="networkidle")
        fp.wait_for_function("document.querySelector('#where').textContent.startsWith('Page 2 of')", timeout=75000)
        f_shown = fp.is_visible("#full") and fp.inner_text("#full") == "Full screen"
        fp.focus("#full"); fp.keyboard.press("Enter")
        fp.wait_for_function("!!document.fullscreenElement", timeout=10000)
        fp.wait_for_function("document.querySelector('#full').textContent === 'Leave full screen'")
        fp.add_script_tag(content=axe)
        f_axe = fp.evaluate("""async () => (await axe.run('main', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        f_wide = fp.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        f_focus = fp.evaluate("document.activeElement.id")
        fp.click("#full")
        fp.wait_for_function("!document.fullscreenElement && document.querySelector('#full').textContent === 'Full screen'", timeout=10000)
        f_back = fp.inner_text("#full")
        f_kept = fp.evaluate("Object.keys(localStorage).filter(k => /full/i.test(k))")
        fctx.close()
        gctx = browser.new_context(viewport={"width": 375, "height": 812}, bypass_csp=True)
        gctx.add_init_script("Object.defineProperty(Document.prototype, 'fullscreenEnabled', {get: () => false, configurable: true})")
        gp = gctx.new_page()
        gp.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
        gp.goto(base + f"/read?book={slug}&p=2", wait_until="networkidle")
        gp.wait_for_function("document.querySelector('#where').textContent.startsWith('Page 2 of')", timeout=75000)
        f_none = gp.is_hidden("#full")
        bm_visitor = gp.is_hidden("#bm")  # a hidden button stays hidden: a visitor (not signed in) has no Bookmark
        gctx.close()
        check("a visitor who isn't signed in sees no Bookmark button on the reading page", bm_visitor)
        check("Full screen takes the page full screen and back (keyboard, axe clean at 375px, not kept); not shown where the browser can't",
              f_shown and not f_axe and f_wide <= 0 and f_focus == "full" and f_back == "Full screen" and not f_kept and f_none,
              f"{f_shown} {f_axe} {f_wide} {f_focus} {f_back!r} {f_kept} {f_none}")
        look("/login", "sign-in page", "#f")
        look("/privacy", "privacy page", "main h1")
        if WELCOME:
            look(WELCOME[0], "welcome page", "#wf:not([hidden])")
            pg.fill("#wp", "pagereader1")
            pg.fill("#wp2", "pagereader1")
            with pg.expect_navigation(url=base + "/room"):
                pg.click("#wf button")
            check("an invited reader lands in their room", "Page Reader" in pg.inner_text("header"))
            pg.click("#out")
            pg.wait_for_selector("#who a[href^='/login']")
        pg.goto(base + "/login?next=/room", wait_until="networkidle")
        pg.fill("#email", "two@example.com")
        pg.fill("#pw", "testpass456")
        with pg.expect_navigation(url=base + "/room"):
            pg.click("#f button")
        # CL102: a signed-in reader's reading settings follow them: kept by the room, a device starts from them
        was_local = pg.evaluate("['paper', 'size', 'spacing', 'ruler'].map(k => localStorage.getItem(k))")
        post = lambda body: pg.evaluate("async b => { const r = await fetch('/api/settings', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(b)}); return [r.status, await r.json()]; }", body)
        st_bad = [post({"paper": "neon"})[0], post({"size": 20, "spacing": "wide", "ruler": "yes"})[0]]
        st_set = post({"paper": "night", "size": 23, "spacing": "open", "ruler": True, "other": "x"})  # as if from another device
        # no page is opened (that would move this reader's place and see the author's note, which later checks read)
        pg.route("**/api/page?*", lambda route: route.abort())
        pg.goto(base + f"/read?book={slug}&p=2", wait_until="networkidle")
        pg.wait_for_function("document.querySelector('#spacing').textContent === 'Lines: Open'", timeout=75000)
        st_here = pg.evaluate("[document.body.classList.contains('night'), getComputedStyle(document.querySelector('.text p')).fontSize, document.querySelector('#spacing').textContent, document.querySelector('#rulerb').textContent]")
        pg.click("#mode"); pg.click("#larger")
        # CL104: page width on a wide screen (not shown on a phone); only the look changes, so the page count stays
        w_phone = pg.is_visible("#widthb")
        pg.set_viewport_size({"width": 1280, "height": 900})
        w_where = pg.inner_text("#where")
        w_before = pg.evaluate("Math.round(document.querySelector('main.reader').getBoundingClientRect().width)")
        pg.focus("#widthb"); pg.keyboard.press("Enter")
        w_after = pg.evaluate("[Math.round(document.querySelector('main.reader').getBoundingClientRect().width), document.querySelector('#widthb').textContent, localStorage.getItem('width'), document.querySelector('#where').textContent]")
        pg.add_script_tag(content=axe)
        w_axe = pg.evaluate("async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']})).violations.map(v => v.id)")
        w_wide = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        pg.set_viewport_size({"width": 375, "height": 812})
        check("Width on the reading page: Standard → Wide on a wide screen (keyboard), kept in this browser; not shown on a phone (axe clean, no sideways scroll)",
              not w_phone and w_before == 640 and w_after[:3] == [780, "Width: Wide", "wide"] and w_after[3] == w_where and not w_axe and w_wide <= 0,
              f"{w_phone} {w_before} {w_after} {w_where!r} {w_axe} {w_wide}")
        pg.wait_for_timeout(900)
        st_kept = pg.evaluate("async () => (await (await fetch('/api/settings')).json()).settings")
        st_export = pg.evaluate("async () => (await (await fetch('/api/room/export')).json()).reading_settings")
        pg.unroute("**/api/page?*")
        post({"paper": "paper", "size": 19, "spacing": "standard", "ruler": False, "width": "standard"})
        pg.evaluate("w => ['paper', 'size', 'spacing', 'ruler'].forEach((k, i) => w[i] === null ? localStorage.removeItem(k) : localStorage.setItem(k, w[i]))", was_local)
        vis = urllib.request.Request(base + "/api/settings", data=b'{"paper": "day"}', headers={"Content-Type": "application/json"})
        try:
            st_visitor = urllib.request.urlopen(vis, timeout=10).status
        except urllib.error.HTTPError as e:
            st_visitor = e.code
        privacy = urllib.request.urlopen(base + "/privacy", timeout=10).read().decode()
        check("a signed-in reader's reading settings follow them: the room keeps paper, size, spacing and ruler (checked; nothing else), a device starts from them, a change is kept, it's in their data and on the privacy page; visitors keep theirs in the browser",
              st_bad == [400, 400] and st_set[0] == 200 and {k: st_set[1]["settings"].get(k) for k in ("paper", "size", "spacing", "ruler")} == {"paper": "night", "size": 23, "spacing": "open", "ruler": True} and "other" not in st_set[1]["settings"]
              and st_here == [True, "23px", "Lines: Open", "Ruler on"] and st_kept == {"paper": "paper", "size": 26, "spacing": "open", "ruler": True, "width": "wide"}
              and st_export == st_kept and st_visitor == 401 and "Your reading settings" in privacy,
              f"{st_bad} {st_set} {st_here} {st_kept} {st_export} {st_visitor}")
        # CL103: Your room shows the reading settings the room keeps, and resets them (here and on other devices)
        post({"paper": "night", "size": 23, "spacing": "open", "ruler": True, "width": "wide"})
        pg.goto(base + "/room", wait_until="networkidle")
        pg.wait_for_selector("#rsreset")
        rs_words = pg.inner_text("#rswords")
        pg.evaluate("localStorage.setItem('paper', 'night'); localStorage.setItem('size', '23')")
        log_was = (ROOM_DIR[0] / "data" / "room.log").read_text(encoding="utf-8").count("reading_settings_reset") if ROOM_DIR else 0
        pg.click("#rsreset")
        pg.wait_for_function("document.querySelector('#rsmsg').textContent.includes('defaults')")
        rs_after = [pg.inner_text("#rsmsg"), pg.evaluate("document.activeElement.id"), pg.query_selector("#rsreset") is None,
                    pg.evaluate("['paper', 'size', 'spacing', 'ruler', 'width'].map(k => localStorage.getItem(k))")]
        pg.add_script_tag(content=axe)
        rs_axe = pg.evaluate("async () => (await axe.run('#rsettings', {runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']})).violations.map(v => v.id)")
        rs_api = pg.evaluate("async () => await (await fetch('/api/settings')).json()")
        rs_export = pg.evaluate("async () => { const d = await (await fetch('/api/room/export')).json(); return [d.reading_settings, d.reading_settings_reset]; }")
        logged = [json.loads(x) for x in (ROOM_DIR[0] / "data" / "room.log").read_text(encoding="utf-8").splitlines() if "reading_settings_reset" in x] if ROOM_DIR else []
        # another device still holding Night and larger text drops them on opening a book, and puts nothing back in the room
        pg.evaluate("localStorage.setItem('paper', 'night'); localStorage.setItem('size', '23'); localStorage.setItem('ruler', 'on')")
        pg.route("**/api/page?*", lambda route: route.abort())
        pg.goto(base + f"/read?book={slug}&p=2", wait_until="networkidle")
        pg.wait_for_function("!document.body.classList.contains('night')", timeout=75000)
        pg.wait_for_timeout(900)
        rs_other = pg.evaluate("[getComputedStyle(document.querySelector('.text p')).fontSize, document.querySelector('#rulerb').textContent]")
        rs_still = pg.evaluate("async () => (await (await fetch('/api/settings')).json()).settings")
        pg.unroute("**/api/page?*")
        # CL105: Your room changes the reading settings there (keyboard), for every device and this browser
        pg.goto(base + "/room", wait_until="networkidle")
        pg.wait_for_selector("#rsform")
        ed_none = pg.query_selector("#rsreset") is None and pg.evaluate("[...document.querySelectorAll('#rsform select')].map(x => x.value)")
        pg.select_option("#rs-paper", "night"); pg.select_option("#rs-size", "21"); pg.select_option("#rs-spacing", "close"); pg.select_option("#rs-width", "narrow")
        pg.focus("#rs-ruler"); pg.keyboard.press("Space")
        pg.focus("#rsform button[type=submit]"); pg.keyboard.press("Enter")
        pg.wait_for_function("document.querySelector('#rsmsg').textContent.startsWith('Saved')")
        ed = [pg.inner_text("#rswords"), pg.evaluate("document.activeElement.id"),
              pg.evaluate("['paper', 'size', 'spacing', 'ruler', 'width'].map(k => localStorage.getItem(k))"),
              pg.evaluate("async () => (await (await fetch('/api/settings')).json()).settings"),
              pg.evaluate("async () => (await (await fetch('/api/room/export')).json()).reading_settings"),
              pg.evaluate("[document.querySelector('#rs-paper').value, document.querySelector('#rs-ruler').checked]")]
        pg.add_script_tag(content=axe)
        ed_axe = pg.evaluate("async () => (await axe.run('#rsettings', {runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']})).violations.map(v => v.id)")
        ed_wide = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        want = {"paper": "night", "size": 21, "spacing": "close", "ruler": True, "width": "narrow"}
        check("Your room changes the reading settings there (keyboard): kept by the room for every device, in this browser, in Download my data; axe clean, no sideways scroll at 375px",
              ed_none == ["paper", "19", "standard", "standard"] and ed[0] == "Night paper · Large text · Close lines · Narrow page · Ruler on" and ed[1] == "rsmsg"
              and ed[2] == ["night", "21", "close", "on", "narrow"] and ed[3] == want and ed[4] == want and ed[5] == ["night", True] and not ed_axe and ed_wide <= 0,
              f"{ed_none} {ed} {ed_axe} {ed_wide}")
        pg.evaluate("async () => fetch('/api/settings/reset', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'})")
        pg.evaluate("w => ['paper', 'size', 'spacing', 'ruler', 'width'].forEach((k, i) => w[i] === null || w[i] === undefined ? localStorage.removeItem(k) : localStorage.setItem(k, w[i]))", was_local)
        check("Your room shows the reading settings the room keeps and resets them to the defaults: cleared in the room, this browser and (on opening a book) other devices; logged without values; none in Download my data; axe clean",
              rs_words == "Night paper · Larger text · Open lines · Wide page · Ruler on" and "defaults" in rs_after[0] and rs_after[1] == "rsmsg" and rs_after[2]
              and rs_after[3] == [None, None, None, None, None] and not rs_axe and rs_api["settings"] is None and rs_api["reset"] is True
              and rs_export == [None, True] and len(logged) == log_was + 1 and set(logged[-1]) <= {"t", "event", "reader", "had"}
              and rs_other == ["19px", "Reading ruler"] and rs_still is None,
              f"{rs_words!r} {rs_after} {rs_axe} {rs_api} {rs_export} {logged[-1:]} {rs_other} {rs_still}")
        look("/room", "your room", "#notice:not([hidden])")
        fy = pg.inner_text("#foryou") if pg.query_selector("#foryou") else ""
        if SHOTS and pg.query_selector("#foryou"):
            pg.locator("#foryou").screenshot(path=str(Path(SHOTS) / "your-room-note-from-the-author.png"))
        check("Your room shows the author's note to this reader at the top, signed Itumeleng Ntseng",
              "A NOTE FOR YOU FROM THE AUTHOR" in fy.upper() and "Placeholder note for the second reader." in fy and "Itumeleng Ntseng" in fy, fy[:120])
        # CL41 in the browser: answer the note from Your room
        if pg.query_selector("#ansf"):
            pg.fill("#anstext", "Placeholder answer from the browser.")
            if SHOTS:
                pg.locator("#foryou").screenshot(path=str(Path(SHOTS) / "your-room-answer-the-author.png"))
            pg.click("#ansf button[type=submit]")
            pg.wait_for_selector("#ansdone")
        ans_msg = pg.inner_text("#ansmsg") if pg.query_selector("#ansmsg") else ""
        pg.reload(wait_until="networkidle")
        check("Your room answers the author's note once: the form goes, and stays gone after a reload",
              "with the author" in ans_msg and pg.query_selector("#ansf") is None and pg.query_selector("#ansdone") is not None, ans_msg)
        yr = pg.inner_text("#reading")
        bars = pg.evaluate("document.querySelectorAll('#reading .days li').length + 100 * document.querySelectorAll('#reading .strip span').length")
        check("Your room shows the reader's last 14 days as a strip (and a list for screen readers), with pages and minutes", bars == 1414 and " pages, about " in yr, yr[:80].replace("\n", " / "))
        hm_src = next(l for l in (HERE / "lab" / "static" / "room.js").read_text(encoding="utf-8").splitlines() if l.startswith("const hm ="))
        hms = pg.evaluate("(() => { " + hm_src + " return [hm(5), hm(65), hm(120)]; })()")
        no_left = pg.query_selector("#yours .left") is None  # this reader has finished both books
        check("Your room writes the time left in a book as minutes or hours (CL43); none for finished books", hms == ["5 min", "1 h 5 min", "2 h"] and no_left, str(hms))
        fin = pg.inner_text("#finished") if pg.query_selector("#finished") else ""
        again = pg.get_attribute("#finished a.btn", "href") if fin else ""
        check("Your room shows the Finished shelf, each book with its day and 'Read again'",
              "finished · 2 books" in fin.lower() and fin.count("Finished on") == 2 and "Itumeleng Ntseng" in fin and again.endswith("&p=1"),
              fin.replace("\n", " / ")[:140])
        # CL106: each finished book says how it was read, matching the room's figures and Download my data
        hr_api = pg.evaluate("async () => (await (await fetch('/api/room')).json()).books.filter(b => b.finished).map(b => b.how_read)")
        hr_exp = pg.evaluate("async () => (await (await fetch('/api/room/export')).json()).how_you_read_finished_books")
        hr_txt = pg.eval_on_selector_all("#finished .howread", "els => els.map(e => e.textContent)")
        hr_ok = len(hr_api) == 2 and all(h and h["days"] >= 1 and 1 <= h["pages"] and h["minutes"] >= 1 for h in hr_api) and len(hr_txt) == 2 \
            and sorted(t.split(" · about ")[0] for t in hr_txt) == sorted(("Read in one day" if h["days"] == 1 else f"Read over {h['days']} days") + f" · {h['pages']} page" + ("" if h["pages"] == 1 else "s") for h in hr_api) \
            and sorted(hr_exp.values(), key=json.dumps) == sorted(hr_api, key=json.dumps)
        check("Your room's Finished list says how each book was read (days, pages, about how long), as in Download my data", hr_ok, f"{hr_api} {hr_txt} {hr_exp}")
        # CL30: the front shelf says where this reader is in each book
        look("/", "front room, signed in", ".work .where")
        marks = pg.eval_on_selector_all(".shelf .work", "els => els.map(e => (e.querySelector('.where') || {}).textContent || '')")
        rules = pg.evaluate("""() => [
          chainline.whereMark({page: 4, pct: 42, finished: null, new_chapters: 0, holding: {kind: 'open', open: true}}),
          chainline.whereMark({page: 4, pct: 42, finished: null, new_chapters: 2, holding: {kind: 'own', open: true}}),
          chainline.whereMark({page: 9, pct: 100, finished: 0, new_chapters: 0, holding: {kind: 'open', open: true}}),
          chainline.whereMark({page: 9, pct: 90, finished: 1766400000, new_chapters: 1, holding: {kind: 'open', open: true}}),
          chainline.whereMark({page: null, pct: 0, finished: null, new_chapters: 0, holding: {kind: 'none', open: false, label: 'Chapter one only'}}),
          chainline.whereMark({page: 3, pct: 30, finished: null, new_chapters: 0, holding: {kind: 'ended', open: false, label: 'Borrow ended 2026-12-01'}}),
          chainline.whereMark({page: null, pct: 0, finished: null, new_chapters: 0, holding: {kind: 'open', open: true}}),
          chainline.whereMark(undefined)]""")
        want = ["Continue · 42%", "Continue · 42% · 2 new chapters since you last read", "Finished",
                "Finished · 1 new chapter since you last read", "Chapter one only",
                "Borrow ended 2026-12-01 · your place is kept", "", ""]
        check("the front shelf marks where a signed-in reader is in each book (Continue %, Finished, new chapters, closed)",
              rules == want and marks and all(m == "Finished" for m in marks) and "Itumeleng Ntseng" in pg.inner_text(".shelf"),
              f"{marks} / {[r for r, w in zip(rules, want) if r != w]}")
        pg.goto(base + f"/read?book={slug}&p=1", wait_until="networkidle")
        pg.wait_for_selector(".text p:nth-child(2)")
        pg.click("#toc")
        pg.wait_for_selector("#tocbox:not([hidden]) .tocitem")
        target = pg.get_attribute(".tocitem >> nth=2", "data-p")
        pg.click(".tocitem >> nth=2")
        pg.wait_for_function(f"document.querySelector('#where').textContent.startsWith('Page {int(target) + 1} ')")
        check("a signed-in reader jumps to a chapter from the contents", pg.is_hidden("#tocbox"), pg.inner_text("#where"))
        pg.wait_for_selector("#bm:not([hidden])")
        pg.click("#bm")
        pg.wait_for_selector("#bm[aria-pressed=true]")
        pg.click("#toc")
        pg.wait_for_selector("#tocmarks .tocitem")
        pg.add_script_tag(content=axe)
        res = pg.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        marked = pg.inner_text("#tocmarks")
        pg.keyboard.press("Escape")
        check("a reader bookmarks a page and finds it in the contents", f"Page {int(target) + 1}" in marked and not res, marked.replace("\n", " / "))
        # CL33: every bookmark in Your room, each a jump, with Remove
        look("/room", "your room with bookmarks", "#marks a")
        # CL35: a note of the reader's own on the bookmark, shown in the contents drawer
        pg.fill("#marks form.marknote input", "  Come back to   this line  ")
        pg.click("#marks form.marknote button[type=submit]")
        pg.wait_for_function("document.querySelector('#marksmsg').textContent === 'Note saved.'")
        pg.add_script_tag(content=axe)
        res_n = pg.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        wide_n = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        pg.goto(base + f"/read?book={slug}&p={int(target) + 1}", wait_until="networkidle")
        pg.wait_for_selector("#bm[aria-pressed=true]", timeout=10000)
        pg.click("#toc")
        pg.wait_for_selector("#tocmarks .marknote")
        drawer = pg.inner_text("#tocmarks")
        pg.keyboard.press("Escape")
        look("/room", "your room with a bookmark note", "#marks a")
        kept = pg.input_value("#marks form.marknote input")
        check("a reader writes a note on a bookmark in Your room; it is tidied, kept, and shown in the contents drawer",
              kept == "Come back to this line" and "“Come back to this line”" in drawer and not res_n and wide_n <= 0,
              f"{kept!r} {drawer[:80]!r} {res_n} {wide_n}")
        # CL37: the note can be written on the reading page itself, under the running head
        pg.goto(base + f"/read?book={slug}&p={int(target) + 1}", wait_until="networkidle")
        pg.wait_for_selector("#bmnote:not([hidden])", timeout=10000)
        shown = pg.input_value("#bmtext")
        where0 = pg.inner_text("#where")
        pg.fill("#bmtext", "Changed on the page")
        pg.press("#bmtext", "ArrowRight")
        where1 = pg.inner_text("#where")
        pg.click("#bmnote button[type=submit]")
        pg.wait_for_function("document.querySelector('#bmmsg').textContent === 'Note saved.'")
        if SHOTS:
            pg.screenshot(path=str(Path(SHOTS) / "reading-page-with-a-bookmark-note.png"))
        pg.add_script_tag(content=axe)
        res_r = pg.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        wide_r = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        pg.click("#next")
        pg.wait_for_function(f"document.querySelector('#where').textContent !== {where0!r}")
        hid = pg.evaluate("document.querySelector('#bmnote').hidden")
        look("/room", "your room after a note from the reading page", "#marks a")
        kept2 = pg.input_value("#marks form.marknote input")
        check("a reader writes the bookmark note on the reading page; typing doesn't turn the page; unmarked pages show no note field",
              shown == "Come back to this line" and where1 == where0 and kept2 == "Changed on the page" and hid and not res_r and wide_r <= 0,
              f"{shown!r} {where0}->{where1} {kept2!r} hidden {hid} {res_r} {wide_r}")
        # QA95: a "Finish by" day for this reader, so the reading page says whether today is on track (CL47)
        fb_day = pg.evaluate("""async (slug) => { const d = new Date(Date.now() + 2 * 86400000), iso = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
          const r = await fetch('/api/room/goal', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({book: slug, date: iso})}); return r.status === 200 ? iso : ''; }""", slug)
        # CL40: an earlier page offers one click back to the furthest page reached
        pg.goto(base + f"/read?book={slug}&p={int(target) + 1}", wait_until="networkidle")
        pg.wait_for_selector("#tofar:not([hidden]) button", timeout=10000)
        pg.wait_for_function("document.querySelector('#left').textContent.includes('on track for') || document.querySelector('#left').textContent.includes('On track for')", timeout=20000)  # after any pace wait
        track_line = pg.inner_text("#left")
        if SHOTS:
            pg.screenshot(path=str(Path(SHOTS) / "reading-page-on-track.png"))
        check("the reading page's line says whether today's reading is on track for the 'Finish by' day",
              bool(fb_day) and ("On track for " in track_line or "more today to stay on track for " in track_line), f"{fb_day} {track_line!r}")
        far_txt = pg.inner_text("#tofar")
        if SHOTS:
            pg.screenshot(path=str(Path(SHOTS) / "reading-page-back-to-furthest.png"))
        far_n = int(far_txt.rsplit("(", 1)[1].rstrip(")"))
        pg.add_script_tag(content=axe)
        res_f = pg.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        pg.click("#tofar button")
        pg.wait_for_function(f"document.querySelector('#where').textContent.startsWith('Page {far_n} of')")
        far_hidden = pg.evaluate("document.querySelector('#tofar').hidden")
        check("an earlier page offers 'Back to your furthest page', which opens it; the offer goes once there",
              far_txt.startswith("Back to your furthest page (") and far_n > int(target) + 1 and far_hidden and not res_f,
              f"{far_txt!r} hidden after {far_hidden} {res_f}")
        pg.goto(base + "/room", wait_until="networkidle")
        pg.wait_for_selector("#marks a", timeout=10000)
        mk = pg.inner_text("#marks")
        jump = pg.get_attribute("#marks a", "href")
        before = pg.evaluate("document.querySelectorAll('#marks button[data-unmark]').length")
        pg.click("#marks button[data-unmark]")
        pg.wait_for_function(f"!document.querySelector('#marks') || document.querySelectorAll('#marks button[data-unmark]').length < {before}")
        after = pg.evaluate("document.querySelectorAll('#marks button[data-unmark]').length")
        focused = pg.evaluate("document.activeElement && (document.activeElement.id || document.activeElement.tagName)")
        check("Your room lists every bookmark by book with its chapter, each a jump to the page; Remove takes one away",
              f"Page {int(target) + 1}" in mk and "Itumeleng Ntseng" in mk and jump.endswith(f"&p={int(target) + 1}")
              and after == before - 1 and focused in ("marksmsg", "bookshead"), f"{mk[:90]!r} {jump} {before}->{after} focus {focused}")
        look("/saga", "saga map", ".way li")
        pg.click("button[data-o=lived]")
        pg.wait_for_selector("button[data-o=lived][aria-pressed=true]")
        pg.goto(base + f"/read?book={slug}&p={b_pages}", wait_until="networkidle")
        pg.wait_for_selector(".next", timeout=10000)
        nxt = pg.inner_text(".next")
        check("the last page opens the next book in the chosen order", "Placeholder Edition Two" in nxt, nxt.replace("\n", " / "))
        # QA98: this reader had a "Finish by" day two days off, so the end-of-book card says they made it (CL52)
        fin_txt = pg.inner_text(".next .finby") if pg.locator(".next .finby").count() else ""
        pg.add_script_tag(content=axe)
        res_e = pg.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        check("the end-of-book card says the reader finished 2 days before their 'Finish by' day (axe clean)",
              bool(fb_day) and fin_txt.startswith("Finished 2 days before ") and not res_e, f"{fin_txt!r} axe {res_e}")
        if SHOTS:
            pg.screenshot(path=str(Path(SHOTS) / "end-of-book.png"))
        # QA99: the Finished shelf in Your room says the same (CL54)
        pg.goto(base + "/room", wait_until="networkidle")
        pg.wait_for_selector("#finished")
        by_txt = pg.inner_text("#finished .byday") if pg.locator("#finished .byday").count() else ""
        if SHOTS:
            pg.locator("#finished").screenshot(path=str(Path(SHOTS) / "your-room-finished-by-your-day.png"))
        pg.add_script_tag(content=axe)
        res_by = pg.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        check("Your room's Finished shelf says the book was finished 2 days before the reader's day (axe clean)",
              by_txt.strip().startswith("· 2 days before your day, ") and not res_by, f"{by_txt!r} axe {res_by}")
        pg.goto(base + f"/read?book={slug}", wait_until="networkidle")
        pg.wait_for_selector(".text p:nth-child(2)")
        pg.click("#quote")
        pg.evaluate("""() => { const p = document.querySelector('.text p:nth-child(2)'); const r = document.createRange();
            const t = [...p.childNodes].find(x => x.nodeType === 3 && x.textContent.length > 40);
            r.setStart(t, 0); r.setEnd(t, 40); getSelection().removeAllRanges(); getSelection().addRange(r); }""")
        pg.click("#qmake")
        pg.wait_for_selector("#qcard:not([hidden])", timeout=10000)
        src = pg.get_attribute("#qimg", "src") or ""
        res = pg.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""") \
            if pg.evaluate("typeof axe") == "object" else []
        if SHOTS:
            pg.screenshot(path=str(Path(SHOTS) / "quote-card.png"))
            Path(SHOTS, "quote-card-image.png").write_bytes(__import__("base64").b64decode(src.split(",", 1)[1]))
        check("the reading page makes and shows a quote card image", src.startswith("data:image/png") and len(src) > 20000
              and "more card" in pg.inner_text("#qleft"), f"{len(src)} bytes")
        # CL90: Your room lists the quote card just made, as a link to its page, with how many are left
        look("/room", "your room with a quote card", "#quotes li a")
        qlinks = pg.evaluate("[...document.querySelectorAll('#quotes li a')].map(a => a.getAttribute('href'))")
        qline = pg.inner_text("#quotes")
        check("Your room's quote cards each open their page, with how many are left this month (CL90)",
              " made this month · " in qline and " left" in qline and qlinks and all(h.startswith(f"/read?book={slug}&p=") for h in qlinks),
              f"{qline[:200]!r} {qlinks[:3]}")
        look("/desk", "desk (closed)", "#in:not([hidden])")
        pg.fill("#dpw", "deskpass123")
        pg.click("#in button")
        pg.wait_for_selector("#work:not([hidden]) #readers tr")
        look("/desk", "desk (open)", "#work:not([hidden]) #readers tr")
        pg.wait_for_selector("#pulse .pulse")
        bk_line = pg.inner_text("#bkline")
        if SHOTS:
            pg.locator("section:has(#bkline)").screenshot(path=str(Path(SHOTS) / "desk-backups.png"))
        pg.add_script_tag(content=axe)
        res_bk = pg.evaluate("""async () => (await axe.run('section:has(#bkline)', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        check("the desk's Backups line says when the last backup was made, with its files and size (CL88; axe clean)",
              bk_line.startswith("Last backup: today ") and " files, " in bk_line and ("KB" in bk_line or "MB" in bk_line)
              and "more than" not in bk_line and not res_bk, f"{bk_line!r} {res_bk}")
        # CL89: a check that failed is shown plainly (the API's answer is stood in for, then the real desk comes back)
        fake = {"last": {"at": int(time.time()) - 60, "files": 9, "bytes": 20000, "with_key": False},
                "checked": {"at": int(time.time()) - 30, "ok": False}, "stale": False, "days": 2}
        pg.route("**/api/desk/backup", lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(fake)))
        pg.reload(wait_until="networkidle")
        pg.wait_for_selector("#work:not([hidden]) #readers tr")
        pg.wait_for_function("document.querySelector('#bkline').textContent.includes('Checked')")
        bk_fail = pg.inner_text("#bkline")
        bk_warn = pg.evaluate("!!document.querySelector('#bkline .warn')")
        # CL94: a check that restored also says whether the room had moved on since that backup
        fake["checked"] = {"at": int(time.time()) - 30, "ok": True,
                           "room": {"moved": True, "readers_added": 2, "readers_gone": 0, "places": 0, "log_lines": 110, "quotes": 0, "books_changed": 1}}
        pg.reload(wait_until="networkidle")
        pg.wait_for_function("document.querySelector('#bkline').textContent.includes('moved on')")
        bk_moved = pg.inner_text("#bkline")
        fake["checked"]["room"] = {"moved": False, "readers_added": 0, "readers_gone": 0, "places": 0, "log_lines": 0, "quotes": 0, "books_changed": 0}
        pg.reload(wait_until="networkidle")
        pg.wait_for_function("document.querySelector('#bkline').textContent.includes('hadn')")
        bk_same = pg.inner_text("#bkline")
        pg.add_script_tag(content=axe)
        res94 = pg.evaluate("""async () => (await axe.run('section:has(#bkline)', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        check("the desk's Backups line says whether the room had moved on since the checked backup, in counts only (CL94; axe clean)",
              "it restores; the room had moved on since (2 readers added, 110 log lines more, 1 book changed), so back up again." in bk_moved
              and "it restores, and the room hadn't changed since that backup." in bk_same and not res94, f"{bk_moved!r} {bk_same!r} {res94}")
        pg.unroute("**/api/desk/backup")
        pg.reload(wait_until="networkidle")
        pg.wait_for_selector("#work:not([hidden]) #readers tr")
        pg.wait_for_selector("#pulse .pulse")
        check("the desk's Backups line says whether the newest backup was checked, and a failed check plainly (CL89)",
              ("Not checked yet" in bk_line or "Checked today" in bk_line)
              and "Checked today" in bk_fail and "can't be restored as it is" in bk_fail and bk_warn, f"{bk_line!r} {bk_fail!r}")
        now_line = pg.inner_text("#pulsenow")
        strips = pg.evaluate("document.querySelectorAll('#pulse .strip.weeks span').length")
        spoken = pg.inner_text("#pulse .pulse ol.sr") if pg.query_selector("#pulse .pulse ol.sr") else ""
        took_line = pg.inner_text("#pulse .pulse")
        check("the desk's pulse says how many finished in the last 30 days and how long first page to last took",
              "finished in the last 30 days · " in took_line and ("took " in took_line or "nobody has finished it" in took_line), took_line[:200])
        # CL49 in the browser: a reader with a "Finish by" day in the next 7 days is listed under Finishing soon
        soon_line = " ".join(pg.inner_text("#pulse .soon").split()) if pg.query_selector("#pulse .soon") else ""
        if SHOTS and pg.query_selector("#pulse .soon"):
            pg.locator("#pulse .soon").first.screenshot(path=str(Path(SHOTS) / "desk-finishing-soon.png"))
        check("the desk's Pulse lists a reader finishing soon: their day, the minutes a day, and whether today is on track",
              "finish by" in soon_line and "(3 days)" in soon_line and "a day" in soon_line
              and ("on track today" in soon_line or "more today to stay on track" in soon_line) and "share met on " in soon_line, soon_line[:400])
        # CL92 in the browser: the Pulse's most quoted pages
        mq_line = " ".join(pg.inner_text("#pulse .quoted").replace("\u00a0", " ").split()) if pg.query_selector("#pulse .quoted") else ""
        if SHOTS and pg.query_selector("#pulse .quoted"):
            pg.locator(".pulse:has(.quoted)").first.screenshot(path=str(Path(SHOTS) / "desk-pulse-most-quoted.png"))
        pg.add_script_tag(content=axe)
        res_mq = pg.evaluate("""async () => (await axe.run('.pulse:has(.quoted)', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""") if mq_line else ["none"]
        check("the desk's Pulse lists a book's most quoted pages with their chapter, cards and readers (CL92; axe clean)",
              "most quoted · " in pg.inner_text("#pulse").lower() and mq_line.startswith("page") and " card" in mq_line and " reader" in mq_line and not res_mq,
              f"{mq_line[:200]} {res_mq}")
        # CL38 in the browser: a reader gone quiet is listed, and "See" opens them in One reader
        qline = " ".join(pg.inner_text("#pulse .quiet").split()) if pg.query_selector("#pulse .quiet") else ""
        if pg.query_selector("#pulse .quiet button[data-oner]"):
            pg.click("#pulse .quiet button[data-oner]")
            pg.wait_for_function("document.querySelector('#rdetail').textContent.includes('Gone Quiet Reader')")
        foc = pg.evaluate("document.activeElement && document.activeElement.id")
        answers_txt = pg.inner_text("#answers") if pg.query_selector("#answers") else ""
        if SHOTS and pg.query_selector("#answers"):
            pg.locator("section:has(#answers)").screenshot(path=str(Path(SHOTS) / "desk-answers.png"))
        check("the desk lists readers' answers to its notes", "Second Reader" in answers_txt and "Placeholder answer from the browser." in answers_txt, answers_txt[:120])
        # CL39 in the browser: the One reader view shows the waiting note, and a new one can be left
        waiting_txt = pg.input_value("#rntext") if pg.query_selector("#rntext") else ""
        wait_line = pg.inner_text("#rnform") if pg.query_selector("#rnform") else ""
        if pg.query_selector("#rntext"):
            pg.fill("#rntext", "Placeholder note left in the browser.")
            pg.click("#rnform button[type=submit]")
            pg.wait_for_function("document.querySelector('#rnmsg') && document.querySelector('#rnmsg').textContent.includes('waits at the top')")
            if SHOTS:
                pg.locator("#rnform").screenshot(path=str(Path(SHOTS) / "desk-note-to-one-reader.png"))
        pg.add_script_tag(content=axe)
        res_rn = pg.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        check("the desk's One reader view shows a waiting note and leaves a new one (axe clean)",
              waiting_txt == "Placeholder note for the quiet reader." and "Waiting" in wait_line
              and pg.input_value("#rntext") == "Placeholder note left in the browser." and pg.query_selector("#rnclear") is not None and not res_rn,
              f"{waiting_txt!r} {wait_line[:60]!r} {res_rn}")
        # CL42 in the browser: leave one note for everyone gone quiet; the reader's waiting note is replaced only after the confirm
        q_form = pg.query_selector("#pulse form[data-qbook]")
        q_btn = pg.inner_text("#pulse form[data-qbook] button[type=submit]") if q_form else ""
        q_conf, q_done, q_after = "", "", ""
        if q_form:
            pg.fill("#pulse form[data-qbook] textarea", "Placeholder note to all, from the browser.")
            pg.click("#pulse form[data-qbook] button[type=submit]")
            pg.wait_for_selector("#pulse .qconfirm:not([hidden]) button[data-qx=replace]")
            q_conf = " ".join(pg.inner_text("#pulse .qconfirm").split())
            if SHOTS:
                pg.locator("#pulse form[data-qbook]").screenshot(path=str(Path(SHOTS) / "desk-note-to-quiet-readers.png"))
            pg.add_script_tag(content=axe)
            res_q = pg.evaluate("""async () => (await axe.run(document.querySelector('#pulse'), {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
            pg.click("#pulse .qconfirm button[data-qx=replace]")
            pg.wait_for_function("document.querySelector('#pulse .qmsg').textContent.includes('Your note waits')")
            q_done = pg.inner_text("#pulse .qmsg")
            pg.wait_for_function("document.querySelector('#rntext') && document.querySelector('#rntext').value.includes('to all, from the browser')")
            q_after = pg.input_value("#rntext")
        nb_line = pg.inner_text("#pulse .notes-back") if pg.query_selector("#pulse .notes-back") else ""
        if SHOTS and pg.query_selector("#pulse .notes-back"):
            pg.locator("#pulse .pulse").first.screenshot(path=str(Path(SHOTS) / "desk-pulse-with-notes-back.png"))
        check("the desk's pulse says how many came back after its notes to readers gone quiet (CL44)", "1 of 3 readers came back and read on" in nb_line, nb_line)
        check("the desk leaves one note for every reader gone quiet, asking before it replaces a note already waiting (axe clean)",
              q_btn.startswith("Leave this note for all ") and "1 of the 2 already has a note from you waiting" in q_conf and "Gone Quiet Reader" in q_conf
              and "Your note waits in the rooms of" in q_done and q_after == "Placeholder note to all, from the browser." and not res_q,
              f"{q_btn!r} {q_conf[:120]!r} {q_done!r} {q_after!r} {res_q if q_form else 'no form'}")
        pg.focus("#rd")
        check("the desk's pulse lists readers gone quiet, and See opens one in the One reader view",
              "Gone Quiet Reader · stopped at page 2" in qline and "20 days ago" in qline and foc == "rd"
              and "Gone Quiet Reader" in pg.inner_text("#rdetail"), f"{qline[:120]!r} focus {foc}")
        check("the desk's pulse says who is reading now and draws pages a week (with a list for screen readers)",
              now_line.startswith("Reading now: ") and "in the last 7 days" in now_line and strips >= 8 and strips % 8 == 0
              and spoken.count("Week from") == 8, f"{now_line} · {strips} columns")
        # CL27 in the browser: the recent activity can show one kind of event
        pg.select_option("#lshow", "login")
        pg.wait_for_function("[...document.querySelectorAll('#log tr td:nth-child(2)')].every(td => td.textContent.startsWith('login'))")
        kinds = pg.eval_on_selector_all("#log tr td:nth-child(2)", "els => els.map(e => e.textContent)")
        who_col = pg.eval_on_selector_all("#log tr td:nth-child(3)", "els => els.map(e => e.textContent)")
        check("the desk's recent activity shows one kind of event, with readers' names",
              kinds and all(k.startswith("login") for k in kinds) and any("Test Reader" in w for w in who_col), f"{len(kinds)} rows")
        held_names = pg.eval_on_selector_all("#hold td b", "els => els.map(e => e.textContent)")
        check("the desk's holdings name books by title, not by folder name",
              held_names and all(n.startswith("Placeholder Edition") for n in held_names), str(held_names))
        # CL34 in the browser: one book to every reader, after a confirm
        pg.select_option("#hab", "placeholder-edition-two")
        pg.once("dialog", lambda d: d.accept())
        pg.click("#hallf button")
        pg.wait_for_function("document.querySelector('#hamsg').textContent.length > 0")
        hm = pg.inner_text("#hamsg")
        check("the desk's 'one book to every reader' form asks first, then says what it did", hm.startswith("Lent to ") and "until " in hm, hm)
        # CL64 in the browser: the desk finds a phrase across every book, with the sentence around it
        pg.fill("#dft", "paragraph 12 of chapter 2")
        pg.click("#dff button[type=submit]")
        pg.wait_for_selector("#dfres tr")
        df_msg = pg.inner_text("#dfmsg")
        df_per = pg.inner_text("#dfper")  # CL70
        df_ch = pg.eval_on_selector_all("#dfch li", "e => e.map(x => x.innerText)")  # CL80
        df_ch_over = pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        df_rows = pg.eval_on_selector_all("#dfres tr", "e => e.map(r => [r.cells[0].innerText, r.cells[1].innerText, r.querySelector('mark').textContent])")
        pg.add_script_tag(content=axe)
        res_df = pg.evaluate("""async () => (await axe.run('#dff', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        if SHOTS:
            pg.locator("#dff").screenshot(path=str(Path(SHOTS) / "desk-find-across-the-books.png"))
        with pg.expect_download() as dl_info:  # every book (CL65)
            pg.click("#dfcsv")
        df_dl = dl_info.value
        df_file = Path(df_dl.path()).read_text(encoding="utf-8-sig").splitlines()
        pg.wait_for_function("document.querySelector('#dfmsg').textContent.startsWith('Downloaded')")
        df_after = pg.inner_text("#dfmsg")
        pg.select_option("#dfb", "placeholder-edition-two")  # CL67: one book
        pg.click("#dff button[type=submit]")
        pg.wait_for_function("document.querySelector('#dfmsg').textContent.includes('in Placeholder Edition Two')")
        df_one = (pg.inner_text("#dfmsg"), pg.locator("#dfres tr").count())
        df_per_one = pg.is_hidden("#dfper")
        df_ch_one = pg.eval_on_selector_all("#dfch li", "e => e.map(x => x.innerText)")
        # CL75: one chapter of that book, named in the count; the download follows; choosing another book resets it
        dfc_shown = pg.is_visible("#dfc")
        pg.select_option("#dfc", "1")
        pg.fill("#dft", "manuscript")
        pg.click("#dff button[type=submit]")
        pg.wait_for_function("document.querySelector('#dfmsg').textContent.includes('Placeholder Edition Two, Placeholder chapter 2')")
        dfc_msg, dfc_rows = pg.inner_text("#dfmsg"), pg.eval_on_selector_all("#dfres tr", "e => e.map(r => r.cells[0].innerText)")
        dfc_ch_hidden = pg.is_hidden("#dfch")
        pg.add_script_tag(content=axe)
        res_dfc = pg.evaluate("""async () => (await axe.run('#dff', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        dfc_over = pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        if SHOTS:
            pg.locator("#dff").screenshot(path=str(Path(SHOTS) / "desk-find-one-chapter.png"))
        with pg.expect_download() as dl_c:
            pg.click("#dfcsv")
        dfc_file = Path(dl_c.value.path()).read_text(encoding="utf-8-sig").splitlines()
        pg.select_option("#dfb", "placeholder-edition")
        dfc_reset = pg.input_value("#dfc")
        pg.select_option("#dfb", "")
        dfc_gone = pg.is_hidden("#dfc")
        pg.fill("#dft", "paragraph 12 of chapter 2")
        check("the desk's find says how many times the words stand in each chapter of each book (all books, or the one chosen); hidden when one chapter is chosen (CL80; axe clean, no sideways scroll at 375px)",
              df_ch and all(x.endswith(": Placeholder chapter 2 · 1") for x in df_ch) and df_ch_one == ["Placeholder Edition Two: Placeholder chapter 2 · 1"]
              and dfc_ch_hidden and not res_df and df_ch_over <= 0, f"{df_ch} one {df_ch_one} hidden {dfc_ch_hidden} axe {res_df} overflow {df_ch_over}")
        check("the desk's find, with one book chosen, looks in one chapter of it: named in the count, only that chapter's lines, the download follows; another book resets it; every book hides it (axe clean, no sideways scroll at 375px)",
              dfc_shown and dfc_msg.startswith("“manuscript” is found ") and " in Placeholder Edition Two, Placeholder chapter 2" in dfc_msg
              and dfc_rows and all("Placeholder chapter 2" in r for r in dfc_rows) and "Placeholder Edition Two, Placeholder chapter 2;" in dfc_file[-1]
              and dfc_reset == "" and dfc_gone and not res_dfc and dfc_over <= 0, f"{dfc_shown} {dfc_msg!r} {dfc_rows[:2]} {dfc_file[-1:]} reset {dfc_reset!r} gone {dfc_gone} axe {res_dfc} overflow {dfc_over}")
        # CL81: a chapter count is a tap that looks again in just that book and chapter
        pg.select_option("#dfb", "")
        pg.fill("#dft", "manuscript")
        pg.click("#dff button[type=submit]")
        pg.wait_for_selector("#dfch button[data-dfgo='placeholder-edition-two'][data-ch='2']")
        go = pg.locator("#dfch button[data-dfgo='placeholder-edition-two'][data-ch='2']")
        go_name, go_text = go.get_attribute("aria-label"), go.inner_text()
        go_n = int(go_text.rsplit("·", 1)[1])
        go.focus()
        pg.keyboard.press("Enter")
        pg.wait_for_function("document.querySelector('#dfmsg').textContent.includes('in Placeholder Edition Two, Placeholder chapter 3')")
        go_msg = pg.inner_text("#dfmsg")
        go_sel = (pg.input_value("#dfb"), pg.input_value("#dfc"))
        go_rows = pg.eval_on_selector_all("#dfres tr", "e => e.map(r => r.cells[0].innerText)")
        go_focus = pg.evaluate("document.activeElement && document.activeElement.id")
        pg.add_script_tag(content=axe)
        res_go = pg.evaluate("""async () => (await axe.run('#dff', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        go_over = pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        with pg.expect_download() as dl_go:
            pg.click("#dfcsv")
        go_file = Path(dl_go.value.path()).read_text(encoding="utf-8-sig").splitlines()
        check("each chapter count on the desk's find is a tap that looks again in just that book and chapter: the count names it, the download follows (CL81; keyboard, axe clean, no sideways scroll at 375px)",
              go_text.startswith("Placeholder chapter 3 · ") and go_name == f"{go_text}: find in Placeholder Edition Two, Placeholder chapter 3 only"
              and go_msg.startswith(f"“manuscript” is found {go_n} time") and go_sel == ("placeholder-edition-two", "2")
              and go_rows and all("Placeholder chapter 3" in r and r.startswith("Placeholder Edition Two") for r in go_rows)
              and go_focus == "dfmsg" and "in Placeholder Edition Two, Placeholder chapter 3;" in go_file[-1] and not res_go and go_over <= 0,
              f"{go_text!r} {go_name!r} {go_msg!r} {go_sel} {go_rows[:2]} focus {go_focus} {go_file[-1:]} axe {res_go} overflow {go_over}")
        # CL82: a book's count is a tap that looks again in just that book
        pg.select_option("#dfb", "")
        pg.click("#dff button[type=submit]")
        pg.wait_for_selector("#dfper button[data-dfbook='placeholder-edition-two']")
        gb = pg.locator("#dfper button[data-dfbook='placeholder-edition-two']")
        gb_name, gb_text = gb.get_attribute("aria-label"), gb.inner_text()
        gb_n = int(gb_text.rsplit(" ", 1)[1])
        gb.focus()
        pg.keyboard.press("Enter")
        pg.wait_for_function("document.querySelector('#dfmsg').textContent.includes('in Placeholder Edition Two') && !document.querySelector('#dfmsg').textContent.includes('chapter')")
        gb_msg = pg.inner_text("#dfmsg")
        gb_sel = (pg.input_value("#dfb"), pg.input_value("#dfc"))
        gb_rows = pg.eval_on_selector_all("#dfres tr", "e => e.map(r => r.cells[0].innerText)")
        gb_ch = pg.eval_on_selector_all("#dfch li", "e => e.map(x => x.innerText)")
        gb_focus = pg.evaluate("document.activeElement && document.activeElement.id")
        pg.add_script_tag(content=axe)
        res_gb = pg.evaluate("""async () => (await axe.run('#dff', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        gb_over = pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        with pg.expect_download() as dl_gb:
            pg.click("#dfcsv")
        gb_file = Path(dl_gb.value.path()).read_text(encoding="utf-8-sig").splitlines()
        check("each book's count on the desk's find is a tap that looks again in just that book: the count names it, its chapters listed, the download follows (CL82; keyboard, axe clean, no sideways scroll at 375px)",
              gb_text.startswith("Placeholder Edition Two ") and gb_name == f"{gb_text}: find in Placeholder Edition Two only"
              and gb_msg.startswith(f"“manuscript” is found {gb_n} time") and (" in Placeholder Edition Two;" in gb_msg or gb_msg.endswith(" in Placeholder Edition Two."))
              and gb_sel == ("placeholder-edition-two", "") and gb_rows and all(r.startswith("Placeholder Edition Two") for r in gb_rows)
              and len(gb_ch) == 1 and gb_ch[0].startswith("Placeholder Edition Two:") and gb_focus == "dfmsg"
              and "in Placeholder Edition Two;" in gb_file[-1] and not res_gb and gb_over <= 0,
              f"{gb_text!r} {gb_name!r} {gb_msg!r} {gb_sel} {gb_rows[:2]} ch {gb_ch} focus {gb_focus} {gb_file[-1:]} axe {res_gb} overflow {gb_over}")
        # CL84: "Paid chapters only" leaves out the free chapters; the count says so, the download follows
        pg.select_option("#dfb", "placeholder-edition")
        pg.check("#dfpaid")
        pg.fill("#dft", "manuscript")
        pg.click("#dff button[type=submit]")
        pg.wait_for_function("document.querySelector('#dfmsg').textContent.includes('in the paid chapters of Placeholder Edition')")
        pd_msg, pd_ch = pg.inner_text("#dfmsg"), pg.eval_on_selector_all("#dfch button", "e => e.map(x => x.textContent)")
        pg.add_script_tag(content=axe)
        res_pd = pg.evaluate("""async () => (await axe.run('#dff', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        pd_over = pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        if SHOTS:
            pg.locator("#dff label.findhere").scroll_into_view_if_needed()
            pg.screenshot(path=str(Path(SHOTS) / "desk-find-paid-only.png"))
        with pg.expect_download() as dl_pd:
            pg.click("#dfcsv")
        pd_file = Path(dl_pd.value.path()).read_text(encoding="utf-8-sig").splitlines()
        pg.locator("#dfch button").first.click()  # one chapter: the choice steps aside
        pg.wait_for_function("document.querySelector('#dfmsg').textContent.includes('in Placeholder Edition, ')")
        pd_aside = pg.is_hidden("#dfpaidw")
        pg.select_option("#dfc", "")
        pd_back = pg.is_visible("#dfpaidw") and pg.is_checked("#dfpaid")
        pg.uncheck("#dfpaid")
        pg.evaluate("localStorage.setItem('chainline.desk-recent-finds', JSON.stringify(['manuscript', 'paragraph 12 of chapter 2']))")
        check("the desk's 'Paid chapters only' leaves out the free chapters: the count says so, the download follows, and it steps aside for one chapter (CL84; axe clean, no sideways scroll at 375px)",
              pd_ch and not any(x.startswith("Placeholder chapter 1 ") for x in pd_ch) and "in the paid chapters of Placeholder Edition;" in pd_file[-1]
              and pd_aside and pd_back and not res_pd and pd_over <= 0, f"{pd_msg!r} {pd_ch} {pd_file[-1:]} aside {pd_aside} back {pd_back} axe {res_pd} overflow {pd_over}")
        # CL83: the desk's last five searches, kept in this browser only, as taps under the box, with Clear
        rc_chips = pg.eval_on_selector_all("#dfrecent button[data-i]", "e => e.map(x => x.textContent)")
        rc_store = pg.evaluate("[localStorage.getItem('chainline.desk-recent-finds'), localStorage.getItem('chainline.recent-finds')]")
        pg.select_option("#dfb", "")
        rc_sent = []
        rc_listen = lambda rq: rc_sent.append(rq.post_data or "") if "/api/desk/find" in rq.url else None
        pg.on("request", rc_listen)
        pg.locator("#dfrecent button[data-i]", has_text="paragraph 12 of chapter 2").click()
        pg.wait_for_function("document.querySelector('#dfmsg').textContent.startsWith('“paragraph 12 of chapter 2” is found 2 times in 2 books')")
        pg.remove_listener("request", rc_listen)
        rc_after = pg.eval_on_selector_all("#dfrecent button[data-i]", "e => e.map(x => x.textContent)")
        pg.add_script_tag(content=axe)
        res_rc = pg.evaluate("""async () => (await axe.run('#dff', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        rc_over = pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        pg.click("#dfrecent .clear")
        rc_gone = (pg.is_hidden("#dfrecent"), pg.evaluate("localStorage.getItem('chainline.desk-recent-finds')"), pg.evaluate("document.activeElement && document.activeElement.id"))
        check("the desk keeps its last searches across the books in this browser only, as taps that search again, with Clear; apart from a reader's (CL83; axe clean, no sideways scroll at 375px)",
              rc_chips[:2] == ["manuscript", "paragraph 12 of chapter 2"] and len(rc_chips) <= 5 and rc_store[0] and rc_store[1] is None
              and len(rc_sent) == 1 and "paragraph 12 of chapter 2" in rc_sent[0] and rc_after[0] == "paragraph 12 of chapter 2"
              and rc_gone == (True, None, "dft") and not res_rc and rc_over <= 0,
              f"{rc_chips} {rc_store} sent {rc_sent} after {rc_after} gone {rc_gone} axe {res_rc} overflow {rc_over}")
        pg.fill("#dft", "paragraph 12 of chapter 2")
        pg.select_option("#dfb", "")
        check("the desk's 'Find across the books' lists each book and page with the sentence, the words marked, and downloads the lines (axe clean)",
              df_msg.startswith("“paragraph 12 of chapter 2” is found 2 times in 2 books") and len(df_rows) == 2
              and all("Placeholder chapter 2" in r[0] and r[1] == "Placeholder paragraph 12 of chapter 2." and r[2] == "paragraph 12 of chapter 2" for r in df_rows)
              and not res_df and df_dl.suggested_filename.startswith("chainline-find-paragraph-12-of-chapter-2-") and len(df_file) == 6
              and df_after.startswith("Downloaded chainline-find-") and df_after.endswith(": 2 lines.")
              and df_one == ("“paragraph 12 of chapter 2” is found 1 time in Placeholder Edition Two.", 1)
              and df_per.replace("\n", " ") == "By book: Placeholder Edition 1 · Placeholder Edition Two 1" and df_per_one and df_file[-1] == "Placeholder Edition 1 · Placeholder Edition Two 1",
              f"per {df_per!r} {df_per_one} {df_msg!r} {df_rows} axe {res_df} {df_dl.suggested_filename} {df_file} {df_after!r} one {df_one}")
        # L8 in the browser: the desk's card editor warns when the subtitle would be hard to read
        pg.select_option("#cb", "placeholder-edition-two")
        pg.fill("#cs", "Placeholder subtitle")
        pg.fill("#cc", "#f31122")
        loud = pg.inner_text("#ccwarn")
        pg.fill("#cc", "#121212")
        quiet = pg.inner_text("#ccwarn")
        pg.select_option("#cb", slug)  # back to the stored card, unsaved
        check("the desk's card editor warns when a colour makes the subtitle hard to read, and clears it",
              "hard to read" in loud and "4.2:1" in loud and quiet == "", f"{loud!r} / {quiet!r}")
        # CL32 in the browser: one reader's activity, downloaded or shown alone
        pg.select_option("#lshow", "")
        # QA95: the desk's One reader books, with a "Finish by" day (CL46)
        pg.select_option("#rd", label="Minutes Reader")
        pg.wait_for_function("document.querySelector('#rdetail') && document.querySelector('#rdetail').textContent.includes('Minutes Reader')")
        fb_line = pg.inner_text("#rdetail .goal") if pg.query_selector("#rdetail .goal") else ""
        if SHOTS:
            pg.locator("#rdetail ul.plain").filter(has_text="Finish by").first.screenshot(path=str(Path(SHOTS) / "desk-one-reader-finish-by.png"))
        check("the desk's One reader shows the reader's 'Finish by' day with the minutes a day and whether today is on track (CL50)",
              fb_line.startswith("Finish by ") and " a day for " in fb_line and ("on track today" in fb_line or "more today to stay on track" in fb_line), fb_line)
        pg.select_option("#rd", label="Test Reader")
        pg.wait_for_selector("#rdlog")
        href = pg.get_attribute("#rdlog", "href")
        pg.click("#rdshow")
        pg.wait_for_selector("#lall:not([hidden])")
        pg.wait_for_function("[...document.querySelectorAll('#log tr td:nth-child(3)')].every(td => td.textContent.startsWith('Test Reader'))")
        alone = pg.eval_on_selector_all("#log tr td:nth-child(3)", "els => els.map(e => e.textContent)")
        rdq = pg.inner_text("#rdquotes") if pg.query_selector("#rdquotes") else ""
        if SHOTS and pg.query_selector("#rdquotes"):
            pg.locator("#rdquotes").screenshot(path=str(Path(SHOTS) / "desk-one-reader-quotes.png"))
        pg.add_script_tag(content=axe)
        res_rdq = pg.evaluate("""async () => (await axe.run('#rdetail', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        check("the desk's One reader lists where the reader's quote cards came from: book, page, chapter and day (CL91; axe clean)",
              rdq and "\u00a0·\u00a0page\u00a0" in rdq and "chapter" in rdq.lower() and not res_rdq
              and pg.evaluate("[...document.querySelectorAll('#rdquotes li')].every(li => !/(^|\\n)\\s*·/.test(li.innerText))"),
              f"{rdq[:200]!r} {res_rdq}")
        rd_text = pg.inner_text("#rdetail")
        pg.click("#lall")
        pg.wait_for_selector("#lall[hidden]", state="attached")
        check("the desk shows one reader's requests and bookmarks, and their activity alone (download link, or in recent activity)",
              "reader=" in href and "Asking for" in rd_text and "Bookmarks · 2" in rd_text and alone and all(a.startswith("Test Reader") for a in alone),
              f"{len(alone)} rows · {href[:60]}")
        pg.select_option("#lshow", "")
        # CL23 in the browser: the activity form downloads a file and says how many events it holds
        with pg.expect_download() as dl:
            pg.click("#logf button")
        name = dl.value.suggested_filename
        csv_text = Path(dl.value.path()).read_text(encoding="utf-8-sig")
        pg.wait_for_function("document.querySelector('#lmsg').textContent.startsWith('Downloaded')")
        check("the desk's activity form downloads the file and counts its events",
              name.startswith("chainline-activity-") and name.endswith(".csv") and csv_text.startswith("time,event,reader")
              and "Downloaded" in pg.inner_text("#lmsg"), pg.inner_text("#lmsg"))
        # CL19 in the browser: a closed book offers "Ask the author", and the desk sees the request
        two = pg.evaluate("""async () => { const rs = await (await fetch('/api/desk/readers')).json(); const r = rs.find(x => x.email === 'two@example.com');
            await fetch('/api/desk/holding', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({id: r.id, book: 'placeholder-edition-two', kind: 'none'})});
            const sh = await (await fetch('/api/shelf')).json(); return sh.find(b => b.slug === 'placeholder-edition-two').free_pages; }""")
        pg.goto(base + f"/read?book=placeholder-edition-two&p={two + 1}", wait_until="networkidle")
        pg.wait_for_selector("#askf", timeout=10000)
        pg.add_script_tag(content=axe)
        res = pg.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        pg.fill("#askn", "Placeholder note from the browser check.")
        pg.click("#askf button")
        pg.wait_for_function("document.querySelector('#askmsg').textContent.startsWith('Asked')")
        look("/desk", "desk with a request", "#requests button[data-rq]")
        row = pg.inner_text("#requests")
        check("a closed book offers 'Ask the author', and the desk lists the request", not res and "Placeholder note from the browser check." in row,
              ", ".join(res) or row.replace("\n", " / ")[:120])
        # a reader who reaches the pace limit is told on the page, and it opens by itself when the wait is over
        vis = browser.new_context(viewport={"width": 375, "height": 812}, bypass_csp=True).new_page()
        vis.goto(base + "/", wait_until="networkidle")
        vis.evaluate(f"""async () => {{ for (let i = 0; i < 12; i++) await fetch('/api/page?book={slug}&n=0'); }}""")
        vis.goto(base + f"/read?book={slug}&p=1")
        vis.wait_for_selector(".pacewait", timeout=15000)
        said = vis.inner_text(".pacewait")
        vis.wait_for_selector(".text p:nth-child(2)", timeout=20000)
        check("at the pace limit the reading page says how long to wait, then opens the page by itself",
              "opens in" in said and "second" in said, said)
        # CL45 in the browser: a reader partway through a book sets "Finish by", sees minutes a day, and clears it
        gp = browser.new_context(viewport={"width": 375, "height": 812}, bypass_csp=True).new_page()
        gp.goto(base + "/", wait_until="networkidle")
        gp.evaluate("""async () => fetch('/api/login', {method: 'POST', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({email: 'minutes@example.com', password: 'minutespass1', device: 'min-browser'})})""")
        gp.goto(base + "/room", wait_until="networkidle")
        gp.wait_for_selector(f"form[data-goal='{slug}']")
        day3 = gp.evaluate("(() => { const d = new Date(Date.now() + 2 * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })()")
        gp.fill(f"form[data-goal='{slug}'] input", day3)
        # the day may already be set (QA95 writes it), so wait for the page to be drawn again, not just for Clear
        gp.evaluate(f"document.querySelector(\"form[data-goal='{slug}']\").dataset.before = '1'")
        gp.click(f"form[data-goal='{slug}'] button[type=submit]")
        gp.wait_for_function(f"(() => {{ const f = document.querySelector(\"form[data-goal='{slug}']\"); return f && !f.dataset.before && f.querySelector('button[data-goalclear]'); }})()")
        g_line = gp.inner_text(f"form[data-goal='{slug}'] .goalline")
        g_focus = gp.evaluate("document.activeElement && document.activeElement.type")
        if SHOTS:
            gp.locator(f"tr:has(form[data-goal='{slug}'])").screenshot(path=str(Path(SHOTS) / "your-room-finish-by.png"))
        gp.add_script_tag(content=axe)
        res_g = gp.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        g_over = gp.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        # QA98: with the day set, Your reading marks today under the strip and says how many days met the share (CL51)
        gp.goto(base + "/room", wait_until="networkidle")
        gp.wait_for_selector("#reading .strip-met")
        met_n = gp.evaluate("document.querySelectorAll('#reading .strip-met span').length")
        met_today = gp.evaluate("document.querySelector('#reading .strip-met span:last-child').textContent")
        met_line = gp.inner_text("#goalmet")
        met_sr = gp.evaluate("document.querySelector('#reading ol.days li:last-child').textContent")
        if SHOTS:
            gp.locator("#reading").screenshot(path=str(Path(SHOTS) / "your-reading-finish-by-marks.png"))
        gp.add_script_tag(content=axe)
        res_m = gp.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        m_over = gp.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        check("Your reading marks today under the strip with the 'Finish by' share met or not, and says so in words and to screen readers (axe clean, no sideways scroll at 375px)",
              met_n == 14 and met_today in ("●", "○") and met_line.startswith("● met · ○ not met: Your “Finish by” share met on ") and " of 1 day" in met_line
              and "“Finish by” share" in met_sr and ((met_today == "●") == met_sr.endswith("share met")) and not res_m and m_over <= 0,
              f"{met_n} {met_today!r} {met_line!r} {met_sr!r} axe {res_m} overflow {m_over}")
        gp.wait_for_selector(f"form[data-goal='{slug}'] button[data-goalclear]")
        gp.click(f"form[data-goal='{slug}'] button[data-goalclear]")
        gp.wait_for_function(f"!document.querySelector(\"form[data-goal='{slug}'] button[data-goalclear]\")")
        g_after = gp.inner_text(f"form[data-goal='{slug}'] .goalline")
        # QA100: a passed day offers a new day at the reader's recent pace; one tap sets it (CL56)
        sg_btn = gp.locator("button[data-goalsuggest]")
        sg_n = sg_btn.count()
        sg_day, sg_book, sg_line = "", "", ""
        if sg_n:
            sg_day = sg_btn.first.get_attribute("data-goalsuggest")
            sg_book = gp.evaluate("document.querySelector('button[data-goalsuggest]').closest('form').dataset.goal")
            if SHOTS:
                gp.locator(f"tr:has(form[data-goal='{sg_book}'])").screenshot(path=str(Path(SHOTS) / "your-room-finish-by-suggested-day.png"))
            gp.add_script_tag(content=axe)
            res_sg = gp.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
            sg_btn.first.click()
            gp.wait_for_function(f"!document.querySelector(\"form[data-goal='{sg_book}'] button[data-goalsuggest]\")")
            sg_line = gp.inner_text(f"form[data-goal='{sg_book}'] .goalline")
            sg_val = gp.input_value(f"form[data-goal='{sg_book}'] input")
        check("a passed 'Finish by' day offers a new day at the reader's recent pace; one tap sets it (axe clean)",
              sg_n == 1 and sg_day and sg_val == sg_day and "a day to finish by" in sg_line and not res_sg,
              f"{sg_n} {sg_day} {sg_line!r}")
        check("Your room sets 'Finish by' on a book being read: minutes a day to that day and whether today is on track (CL48), then Clear (axe clean, no sideways scroll at 375px)",
              "a day to finish by" in g_line and "(3 days, today counts)." in g_line
              and ("On track today." in g_line or "more today to stay on track." in g_line) and g_focus == "date" and not res_g and g_over <= 0 and g_after.strip() == "",
              f"{g_line!r} focus {g_focus} axe {res_g} overflow {g_over} after {g_after!r}")
        # QA103: find in this book, from the Contents drawer (CL62), as a reader partway through
        gp.goto(base + f"/read?book={slug}&p=1", wait_until="networkidle")
        gp.wait_for_selector(".text p:nth-child(2)", timeout=20000)
        gp.click("#toc")
        gp.wait_for_selector("#findf:not([hidden])")
        gp.fill("#findt", "paragraph 12 of chapter")
        gp.keyboard.press("Enter")
        gp.wait_for_selector("#findlist button")
        f_msg, f_items = gp.inner_text("#findmsg"), gp.eval_on_selector_all("#findlist button", "e => e.map(x => [x.dataset.p, x.innerText])")
        # CL77: the pages stand under their chapters, each heading with its count; the buttons keep reading order
        f_groups = gp.eval_on_selector_all("#findlist > li.findgroup", "e => e.map(g => [g.querySelector('h3').textContent, g.querySelectorAll('button').length, g.querySelector('ol').getAttribute('aria-labelledby') === g.querySelector('h3').id])")
        f_names = gp.eval_on_selector_all("#findlist button", "e => e.map(x => x.textContent)")
        gp.focus("#findt")
        f_tabs = []
        for _ in range(len(f_items) + 12):
            gp.keyboard.press("Tab")
            f_tabs.append(gp.evaluate("document.activeElement.closest('#findlist') ? document.activeElement.dataset.p : (document.activeElement.id || document.activeElement.tagName)"))
        f_tab_pages = [x for x in f_tabs if x.isdigit()]
        gp.add_script_tag(content=axe)
        res_fd = gp.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        fd_over = gp.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        if SHOTS:
            gp.screenshot(path=str(Path(SHOTS) / "find-in-this-book.png"))
        gp.fill("#findt", "zebra")
        gp.click("#findf button[type=submit]")
        gp.wait_for_function("document.querySelector('#findmsg').textContent.includes('isn')")
        f_none, f_left = gp.inner_text("#findmsg"), gp.locator("#findlist button").count()
        # CL76: "This chapter only" looks in the chapter of the page the reader is on
        gp.check("#findhere")
        gp.fill("#findt", "paragraph 12 of chapter")
        gp.click("#findf button[type=submit]")
        gp.wait_for_function("document.querySelector('#findmsg').textContent.includes('in Placeholder chapter')")
        fh_msg, fh_items = gp.inner_text("#findmsg"), gp.eval_on_selector_all("#findlist button", "e => e.map(x => x.innerText)")
        gp.add_script_tag(content=axe)
        res_fh = gp.evaluate("""async () => (await axe.run('#tocbox', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        fh_over = gp.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        if SHOTS:
            gp.screenshot(path=str(Path(SHOTS) / "find-this-chapter-only.png"))
        gp.uncheck("#findhere")
        # CL79: a chapter heading's "Step through these" runs the found-pages bar over that chapter's pages only, with no new search
        gp.fill("#findt", "manuscript")
        gp.click("#findf button[type=submit]")
        gp.wait_for_selector("#findlist button.findstep")
        st_groups = gp.eval_on_selector_all("#findlist > li.findgroup", "e => e.map(g => [g.querySelector('h3').textContent, [...g.querySelectorAll('button.tocitem')].map(b => +b.dataset.p), !!g.querySelector('button.findstep')])")
        st_name = gp.eval_on_selector_all("#findlist button.findstep", "e => e.map(b => b.textContent)")
        gp.add_script_tag(content=axe)
        res_st = gp.evaluate("""async () => (await axe.run('#tocbox', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        st_over = gp.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        if SHOTS:
            gp.screenshot(path=str(Path(SHOTS) / "find-step-through-chapter.png"))
        st_sent = []
        gp.on("request", lambda r: st_sent.append(r.url) if "/api/find" in r.url and "/marks" not in r.url else None)
        gp.locator("#findlist button.findstep").nth(1).focus()
        gp.keyboard.press("Enter")
        two = st_groups[1][1] if len(st_groups) > 1 else [0]
        gp.wait_for_function(f"document.querySelector('#where').textContent.startsWith('Page {two[0] + 1} of')", timeout=20000)
        gp.wait_for_selector("#foundbar:not([hidden])")
        st_bar, st_toc = gp.inner_text("#foundat"), gp.is_hidden("#tocbox")
        gp.click("#foundprev") if not gp.is_disabled("#foundprev") else None
        st_prev_off = gp.is_disabled("#foundprev")
        gp.click("#foundnext")
        gp.wait_for_function(f"document.querySelector('#where').textContent.startsWith('Page {two[1] + 1} of')" if len(two) > 1 else "true", timeout=20000)
        st_bar2 = gp.inner_text("#foundat")
        gp.click("#foundclose")
        gp.click("#toc")
        gp.wait_for_selector("#findf:not([hidden])")
        check("a chapter heading in Find in this book offers 'Step through these': the found-pages bar runs over that chapter's pages only, from its first, with no new search (keyboard; axe clean, no sideways scroll at 375px)",
              len(st_groups) >= 2 and all(g[2] == (len(g[1]) > 1) for g in st_groups) and st_name and st_name[0].startswith("Step through these") and "pages in Placeholder chapter" in st_name[0]
              and st_bar == f"“manuscript”: found page 1 of {len(two)} · {st_groups[1][0].split(' · ')[0]}" and st_toc and st_prev_off
              and st_bar2.startswith(f"“manuscript”: found page 2 of {len(two)}") and not st_sent and not res_st and st_over <= 0,
              f"{st_groups} {st_name} bar {st_bar!r} then {st_bar2!r} toc hidden {st_toc} prev off {st_prev_off} sent {st_sent} axe {res_st} overflow {st_over}")
        check("Find in this book groups its pages under their chapters ('Placeholder chapter 1 · 1 page'), each page named with its chapter for screen readers, reachable by keyboard in reading order (axe clean, no sideways scroll at 375px)",
              [g[0] for g in f_groups] == [f"Placeholder chapter {i} · 1 page" for i in (1, 2, 3)] and all(g[1] == 1 and g[2] for g in f_groups)
              and all(f"Page {int(p) + 1}, Placeholder chapter {i + 1}" == f_names[i] for i, (p, _) in enumerate(f_items))
              and f_tab_pages == [p for p, _ in f_items] and sorted(map(int, f_tab_pages)) == list(map(int, f_tab_pages)) and not res_fd and fd_over <= 0,
              f"{f_groups} {f_names} tabs {f_tabs}")
        check("Contents' 'This chapter only' finds in the chapter of the page the reader is on, and the count names it (axe clean, no sideways scroll at 375px)",
              fh_msg == "“paragraph 12 of chapter” is on 1 page in Placeholder chapter 1." and len(fh_items) == 1 and "Placeholder chapter 1" in fh_items[0]
              and not res_fh and fh_over <= 0, f"{fh_msg!r} {fh_items} axe {res_fh} overflow {fh_over}")
        gp.fill("#findt", "paragraph 12 of chapter")
        gp.keyboard.press("Enter")
        gp.wait_for_selector("#findlist button")
        gp.locator("#findlist button").nth(1).click()
        gp.wait_for_function(f"document.querySelector('#where').textContent.startsWith('Page {int(f_items[1][0]) + 1} of')", timeout=20000)
        gp.wait_for_selector("#text mark.findmark", timeout=10000)  # CL68: the found words, marked for a moment
        fmk = gp.eval_on_selector_all("#text mark.findmark", "e => e.map(x => x.textContent.length)")
        gp.add_script_tag(content=axe)
        res_fmk = gp.evaluate("""async () => (await axe.run('#text', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        if SHOTS:
            gp.screenshot(path=str(Path(SHOTS) / "find-marks-on-the-page.png"))
        gp.wait_for_function("!document.querySelector('#text mark.findmark')", timeout=10000)
        fmk_text_ok = gp.evaluate("[...document.querySelectorAll('#text p')].every(p => p.childNodes.length > 0)")
        # CL71: step through the found pages from the reading page, each marked; a page turn outside them ends it
        fb_at = gp.inner_text("#foundat")
        gp.click("#foundnext")
        gp.wait_for_function(f"document.querySelector('#where').textContent.startsWith('Page {int(f_items[2][0]) + 1} of')", timeout=20000)
        gp.wait_for_selector("#text mark.findmark", timeout=10000)
        fb_next = (gp.inner_text("#foundat"), gp.is_disabled("#foundnext"), gp.locator("#text mark.findmark").count())
        gp.add_script_tag(content=axe)
        res_fb = gp.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        fb_over = gp.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        if SHOTS:
            gp.screenshot(path=str(Path(SHOTS) / "found-pages-step.png"))
        gp.click("#foundprev"); gp.wait_for_function("document.querySelector('#foundat').textContent.includes('page 2 of')")
        gp.click("#foundprev")
        gp.wait_for_function(f"document.querySelector('#where').textContent.startsWith('Page {int(f_items[0][0]) + 1} of')", timeout=20000)
        fb_first = (gp.inner_text("#foundat"), gp.is_disabled("#foundprev"))
        # CL72: "n" and Shift+N step through the found pages from the keyboard; not with Contents open
        gp.click("#text"); gp.keyboard.press("n")
        gp.wait_for_function(f"document.querySelector('#where').textContent.startsWith('Page {int(f_items[1][0]) + 1} of')", timeout=20000)
        kn_next = gp.inner_text("#foundat")
        gp.click("#toc"); gp.wait_for_selector("#tocbox:not([hidden])")
        gp.evaluate("document.activeElement.blur()"); gp.keyboard.press("n"); gp.wait_for_timeout(400)
        kn_toc = gp.inner_text("#foundat")
        gp.keyboard.press("Escape"); gp.wait_for_selector("#tocbox", state="hidden")
        gp.click("#text"); gp.keyboard.press("Shift+N")
        gp.wait_for_function(f"document.querySelector('#where').textContent.startsWith('Page {int(f_items[0][0]) + 1} of')", timeout=20000)
        kn_back = gp.inner_text("#foundat")
        kn_help = (gp.inner_text("#foundkeys"), gp.get_attribute("#foundnext", "aria-keyshortcuts"), gp.get_attribute("#foundprev", "aria-keyshortcuts"))
        gp.add_script_tag(content=axe)
        res_kn = gp.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        kn_over = gp.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        if SHOTS:
            gp.screenshot(path=str(Path(SHOTS) / "found-pages-keys.png"))
        check("while the found-pages bar shows, 'n' steps to the next found page and Shift+N back; not with Contents open; the key help says so (axe clean, no sideways scroll at 375px)",
              kn_next == "“paragraph 12 of chapter”: found page 2 of 3 · Placeholder chapter 2" and kn_toc == kn_next and kn_back == "“paragraph 12 of chapter”: found page 1 of 3 · Placeholder chapter 1"
              and "n for the next found page" in kn_help[0] and "Shift+N" in kn_help[0] and kn_help[1:] == ("n", "Shift+N") and not res_kn and kn_over <= 0,
              f"{kn_next!r} toc {kn_toc!r} back {kn_back!r} {kn_help} axe {res_kn} overflow {kn_over}")
        gp.wait_for_timeout(1200)
        gp.click("#text"); gp.keyboard.press("ArrowRight")
        gp.wait_for_function(f"document.querySelector('#where').textContent.startsWith('Page {int(f_items[0][0]) + 2} of')", timeout=20000)
        fb_gone = gp.is_hidden("#foundbar")
        check("after a find opens a page, the reading page steps through the found pages (Previous/Next, each marked); a page turn outside them ends it (axe clean, no sideways scroll at 375px)",
              fb_at == "“paragraph 12 of chapter”: found page 2 of 3 · Placeholder chapter 2" and fb_next == ("“paragraph 12 of chapter”: found page 3 of 3 · Placeholder chapter 3", True, 1)
              and fb_first == ("“paragraph 12 of chapter”: found page 1 of 3 · Placeholder chapter 1", True) and fb_gone and not res_fb and fb_over <= 0,
              f"{fb_at!r} {fb_next} {fb_first} gone {fb_gone} axe {res_fb} overflow {fb_over}")
        check("the found-pages bar names the chapter of the found page it stands on, and changes as the steps cross into the next chapter (CL78; axe clean, no sideways scroll at 375px)",
              [fb_at, fb_next[0], fb_first[0]] == [f"“paragraph 12 of chapter”: found page {i} of 3 · Placeholder chapter {i}" for i in (2, 3, 1)]
              and gp.get_attribute("#foundat", "aria-live") == "polite" and not res_fb and fb_over <= 0, f"{fb_at!r} {fb_next[0]!r} {fb_first[0]!r}")
        check("the page a find opens marks the found words for a moment, then the marks go and the page is as it was (axe clean)",
              fmk == [len("paragraph 12 of chapter")] and not res_fmk and fmk_text_ok, f"{fmk} axe {res_fmk}")
        check("Contents has 'Find in this book': it says how many pages, lists each with its chapter, and a tap opens the page (axe clean, no sideways scroll at 375px)",
              f_msg == "“paragraph 12 of chapter” is on 3 pages." and len(f_items) == 3 and "Placeholder chapter 1" in f_items[0][1] and f_none == "“zebra” isn't in this book." and f_left == 0
              and gp.is_hidden("#tocbox") and not res_fd and fd_over <= 0, f"{f_msg!r} {f_items} {f_none!r} axe {res_fd} overflow {fd_over}")
        # CL69: "/" opens Contents with the cursor in "Find in this book"; not while typing, not while quoting; Esc closes
        gp.goto(base + f"/read?book={slug}&p=1", wait_until="networkidle")
        gp.wait_for_selector(".text p:nth-child(2)", timeout=20000)
        gp.wait_for_selector("#findf:not([hidden])", state="attached")
        gp.click("#text")
        gp.keyboard.press("/")
        gp.wait_for_selector("#tocbox:not([hidden])")
        gp.wait_for_function("document.activeElement && document.activeElement.id === 'findt'")
        sl_typed0 = gp.input_value("#findt")
        gp.keyboard.type("ab/")
        sl_typed, sl_open = gp.input_value("#findt"), gp.is_visible("#tocbox")
        sl_keys, sl_short = gp.inner_text("#findkey"), gp.get_attribute("#toc", "aria-keyshortcuts")
        if SHOTS:
            gp.screenshot(path=str(Path(SHOTS) / "reader-slash-opens-find.png"))
        gp.add_script_tag(content=axe)
        res_sl = gp.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        gp.keyboard.press("Escape")
        sl_closed, sl_back = gp.is_hidden("#tocbox"), gp.evaluate("document.activeElement.id")
        gp.click("#quote")
        gp.click("#text")
        gp.keyboard.press("/")
        gp.wait_for_timeout(400)
        sl_quoting = gp.is_hidden("#tocbox")
        gp.click("#qcancel")
        vp = browser.new_context(viewport={"width": 375, "height": 812}, bypass_csp=True).new_page()
        vp.goto(base + f"/read?book={slug}&p=0", wait_until="networkidle")
        vp.wait_for_selector(".text p:nth-child(2)", timeout=20000)
        vp.click("#text")
        vp.keyboard.press("/")
        vp.wait_for_timeout(400)
        sl_visitor = (vp.is_hidden("#tocbox"), vp.get_attribute("#toc", "aria-keyshortcuts"))
        vp.context.close()
        check("'/' on the reading page opens Contents with the cursor in 'Find in this book' for a signed-in reader; typing '/' in the box types it; Esc closes; not while quoting, nor for a visitor; the key help says so (axe clean)",
              sl_typed0 == "" and sl_typed == "ab/" and sl_open and "press / on the page" in sl_keys and sl_short == "/" and not res_sl
              and sl_closed and sl_back == "toc" and sl_quoting and sl_visitor == (True, None),
              f"{sl_typed0!r} {sl_typed!r} open {sl_open} {sl_keys!r} {sl_short} axe {res_sl} closed {sl_closed} back {sl_back} quoting {sl_quoting} visitor {sl_visitor}")
        # CL63 in the browser: find across the shelf from the front room; "Open the pages" hands that book's results to its Contents
        gp.goto(base + "/", wait_until="networkidle")
        gp.wait_for_selector("#sff:not([hidden])")
        gp.fill("#sft", "paragraph 12 of chapter")
        gp.keyboard.press("Enter")
        gp.wait_for_selector("#sflist a")
        sf_msg, sf_items = gp.inner_text("#sfmsg"), gp.eval_on_selector_all("#sflist li", "e => e.map(x => x.innerText)")
        gp.add_script_tag(content=axe)
        res_sf = gp.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        sf_over = gp.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        if SHOTS:
            gp.screenshot(path=str(Path(SHOTS) / "find-in-your-books.png"))
        gp.locator("#sflist a.btn").first.click()
        gp.wait_for_selector("#tocbox:not([hidden]) #findlist button", timeout=20000)
        sf_hand, sf_hand_n = gp.inner_text("#findmsg"), gp.locator("#findlist button").count()
        sf_focus, sf_left = gp.evaluate("document.activeElement.closest('#findlist') !== null"), gp.evaluate("sessionStorage.getItem('chainline.find')")
        sf_typed = gp.input_value("#findt")
        rc_reader = gp.eval_on_selector_all("#findrecent button[data-i]", "e => e.map(x => x.textContent)")  # CL66, below
        gp.locator("#findlist button").first.click()
        gp.wait_for_function("document.querySelector('#tocbox').hidden")
        check("the front room's 'Find in your books' lists each book with how many pages and the first chapters where the words stand, and 'Open the pages' opens that book's Contents with its results (axe clean, no sideways scroll at 375px)",
              sf_msg.startswith("“paragraph 12 of chapter” is in ") and len(sf_items) >= 1 and all("Itumeleng Ntseng" in x and "on " in x and "Open the pages" in x for x in sf_items)
              and all(x.index("in Placeholder chapter 1") < x.index(", Placeholder chapter 2") < x.index(" and 1 more chapter") for x in sf_items)
              and sf_hand.startswith("“paragraph 12 of chapter” is on ") and sf_hand_n >= 1 and sf_focus and sf_left is None and sf_typed == "paragraph 12 of chapter"
              and not res_sf and sf_over <= 0, f"{sf_msg!r} {sf_items} hand {sf_hand!r} {sf_hand_n} focus {sf_focus} left {sf_left} axe {res_sf} overflow {sf_over}")
        # CL74: a chapter named under a book opens that book at the first found page in it, with the found-pages bar
        gp.goto(base + "/", wait_until="networkidle")
        gp.wait_for_selector("#sff:not([hidden])")
        gp.fill("#sft", "paragraph 12 of chapter")
        gp.keyboard.press("Enter")
        gp.wait_for_selector("#sflist a[data-at]")
        ch_links = gp.eval_on_selector_all("#sflist li:first-child a[data-at]", "e => e.map(x => [x.textContent, x.getAttribute('href')])")
        gp.add_script_tag(content=axe)
        res_cl = gp.evaluate("""async () => (await axe.run('#sflist', {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        gp.locator("#sflist li:first-child a[data-at]").nth(1).click()
        gp.wait_for_selector("#foundbar:not([hidden])", timeout=20000)
        gp.wait_for_selector("#text mark.findmark", timeout=10000)
        cl_bar, cl_where, cl_url = gp.inner_text("#foundat"), gp.inner_text("#chapter"), gp.url
        cl_toc, cl_left = gp.is_hidden("#tocbox"), gp.evaluate("sessionStorage.getItem('chainline.find')")
        cl_over = gp.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        if SHOTS:
            gp.screenshot(path=str(Path(SHOTS) / "shelf-find-chapter-opens-page.png"))
        gp.click("#foundnext")
        gp.wait_for_function("document.querySelector('#foundat').textContent.includes('page 3 of 3')", timeout=20000)
        check("a chapter named under a book in 'Find in your books' opens that book at the first found page in it, with the found-pages bar running from there and the words marked; the words stay out of the address (axe clean, no sideways scroll at 375px)",
              [x[0] for x in ch_links] == ["Placeholder chapter 1 in Placeholder Edition", "Placeholder chapter 2 in Placeholder Edition"] and all("&p=" in x[1] and "paragraph" not in x[1] for x in ch_links)
              and cl_bar == "“paragraph 12 of chapter”: found page 2 of 3 · Placeholder chapter 2" and cl_where == "Placeholder chapter 2" and "paragraph" not in cl_url and cl_toc and cl_left is None
              and not res_cl and cl_over <= 0, f"{ch_links} bar {cl_bar!r} chapter {cl_where!r} {cl_url} toc hidden {cl_toc} left {cl_left} axe {res_cl} overflow {cl_over}")
        # CL66: the reader's last five searches, kept only in the browser, offered as taps; Clear removes them
        sent = []
        gp.on("request", lambda r: sent.append((r.url, r.post_data or "")))
        gp.goto(base + "/", wait_until="networkidle")
        gp.wait_for_selector("#sfrecent:not([hidden]) button[data-i]")
        rc_before = gp.eval_on_selector_all("#sfrecent button[data-i]", "e => e.map(x => x.textContent)")
        load_sent = [x for x in sent if "zebra" in x[0] + x[1]]
        gp.add_script_tag(content=axe)
        res_rc = gp.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        rc_over = gp.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        gp.locator("#sfrecent button", has_text="zebra").click()
        gp.wait_for_function("document.querySelector('#sfmsg').textContent.includes('isn')")
        rc_msg, rc_after = gp.inner_text("#sfmsg"), gp.eval_on_selector_all("#sfrecent button[data-i]", "e => e.map(x => x.textContent)")
        gp.evaluate("localStorage.setItem('chainline.recent-finds', JSON.stringify(['one', 'two', 'three', 'four', 'five']))")
        gp.fill("#sft", "Paragraph  12")
        gp.click("#sff button[type=submit]")
        gp.wait_for_function("document.querySelector('#sfrecent button[data-i]').textContent === 'Paragraph 12'")
        rc_cap = gp.evaluate("JSON.parse(localStorage.getItem('chainline.recent-finds'))")
        gp.click("#sfrecent .clear")
        rc_gone = (gp.is_hidden("#sfrecent"), gp.evaluate("localStorage.getItem('chainline.recent-finds')"), gp.evaluate("document.activeElement.id"))
        check("'Find in this book' and 'Find in your books' offer the reader's last searches as taps (kept in the browser only, never sent); a tap searches again, five at most, and Clear removes them (axe clean, no sideways scroll at 375px)",
              rc_reader == ["paragraph 12 of chapter", "manuscript", "zebra"] and rc_before == rc_reader and not load_sent and rc_msg == "“zebra” isn't in any book you can open." and rc_after == ["zebra", "paragraph 12 of chapter", "manuscript"]
              and rc_cap == ["Paragraph 12", "one", "two", "three", "four"] and rc_gone == (True, None, "sft") and not res_rc and rc_over <= 0,
              f"reader {rc_reader} {rc_before} sent {load_sent} {rc_msg!r} {rc_after} cap {rc_cap} gone {rc_gone} axe {res_rc} overflow {rc_over}")
        # QA102: a reader who has met today's share sees tomorrow's (CL60)
        tp = browser.new_context(viewport={"width": 375, "height": 812}, bypass_csp=True).new_page()
        tp.goto(base + "/", wait_until="networkidle")
        tp.evaluate("""async () => fetch('/api/login', {method: 'POST', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({email: 'run@example.com', password: 'runpass123', device: 'run-browser'})})""")
        tp.goto(base + "/room", wait_until="networkidle")
        tp.wait_for_selector(f"form[data-goal='{slug}'] .goalline")
        t_line = tp.inner_text(f"form[data-goal='{slug}'] .goalline").replace("\u00a0", " ")
        if SHOTS:
            tp.locator(f"tr:has(form[data-goal='{slug}'])").screenshot(path=str(Path(SHOTS) / "your-room-tomorrow.png"))
        tp.add_script_tag(content=axe)
        res_t = tp.evaluate("""async () => (await axe.run(document, {runOnly: ['wcag2a', 'wcag2aa']})).violations.map(v => v.id)""")
        t_over = tp.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        check("Your room says tomorrow's share once today's is met (axe clean, no sideways scroll at 375px)",
              t_line.startswith("On track today. From tomorrow, about ") and " a day to finish by " in t_line and t_line.endswith("(2 days).") and not res_t and t_over <= 0, f"{t_line!r} axe {res_t} overflow {t_over}")
        browser.close()



def edition_check_check(room, py, tmp):
    """CL85: `import_books.py edition <file> books --check` says what would change and writes nothing."""
    import hashlib

    def tree():
        h = hashlib.sha256()
        for f in sorted((room / "books").rglob("*")):
            if f.is_file():
                h.update(str(f.relative_to(room)).encode()); h.update(f.read_bytes())
        return h.hexdigest()

    def run(path, *extra):
        return subprocess.run([py, "lab/import_books.py", "edition", str(path), "books", "--check", *extra],
                              cwd=room, capture_output=True, text=True)
    before = tree()
    fresh = tmp / "placeholder-edition-three.md"
    placeholder_edition(fresh, "Placeholder Edition Three", count=2)
    r_new = run(fresh)
    same = run(tmp / "placeholder-edition.md")
    text = (tmp / "placeholder-edition.md").read_text(encoding="utf-8")
    head, *chs = text.split("\n## ")
    chs = ["## " + c for c in chs]
    chs[1] = chs[1].replace("## Placeholder chapter 2", "## Placeholder chapter two", 1)
    chs[2] = chs[2].replace("Placeholder paragraph 3 of chapter 3.", "Placeholder paragraph three, reworded, of chapter 3.")
    chs = [chs[0], chs[1], chs[2].rstrip("\n"), "## Placeholder chapter 4\n\nPlaceholder words for a new chapter.\n"]
    changed = tmp / "placeholder-edition-changed.md"
    changed.write_text(head + "\n" + "\n".join(c.rstrip("\n") + "\n" for c in chs), encoding="utf-8")
    r_ch = run(changed, "--slug", "placeholder-edition")
    fewer = tmp / "placeholder-edition-fewer.md"
    fewer.write_text(head + "\n" + "\n".join(c.rstrip("\n") + "\n" for c in [chs[0], chs[2]]), encoding="utf-8")
    r_few = run(fewer, "--slug", "placeholder-edition")
    import zipfile
    zf = tmp / "placeholder-edition-free-two.zip"
    with zipfile.ZipFile(zf, "w") as z:
        z.write(tmp / "placeholder-edition.md", "placeholder-edition.md")
        z.writestr("book.json", json.dumps({"title": "Placeholder Edition", "free_chapters": 2}))
    r_zip = run(zf)
    after = tree()
    outs = r_new.stdout + same.stdout + r_ch.stdout + r_few.stdout + r_zip.stdout
    check("an edition check writes nothing and never prints the book's text",
          before == after and not (room / "books" / "placeholder-edition-three").exists()
          and all(r.returncode == 0 for r in (r_new, same, r_ch, r_few, r_zip))
          and "Placeholder paragraph" not in outs and "Itumeleng Ntseng" in outs, f"{before == after}")
    check("an edition check says a new book is new, and the same edition changes nothing",
          "a new book" in r_new.stdout and "2 chapters" in r_new.stdout
          and "same, word for word" in same.stdout and "free chapters stay chapter one" in same.stdout,
          (r_new.stdout + same.stdout)[-300:])
    check("an edition check lists added, renamed, reworded and removed chapters with word counts",
          '+ chapter 4 "Placeholder chapter 4" is new (6 words)' in r_ch.stdout
          and 'renamed from "Placeholder chapter 2"' in r_ch.stdout
          and "chapter 3" in r_ch.stdout and "reworded: 1,600 words → 1,601, about 2 words changed" in r_ch.stdout
          and "would go" not in r_ch.stdout
          and '- chapter 2 "Placeholder chapter 2" would go (1,600 words)' in r_few.stdout
          and "was chapter 3" in r_few.stdout, (r_ch.stdout + r_few.stdout)[-600:])
    check("an edition check says when the free chapters move",
          "The free chapters move: chapter one → the first 2" in r_zip.stdout and "(16 free pages)" in r_zip.stdout,
          r_zip.stdout[-300:])


def backup_check_check(room, py, tmp):
    """CL86: `server.py check-backup <zip>` proves a backup restores, and never touches the live data/."""
    import hashlib
    import zipfile

    def tree():
        h = hashlib.sha256()
        for f in sorted((room / "data").rglob("*")):
            if f.is_file() and f.name != "backup.json":  # CL89: the desk's note may record the check
                h.update(str(f.relative_to(room)).encode()); h.update(f.read_bytes())
        return h.hexdigest()

    def srv(*a):
        return subprocess.run([py, "lab/server.py", *a], cwd=room, capture_output=True, text=True)
    note = lambda: json.loads((room / "data" / "backup.json").read_text())
    bdir = tmp / "backups"
    srv("backup", str(bdir))
    srv("backup", str(bdir / "with-key"), "--with-key")
    plain = next(p for p in bdir.glob("*.zip"))
    keyed = next((bdir / "with-key").glob("*.zip"))
    before = tree()
    r_plain = srv("check-backup", str(plain))
    r_keyed = srv("check-backup", str(keyed))
    r_offline = srv("check-backup", str(plain), "--key", str(room / "data" / "keys" / "master.key"))
    wrong = tmp / "wrong.key"
    wrong.write_bytes(b"\x01" * 32)
    r_wrong = srv("check-backup", str(plain), "--key", str(wrong))
    damaged = tmp / "damaged.zip"
    raw = bytearray(plain.read_bytes())
    for k in range(200, min(len(raw) - 100, 4000)):
        raw[k] ^= 0x5A
    damaged.write_bytes(bytes(raw))
    r_dmg = srv("check-backup", str(damaged))
    trunc = tmp / "truncated.zip"
    trunc.write_bytes(plain.read_bytes()[: len(raw) // 2])
    r_trunc = srv("check-backup", str(trunc))
    other = tmp / "other.zip"
    with zipfile.ZipFile(other, "w") as z:
        z.writestr("notes.txt", "placeholder")
    r_other = srv("check-backup", str(other))
    after = tree()
    readers = json.loads((room / "data" / "readers.json").read_text())
    log_n = sum(1 for _ in (room / "data" / "room.log").open(encoding="utf-8"))
    outs = r_plain.stdout + r_keyed.stdout + r_offline.stdout
    names_shown = any(r["email"] in outs or r["name"] in outs for r in readers.values())
    check("a backup check opens the zip apart from the live room and says what it holds",
          before == after and r_plain.returncode == 0 and r_plain.stdout.startswith("This backup can be restored.")
          and f"Readers: {len(readers)} (" in r_plain.stdout and f"activity log: {log_n:,} lines" in r_plain.stdout
          and "Master key: not in this backup" in r_plain.stdout and not names_shown,
          r_plain.stdout[:400])
    check("a backup check proves the key unlocks the pages, from the zip or an offline copy, and refuses a wrong key",
          r_keyed.returncode == 0 and "Master key in this backup: it unlocks the first page of every book." in r_keyed.stdout
          and r_offline.returncode == 0 and "from the file you gave: it unlocks" in r_offline.stdout
          and r_wrong.returncode == 1 and "isn't this room's key" in r_wrong.stdout, r_wrong.stdout[-200:])
    # CL93: the check also compares the backup with the room as it stands, in counts only
    same_room = "The room hasn't changed since this backup." in r_plain.stdout and "Against the room as it stands:" in r_plain.stdout
    log_path = room / "data" / "room.log"
    log_keep = log_path.read_bytes()
    rd_path = room / "data" / "readers.json"
    rd_keep = rd_path.read_text()
    rds = json.loads(rd_keep)
    rds["cl93-placeholder-reader"] = {"name": "CL93 Placeholder", "email": "cl93@example.invalid", "code": 9393, "status": "active", "devices": []}
    rd_path.write_text(json.dumps(rds))
    with log_path.open("a", encoding="utf-8") as f:
        f.write(json.dumps({"t": "2026-12-25 12:00:00", "event": "login", "reader": "cl93-placeholder-reader"}) + "\n")
    r_moved = srv("check-backup", str(plain))
    rd_path.write_text(rd_keep)
    log_path.write_bytes(log_keep)
    check("a backup check compares the backup with the room as it stands: unchanged, then a reader and a log line added since, in counts only (CL93)",
          same_room and r_moved.returncode == 0 and "(1 added since, 0 no longer in the room)" in r_moved.stdout
          and f"activity log: then {log_n:,} lines, now {log_n + 1:,}" in r_moved.stdout
          and "The room has moved on since this backup: back up again" in r_moved.stdout
          and "CL93 Placeholder" not in r_moved.stdout and "cl93@example.invalid" not in r_moved.stdout and before == after,
          r_moved.stdout[-500:])
    # CL89: the desk says whether the newest backup was checked; an older zip, or a newer backup, says nothing yet
    st_keyed = note().get("checked")
    newer = tmp / "backups-89"
    srv("backup", str(newer))
    st_new = {"checked": note().get("checked")}
    nz = next(newer.glob("*.zip"))
    r_old = srv("check-backup", str(plain))
    st_old = {"checked": note().get("checked")}
    r_fail = srv("check-backup", str(nz), "--key", str(wrong))
    st_fail = {"checked": note().get("checked")}
    r_pass = srv("check-backup", str(nz))
    n_pass = note()
    st_pass = {"checked": n_pass.get("checked")}
    readers_txt = json.dumps(n_pass)
    check("the desk's Backups line says whether the newest backup was checked, and how it went (CL89)",
          isinstance(st_keyed, dict) and st_keyed.get("ok") is True and "the desk now shows it as checked" in r_keyed.stdout
          and st_new["checked"] is None and st_old["checked"] is None and "desk now shows" not in r_old.stdout
          and st_fail["checked"] and st_fail["checked"]["ok"] is False and r_fail.returncode == 1
          and st_pass["checked"]["ok"] is True and r_pass.returncode == 0
          and set(n_pass) == {"at", "files", "bytes", "with_key", "name", "checked"} and set(n_pass["checked"]) == {"at", "ok", "room"}
          and not any(r["email"] in readers_txt or r["name"] in readers_txt for r in readers.values()),
          f"{st_keyed} {st_new.get('checked')} {st_old.get('checked')} {st_fail.get('checked')} {st_pass.get('checked')}")
    # CL94: the check's note also says whether the room had moved on since that backup, counts only
    rm_same = n_pass["checked"].get("room") or {}
    rd94 = json.loads(rd_path.read_text())
    rd94["cl94-placeholder-reader"] = {"name": "CL94 Placeholder", "email": "cl94@example.invalid", "code": 9494, "status": "active", "devices": []}
    rd_keep94 = rd_path.read_text()
    rd_path.write_text(json.dumps(rd94))
    r94 = srv("check-backup", str(nz))
    n94 = note()
    rd_path.write_text(rd_keep94)
    rm_moved = n94.get("checked", {}).get("room") or {}
    check("a check of the newest backup notes for the desk whether the room had moved on since, as a yes/no and counts only (CL94)",
          rm_same.get("moved") is False and rm_same.get("readers_added") == 0
          and r94.returncode == 0 and rm_moved.get("moved") is True and rm_moved.get("readers_added") == 1 and rm_moved.get("readers_gone") == 0
          and set(rm_moved) <= {"moved", "readers_added", "readers_gone", "places", "log_lines", "quotes", "books_changed"}
          and all(isinstance(v, int) for v in rm_moved.values())
          and "CL94" not in json.dumps(n94) and "cl94@" not in json.dumps(n94),
          f"{rm_same} {rm_moved}")
    check("a damaged, cut-short or foreign zip is refused plainly",
          r_dmg.returncode == 1 and "can't be restored" in r_dmg.stdout and "Traceback" not in r_dmg.stderr
          and r_trunc.returncode == 1 and "can't be restored" in r_trunc.stdout and "Traceback" not in r_trunc.stderr
          and r_other.returncode == 1 and "isn't a Chainline backup" in r_other.stdout,
          (r_dmg.stdout + r_dmg.stderr[-200:] + r_trunc.stdout + r_other.stdout)[:500])


def restore_check(room, py, tmp):
    """CL87: `server.py restore <zip> [--key]` restores into a room with no data, and refuses anything else."""
    import hashlib
    bdir = tmp / "restore-backups"
    subprocess.run([py, "lab/server.py", "backup", str(bdir)], cwd=room, check=True, capture_output=True)
    plain = next(bdir.glob("*.zip"))
    fresh = tmp / "fresh-room"
    shutil.copytree(room, fresh, ignore=shutil.ignore_patterns("data", "__pycache__", "bk"))
    (fresh / "data" / "keys").mkdir(parents=True)  # an empty folder left from an unzip is fine

    def rs(where, *a):
        return subprocess.run([py, "lab/server.py", "restore", *a], cwd=where, capture_output=True, text=True)
    live = lambda: hashlib.sha256(b"".join(f.read_bytes() for f in sorted((room / "data").rglob("*")) if f.is_file())).hexdigest()
    before = live()
    r_live = rs(room, str(plain), "--key", str(room / "data" / "keys" / "master.key"))
    r_nokey = rs(fresh, str(plain))
    nokey_left = [f for f in (fresh / "data").rglob("*") if f.is_file()]
    damaged = tmp / "restore-damaged.zip"
    damaged.write_bytes(plain.read_bytes()[: plain.stat().st_size // 2])
    r_dmg = rs(fresh, str(damaged), "--key", str(room / "data" / "keys" / "master.key"))
    r_ok = rs(fresh, str(plain), "--key", str(room / "data" / "keys" / "master.key"))
    r_again = rs(fresh, str(plain), "--key", str(room / "data" / "keys" / "master.key"))
    same_readers = (fresh / "data" / "readers.json").read_bytes() == (room / "data" / "readers.json").read_bytes()
    same_key = (fresh / "data" / "keys" / "master.key").read_bytes() == (room / "data" / "keys" / "master.key").read_bytes()
    check("restore refuses a room that has data, a backup with no key, and a damaged zip, and writes nothing then",
          r_live.returncode == 1 and "won't touch it" in r_live.stdout and live() == before
          and r_nokey.returncode == 1 and "--key" in r_nokey.stdout and not nokey_left
          and r_dmg.returncode == 1 and "Nothing was restored" in r_dmg.stdout and "Traceback" not in r_dmg.stderr,
          (r_live.stdout + r_nokey.stdout[-120:] + r_dmg.stdout[-80:])[:400])
    status = None
    port = free_port()
    base = f"http://127.0.0.1:{port}"
    srv = subprocess.Popen([py, "lab/server.py", "run", "--port", str(port)], cwd=fresh, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(50):
            try:
                urllib.request.urlopen(base + "/api/shelf", timeout=1)
                break
            except OSError:
                time.sleep(0.1)
        op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        op.open(urllib.request.Request(base + "/api/login", data=json.dumps(
            {"email": "two@example.com", "password": "testpass456", "device": "restore-drill"}).encode(),
            headers={"Content-Type": "application/json"}), timeout=30)
        slug = json.loads(urllib.request.urlopen(base + "/api/shelf", timeout=10).read())[0]["slug"]
        with op.open(base + f"/api/page?book={slug}&n=1", timeout=30) as r:
            status, pg = r.status, json.loads(r.read())
    except Exception as e:  # a failed drill shows as a failure
        pg = {"error": str(e)[:200]}
    finally:
        srv.terminate()
        srv.wait()
    check("restore puts a backup and its key into a fresh room, which then opens, signs a reader in and serves a page",
          r_ok.returncode == 0 and "Restored into data/." in r_ok.stdout and same_readers and same_key
          and status == 200 and "error" not in pg and r_again.returncode == 1 and "won't touch it" in r_again.stdout,
          f"{r_ok.stdout[-160:]} {status} {str(pg)[:80]}")


def new_chapters_check(room, py, tmp):
    """CL20: a re-imported edition with more chapters tells a reader what's new since they last read."""
    subprocess.run([py, "lab/server.py", "add", "Serial Reader", "serial@example.com", "serialpass1"], cwd=room, check=True, capture_output=True)
    rid = next(k for k, v in json.loads((room / "data" / "readers.json").read_text()).items() if v["email"] == "serial@example.com")
    prog = room / "data" / "progress.json"
    allp = json.loads(prog.read_text()) if prog.exists() else {}
    allp[rid] = {"placeholder-edition-two": {"page": 5, "furthest": 5, "at": 1, "known": 3}}
    prog.write_text(json.dumps(allp))
    ed = tmp / "placeholder-edition-two-longer.md"
    placeholder_edition(ed, "Placeholder Edition Two", count=5)
    subprocess.run([py, "lab/import_books.py", "edition", str(ed), "books"], cwd=room, check=True, capture_output=True)
    subprocess.run([py, "lab/prepare.py"], cwd=room, check=True, capture_output=True)
    port = free_port()
    base = f"http://127.0.0.1:{port}"
    srv = subprocess.Popen([py, "lab/server.py", "run", "--port", str(port)], cwd=room, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(50):
            try:
                urllib.request.urlopen(base + "/api/shelf", timeout=1)
                break
            except OSError:
                time.sleep(0.1)
        op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

        def call(path, body=None):
            req = urllib.request.Request(base + path, data=json.dumps(body).encode() if body is not None else None,
                                         headers={"Content-Type": "application/json"})
            with op.open(req, timeout=60) as r:
                return json.loads(r.read() or b"{}")
        call("/api/login", {"email": "serial@example.com", "password": "serialpass1", "device": "serial-phone"})
        mine = {b["slug"]: b["new_chapters"] for b in call("/api/room")["books"]}
        prog_api = call("/api/progress")["placeholder-edition-two"]["new_chapters"]
        toc = call("/api/contents?book=placeholder-edition-two")["chapters"]
        check("a longer edition tells a reader '2 new chapters since you last read', and the contents mark them",
              mine.get("placeholder-edition-two") == 2 and mine.get("placeholder-edition") == 0 and prog_api == 2
              and [c["new"] for c in toc] == [False, False, False, True, True], f"{mine} {[c['new'] for c in toc]}")
        call(f"/api/page?book=placeholder-edition-two&n={toc[1]['start']}")
        still = call("/api/room")["books"]
        call(f"/api/page?book=placeholder-edition-two&n={toc[3]['start']}")
        after = call("/api/room")["books"]
        n_of = lambda bs: next(b["new_chapters"] for b in bs if b["slug"] == "placeholder-edition-two")
        check("the note stays until the reader opens a new chapter", n_of(still) == 2 and n_of(after) == 0, f"{n_of(still)} then {n_of(after)}")
    finally:
        srv.terminate()
        srv.wait()


def online_check(room, py, slug):
    """CL9: backups (key left out unless asked) and the --proxy mode for HTTPS."""
    import zipfile
    out = subprocess.run([py, "lab/server.py", "backup", str(room / "bk")], cwd=room, capture_output=True, text=True).stdout
    out2 = subprocess.run([py, "lab/server.py", "backup", str(room / "bk"), "--with-key"], cwd=room, capture_output=True, text=True).stdout
    zips = sorted((room / "bk").glob("*.zip"))
    plain = [z for z in zips if "WITH-KEY" not in z.name]
    keyed = [z for z in zips if "WITH-KEY" in z.name]
    names = zipfile.ZipFile(plain[0]).namelist() if plain else []
    knames = zipfile.ZipFile(keyed[0]).namelist() if keyed else []
    check("a backup keeps readers and pages but leaves the key out unless asked",
          "data/readers.json" in names and "data/progress.json" in names and not any("keys/" in n for n in names)
          and "data/keys/master.key" in knames, out.strip()[-60:] + " | " + out2.strip()[-30:])

    port = free_port()
    base = f"http://127.0.0.1:{port}"
    srv = subprocess.Popen([py, "lab/server.py", "run", "--proxy", "--port", str(port)], cwd=room,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(50):
            try:
                urllib.request.urlopen(base + "/api/shelf", timeout=1)
                break
            except OSError:
                time.sleep(0.1)
        req = urllib.request.Request(base + "/api/login", data=json.dumps(
            {"email": "two@example.com", "password": "testpass456", "device": "reader-phone"}).encode(),
            headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=30) as r:
            cookie, hsts = r.headers.get("Set-Cookie", ""), r.headers.get("Strict-Transport-Security", "")
        check("online (--proxy): cookies are Secure and HTTPS is pinned", "Secure" in cookie and "max-age" in hsts, cookie[-40:])

        def page(ip):
            rq = urllib.request.Request(base + f"/api/page?book={slug}&n=0", headers={"X-Forwarded-For": ip})
            try:
                return urllib.request.urlopen(rq, timeout=30).status
            except urllib.error.HTTPError as e:
                return e.code
        a = [page("203.0.113.7") for _ in range(8)]
        other = page("198.51.100.9")
        check("online (--proxy): the pace limit counts each visitor's own address", 429 in a and other == 200, f"{a} then {other}")
        rq = urllib.request.Request(base + f"/api/page?book={slug}&n=0", headers={"X-Forwarded-For": "203.0.113.7"})
        try:
            urllib.request.urlopen(rq, timeout=30)
            retry = None
        except urllib.error.HTTPError as e:
            retry = json.loads(e.read()).get("retry")
        check("the pace limit says how many seconds until the next page", isinstance(retry, int) and 1 <= retry <= 8, str(retry))
    finally:
        srv.terminate()


def main():
    books_arg = sys.argv[sys.argv.index("--books") + 1] if "--books" in sys.argv else None
    tmp = Path(tempfile.mkdtemp(prefix="chainline-test-"))
    room = tmp / "chainline"
    shutil.copytree(HERE, room, ignore=shutil.ignore_patterns("data", "books", "__pycache__"))
    py = sys.executable
    if books_arg:
        shutil.copytree(books_arg, room / "books")
    else:
        ed = tmp / "placeholder-edition.md"
        placeholder_edition(ed)
        subprocess.run([py, "lab/import_books.py", "edition", str(ed), "books"], cwd=room, check=True)
        ed2 = tmp / "placeholder-edition-two.md"
        placeholder_edition(ed2, "Placeholder Edition Two")
        subprocess.run([py, "lab/import_books.py", "edition", str(ed2), "books"], cwd=room, check=True)
        # L1: the Library's "Send to Chainline" zip (edition + book.json card) re-imports book two in one step
        import zipfile
        sent = tmp / "placeholder-edition-two-for-chainline.zip"
        with zipfile.ZipFile(sent, "w") as z:
            z.write(ed2, "placeholder-edition-two-2026-12-22.md")
            z.writestr("book.json", json.dumps({"title": "Placeholder Edition Two", "author": "Itumeleng Ntseng", "colour": "#2a5db0",
                                                "subtitle": "Placeholder subtitle", "blurb": "Placeholder blurb.", "free_chapters": 2}))
            z.writestr("glossary.json", json.dumps({"from": "the Library", "words": {"placeholder": GLOSS_SAMPLE}}))
        subprocess.run([py, "lab/import_books.py", "edition", str(sent), "books"], cwd=room, check=True, capture_output=True)
        card = json.loads((room / "books" / "placeholder-edition-two" / "book.json").read_text())
        check("a Send to Chainline zip brings the book's card in one step",
              card.get("colour") == "#2a5db0" and card.get("subtitle") == "Placeholder subtitle" and card.get("free_chapters") == 2
              and card.get("author") == "Itumeleng Ntseng", str({k: card.get(k) for k in ("colour", "free_chapters", "free_pages")}))
        g2 = json.loads((room / "books" / "placeholder-edition-two" / "glossary.json").read_text())
        check("the zip's glossary (written in the Library) comes with it", g2.get("words") == {"placeholder": GLOSS_SAMPLE})
        # a placeholder saga order for the test only: the real orders are the author's to set
        (room / "saga.json").write_text(json.dumps({"lived": ["placeholder-edition", "placeholder-edition-two"], "written": []}))
        gl = room / "books" / "placeholder-edition" / "glossary.json"
        check("an imported book's glossary starts empty", json.loads(gl.read_text())["words"] == {})
        edition_check_check(room, py, tmp)
        # a placeholder sample, for this test only: the real meanings are the author's to write
        gl.write_text(json.dumps({"words": {"placeholder": GLOSS_SAMPLE, "no such word here": "unused"}}))
    out = subprocess.run([py, "lab/prepare.py"], cwd=room, check=True, capture_output=True, text=True).stdout
    print(out.strip())
    if not books_arg:
        meta = json.loads((room / "data" / "books" / "placeholder-edition" / "meta.json").read_text())
        check("swaps keep only pairs the book uses both ways",
              meta["swaps"] == [["somebody", "someone"], ["anybody", "anyone"]], str(meta["swaps"]))

    sys.path.insert(0, str(room / "lab"))
    from server import hash_pw  # noqa: E402
    (room / "data" / "desk.json").write_text(json.dumps({"pw": hash_pw("deskpass123")}))
    for args in (["Test Reader", "test@example.com", "testpass123"], ["Second Reader", "two@example.com", "testpass456"]):
        subprocess.run([py, "lab/server.py", "add", *args], cwd=room, check=True, capture_output=True)

    port = free_port()
    base = f"http://127.0.0.1:{port}"
    srv = subprocess.Popen([py, "lab/server.py", "run", "--port", str(port)], cwd=room,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(50):
            try:
                urllib.request.urlopen(base + "/api/shelf", timeout=1)
                break
            except OSError:
                time.sleep(0.1)

        def client():
            return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

        def call(op, path, body=None):
            data = json.dumps(body).encode() if body is not None else None
            req = urllib.request.Request(base + path, data=data, headers={"Content-Type": "application/json"})
            try:
                with op.open(req, timeout=120) as r:
                    return r.status, json.loads(r.read() or b"{}")
            except urllib.error.HTTPError as e:
                return e.code, json.loads(e.read() or b"{}")

        anon = client()
        st, shelf = call(anon, "/api/shelf")
        check("shelf opens", st == 200 and len(shelf) >= 1, ", ".join(b["title"] for b in shelf))
        two = next((x for x in shelf if x["slug"] == "placeholder-edition-two"), None)
        if two:
            st2, p2 = call(anon, f"/api/page?book=placeholder-edition-two&n={shelf[0]['free_pages'] + 1}")
            check("two free chapters read free when the card says so", two["free_chapters"] == 2
                  and two["free_pages"] > shelf[0]["free_pages"] and st2 == 200, f"{two['free_pages']} free pages")
        b = shelf[0]
        slug, fp = b["slug"], b["free_pages"]
        blob = (room / "data" / "books" / slug / "0000.bin").read_bytes()
        check("pages are encrypted on disk", b"Placeholder" not in blob and b" the " not in blob)
        st, _ = call(anon, f"/api/page?book={slug}&n=0")
        check("a visitor reads chapter one free", st == 200)
        st, p = call(anon, f"/api/page?book={slug}&n={fp}")
        check("a visitor is asked to sign in at chapter two", st == 401 and p.get("error") == "signin")

        r1 = client()
        st, _ = call(r1, "/api/login", {"email": "test@example.com", "password": "testpass123", "device": "phone"})
        check("a reader signs in", st == 200)
        st, page = call(r1, f"/api/page?book={slug}&n={min(fp + 1, b['pages'] - 1)}")
        check("the reader reads past chapter one", st == 200)
        copied = " ".join("".join(run[0] for run in para) for para in page["paras"])
        check("copied text is scrambled", " the " not in copied.lower(), copied[:50] + "…")

        if not books_arg:
            sys.path.insert(0, str(room / "lab"))
            from prepare import permutation  # noqa: E402
            master = (room / "data" / "keys" / "master.key").read_bytes()
            marked = [run for para in page["paras"] for run in para if len(run) == 3]
            g = page.get("gloss") or [{}]
            plain = ["".join({v: k for k, v in permutation(master, k).items()}.get(c, c) for c in g[0].get("meaning", ""))
                     for k in range(16)]
            check("glossary words are marked, with the author's meaning (scrambled like the page)",
                  len(marked) >= 1 and len(g) == 1 and GLOSS_SAMPLE in plain and g[0]["meaning"] != GLOSS_SAMPLE,
                  f"{len(marked)} marked")

        desk = client()
        call(desk, "/api/desk/login", {"password": "deskpass123"})
        t0 = time.time()
        st, tr = call(desk, "/api/desk/trace", {"text": copied})
        top = (tr.get("matches") or [{}])[0]
        check("the desk traces a copied page to its reader",
              top.get("name") == "Test Reader" and top.get("agree") == top.get("of"),
              f"{tr.get('message', '')[:90]} · {time.time() - t0:.1f}s")

        # CL4: accessible mode, switched on at the desk for one reader
        st, rl = call(desk, "/api/desk/readers")
        two = next(x for x in rl if x["name"] == "Second Reader")
        st, _ = call(desk, "/api/desk/accessible", {"id": two["id"], "on": True})
        r2 = client()
        call(r2, "/api/login", {"email": "two@example.com", "password": "testpass456", "device": "reader-phone"})
        st, apage = call(r2, f"/api/page?book={slug}&n={min(fp + 1, b['pages'] - 1)}")
        atext = " ".join("".join(run[0] for run in para) for para in apage["paras"])
        nb_a, nb_n = atext.count("\u00a0"), copied.count("\u00a0")
        check("accessible mode serves real text with heavier marks", st == 200 and apage.get("accessible")
              and " the " in atext.replace("\u00a0", " ") and nb_a > 2 * max(1, nb_n), f"{nb_a} vs {nb_n} marked spaces")
        font = r2.open(base + "/font/s").read()
        check("accessible mode gets the plain reading font", font == (room / "data" / "fonts" / "base.ttf").read_bytes())
        st, tr2 = call(desk, "/api/desk/trace", {"text": atext})
        top2 = (tr2.get("matches") or [{}])[0]
        check("the desk traces an accessible-mode copy to its reader",
              top2.get("name") == "Second Reader" and top2.get("agree") == top2.get("of") and top2.get("of", 0) > top.get("of", 0),
              tr2.get("message", "")[:110])
        st, tr3 = call(desk, "/api/desk/trace", {"text": copied})
        check("an ordinary copy still traces to its reader with one reader in accessible mode",
              (tr3.get("matches") or [{}])[0].get("name") == "Test Reader" and "Test Reader fits every mark" in tr3.get("message", ""))
        call(desk, "/api/desk/accessible", {"id": two["id"], "on": False})
        st, bpage = call(r2, f"/api/page?book={slug}&n={min(fp + 1, b['pages'] - 1)}")
        btext = " ".join("".join(run[0] for run in para) for para in bpage["paras"])
        check("switching it off at the desk scrambles again", " the " not in btext.lower())

        for dev in ("laptop", "tablet"):
            call(client(), "/api/login", {"email": "test@example.com", "password": "testpass123", "device": dev})
        st, _ = call(client(), "/api/login", {"email": "test@example.com", "password": "testpass123", "device": "fourth"})
        check("a fourth device is refused", st == 403)
        st, _ = call(r1, f"/api/page?book={slug}&n={min(fp + 2, b['pages'] - 1)}")
        check("a newer sign-in ends the older one", st == 401)

        # CL2: the place follows the reader; your room lists books and devices
        laptop = client()
        call(laptop, "/api/login", {"email": "test@example.com", "password": "testpass123", "device": "laptop"})
        st, prog = call(laptop, "/api/progress")
        read_at = min(fp + 1, b["pages"] - 1)
        check("the reader's place follows them to another device", st == 200 and prog.get(slug, {}).get("page") == read_at,
              str(prog))
        st, mine = call(laptop, "/api/room")
        bk = next((x for x in mine.get("books", []) if x["slug"] == slug), {})
        check("your room shows progress per book", st == 200 and bk.get("pct") == round(100 * (read_at + 1) / b["pages"]),
              f"{bk.get('pct')}%")
        devs = mine.get("devices", [])
        check("your room lists 3 of 3 devices, this one marked", len(devs) == 3 and sum(d["current"] for d in devs) == 1)
        other = next(d for d in devs if not d["current"])
        st, _ = call(laptop, "/api/room/remove-device", {"handle": other["handle"]})
        st2, _ = call(laptop, "/api/room/remove-device", {"handle": next(d for d in devs if not d["current"] and d != other)["handle"]})
        st3, mine = call(laptop, "/api/room")
        check("a reader removes a device, once a week", st == 200 and st2 == 429 and len(mine["devices"]) == 2, f"{st} {st2}")
        st, _ = call(client(), "/api/login", {"email": "test@example.com", "password": "testpass123", "device": "fourth"})
        check("the freed place takes a new device", st == 200)
        st, _ = call(anon, "/api/room")
        check("your room needs sign-in", st == 401)

        # CL6: quote cards
        q = client()
        call(q, "/api/login", {"email": "test@example.com", "password": "testpass123", "device": "fourth"})
        qn = min(fp + 3, b["pages"] - 1)
        st, qp = call(q, f"/api/page?book={slug}&n={qn}")
        para = "".join(run[0] for run in qp["paras"][1])
        st, qc = call(q, "/api/quote", {"book": slug, "n": qn, "text": para[:120]})
        check("a reader makes a quote card from their own page", st == 200 and qc.get("left") == 9
              and qc.get("author") == "Itumeleng Ntseng" and qc.get("quote") == " ".join(para[:120].replace("\u00a0", " ").split()),
              f"{st} {qc.get('left')}")
        st_long, _ = call(q, "/api/quote", {"book": slug, "n": qn, "text": " ".join("".join(r[0] for r in p) for p in qp["paras"][:3])})
        st_off, _ = call(q, "/api/quote", {"book": slug, "n": qn, "text": "Qzxv wkkp nothing like this page"})
        st_anon, _ = call(anon, "/api/quote", {"book": slug, "n": 0, "text": "Placeholder"})
        check("a quote over 280 characters, not on the page, or signed out is refused",
              (st_long, st_off, st_anon) == (400, 400, 401), f"{st_long} {st_off} {st_anon}")
        for _ in range(9):
            call(q, "/api/quote", {"book": slug, "n": qn, "text": para[:60]})
        st, _ = call(q, "/api/quote", {"book": slug, "n": qn, "text": para[:60]})
        logged = [json.loads(x) for x in (room / "data" / "room.log").read_text().splitlines() if '"quote"' in x]
        check("ten quote cards a month, each logged with the reader's mark", st == 429 and len(logged) == 10
              and all(e.get("mark") and e.get("chars") for e in logged), f"{st}, {len(logged)} logged")
        # CL90: Your room lists the reader's quote cards (where, never the words), newest first, each opening its page
        st_r, rq = call(q, "/api/room")
        qd = rq.get("quotes", {}) if st_r == 200 else {}
        qtxt = json.dumps(qd)
        check("Your room lists a reader's quote cards: book, page and chapter, how many are left, and never the words (CL90)",
              st_r == 200 and qd.get("this_month") == 10 and qd.get("left") == 0 and qd.get("a_month") == 10
              and len(qd.get("made", [])) == 10 and all(x["slug"] == slug and x["page"] == qn and x["chapter"] for x in qd["made"])
              and [x["at"] for x in qd["made"]] == sorted((x["at"] for x in qd["made"]), reverse=True)
              and para[:30] not in qtxt and " ".join(para[:30].split()) not in qtxt, qtxt[:300])

        # CL91: the desk's One reader lists the same cards (where, never the words); a page a re-import took away is skipped
        tid91 = next(x for x in call(desk, "/api/desk/readers")[1] if x["name"] == "Test Reader")["id"]
        qpath = room / "data" / "quotes.json"
        qkeep = qpath.read_text()
        qall = json.loads(qkeep)
        qall.setdefault(tid91, []).append({"book": slug, "page": 99999, "chars": 40, "at": int(time.time()) + 5})
        qpath.write_text(json.dumps(qall))
        st_d, dq = call(desk, f"/api/desk/reader?id={tid91}")
        st_dn, _ = call(q, f"/api/desk/reader?id={tid91}")
        qpath.write_text(qkeep)
        dtxt = json.dumps(dq.get("quotes", []))
        check("the desk's One reader lists the reader's quote cards as Your room does, skipping a page that's gone, never the words (CL91)",
              st_d == 200 and st_dn == 401 and dq.get("quotes") == qd.get("made") and len(dq["quotes"]) == 10
              and all(x["page"] < 99999 for x in dq["quotes"]) and para[:30] not in dtxt, f"{st_d} {st_dn} {dtxt[:200]}")

        # CL7: both ways
        st, sg = call(q, "/api/saga")
        check("the saga map gives both orders, marking the one not set yet",
              st == 200 and sg["lived"] == ["placeholder-edition", "placeholder-edition-two"] and sg["lived_set"]
              and not sg["written_set"] and sorted(sg["written"]) == sorted(sg["lived"]) and sg["chosen"] is None, str(sg))
        st, _ = call(q, "/api/saga/choose", {"order": "lived"})
        st2, sg = call(q, "/api/saga")
        st3, _ = call(q, "/api/saga/choose", {"order": "sideways"})
        check("a reader's chosen order is kept by the room", st == 200 and sg.get("chosen") == "lived" and st3 == 400)

        # CL8: holdings
        import datetime
        day = lambda d: (datetime.date.today() + datetime.timedelta(days=d)).isoformat()
        tid = next(x for x in call(desk, "/api/desk/readers")[1] if x["name"] == "Test Reader")["id"]
        past = min(fp + 1, b["pages"] - 1)
        hold = lambda **kw: call(desk, "/api/desk/holding", {"id": tid, "book": slug, **kw})[0]
        two_past = next((x["free_pages"] for x in shelf if x["slug"] == "placeholder-edition-two"), past)
        st_page = lambda book=slug: call(q, f"/api/page?book={book}&n={past if book == slug else two_past}")
        hold(kind="borrow", until=day(-1))
        st, cl = st_page()
        st_free, _ = call(q, f"/api/page?book={slug}&n=0")
        check("a book closes when its borrow ends, chapter one stays free", st == 403 and cl.get("error") == "closed"
              and "ended" in cl.get("message", "") and st_free == 200, cl.get("message", ""))
        hold(kind="borrow", until=day(1))
        st_b, _ = st_page()
        st_other, oth = st_page("placeholder-edition-two")
        check("a running borrow reads on; a book not held stops after chapter one",
              st_b == 200 and st_other == 403 and "Ask the author" in oth.get("message", ""), f"{st_b} {st_other}")

        # CL19: a reader asks the author for a closed book; the desk answers
        two_slug = "placeholder-edition-two"
        st_ask, a1 = call(q, "/api/ask", {"book": two_slug, "note": "  Placeholder note\nfor the test.  "})
        st_again, a2 = call(q, "/api/ask", {"book": two_slug})
        st_open, _ = call(q, "/api/ask", {"book": slug})
        st_long, _ = call(q, "/api/ask", {"book": two_slug, "note": "x" * 201})
        st_anon, _ = call(anon, "/api/ask", {"book": two_slug})
        asked = {x["slug"]: x["asked"] for x in call(q, "/api/room")[1]["books"]}
        check("a reader asks for a closed book once; an open book, a long note and a visitor are refused",
              (st_ask, st_again, st_open, st_long, st_anon) == (200, 200, 400, 400, 401) and "already" in a2.get("message", "")
              and asked.get(two_slug) == a1.get("at") and asked.get(slug) is None, f"{st_ask} {st_again} {st_open} {st_long} {st_anon}")
        st, rq = call(desk, "/api/desk/requests")
        st_anon, _ = call(anon, "/api/desk/requests")
        st_anon2, _ = call(anon, "/api/desk/request", {"id": rq[0]["id"] if rq else "", "action": "own"})
        check("the desk lists the request with the reader's note; only the desk",
              st == 200 and len(rq) == 1 and rq[0]["note"] == "Placeholder note for the test." and rq[0]["name"] == "Test Reader"
              and rq[0]["title"] == "Placeholder Edition Two" and (st_anon, st_anon2) == (401, 401), str(rq))
        st_g, g = call(desk, "/api/desk/request", {"id": rq[0]["id"], "action": "borrow"})
        st_twice, _ = call(desk, "/api/desk/request", {"id": rq[0]["id"], "action": "own"})
        st_read = call(q, f"/api/contents?book={two_slug}")[1]["chapters"][1]["open"]  # opens now (no page turned: the pace limit stays for later checks)
        left = call(desk, "/api/desk/requests")[1]
        lab = {x["slug"]: (x["holding"]["label"], x["asked"]) for x in call(q, "/api/room")[1]["books"]}
        check("'Borrow 30 days' lends the book at once and closes the request",
              st_g == 200 and st_twice == 404 and st_read is True and left == [] and lab[two_slug] == (f"Borrowed until {day(30)}", None),
              f"{g.get('message')} {st_read} {lab[two_slug]}")
        call(desk, "/api/desk/holding", {"id": tid, "book": two_slug, "kind": "none"})
        call(q, "/api/ask", {"book": two_slug})
        rid2 = call(desk, "/api/desk/requests")[1][0]["id"]
        st_d, _ = call(desk, "/api/desk/request", {"id": rid2, "action": "dismiss"})
        st_shut, _ = st_page(two_slug)
        check("dismissing a request leaves the book closed", st_d == 200 and st_shut == 403 and call(desk, "/api/desk/requests")[1] == [])
        # CL34: one book to every reader at once; readers who already read everything are left alone
        snap = {x["id"]: x["holdings"][two_slug] for x in call(desk, "/api/desk/readers")[1]}
        st_l1, l1 = call(desk, "/api/desk/holding-all", {"book": two_slug, "kind": "borrow", "until": day(10)})
        mid1 = {x["id"]: x["holdings"][two_slug] for x in call(desk, "/api/desk/readers")[1]}
        st_l2, l2 = call(desk, "/api/desk/holding-all", {"book": two_slug, "kind": "borrow", "until": day(5)})
        mid2 = {x["id"]: x["holdings"][two_slug] for x in call(desk, "/api/desk/readers")[1]}
        st_o1, o1 = call(desk, "/api/desk/holding-all", {"book": two_slug, "kind": "own"})
        mid3 = {x["id"]: x["holdings"][two_slug] for x in call(desk, "/api/desk/readers")[1]}
        bad_all = [call(desk, "/api/desk/holding-all", x)[0] for x in (
            {"book": two_slug, "kind": "none"}, {"book": two_slug, "kind": "borrow", "until": "2020-01-01"},
            {"book": two_slug, "kind": "borrow", "until": ""}, {"book": "no-such-book", "kind": "own"})]
        st_anon_all, _ = call(anon, "/api/desk/holding-all", {"book": two_slug, "kind": "own"})
        everyone = [k for k, h in snap.items() if h["kind"] == "open"]
        check("the desk lends or gives one book to every reader, leaving alone those who read every book, own it, or borrow longer",
              st_l1 == 200 and l1["changed"] >= 1 and mid1[tid]["kind"] == "borrow" and mid1[tid]["until"] == day(10)
              and all(mid1[k]["kind"] == "open" for k in everyone) and l1["every"] == len(everyone)
              and st_l2 == 200 and l2["changed"] == 0 and l2["longer"] == l1["changed"] and mid2[tid]["until"] == day(10)
              and st_o1 == 200 and mid3[tid]["kind"] == "own" and all(mid3[k]["kind"] == "open" for k in everyone)
              and bad_all == [400, 400, 400, 400] and st_anon_all == 401 and "Lent to" in l1["message"],
              f"{l1.get('message')} / {l2.get('message')} / {o1.get('message')} {bad_all}")
        for k, h in snap.items():  # put every reader back as they were
            if h["kind"] in ("own", "borrow", "ended"):
                call(desk, "/api/desk/holding", {"id": k, "book": two_slug, "kind": "own" if h["kind"] == "own" else "borrow", "until": h.get("until", "")})
            elif h["kind"] == "none":
                call(desk, "/api/desk/holding", {"id": k, "book": two_slug, "kind": "none"})
        hold(kind="own")
        st_o, _ = st_page()
        st, mine = call(q, "/api/room")
        labels = {x["slug"]: x["holding"]["label"] for x in mine["books"]}
        check("an owned book reads on, and your room says what you hold",
              st_o == 200 and labels.get(slug) == "Yours" and labels.get("placeholder-edition-two") == "Chapter one only", str(labels))
        st_bad = hold(kind="borrow", until="")
        st_anon, _ = call(anon, "/api/desk/holding", {"id": tid, "book": slug, "kind": "own"})
        check("holdings are the desk's to set, and a borrow needs a date", st_bad == 400 and st_anon == 401)
        call(desk, "/api/desk/holding", {"id": tid, "kind": "open-all"})
        st_all, _ = st_page("placeholder-edition-two")
        check("clearing holdings opens every book again", st_all == 200, str(st_all))

        # CL11: change your password
        st_bad, _ = call(q, "/api/room/password", {"current": "wrong-one", "new": "newpass789"})
        st_short, _ = call(q, "/api/room/password", {"current": "testpass123", "new": "short"})
        st_ok, _ = call(q, "/api/room/password", {"current": "testpass123", "new": "newpass789"})
        st_old, _ = call(client(), "/api/login", {"email": "test@example.com", "password": "testpass123", "device": "fourth"})
        st_still, _ = call(q, "/api/room")
        check("a reader changes their password; the old one stops working, this device stays in",
              (st_bad, st_short, st_ok, st_old, st_still) == (403, 400, 200, 401, 200), f"{st_bad} {st_short} {st_ok} {st_old} {st_still}")

        # CL12: invite links
        st, iv = call(desk, "/api/desk/invite", {"name": "Invited Reader", "email": "invited@example.com"})
        token = iv.get("link", "").split("t=")[-1]
        st_name, nm = call(anon, f"/api/invite?t={token}")
        st_short, _ = call(anon, "/api/welcome", {"token": token, "password": "short"})
        st_ok, wel = call(anon, "/api/welcome", {"token": token, "password": "invitedpass1"})
        st_again, _ = call(anon, "/api/welcome", {"token": token, "password": "invitedpass2"})
        st_in, _ = call(client(), "/api/login", {"email": "invited@example.com", "password": "invitedpass1", "device": "inv-phone"})
        check("an invite link lets a reader choose their own password, once",
              st == 200 and nm.get("name") == "Invited Reader" and (st_short, st_ok, st_again, st_in) == (400, 200, 404, 200),
              f"{st} {st_name} {st_short} {st_ok} {st_again} {st_in}")
        st_dup, _ = call(desk, "/api/desk/invite", {"name": "Again", "email": "test@example.com"})
        st_anon, _ = call(anon, "/api/desk/invite", {"name": "X", "email": "x@example.com"})
        st, iv2 = call(desk, "/api/desk/invite", {"name": "Page Reader", "email": "page@example.com"})
        WELCOME.append(iv2["link"])
        st, iv3 = call(desk, "/api/desk/invite", {"name": "Cancelled Reader", "email": "cancel@example.com"})
        pending = call(desk, "/api/desk/invites")[1]
        call(desk, "/api/desk/invite/cancel", {"id": next(i["id"] for i in pending if i["name"] == "Cancelled Reader")})
        st_cancel, _ = call(anon, f"/api/invite?t={iv3['link'].split('t=')[-1]}")
        pending = call(desk, "/api/desk/invites")[1]
        check("the desk lists waiting invitations and can cancel one; only the desk invites, never an existing email",
              st_dup == 400 and st_anon == 401 and st_cancel == 404 and [i["name"] for i in pending] == ["Page Reader"], str(pending))

        # CL10: contents
        st, toc = call(anon, f"/api/contents?book={slug}")
        chs = toc.get("chapters", [])
        st2, toc2 = call(q, f"/api/contents?book={slug}")
        check("contents list each chapter's first page; a visitor may open only the free ones",
              st == 200 and len(chs) == 3 and chs[0] == {**chs[0], "start": 0, "free": True, "open": True}
              and chs[1]["start"] == fp and not chs[1]["open"] and chs[1]["why"] == "sign in"
              and all(c["open"] for c in toc2.get("chapters", [])), str([(c["start"], c["open"]) for c in chs]))

        # CL13: the desk edits a book's card
        st, cr = call(desk, "/api/desk/card", {"book": slug, "colour": "#336699", "subtitle": "Placeholder subtitle two",
                                               "blurb": "Placeholder blurb from the desk.", "free_chapters": 2})
        sh2 = {x["slug"]: x for x in call(anon, "/api/shelf")[1]}
        st_free, _ = call(anon, f"/api/page?book={slug}&n={fp}")
        src_card = json.loads((room / "books" / slug / "book.json").read_text())
        st_bad, _ = call(desk, "/api/desk/card", {"book": slug, "colour": "blue", "free_chapters": 1})
        st_anon, _ = call(anon, "/api/desk/card", {"book": slug, "colour": "#000000", "free_chapters": 1})
        check("the desk edits a book's card; free chapters open at once and survive a re-lock",
              st == 200 and sh2[slug]["colour"] == "#336699" and sh2[slug]["free_chapters"] == 2 and sh2[slug]["free_pages"] == 2 * fp
              and st_free == 200 and src_card.get("free_pages") == 2 * fp and src_card.get("author") == "Itumeleng Ntseng"
              and (st_bad, st_anon) == (400, 401), f"{cr.get('message')} {st_free} {st_bad} {st_anon}")
        call(desk, "/api/desk/card", {"book": slug, "colour": "#121212", "subtitle": "", "blurb": "", "free_chapters": 1})

        # CL14: one reader at a glance
        st, rdt = call(desk, f"/api/desk/reader?id={tid}")
        today = rdt.get("days", [{}])[-1] if st == 200 else {}
        bk = next((x for x in rdt.get("books", []) if x["title"] == "Placeholder Edition"), {})
        st_anon, _ = call(anon, f"/api/desk/reader?id={tid}")
        check("the desk sees one reader's pages a day, books, quote cards and devices",
              st == 200 and len(rdt["days"]) == 14 and today.get("pages", 0) >= 3 and rdt["quotes_this_month"] == 10
              and rdt["quotes_left"] == 0 and bk.get("page") and len(rdt["devices"]) == 3 and st_anon == 401,
              f"today {today.get('pages')} pages, refused {rdt.get('refused')}, {bk}")

        # CL17: a password-reset link from the desk
        st, rs1 = call(desk, "/api/desk/reset", {"id": tid})
        st, rs2 = call(desk, "/api/desk/reset", {"id": tid})
        t1, t2 = rs1["link"].split("t=")[-1], rs2["link"].split("t=")[-1]
        st_old, _ = call(anon, f"/api/invite?t={t1}")
        st_kind, kd = call(anon, f"/api/invite?t={t2}")
        st_set, _ = call(anon, "/api/welcome", {"token": t2, "password": "resetpass42"})
        st_q, _ = call(q, "/api/room")
        st_in, _ = call(q, "/api/login", {"email": "test@example.com", "password": "resetpass42", "device": "fourth"})
        st_again, _ = call(anon, "/api/welcome", {"token": t2, "password": "another12345"})
        st_anon, _ = call(anon, "/api/desk/reset", {"id": tid})
        check("a reset link from the desk sets a new password once and ends the old session",
              (st_old, st_kind, st_set, st_q, st_in, st_again, st_anon) == (404, 200, 200, 401, 200, 404, 401) and kd.get("kind") == "reset",
              f"{st_old} {st_kind} {st_set} {st_q} {st_in} {st_again} {st_anon}")

        # CL16: bookmarks follow the reader
        call(q, "/api/bookmarks", {"book": slug, "n": 5, "on": True})
        call(q, "/api/bookmarks", {"book": slug, "n": 2, "on": True})
        call(q, "/api/bookmarks", {"book": slug, "n": 5, "on": False})
        st, bm = call(q, "/api/bookmarks", {"book": slug, "n": 9, "on": True})
        st_anon, _ = call(anon, "/api/bookmarks", {"book": slug, "n": 1, "on": True})
        st_bad, _ = call(q, "/api/bookmarks", {"book": slug, "n": 9999, "on": True})
        st_g, got = call(q, f"/api/bookmarks?book={slug}")
        check("bookmarks are kept by the room: add, remove, list; signed-out and bad pages refused",
              st == 200 and bm["pages"] == [2, 9] and got["pages"] == [2, 9] and st_anon == 401 and st_bad == 404, str(got))
        rm = call(q, "/api/room")[1]
        cts = call(q, f"/api/contents?book={slug}")[1]["chapters"]
        ch_at = lambda n: [c["title"] for c in cts if c["start"] <= n][-1]
        mine_b = next((x for x in rm.get("bookmarks", []) if x["slug"] == slug), {})
        check("Your room's data lists the reader's bookmarks with the chapter each sits in",
              mine_b.get("marks") == [{"page": 2, "chapter": ch_at(2), "note": ""}, {"page": 9, "chapter": ch_at(9), "note": ""}]
              and mine_b.get("author") == "Itumeleng Ntseng" and all(x["marks"] for x in rm["bookmarks"]), str(mine_b)[:160])

        # CL35: notes on bookmarks — plain text, 80 characters, only on a kept bookmark, gone with it
        st_n, nb = call(q, "/api/bookmarks", {"book": slug, "n": 9, "note": "Ask Itu\tabout <this>\n"})
        st_long, _ = call(q, "/api/bookmarks", {"book": slug, "n": 9, "note": "x" * 81})
        st_type, _ = call(q, "/api/bookmarks", {"book": slug, "n": 9, "note": 5})
        st_none, _ = call(q, "/api/bookmarks", {"book": slug, "n": 4, "note": "not kept"})
        st_anon_n, _ = call(anon, "/api/bookmarks", {"book": slug, "n": 9, "note": "hi"})
        got_n = call(q, f"/api/bookmarks?book={slug}")[1]
        room_n = next((x for x in call(q, "/api/room")[1]["bookmarks"] if x["slug"] == slug), {})
        call(q, "/api/bookmarks", {"book": slug, "n": 2, "note": "first"})
        call(q, "/api/bookmarks", {"book": slug, "n": 2, "note": ""})
        cleared = call(q, f"/api/bookmarks?book={slug}")[1]["notes"]
        call(q, "/api/bookmarks", {"book": slug, "n": 9, "on": False})
        call(q, "/api/bookmarks", {"book": slug, "n": 9, "on": True})
        regone = call(q, f"/api/bookmarks?book={slug}")[1]
        call(q, "/api/bookmarks", {"book": slug, "n": 9, "note": "Ask Itu about <this>"})
        check("a bookmark note is plain text up to 80 characters, only on a kept bookmark, cleared by an empty note, and goes when the bookmark goes",
              st_n == 200 and nb["note"] == "Ask Itu about <this>" and got_n["notes"] == {"9": "Ask Itu about <this>"}
              and room_n["marks"][1]["note"] == "Ask Itu about <this>" and st_long == 400 and st_type == 400 and st_none == 404
              and st_anon_n == 401 and cleared == {"9": "Ask Itu about <this>"} and regone["notes"] == {} and regone["pages"] == [2, 9],
              f"{st_n} {nb} {st_long} {st_type} {st_none} {st_anon_n} {cleared} {regone}")

        # CL18: a POST from another site is refused, even one whose name ends like the room's
        def post_from(origin):
            hdr = {"Content-Type": "application/json", **({"Origin": origin} if origin is not None else {})}
            req = urllib.request.Request(base + "/api/bookmarks", data=json.dumps({"book": slug, "n": 3, "on": True}).encode(), headers=hdr)
            try:
                with q.open(req, timeout=30) as r:
                    return r.status
            except urllib.error.HTTPError as e:
                return e.code
        host = base.split("//", 1)[1]
        got = [post_from(o) for o in (base, f"http://evil{host}", f"http://evil-{host}", "null", f"http://{host}.evil.com")]
        check("a POST from another site is refused, even one whose name ends like the room's",
              got == [200, 403, 403, 403, 403], str(got))
        call(q, "/api/bookmarks", {"book": slug, "n": 3, "on": False})

        # CL15: a reader's own data
        req = urllib.request.Request(base + "/api/room/export")
        with q.open(req, timeout=30) as r:
            raw, disp = r.read().decode("utf-8"), r.headers.get("Content-Disposition", "")
        mine = json.loads(raw)
        st_anon, _ = call(anon, "/api/room/export")
        check("Download my data includes the reader's bookmark notes",
              mine.get("bookmark_notes", {}).get(slug) == {"9": "Ask Itu about <this>"}, str(mine.get("bookmark_notes"))[:120])
        st_anon, _ = call(anon, "/api/room/export")
        check("a reader downloads their own data, and nobody else's",
              mine["you"]["email"] == "test@example.com" and len(mine["quote_cards"]) == 10 and slug in mine["places"]
              and mine["activity"] and "two@example.com" not in raw and "scrypt" not in raw and '"pw"' not in raw
              and "attachment" in disp and st_anon == 401, f"{len(mine['activity'])} events")

        # CL5: pulse — where readers stop, by chapter
        st, pl = call(desk, "/api/desk/pulse")
        bk = next((x for x in pl["books"] if x["slug"] == slug), {}) if st == 200 else {}
        chs = bk.get("chapters", [])
        check("the pulse counts each reader once, in the chapter they stopped",
              bk.get("readers") == 2 and len(chs) >= 2 and chs[1]["stopped"] == 2 and chs[0]["reached"] == 2
              and sum(c["stopped"] for c in chs) + bk.get("finished", 0) == 2,
              str([(c["stopped"], c["reached"]) for c in chs]))
        # CL31: who is reading now, and pages a week
        check("the pulse says who read this week and this month, and pages a week",
              bk.get("active7") == 2 and bk.get("active30") == 2 and len(bk.get("weeks", [])) == 8 and bk["weeks"][-1] > 0
              and sum(bk["weeks"][:-1]) == 0 and pl["active7"] >= 2 and len(pl["week_starts"]) == 8
              and pl["week_starts"][-1] == time.strftime("%Y-%m-%d", time.localtime(time.time() - 6 * 86400)),
              f"{bk.get('active7')}/{bk.get('active30')} {bk.get('weeks')}")
        from server import pulse_over_time  # noqa: E402
        ev = [("2026-12-22", "a", "b1"), ("2026-12-22", "a", "b1"), ("2026-12-16", "b", "b1"), ("2026-12-15", "c", "b1"),
              ("2026-11-23", "d", "b2"), ("2026-11-22", "e", "b2"), ("2026-10-28", "f", "b2"), ("2026-10-27", "g", "b2"),
              ("2026-12-23", "h", "b1"), ("not a day", "i", "b1")]
        po = pulse_over_time(ev, "2026-12-22")
        check("pulse over time counts the right days: 7 and 30 days back, today included, eight weeks ending today",
              po["active7"] == 2 and po["active30"] == 4 and po["books"]["b1"] == {"active7": 2, "active30": 3, "weeks": [0, 0, 0, 0, 0, 0, 1, 3]}
              and po["books"]["b2"]["weeks"] == [1, 0, 0, 2, 0, 0, 0, 0] and po["books"]["b2"]["active30"] == 1
              and po["week_starts"][0] == "2026-10-28" and po["week_starts"][-1] == "2026-12-16",
              json.dumps(po)[:200])
        # CL106: how a reader read each finished book (pure part)
        from server import read_spans  # noqa: E402
        rv = [("2026-12-01 09:00:00", "b1", 0), ("2026-12-01 09:05:00", "b1", 1), ("2026-12-01 09:06:00", "b1", 1),
              ("2026-12-09 21:00:00", "b1", 9), ("2026-12-10 08:00:00", "b1", 3),  # after the finishing day: not counted
              ("2026-12-05 10:00:00", "b2", 2), ("2026-12-05 10:00:00", "b2", 99), ("bad", "b2", 1), ("2026-12-06 10:00:00", "b2", True),
              ("2026-12-07 10:00:00", "b3", 0), ("2026-12-07 10:00:00", "b4", 0)]
        rs = read_spans(rv, {"b1": "2026-12-09", "b2": "\uffff", "b3": "2026-12-07"}, {"b1": 10, "b2": 4, "b3": 1})
        check("how a finished book was read: first page to the finishing day (both counted), different pages up to that day; odd events ignored",
              rs["b1"] == {"from": "2026-12-01", "to": "2026-12-09", "days": 9, "pages": {0, 1, 9}}
              and rs["b2"] == {"from": "2026-12-05", "to": "2026-12-05", "days": 1, "pages": {2}}
              and rs["b3"]["days"] == 1 and "b4" not in rs, str(rs))
        # CL36: how long a book takes readers
        from server import finish_times  # noqa: E402
        tv = [("2026-12-01 09:00:00", "a", "b1", 0), ("2026-12-03 21:00:00", "a", "b1", 9), ("2026-12-04 09:00:00", "a", "b1", 9),
              ("2026-12-20 08:00:00", "b", "b1", 3), ("2026-12-20 20:00:00", "b", "b1", 9),
              ("2026-11-01 10:00:00", "c", "b1", 0), ("2026-11-11 10:00:00", "c", "b1", 9),
              ("2026-12-21 10:00:00", "d", "b1", 0), ("2026-12-22 10:00:00", "d", "b1", 5),
              ("2026-12-10 10:00:00", "e", "b2", 4), ("bad time", "f", "b1", 9), ("2026-12-12 10:00:00", "g", "b1", "9")]
        ft = finish_times(tv, {"b1": 9, "b2": 4}, "2026-12-22")
        check("how long a book takes: finishers in the last 30 days and the median days from first page to last",
              ft["b1"] == {"finished30": 2, "finishers": 3, "median_days": 2.5} and ft["b2"] == {"finished30": 1, "finishers": 1, "median_days": 0.0}
              and "b3" not in ft, json.dumps(ft))
        check("the pulse gives each book its finishers in the last 30 days and how long they took",
              all(k in bk for k in ("finished30", "finishers", "median_days")) and bk["finishers"] == bk.get("finished")
              and bk["finished30"] <= bk["finishers"] and (bk["median_days"] is None) == (bk["finishers"] == 0), str({k: bk.get(k) for k in ("finished", "finished30", "finishers", "median_days")}))
        # CL93: a backup against the room as it stands, in counts only
        from server import compare_backup_with_room  # noqa: E402
        import tempfile as _tf
        t93 = Path(_tf.mkdtemp())
        (t93 / "a").mkdir(); (t93 / "b").mkdir(); (t93 / "c").mkdir()
        (t93 / "a" / "readers.json").write_text(json.dumps({"r1": {}, "r2": {}})); (t93 / "b" / "readers.json").write_text(json.dumps({"r1": {}, "r3": {}, "r4": {}}))
        (t93 / "a" / "shelf.json").write_text(json.dumps([{"slug": "x", "pages": 10}, {"slug": "z", "pages": 2}]))
        (t93 / "b" / "shelf.json").write_text(json.dumps([{"slug": "x", "pages": 12}, {"slug": "y", "pages": 3}]))
        (t93 / "b" / "room.log").write_text("{}\n{}\n")
        c93 = compare_backup_with_room(t93 / "a", t93 / "b")
        c93_same = compare_backup_with_room(t93 / "a", t93 / "a")
        c93_empty = compare_backup_with_room(t93 / "a", t93 / "c")
        from server import room_diff, room_note  # noqa: E402
        n94 = room_note(room_diff(t93 / "a", t93 / "b"))
        n94_same = room_note(room_diff(t93 / "a", t93 / "a"))
        n94_empty = room_note(room_diff(t93 / "a", t93 / "c"))
        shutil.rmtree(t93, ignore_errors=True)
        check("what the desk keeps of a backup comparison: yes/no and counts only, no slugs or reader ids (CL94)",
              n94 == {"moved": True, "readers_added": 2, "readers_gone": 1, "places": 0, "log_lines": 2, "quotes": 0, "books_changed": 3}
              and n94_same["moved"] is False and n94_empty is None and "r3" not in json.dumps(n94) and "x" not in "".join(n94), str(n94))
        check("comparing a backup with the room: readers added and gone, log lines, books added, gone and repaged; unchanged; an empty room (CL93)",
              c93[1] == "    Readers: then 2, now 3 (2 added since, 1 no longer in the room)."
              and "activity log: then 0 lines, now 2" in c93[2]
              and c93[3] == "    Books: then 2, now 2 (added since: y; no longer on the shelf: z; pages changed: x 10 → 12)."
              and c93[-1].startswith("  The room has moved on") and c93_same[-1] == "  The room hasn't changed since this backup."
              and len(c93_empty) == 1 and "no data yet" in c93_empty[0], "\n".join(c93))
        # CL92: the pages readers make quote cards from
        from server import most_quoted  # noqa: E402
        cards = {"a": [{"book": "b1", "page": 4}, {"book": "b1", "page": 4}, {"book": "b1", "page": 2}, {"book": "b2", "page": 0}],
                 "b": [{"book": "b1", "page": 2}, {"book": "b1", "page": 4}, {"book": "b1", "page": 99}, {"book": "gone", "page": 1},
                       {"book": "b1", "page": "4"}, {"book": "b1", "page": True}, "junk"],
                 "left": [{"book": "b1", "page": 4}], "c": [{"book": "b1", "page": n} for n in range(7)]}
        mq = most_quoted(cards, {"b1": 10, "b2": 3}, {"a": {}, "b": {}, "c": {}})
        check("most quoted: per book the cards, the readers and the top pages, most cards first then the earlier page; gone pages, books and readers left out (CL92)",
              mq["b1"] == {"cards": 12, "readers": 3, "pages": [{"page": 4, "cards": 4, "readers": 3}, {"page": 2, "cards": 3, "readers": 3},
                                                                {"page": 0, "cards": 1, "readers": 1}, {"page": 1, "cards": 1, "readers": 1}, {"page": 3, "cards": 1, "readers": 1}]}
              and mq["b2"] == {"cards": 1, "readers": 1, "pages": [{"page": 0, "cards": 1, "readers": 1}]} and "gone" not in mq
              and most_quoted({}, {"b1": 10}, {}) == {}, json.dumps(mq))
        check("the pulse says which pages of a book readers quote, with their chapter, counting from 1 (CL92)",
              bk.get("quoted") is not None and bk["quoted"]["cards"] >= 10 and bk["quoted"]["pages"]
              and bk["quoted"]["pages"][0]["page"] >= 1 and all(q["chapter"] for q in bk["quoted"]["pages"])
              and all(isinstance(q["page"], int) for q in bk["quoted"]["pages"]), json.dumps(bk.get("quoted"))[:300])
        # CL38: readers gone quiet — no page in 14+ days, not finished
        from server import quiet_readers  # noqa: E402
        qv = [("2026-12-01 09:00:00", "a", "b1", 3), ("2026-12-02 09:00:00", "a", "b1", 5),
              ("2026-11-01 09:00:00", "b", "b1", 2), ("2026-12-09 09:00:00", "c", "b1", 4), ("2026-12-08 23:00:00", "d", "b1", 1),
              ("2026-11-01 09:00:00", "e", "b1", 9), ("2026-12-20 09:00:00", "f", "b1", 2), ("2026-11-01 09:00:00", "f", "b1", 7),
              ("2026-11-01 09:00:00", "g", "b9", 1), ("bad", "h", "b1", 1), ("2026-11-01 09:00:00", "i", "b1", "3")]
        qq = quiet_readers(qv, {"b1": 9}, "2026-12-22")
        check("readers gone quiet: latest page 14+ days ago, not finished, furthest page kept, longest quiet first",
              [x["reader"] for x in qq.get("b1", [])] == ["b", "a", "d"] and qq["b1"][1] == {"reader": "a", "furthest": 5, "last": "2026-12-02", "days": 20}
              and qq["b1"][2]["days"] == 14 and "b9" not in qq, json.dumps(qq)[:240])
        call(desk, "/api/desk/add", {"name": "Gone Quiet Reader", "email": "gonequiet@example.com", "password": "gonequiet1"})
        gq = next(x for x in call(desk, "/api/desk/readers")[1] if x["name"] == "Gone Quiet Reader")["id"]
        old = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(time.time() - 20 * 86400))
        with open(room / "data" / "room.log", "a", encoding="utf-8") as f:
            f.write(json.dumps({"t": old, "event": "page", "reader": gq, "book": slug, "page": 1}) + "\n")
        bkq = next(x for x in call(desk, "/api/desk/pulse")[1]["books"] if x["slug"] == slug)
        mineq = [q for q in bkq.get("quiet", []) if q["reader"] == gq]
        check("the desk's pulse lists a reader gone quiet on a book, by name, with where they stopped",
              len(mineq) == 1 and mineq[0]["name"] == "Gone Quiet Reader" and mineq[0]["page"] == 2 and mineq[0]["days"] == 20
              and mineq[0]["chapter"] == bkq["chapters"][0]["title"] and all(q["reader"] != tid for q in bkq["quiet"]), str(bkq.get("quiet"))[:200])
        st, _ = call(anon, "/api/desk/pulse")
        check("the pulse is for the desk only", st == 401)

        # CL39: a note from the desk to one reader
        st_nd, _ = call(q, "/api/desk/reader-note", {"id": tid, "text": "hi"})
        st_bad, _ = call(desk, "/api/desk/reader-note", {"id": "nobody", "text": "hi"})
        st_long, _ = call(desk, "/api/desk/reader-note", {"id": tid, "text": "x" * 281})
        st_ok, okb = call(desk, "/api/desk/reader-note", {"id": tid, "text": "  Placeholder note   to one reader. "})
        waiting = call(desk, f"/api/desk/reader?id={tid}")[1].get("note") or {}
        call(q, f"/api/page?book={slug}&n=0")  # a page before they have seen it: the note stays
        still = call(q, "/api/room")[1].get("note_for_you")
        seen = call(desk, f"/api/desk/reader?id={tid}")[1].get("note") or {}
        other = call(r2, "/api/room")[1].get("note_for_you")
        req = urllib.request.Request(base + "/api/room/export")
        with q.open(req, timeout=30) as resp:
            exp_note = json.loads(resp.read().decode("utf-8")).get("note_from_the_author")
        for _ in range(6):  # seen, then a page: it goes (waiting out the pace limit like a reader would)
            st_pg, pg_b = call(q, f"/api/page?book={slug}&n=1")
            if st_pg == 200:
                break
            time.sleep(min(10, max(1, int((pg_b or {}).get("retry", 2)))))
        gone = call(q, "/api/room")[1].get("note_for_you")
        gone_desk = call(desk, f"/api/desk/reader?id={tid}")[1].get("note")
        call(desk, "/api/desk/reader-note", {"id": tid, "text": "Placeholder second note."})
        st_clr, clr = call(desk, "/api/desk/reader-note", {"id": tid, "text": ""})
        cleared = call(q, "/api/room")[1].get("note_for_you")
        check("the desk leaves a note for one reader: shown in their room, kept until they open a page after seeing it; desk-only; others don't see it",
              st_nd == 401 and st_bad == 404 and st_long == 400 and st_ok == 200 and "Test Reader" in okb["message"]
              and waiting.get("text") == "Placeholder note to one reader." and not waiting.get("seen")
              and (still or {}).get("text") == "Placeholder note to one reader." and seen.get("seen") and other is None
              and (exp_note or {}).get("text") == "Placeholder note to one reader." and gone is None and gone_desk is None
              and st_clr == 200 and "cleared" in clr["message"] and cleared is None,
              f"{st_nd} {st_bad} {st_long} {st_ok} {waiting} {still} {seen} {other} {exp_note} {gone} {gone_desk} {cleared}")
        # CL41: a reader answers the author's note, once
        st_a_anon, _ = call(anon, "/api/room/answer", {"text": "hi"})
        st_a_none, _ = call(r2, "/api/room/answer", {"text": "hi"})
        call(desk, "/api/desk/reader-note", {"id": tid, "text": "Placeholder note to answer."})
        st_a_empty, _ = call(q, "/api/room/answer", {"text": "   "})
        st_a_long, _ = call(q, "/api/room/answer", {"text": "x" * 201})
        st_a_ok, a_ok = call(q, "/api/room/answer", {"text": " Placeholder   answer. "})
        st_a_twice, _ = call(q, "/api/room/answer", {"text": "again"})
        room_ans = (call(q, "/api/room")[1].get("note_for_you") or {}).get("answered")
        st_da_anon, _ = call(anon, "/api/desk/answers")
        desk_ans = call(desk, "/api/desk/answers")[1]
        one_ans = call(desk, f"/api/desk/reader?id={tid}")[1].get("answers")
        req = urllib.request.Request(base + "/api/room/export")
        with q.open(req, timeout=30) as resp:
            exp_ans = json.loads(resp.read().decode("utf-8")).get("answers_to_the_author")
        call(desk, "/api/desk/reader-note", {"id": tid, "text": ""})
        mine_a = [a for a in desk_ans if a["reader"] == tid]
        check("a reader answers the author's note once (signed in, a note to answer, 1-200 characters); the desk lists it and One reader shows it; it is in their data",
              st_a_anon == 401 and st_a_none == 404 and st_a_empty == 400 and st_a_long == 400 and st_a_ok == 200 and "with the author" in a_ok["message"]
              and st_a_twice == 400 and room_ans is True and st_da_anon == 401
              and mine_a and mine_a[0]["text"] == "Placeholder answer." and mine_a[0]["note"] == "Placeholder note to answer." and mine_a[0]["name"] == "Test Reader"
              and one_ans and one_ans[0]["text"] == "Placeholder answer." and exp_ans and exp_ans[-1]["text"] == "Placeholder answer.",
              f"{st_a_anon} {st_a_none} {st_a_empty} {st_a_long} {st_a_ok} {st_a_twice} {room_ans} {st_da_anon} {mine_a} {one_ans} {exp_ans}")
        # CL42: one note for every reader gone quiet on a book
        call(desk, "/api/desk/add", {"name": "Second Quiet Reader", "email": "quiet2@example.com", "password": "quietpass2"})
        gq2 = next(x for x in call(desk, "/api/desk/readers")[1] if x["name"] == "Second Quiet Reader")["id"]
        with open(room / "data" / "room.log", "a", encoding="utf-8") as f:
            f.write(json.dumps({"t": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(time.time() - 18 * 86400)), "event": "page", "reader": gq2, "book": slug, "page": 0}) + "\n")
        qids = [x["reader"] for x in next(x for x in call(desk, "/api/desk/pulse")[1]["books"] if x["slug"] == slug)["quiet"]]
        st_q_anon, _ = call(anon, "/api/desk/quiet-note", {"book": slug, "text": "hi"})
        st_q_book, _ = call(desk, "/api/desk/quiet-note", {"book": "no-such-book", "text": "hi"})
        st_q_empty, _ = call(desk, "/api/desk/quiet-note", {"book": slug, "text": "  "})
        st_q_long, _ = call(desk, "/api/desk/quiet-note", {"book": slug, "text": "x" * 281})
        call(desk, "/api/desk/reader-note", {"id": gq, "text": "Placeholder note already waiting."})
        call(desk, "/api/desk/reader-note", {"id": tid, "text": ""})
        def qlog():
            return [json.loads(l) for l in (room / "data" / "room.log").read_text(encoding="utf-8").splitlines() if '"reader_note_set_quiet"' in l]
        n_log0 = len(qlog())
        st_q_ask, q_ask = call(desk, "/api/desk/quiet-note", {"book": slug, "text": "Placeholder note to all quiet."})
        after_ask = (call(desk, f"/api/desk/reader?id={gq}")[1].get("note") or {}).get("text")
        st_q_keep, q_keep = call(desk, "/api/desk/quiet-note", {"book": slug, "text": " Placeholder   note to all quiet. ", "existing": "keep"})
        after_keep = (call(desk, f"/api/desk/reader?id={gq}")[1].get("note") or {}).get("text")
        notes_now = json.loads((room / "data" / "reader_notes.json").read_text(encoding="utf-8"))
        others_ok = all(notes_now.get(r, {}).get("text") == "Placeholder note to all quiet." for r in qids if r != gq)
        st_q_rep, q_rep = call(desk, "/api/desk/quiet-note", {"book": slug, "text": "Placeholder note replacing.", "existing": "replace"})
        after_rep = (call(desk, f"/api/desk/reader?id={gq}")[1].get("note") or {}).get("text")
        not_quiet = call(desk, f"/api/desk/reader?id={tid}")[1].get("note")
        logs = qlog()[n_log0:]
        check("the desk leaves one note for every reader gone quiet on a book: desk-only; a waiting note is replaced only after a confirm; readers outside the list get nothing; logged once with the count",
              st_q_anon == 401 and st_q_book == 404 and st_q_empty == 400 and st_q_long == 400 and gq in qids and gq2 in qids and tid not in qids
              and st_q_ask == 409 and q_ask["waiting"] == 1 and q_ask["readers"] == len(qids) and q_ask["names"] == ["Gone Quiet Reader"]
              and after_ask == "Placeholder note already waiting."
              and st_q_keep == 200 and q_keep["count"] == len(qids) - 1 and q_keep["kept"] == 1 and after_keep == "Placeholder note already waiting." and others_ok
              and st_q_rep == 200 and q_rep["count"] == len(qids) and q_rep["kept"] == 0 and after_rep == "Placeholder note replacing." and not_quiet is None
              and len(logs) == 2 and logs[0]["count"] == len(qids) - 1 and logs[0]["kept"] == 1 and logs[1]["count"] == len(qids) and logs[1]["replaced"] == len(qids)
              and logs[0]["book"] == slug,
              f"{st_q_anon} {st_q_book} {st_q_empty} {st_q_long} {qids} {st_q_ask} {q_ask} {after_ask} {st_q_keep} {q_keep} {after_keep} {others_ok} {st_q_rep} {q_rep} {after_rep} {not_quiet} {logs}")
        for r in qids:
            call(desk, "/api/desk/reader-note", {"id": r, "text": ""})
        call(desk, "/api/desk/reader-note", {"id": gq, "text": "Placeholder note for the quiet reader."})
        # CL44: readers who came back after a "Gone quiet" note
        from server import back_after_notes  # noqa: E402
        bn = back_after_notes([("2026-12-01 09:00:00", "b1", ["a", "b", "c", "d"]), ("2026-12-05 09:00:00", "b1", ["a"]), ("2026-12-02 09:00:00", "b2", "bad")],
                              [("2026-11-30 09:00:00", "a", "b1", 1), ("2026-12-06 09:00:00", "a", "b1", 2), ("2026-12-01 09:00:00", "b", "b1", 3),
                               ("2026-12-03 09:00:00", "c", "b2", 1), ("2026-11-01 09:00:00", "d", "b1", 1), ("2026-12-09 09:00:00", "e", "b1", 1)])
        check("back after notes: a page of the same book at or after the reader's first note counts; earlier pages, other books and readers not noted don't",
              bn == {"b1": {"noted": 4, "back": 2}}, json.dumps(bn))
        call(desk, "/api/desk/add", {"name": "Third Quiet Reader", "email": "quiet3@example.com", "password": "quietpass3"})
        gq3 = next(x for x in call(desk, "/api/desk/readers")[1] if x["name"] == "Third Quiet Reader")["id"]
        with open(room / "data" / "room.log", "a", encoding="utf-8") as f:
            f.write(json.dumps({"t": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(time.time() - 16 * 86400)), "event": "page", "reader": gq3, "book": slug, "page": 0}) + "\n")
        st_cb, cb = call(desk, "/api/desk/quiet-note", {"book": slug, "text": "Placeholder note to come back.", "existing": "keep"})
        other_slug = next(x["slug"] for x in call(anon, "/api/shelf")[1] if x["slug"] != slug)
        with open(room / "data" / "room.log", "a", encoding="utf-8") as f:
            f.write(json.dumps({"t": time.strftime("%Y-%m-%d %H:%M:%S"), "event": "page", "reader": gq3, "book": slug, "page": 1}) + "\n")
            f.write(json.dumps({"t": time.strftime("%Y-%m-%d %H:%M:%S"), "event": "page", "reader": gq2, "book": other_slug, "page": 1}) + "\n")
        for r in (gq2, gq3):
            call(desk, "/api/desk/reader-note", {"id": r, "text": ""})
        pb = next(x for x in call(desk, "/api/desk/pulse")[1]["books"] if x["slug"] == slug)
        pb_other = next(x for x in call(desk, "/api/desk/pulse")[1]["books"] if x["slug"] == other_slug)
        check("the desk's pulse counts readers who came back after a note to readers gone quiet, per book",
              st_cb == 200 and cb["count"] == 2 and pb["notes_back"] == {"noted": 3, "back": 1} and pb_other["notes_back"] == {"noted": 0, "back": 0}
              and all(q["reader"] != gq3 for q in pb["quiet"]),
              f"{st_cb} {cb} {pb.get('notes_back')} {pb_other.get('notes_back')}")

        # CL21: a note from the author on the shelf and in every reader's room
        empty = call(anon, "/api/notice")[1]
        st_long, _ = call(desk, "/api/desk/notice", {"text": "x" * 281})
        st_anon, _ = call(anon, "/api/desk/notice", {"text": "Not the author"})
        st_set, _ = call(desk, "/api/desk/notice", {"text": "  Placeholder note\n from the test.  "})
        shown = call(anon, "/api/notice")[1]
        st_clr, _ = call(desk, "/api/desk/notice", {"text": ""})
        cleared = call(anon, "/api/notice")[1]
        check("the desk shows a short note to readers, or clears it; only the desk",
              empty["text"] == "" and (st_long, st_anon, st_set, st_clr) == (400, 401, 200, 200)
              and shown["text"] == "Placeholder note from the test." and shown["at"] and cleared["text"] == "", str(shown))
        call(desk, "/api/desk/notice", {"text": "Placeholder note from the test."})

        # CL25: about how long each chapter takes, and how long is left in this one
        mins = [c.get("minutes") for c in call(anon, f"/api/contents?book={slug}")[1]["chapters"]]
        call(desk, "/api/desk/add", {"name": "Minutes Reader", "email": "minutes@example.com", "password": "minutespass1"})
        mr = client()  # a reader of their own, so these page turns don't use up another reader's pace
        call(mr, "/api/login", {"email": "minutes@example.com", "password": "minutespass1", "device": "min-phone"})
        st_a, pa = call(mr, f"/api/page?book={slug}&n=0")
        st_b, pb = call(mr, f"/api/page?book={slug}&n={fp - 1}")
        st_c, pc = call(mr, f"/api/page?book={slug}&n={fp}")
        page_words = len(" ".join("".join(r[0] for r in p) for p in pb["paras"]).split()) if st_b == 200 else 0
        check("contents give each chapter's minutes; a page says how long is left in its chapter",
              all(isinstance(m, int) and m >= 1 for m in mins)
              and st_a == st_b == st_c == 200 and pa["left_min"] == mins[0] and pb["left_min"] == max(1, -(-page_words // 230))
              and pb["left_min"] < pa["left_min"] and pc["left_min"] == mins[1],
              f"chapters {mins}; page 1 {pa.get('left_min')}, last of ch1 {pb.get('left_min')}, ch2 {pc.get('left_min')}")
        # CL43: Your room says about how long is left in a book the reader is partway through
        mr_books = {x["slug"]: x for x in call(mr, "/api/room")[1]["books"]}
        left_b = mr_books[slug].get("left_min")
        other_b = [x.get("left_min") for k, x in mr_books.items() if k != slug]
        check("Your room says about how long is left in a book partway read (from the place to the end, at the contents' pace); nothing for a book not begun",
              isinstance(left_b, int) and len(mins) == 3 and max(mins[1], mins[2]) <= left_b <= mins[1] + mins[2] and all(v is None for v in other_b),
              f"left {left_b}; chapters {mins}; others {other_b}")
        # CL45: "Finish by <date>" on a book
        import datetime as _dt
        today = _dt.date.today()
        st_g_anon, _ = call(anon, "/api/room/goal", {"book": slug, "date": today.isoformat()})
        st_g_book, _ = call(mr, "/api/room/goal", {"book": "no-such-book", "date": today.isoformat()})
        st_g_bad, _ = call(mr, "/api/room/goal", {"book": slug, "date": "soon"})
        st_g_past, _ = call(mr, "/api/room/goal", {"book": slug, "date": (today - _dt.timedelta(days=1)).isoformat()})
        st_g_far, _ = call(mr, "/api/room/goal", {"book": slug, "date": (today + _dt.timedelta(days=400)).isoformat()})
        st_g_ok, g_ok = call(mr, "/api/room/goal", {"book": slug, "date": (today + _dt.timedelta(days=2)).isoformat()})
        g_room = {x["slug"]: x for x in call(mr, "/api/room")[1]["books"]}[slug].get("goal")
        req = urllib.request.Request(base + "/api/room/export")
        with mr.open(req, timeout=30) as resp:
            g_exp = json.loads(resp.read().decode("utf-8")).get("finish_by")
        gl = json.loads((room / "data" / "goals.json").read_text(encoding="utf-8"))
        mr_id = next(k for k, v in gl.items() if slug in v)
        gl[mr_id][other_slug_g := next(k for k in mr_books if k != slug)] = (today - _dt.timedelta(days=3)).isoformat()  # a day that has since passed
        (room / "data" / "goals.json").write_text(json.dumps(gl), encoding="utf-8")
        room_p = call(mr, "/api/room")[1]
        g_passed = {x["slug"]: x for x in room_p["books"]}[other_slug_g].get("goal")
        # CL56: a passed day: a new day at the reader's recent pace (minutes a reading day, the last 14 days)
        sug = {x["slug"]: x for x in room_p["books"]}[other_slug_g].get("suggest")
        sug_this = {x["slug"]: x for x in room_p["books"]}[slug].get("suggest", "missing")
        rdays = [x for x in room_p["reading"]["days"] if x["pages"]]
        pace_p = -(-room_p["reading"]["minutes"] // len(rdays)) if rdays else 0
        n_p = max(1, -(-g_passed["left_min"] // pace_p)) if pace_p else 0
        check("Your room suggests a new day for a passed 'Finish by' day at the reader's recent pace, with CL45's minutes a day for it; nothing for a day still ahead",
              pace_p >= 1 and sug == {"date": (today + _dt.timedelta(days=n_p - 1)).isoformat(), "per_day": -(-g_passed["left_min"] // n_p)}
              and sug["per_day"] <= pace_p and sug_this is None,
              f"pace {pace_p} left {g_passed['left_min']} -> {sug} | this {sug_this}")
        # CL46: the desk's One reader shows each begun book's time left and "Finish by" day
        st_d_anon, _ = call(anon, f"/api/desk/reader?id={mr_id}")
        d_books = {x["title"]: x for x in call(desk, f"/api/desk/reader?id={mr_id}")[1]["books"]}
        title_of = {x["slug"]: x["title"] for x in mr_books.values()}
        d_this, d_other = d_books[title_of[slug]], d_books[title_of[other_slug_g]]
        check("the desk's One reader shows a begun book's time left and its 'Finish by' day with the minutes a day; nothing for a book not begun",
              st_d_anon == 401 and d_this["left_min"] == left_b and d_this["goal"] == g_ok["goal"] and d_this["finished"] is False
              and d_other["left_min"] is None and d_other["goal"] is None,
              f"{st_d_anon} {d_this} {d_other}")
        st_g_clr, g_clr = call(mr, "/api/room/goal", {"book": slug, "date": ""})
        g_room2 = {x["slug"]: x for x in call(mr, "/api/room")[1]["books"]}[slug].get("goal")
        call(mr, "/api/room/goal", {"book": other_slug_g, "date": ""})
        check("a reader sets 'Finish by' on a book: today to a year ahead; minutes a day = time left over the days left (today counts); a passed day says so; cleared by an empty date; in their data",
              st_g_anon == 401 and st_g_book == 404 and st_g_bad == 400 and st_g_past == 400 and st_g_far == 400 and st_g_ok == 200
              and g_ok["goal"] == {"date": (today + _dt.timedelta(days=2)).isoformat(), "days": 3, "passed": False, "left_min": left_b, "per_day": -(-left_b // 3)}
              and g_room == g_ok["goal"] and g_exp == {slug: (today + _dt.timedelta(days=2)).isoformat()}
              and g_passed and g_passed["passed"] is True and g_passed["per_day"] is None and g_passed["days"] == 0
              and st_g_clr == 200 and g_clr["goal"] is None and g_room2 is None,
              f"{st_g_anon} {st_g_book} {st_g_bad} {st_g_past} {st_g_far} {st_g_ok} {g_ok} {g_room} {g_exp} {g_passed} {st_g_clr} {g_room2}")

        # CL28: Your reading: the reader's own pages a day for 14 days, and about how many minutes
        words3 = sum(len(" ".join("".join(r[0] for r in p) for p in x["paras"]).split()) for x in (pa, pb, pc))
        rd = call(mr, "/api/room")[1]["reading"]
        call(desk, "/api/desk/add", {"name": "Quiet Reader", "email": "quiet@example.com", "password": "quietpass1"})
        qr = client()
        call(qr, "/api/login", {"email": "quiet@example.com", "password": "quietpass1", "device": "quiet-phone"})
        rq0 = call(qr, "/api/room")[1]["reading"]
        check("Your reading counts the reader's own pages today and about how long they took; a new reader has none",
              len(rd["days"]) == 14 and rd["days"][-1]["pages"] == 3 == rd["pages"] and rd["minutes"] == max(1, -(-words3 // 230))
              and rq0["pages"] == 0 and rq0["minutes"] == 0 and len(rq0["days"]) == 14, f"{rd['pages']} pages, {rd['minutes']} min; {rq0['pages']}")

        # CL47: the reading page says whether today's reading keeps the reader on track for their "Finish by" day
        def open_page(cl, bk, n):
            for _ in range(6):
                st_x, x = call(cl, f"/api/page?book={bk}&n={n}")
                if st_x == 200:
                    return x
                time.sleep(min(10, max(1, int((x or {}).get("retry", 2)))))
            return {}
        at_pg = call(mr, "/api/progress")[1][slug]["page"]
        day3 = (today + _dt.timedelta(days=2)).isoformat()
        call(mr, "/api/room/goal", {"book": slug, "date": day3})
        tr = open_page(mr, slug, at_pg).get("track") or {}
        d_track = {x["title"]: x for x in call(desk, f"/api/desk/reader?id={mr_id}")[1]["books"]}[title_of[slug]].get("track", "missing")
        room_now = {x["slug"]: x for x in call(mr, "/api/room")[1]["books"]}[slug]
        left_now, tr_room = room_now["left_min"], room_now.get("track", "missing")
        gl = json.loads((room / "data" / "goals.json").read_text(encoding="utf-8"))
        gl[mr_id][slug] = (today - _dt.timedelta(days=1)).isoformat()  # a day that has since passed
        (room / "data" / "goals.json").write_text(json.dumps(gl), encoding="utf-8")
        tr_passed = open_page(mr, slug, at_pg).get("track", "missing")
        tr_room_passed = {x["slug"]: x for x in call(mr, "/api/room")[1]["books"]}[slug].get("track", "missing")
        d_track_passed = {x["title"]: x for x in call(desk, f"/api/desk/reader?id={mr_id}")[1]["books"]}[title_of[slug]].get("track", "missing")
        call(mr, "/api/room/goal", {"book": slug, "date": ""})
        tr_none = open_page(mr, slug, at_pg).get("track", "missing")
        tr_room_none = {x["slug"]: x for x in call(mr, "/api/room")[1]["books"]}[slug].get("track", "missing")
        # CL49: the desk's Pulse lists readers whose "Finish by" day falls in the next 7 days, with today's verdict
        call(mr, "/api/room/goal", {"book": slug, "date": day3})
        call(qr, "/api/room/goal", {"book": slug, "date": (today + _dt.timedelta(days=10)).isoformat()})  # too far off to list
        st_p_anon, _ = call(anon, "/api/desk/pulse")
        soon_list = {x["slug"]: x for x in call(desk, "/api/desk/pulse")[1]["books"]}[slug].get("finishing", [])
        tr_again = open_page(mr, slug, at_pg).get("track") or {}
        soon_mr = [x for x in soon_list if x["reader"] == mr_id]
        call(mr, "/api/room/goal", {"book": slug, "date": ""})
        call(qr, "/api/room/goal", {"book": slug, "date": ""})
        soon_after = {x["slug"]: x for x in call(desk, "/api/desk/pulse")[1]["books"]}[slug].get("finishing", [])
        check("the desk's Pulse lists readers with a 'Finish by' day in the next 7 days, with the minutes a day and whether today is on track; not a day further off, not once cleared",
              st_p_anon == 401 and len(soon_list) == 1 and len(soon_mr) == 1 and soon_mr[0]["name"] == "Minutes Reader"
              and soon_mr[0]["date"] == day3 and soon_mr[0]["days"] == 3 and soon_mr[0]["per_day"] == -(-left_now // 3)
              and soon_mr[0]["on_track"] == tr_again.get("on_track") and soon_mr[0]["more_min"] == tr_again.get("more_min")
              and not [x for x in soon_after if x["reader"] == mr_id],
              f"{st_p_anon} {soon_list} page {tr_again} after {soon_after}")
        # CL50: the desk's One reader says the same about today
        check("the desk's One reader says whether the reader is on track today, with the page's own figures; nothing for a passed day",
              tr and d_track == tr and d_track_passed is None, f"desk {d_track} page {tr} | passed {d_track_passed}")
        # CL48: Your room says the same about today as the reading page
        check("Your room's 'Finish by' line says whether today is on track, with the reading page's own figures; nothing for a passed day or no day",
              tr and tr_room == tr and tr_room_passed is None and tr_room_none is None,
              f"room {tr_room} page {tr} | passed {tr_room_passed} | none {tr_room_none}")
        check("with a 'Finish by' day, a page says whether today's reading is on track: today's share = (time left + read today) over the days left; nothing for a passed day or no day",
              tr.get("date") == day3 and tr["read_min"] >= 1 and tr["share_min"] == -(-(left_now + tr["read_min"]) // 3)
              and tr["on_track"] == (tr["read_min"] >= tr["share_min"]) and tr["more_min"] == max(0, tr["share_min"] - tr["read_min"])
              and tr_passed is None and tr_none is None, f"{tr} left {left_now} | passed {tr_passed} | none {tr_none}")

        # CL51: Your reading marks the days a reader met their "Finish by" share
        call(desk, "/api/desk/add", {"name": "Streak Reader", "email": "streak@example.com", "password": "streakpass1"})
        sr_ = client()
        call(sr_, "/api/login", {"email": "streak@example.com", "password": "streakpass1", "device": "streak-phone"})
        sr_id = next(x for x in call(desk, "/api/desk/readers")[1] if x["name"] == "Streak Reader")["id"]
        ago = lambda k, hm="10:00:00": (today - _dt.timedelta(days=k)).isoformat() + " " + hm
        with open(room / "data" / "room.log", "a", encoding="utf-8") as f:
            f.write(json.dumps({"t": ago(5), "event": "page", "reader": sr_id, "book": slug, "page": 0}) + "\n")  # before the day was set
            f.write(json.dumps({"t": ago(3, "09:00:00"), "event": "goal_set", "reader": sr_id, "book": slug}) + "\n")
            for n in range(b["pages"] - 1):  # most of the book on the day it was set: that day's share is met
                f.write(json.dumps({"t": ago(3), "event": "page", "reader": sr_id, "book": slug, "page": n}) + "\n")
            # nothing two days ago or yesterday: those shares are missed
        gl = json.loads((room / "data" / "goals.json").read_text(encoding="utf-8"))
        gl.setdefault(sr_id, {})[slug] = day3
        (room / "data" / "goals.json").write_text(json.dumps(gl), encoding="utf-8")
        tr_sr = open_page(sr_, slug, b["pages"] - 2).get("track") or {}
        rd_sr = call(sr_, "/api/room")[1]["reading"]
        g_by = {x["day"]: x["goal"] for x in rd_sr["days"]}
        ttl = title_of[slug]
        # CL57: the desk's One reader shows the same marks; CL58: so does "Download my data"
        sr_det = call(desk, f"/api/desk/reader?id={sr_id}")[1]
        req = urllib.request.Request(base + "/api/room/export")
        with sr_.open(req, timeout=30) as resp:
            sr_exp = json.loads(resp.read().decode("utf-8")).get("finish_by_marks_last_14_days")
        summ = {k: rd_sr[k] for k in ("goal_met_days", "goal_run_days", "goal_streak")}
        check("the desk's One reader and 'Download my data' carry the reader's own 'Finish by' marks and run of days",
              {x["day"]: x["goal"] for x in sr_det["days"]} == g_by and {k: sr_det.get(k) for k in summ} == summ
              and sr_exp == {"days": {d: v for d, v in g_by.items() if v}, **summ},
              f"desk {[x['goal'] for x in sr_det['days']][-4:]} {[sr_det.get(k) for k in summ]} export {sr_exp}")
        call(sr_, "/api/room/goal", {"book": slug, "date": ""})
        rd_sr_none = call(sr_, "/api/room")[1]["reading"]
        exp_met = 1 + (1 if tr_sr.get("on_track") else 0)
        check("Your reading marks the days the 'Finish by' share was met, from the day it was set; today's mark is the reading page's own verdict; nothing without a day",
              g_by[(today - _dt.timedelta(days=5)).isoformat()] is None and g_by[(today - _dt.timedelta(days=4)).isoformat()] is None
              and g_by[(today - _dt.timedelta(days=3)).isoformat()] == {"met": [ttl], "missed": []}
              and g_by[(today - _dt.timedelta(days=2)).isoformat()] == {"met": [], "missed": [ttl]}
              and g_by[(today - _dt.timedelta(days=1)).isoformat()] == {"met": [], "missed": [ttl]}
              and tr_sr and g_by[today.isoformat()] == ({"met": [ttl], "missed": []} if tr_sr["on_track"] else {"met": [], "missed": [ttl]})
              and rd_sr["goal_run_days"] == 4 and rd_sr["goal_met_days"] == exp_met and rd_sr["goal_streak"] == (1 if tr_sr["on_track"] else 0)
              and rd_sr_none["goal_run_days"] == 0 and all(x["goal"] is None for x in rd_sr_none["days"]),
              f"{g_by} | page {tr_sr} | {rd_sr.get('goal_run_days')} {rd_sr.get('goal_met_days')} {rd_sr.get('goal_streak')} | none {rd_sr_none.get('goal_run_days')}")

        # CL59: Finishing soon carries each reader's run of met days; CL60: once today's share is met, tomorrow's
        call(desk, "/api/desk/add", {"name": "Run Reader", "email": "run@example.com", "password": "runpass123"})
        rr = client()
        call(rr, "/api/login", {"email": "run@example.com", "password": "runpass123", "device": "run-phone"})
        rr_id = next(x for x in call(desk, "/api/desk/readers")[1] if x["name"] == "Run Reader")["id"]
        half = b["pages"] // 2
        with open(room / "data" / "room.log", "a", encoding="utf-8") as f:
            f.write(json.dumps({"t": ago(2, "09:00:00"), "event": "goal_set", "reader": rr_id, "book": slug}) + "\n")
            for k in (2, 1):  # half the book on each of the two days before: both shares met
                for n in range(half):
                    f.write(json.dumps({"t": ago(k), "event": "page", "reader": rr_id, "book": slug, "page": n}) + "\n")
        gl = json.loads((room / "data" / "goals.json").read_text(encoding="utf-8"))
        gl.setdefault(rr_id, {})[slug] = day3
        (room / "data" / "goals.json").write_text(json.dumps(gl), encoding="utf-8")
        rr_book = lambda: {x["slug"]: x for x in call(rr, "/api/room")[1]["books"]}[slug]
        rr_soon = lambda: next(x for x in {x["slug"]: x for x in call(desk, "/api/desk/pulse")[1]["books"]}[slug]["finishing"] if x["reader"] == rr_id)
        before_b, before_s = rr_book(), rr_soon()  # nothing read today: not met yet, the run stands at yesterday
        n_at = half - 1
        while n_at < b["pages"] - 2:
            n_at += 1
            tr_rr = open_page(rr, slug, n_at)["track"]
            if tr_rr["on_track"]:
                break
        after_b, after_s, rd_rr = rr_book(), rr_soon(), call(rr, "/api/room")[1]["reading"]
        run_of = lambda x: [x.get(k) for k in ("goal_met_days", "goal_run_days", "goal_streak")]
        check("the desk's Finishing soon gives each reader's run of days meeting their share, the same as their own strip; today in progress doesn't break it",
              run_of(before_s) == [2, 3, 2] and run_of(after_s) == [3, 3, 3] == run_of(rd_rr), f"{run_of(before_s)} -> {run_of(after_s)} own {run_of(rd_rr)}")
        call(rr, "/api/room/goal", {"book": slug, "date": today.isoformat()})
        last_day = rr_book()["track"]
        call(rr, "/api/room/goal", {"book": slug, "date": day3})
        check("once today's share is met, Your room gives tomorrow's: the time left over the days left from tomorrow; nothing before it's met or on the day itself",
              before_b["track"]["on_track"] is False and before_b["track"]["tomorrow_min"] is None
              and after_b["track"]["on_track"] is True and after_b["track"]["tomorrow_min"] == -(-after_b["left_min"] // 2) >= 1
              and last_day["tomorrow_min"] is None, f"{before_b['track']} -> {after_b['track']} left {after_b['left_min']} | on the day {last_day}")

        # CL61: moving a "Finish by" day keeps the marks already made, each day judged by the day in force then
        import types
        import server as _srv  # noqa: E402
        keep_room, keep_data = _srv.ROOM, _srv.DATA
        dd = lambda k: (today - _dt.timedelta(days=k)).isoformat()
        def marks_of(events, now_day):
            box = Path(tempfile.mkdtemp())
            (box / "room.log").write_text("".join(json.dumps({"t": f"{dd(k)} 10:00:00", "reader": "r", "book": "bk", **e}) + "\n" for k, e in events), encoding="utf-8")
            _srv.ROOM = types.SimpleNamespace(words={"words:bk": [230] * 10}, metas={"bk": {"pages": 10}})
            _srv.DATA = box
            try:
                got = _srv.goal_days("r", "bk", now_day, [dd(k) for k in range(13, -1, -1)], today.isoformat())
                return {k: got[dd(k)]["met"] for k in range(13, -1, -1) if dd(k) in got}
            finally:
                _srv.ROOM, _srv.DATA = keep_room, keep_data
                shutil.rmtree(box)
        pg_ev = lambda k, *ns: [(k, {"event": "page", "page": n}) for n in ns]
        setg = lambda k, until: (k, {"event": "goal_set", "date": dd(until)})
        # a tight day (2 days for 11 min) missed at 2 min read; moved a day before now to five days on, then met
        moved = marks_of([setg(3, 2), *pg_ev(3, 0, 1), setg(1, -5), *pg_ev(1, 2, 3)], dd(-5))
        lapsed = marks_of([setg(5, 4), setg(1, -5), *pg_ev(1, 0, 1, 2)], dd(-5))
        cleared = marks_of([setg(3, -5), *pg_ev(3, 0, 1, 2), (2, {"event": "goal_cleared"}), setg(1, -5)], dd(-5))
        legacy = marks_of([(3, {"event": "goal_set"}), *pg_ev(3, 0, 1, 2), (1, {"event": "goal_set"})], dd(-5))
        check("moving a 'Finish by' day keeps the marks already made, each day judged by the day in force then; days after a lapsed day aren't judged; clearing starts afresh; old log lines without a date behave as before",
              moved == {3: False, 2: False, 1: True, 0: False} and lapsed == {5: False, 4: False, 1: True, 0: False}
              and cleared == {1: False, 0: False} and legacy == {1: False, 0: False}, f"moved {moved} lapsed {lapsed} cleared {cleared} legacy {legacy}")
        set_lines = [json.loads(l) for l in (room / "data" / "room.log").read_text(encoding="utf-8").splitlines() if '"goal_set"' in l and rr_id in l]
        check("the log keeps the date a reader set", set_lines[-1].get("date") == day3, str(set_lines[-1]))

        # CL62: find in this book: page numbers and chapters only, over the pages the reader may open
        call(desk, "/api/desk/add", {"name": "Find Reader", "email": "find@example.com", "password": "findpass12"})
        fr_id = next(x for x in call(desk, "/api/desk/readers")[1] if x["name"] == "Find Reader")["id"]
        call(desk, "/api/desk/accessible", {"id": fr_id, "on": True})  # real text, so the test can read the page it is sent to
        fr = client()
        call(fr, "/api/login", {"email": "find@example.com", "password": "findpass12", "device": "find-phone"})
        find = lambda text, cl=fr, bk=slug: call(cl, "/api/find", {"book": bk, "text": text})
        st_f, one = find("Paragraph 12 of  CHAPTER 2")
        hit = one["pages"][0] if one.get("pages") else {}
        on_page = " ".join("".join(r[0] for r in p) for p in open_page(fr, slug, hit.get("page", 0)).get("paras", [])).replace("\u00a0", " ")
        a1, a2 = find("somebody reading it")[1], find("someone reading it")[1]
        allp = find("manuscr")[1]
        part, inner = allp["found"], find("uscript")[1]["found"]
        curly = [find(x)[1]["found"] for x in ("author\u2019s desk", "author's desk")]
        st_none, none = find("zebra crossing")
        bad = [find(x)[0] for x in ("a", "", "  ?! ", "x" * 61, None, ["a", "b"])]
        st_anon_f, st_book_f = find("manuscript", anon)[0], find("manuscript", bk="no-such-book")[0]
        check("find in this book gives the page and chapter of a phrase, however it is typed; a word with a twin finds both forms; the start of a word counts, the middle doesn't",
              st_f == 200 and one["found"] == 1 and hit["chapter"] == "Placeholder chapter 2" and hit["count"] == 1 and "paragraph 12 of chapter 2." in on_page
              and a1 == a2 and a1["found"] > 1 and part == b["pages"] and inner == 0 and curly[0] == curly[1] > 0 and st_none == 200 and none["found"] == 0,
              f"{one} twin {a1.get('found')}/{a2.get('found')} part {part} inner {inner} curly {curly} none {none}")
        # CL76: "This chapter only": the chapter of the page the reader is on
        st_h, here_ = call(fr, "/api/find", {"book": slug, "text": "paragraph 12 of chapter", "near": hit.get("page", 0)})
        h_bad = [call(fr, "/api/find", {"book": slug, "text": "paragraph 12 of chapter", "near": x})[0] for x in (-1, b["pages"], True, "3")]
        h_shelf = call(fr, "/api/find", {"shelf": True, "text": "paragraph 12 of chapter", "near": 0})[0]
        check("find in this book can look in the chapter of the page the reader is on: only that chapter's pages, named; a page that isn't there is refused",
              st_h == 200 and here_["chapter"] == "Placeholder chapter 2" and here_["found"] == 1 and [x["chapter"] for x in here_["pages"]] == ["Placeholder chapter 2"]
              and h_bad == [400] * 4 and h_shelf == 400 and one.get("chapter") is None, f"{st_h} {here_} bad {h_bad} shelf {h_shelf}")
        # CL77: the reply counts the found pages chapter by chapter, in reading order, from every page found
        bc = allp.get("by_chapter", [])
        bc_runs = []
        for h in allp.get("pages", []):
            if bc_runs and bc_runs[-1][0] == h["chapter"]:
                bc_runs[-1][1] += 1
            else:
                bc_runs.append([h["chapter"], 1])
        check("find in this book counts its pages chapter by chapter, in reading order, from every page found (not only those listed)",
              len(bc) >= 2 and sum(x["pages"] for x in bc) == allp["found"] and [x["chapter"] for x in bc] == list(dict.fromkeys(x["chapter"] for x in bc))
              and (allp["found"] > len(allp["pages"]) or [[x["chapter"], x["pages"]] for x in bc] == bc_runs)
              and here_.get("by_chapter") == [{"chapter": "Placeholder chapter 2", "pages": 1}] and none.get("by_chapter") == [],
              f"{bc} runs {bc_runs} here {here_.get('by_chapter')} none {none.get('by_chapter')}")
        # CL68: where the found words stand on the reader's own copy of a page, so the reading page can mark them
        fm = lambda body, cl=fr: call(cl, "/api/find/marks", body)
        log_before = len((room / "data" / "room.log").read_text(encoding="utf-8").splitlines())
        st_fm, got_fm = fm({"book": slug, "n": hit["page"], "text": "Paragraph 12 of  CHAPTER 2"})
        log_after = len((room / "data" / "room.log").read_text(encoding="utf-8").splitlines())
        fm_paras = open_page(fr, slug, hit["page"]).get("paras", [])
        fm_text = ["".join(r[0] for r in p) for p in fm_paras]
        fm_slices = [fm_text[pi][a:z].replace("\u00a0", " ") for pi, a, z in got_fm.get("marks", [])]
        tw_page = next(x["page"] for x in a1["pages"])
        tw_text = ["".join(r[0] for r in p) for p in open_page(fr, slug, tw_page).get("paras", [])]
        tw_slices = {tw_text[pi][a:z].replace("\u00a0", " ") for pi, a, z in fm({"book": slug, "n": tw_page, "text": "somebody reading"})[1].get("marks", [])}
        call(desk, "/api/desk/add", {"name": "No Find Reader", "email": "nofind@example.com", "password": "nofindpass1"})
        nf = client()
        call(nf, "/api/login", {"email": "nofind@example.com", "password": "nofindpass1", "device": "nofind-phone"})
        fm_refused = [fm({"book": slug, "n": 0, "text": "manuscript"}, anon)[0], fm({"book": slug, "n": 0, "text": "manuscript"}, nf)[0],
                      fm({"book": slug, "n": 0, "text": "a"})[0], fm({"book": slug, "n": 10_000, "text": "manuscript"})[0], fm({"book": slug, "n": "0", "text": "manuscript"})[0]]
        fm_logged = log_after != log_before
        check("the room says where the found words stand on the reader's own copy of a page (positions, no text), twins included; sign-in, a recent search of theirs and a real page needed; not logged",
              st_fm == 200 and fm_slices == ["paragraph 12 of chapter 2"] and "Placeholder" not in json.dumps(got_fm)
              and tw_slices and tw_slices <= {"somebody reading", "someone reading"} and fm_refused == [401, 403, 400, 404, 404] and not fm_logged,
              f"{st_fm} {got_fm} {fm_slices} twins {tw_slices} refused {fm_refused} logged {fm_logged}")
        call(desk, "/api/desk/holding", {"id": fr_id, "book": other_slug_g, "kind": "own"})  # now holds only the other book
        shut = find("manuscript")[1]
        free_n = next(x for x in shelf if x["slug"] == slug)["free_pages"]
        later = find("paragraph 12 of chapter 2")[1]
        fm_shut = fm({"book": slug, "n": free_n + 2, "text": "manuscript"})[0]  # CL68: a page closed to them
        check("a reader without the book finds words in its free pages only, and nothing says there is more; no marks on a closed page",
              fm_shut == 403 and shut["free_only"] is True and shut["found"] == free_n and all(x["page"] < free_n for x in shut["pages"]) and later == {"pages": [], "found": 0, "free_only": True, "by_chapter": []} and sum(x["pages"] for x in shut["by_chapter"]) == free_n,
              f"{shut['found']} of {free_n} free; later chapter {later}; marks on a closed page {fm_shut}")
        # CL63: find across the shelf: book by book, each over the pages that reader may open, one search counted
        shelf_find = lambda text, cl=fr: call(cl, "/api/find", {"shelf": True, "text": text})
        st_sf, sf = shelf_find("Paragraph 12 of chapter")
        own_one, free_one = find("paragraph 12 of chapter", bk=other_slug_g)[1], find("paragraph 12 of chapter")[1]
        sf_by = {x["book"]: x for x in sf.get("books", [])}
        st_sf_none, sf_none = shelf_find("zebra crossing")
        st_sf_anon, st_sf_bad = shelf_find("manuscript", anon)[0], shelf_find("x")[0]
        sf_log = [json.loads(l) for l in (room / "data" / "room.log").read_text(encoding="utf-8").splitlines() if '"find"' in l and fr_id in l and '"(shelf)"' in l]
        check("find across the shelf answers book by book over the pages the reader may open (a book they don't hold: its free pages), like each book's own search, with no book text",
              st_sf == 200 and sf["searched"] == len(shelf) and set(sf_by) == {slug, other_slug_g}
              and sf_by[other_slug_g]["free_only"] is False and sf_by[other_slug_g]["pages"] == own_one["pages"] and sf_by[other_slug_g]["found"] == own_one["found"] > 0
              and sf_by[slug]["free_only"] is True and sf_by[slug]["pages"] == free_one["pages"] and sf_by[slug]["author"] == "Itumeleng Ntseng"
              and "paragraph 12 of" not in json.dumps(sf).lower() and st_sf_none == 200 and sf_none["books"] == [],
              f"{st_sf} {json.dumps(sf)[:300]} own {own_one['found']} free {free_one['found']} none {sf_none}")
        check("find across the shelf needs a sign-in and 2 to 60 characters; it counts as one search and the log says it was a shelf search, not the words",
              st_sf_anon == 401 and st_sf_bad == 400 and [x["book"] for x in sf_log] == ["(shelf)", "(shelf)"] and sf_log[0]["pages"] == sum(x["found"] for x in sf["books"])
              and sf_log[1]["pages"] == 0 and not any("zebra" in json.dumps(x) for x in sf_log), str(sf_log))
        # CL73: each book says the first two chapters where the words stand, from the pages that reader may open
        dchs = lambda pages: list(dict.fromkeys(h["chapter"] for h in pages))
        own_chs, free_chs = dchs(own_one["pages"]), dchs(free_one["pages"])
        check("find across the shelf names, for each book, the first two chapters where the words stand and how many chapters in all, only from pages that reader may open",
              sf_by[other_slug_g]["chapters"] == own_chs[:2] and sf_by[other_slug_g]["chapter_count"] == len(own_chs) >= 2
              and sf_by[slug]["chapters"] == free_chs[:2] and sf_by[slug]["chapter_count"] == len(free_chs)
              and all(c.startswith("Placeholder chapter") for c in sf_by[slug]["chapters"] + sf_by[other_slug_g]["chapters"]),
              f"{sf_by[other_slug_g].get('chapters')} {sf_by[other_slug_g].get('chapter_count')} own {own_chs}; free {sf_by[slug].get('chapters')} {free_chs}")
        # CL64: the desk finds a phrase across all the books, with the sentence around each place
        st_df, df = call(desk, "/api/desk/find", {"text": "Paragraph 12 of  chapter 2"})
        st_tw, tw = call(desk, "/api/desk/find", {"text": "somebody reading"})
        tw_words = {l["sentence"][l["at"][0]:l["at"][1]] for l in tw.get("lines", [])}
        st_df_anon = call(anon, "/api/desk/find", {"text": "manuscript"})[0]
        st_df_rd = call(fr, "/api/desk/find", {"text": "manuscript"})[0]
        df_bad = [call(desk, "/api/desk/find", {"text": x})[0] for x in ("a", "", "x" * 61, None)]
        st_many, many = call(desk, "/api/desk/find", {"text": "manuscript"})
        log_now = (room / "data" / "room.log").read_text(encoding="utf-8")
        check("the desk finds a phrase in every book with the book, page, chapter and the sentence around it; a twin finds both forms; desk-only and not logged",
              st_df == 200 and df["books"] == len(shelf) and df["found"] == len(shelf) and len(df["lines"]) == len(shelf)
              and all(l["sentence"] == "Placeholder paragraph 12 of chapter 2." and l["sentence"][l["at"][0]:l["at"][1]] == "paragraph 12 of chapter 2"
                      and l["chapter"] == "Placeholder chapter 2" and isinstance(l["page"], int) for l in df["lines"])
              and {l["page"] for l in df["lines"] if l["book"] == slug} == {x["page"] for x in one["pages"]}
              and st_tw == 200 and tw_words == {"somebody reading", "someone reading"} and st_df_anon == 401 and st_df_rd == 401 and df_bad == [400] * 4
              and st_many == 200 and len(many["lines"]) == 200 and many["found"] > 200 and "Paragraph 12 of  chapter 2" not in log_now and "somebody reading" not in log_now,
              f"{st_df} {json.dumps(df)[:300]} twins {tw_words} {st_df_anon} {st_df_rd} {df_bad} many {len(many.get('lines', []))}/{many.get('found')}")
        # CL70: how many times the words stand in each book, from the full count (not the 200 lines), in shelf order
        shelf_order = [x["slug"] for x in shelf]
        per = many.get("per_book", [])
        check("the desk's find says how many times the words stand in each book with a hit, in shelf order, from the full count rather than the lines shown",
              per and sum(x["found"] for x in per) == many["found"] and [x["book"] for x in per] == [x for x in shelf_order if x in {y["book"] for y in per}]
              and many["books"] == len(per) == len(shelf) and all(x["found"] > 0 and x["title"] for x in per)
              and [x["found"] for x in df["per_book"]] == [1] * len(shelf), f"{per} books {many.get('books')} found {many.get('found')} lines {len(many.get('lines', []))}")
        # CL84: paid chapters only: exactly the places past each book's free pages
        paid_all = call(desk, "/api/desk/find", {"text": "manuscript", "paid": True})[1]
        free_of = {x["slug"]: x["free_pages"] for x in shelf}
        ch_free = {x["slug"]: x["free_chapters"] if x.get("free_chapters") else 1 for x in shelf}
        want_paid = {x["book"]: sum(c["found"] for c in x["chapters"] if c["index"] >= ch_free[x["book"]]) for x in many["per_book"]}
        paid_none = call(desk, "/api/desk/find", {"text": "paragraph 12 of chapter 1", "paid": True})[1]
        check("paid chapters only counts just the places past each book's free pages; without it nothing changes",
              paid_all["paid"] and {x["book"]: x["found"] for x in paid_all["per_book"]} == want_paid and 0 < paid_all["found"] < many["found"]
              and all(l["page"] >= free_of[l["book"]] for l in paid_all["lines"]) and paid_none["found"] == 0 and many["paid"] is False,
              f"{ {x['book']: x['found'] for x in paid_all['per_book']} } want {want_paid} of {many['found']} none {paid_none['found']}")
        # CL80: per book, the times in each chapter, from the full count, in reading order
        check("the desk's find counts the times in each chapter of each book, from the full count, in reading order",
              all(sum(c["found"] for c in x["chapters"]) == x["found"] and [c["chapter"] for c in x["chapters"]] == sorted((c["chapter"] for c in x["chapters"]), key=lambda t: int(t.split()[-1])) for x in per)
              and all(x["chapters"] == [{"chapter": "Placeholder chapter 2", "index": 1, "found": 1}] for x in df["per_book"])
              and all([c["index"] for c in x["chapters"]] == sorted(c["index"] for c in x["chapters"]) for x in per), f"{[x.get('chapters') for x in per][:2]} {df['per_book'][:1]}")
        # CL67: the desk finds in one book only, and its download follows
        st_one, one_bk = call(desk, "/api/desk/find", {"text": "paragraph 12 of chapter 2", "book": other_slug_g})
        st_one_none = call(desk, "/api/desk/find", {"text": "paragraph 12 of chapter 2", "book": "no-such-book"})[0]
        st_one_bad = call(desk, "/api/desk/find", {"text": "paragraph 12 of chapter 2", "book": ["x"]})[0]
        other_title = next(x for x in shelf if x["slug"] == other_slug_g)["title"]
        check("the desk can find in one book only: its lines alone, named in the count; an unknown book is refused",
              st_one == 200 and one_bk["found"] == 1 and [l["book"] for l in one_bk["lines"]] == [other_slug_g] and one_bk["book"] == other_title
              and df["book"] is None and st_one_none == 404 and st_one_bad == 404, f"{st_one} {one_bk} {st_one_none} {st_one_bad}")
        # CL65: the desk's find lines as a spreadsheet file
        def raw_post(cl, path, body):
            req = urllib.request.Request(base + path, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
            try:
                with cl.open(req, timeout=120) as r:
                    return r.status, r.read().decode("utf-8-sig"), dict(r.headers)
            except urllib.error.HTTPError as e:
                return e.code, "", {}
        st_csv, csv_text, csv_h = raw_post(desk, "/api/desk/find.csv", {"text": "Paragraph 12 of  chapter 2"})
        csv_rows = list(csv.reader(io.StringIO(csv_text)))
        st_csv_many, many_text, many_h = raw_post(desk, "/api/desk/find.csv", {"text": "manuscript"})
        many_rows = list(csv.reader(io.StringIO(many_text)))
        one_csv = list(csv.reader(io.StringIO(raw_post(desk, "/api/desk/find.csv", {"text": "paragraph 12 of chapter 2", "book": other_slug_g})[1])))
        st_csv_anon, st_csv_rd, st_csv_bad = raw_post(anon, "/api/desk/find.csv", {"text": "manuscript"})[0], raw_post(fr, "/api/desk/find.csv", {"text": "manuscript"})[0], raw_post(desk, "/api/desk/find.csv", {"text": "a"})[0]
        check("the desk downloads its find lines as a spreadsheet file: book, page, chapter and sentence, the same lines as on screen, then the full count; desk-only",
              st_csv == 200 and csv_rows[0] == ["book", "page", "chapter", "sentence"]
              and csv_rows[1:1 + len(df["lines"])] == [[l["title"], str(l["page"] + 1), l["chapter"], l["sentence"]] for l in df["lines"]]
              and csv_rows[-2] == [f"“Paragraph 12 of chapter 2” found {df['found']} times in {df['books']} books; {len(df['lines'])} sentences listed"]
              and csv_rows[-1] == [" · ".join(f"{x['title']} {x['found']}" for x in df["per_book"])]
              and "attachment" in csv_h.get("Content-Disposition", "") and "chainline-find-paragraph-12-of-chapter-2-" in csv_h.get("Content-Disposition", "")
              and csv_h.get("X-Rows") == str(len(df["lines"])) and st_csv_many == 200 and len(many_rows) == 1 + 200 + 3 and many_h.get("X-Rows") == "200"
              and many_rows[-2][0].startswith(f"“manuscript” found {many['found']} times") and st_csv_anon == 401 and st_csv_rd == 401 and st_csv_bad == 400
              and len(one_csv) == 4 and one_csv[1][0] == other_title and one_csv[-1] == [f"“paragraph 12 of chapter 2” found 1 time in {other_title}; 1 sentence listed"],
              f"{st_csv} {csv_rows[:2]} last {csv_rows[-1:]} {csv_h.get('Content-Disposition')} many {len(many_rows)} {many_rows[-1:]} {st_csv_anon} {st_csv_rd} {st_csv_bad}")
        # CL75: the desk's find in one chapter of one book; the count and the download name it; bad chapters refused
        other_chs = next(x for x in shelf if x["slug"] == other_slug_g)["chapters"]
        st_c1, c1 = call(desk, "/api/desk/find", {"text": "manuscript", "book": other_slug_g, "chapter": 1})
        st_c0, c0 = call(desk, "/api/desk/find", {"text": "manuscript", "book": other_slug_g, "chapter": "0"})
        st_call, call_ = call(desk, "/api/desk/find", {"text": "manuscript", "book": other_slug_g, "chapter": ""})
        c_bad = [call(desk, "/api/desk/find", {"text": "manuscript", "book": bk_, "chapter": c})[0]
                 for bk_, c in ((None, 1), (other_slug_g, len(other_chs)), (other_slug_g, -1), (other_slug_g, 1.5), (other_slug_g, True), (other_slug_g, "x"), (other_slug_g, [1]))]
        c1_csv = list(csv.reader(io.StringIO(raw_post(desk, "/api/desk/find.csv", {"text": "paragraph 12 of chapter 2", "book": other_slug_g, "chapter": 1})[1])))
        c_rd = call(fr, "/api/desk/find", {"text": "manuscript", "book": other_slug_g, "chapter": 1})[0]
        check("the desk can find in one chapter of one book: only that chapter's lines, named in the count and the download; every chapter when none; a chapter without a book, or one it doesn't have, is refused; desk-only",
              st_c1 == 200 and c1["chapter"] == other_chs[1] and c1["book"] == other_title and c1["lines"] and all(l["chapter"] == other_chs[1] for l in c1["lines"])
              and st_c0 == 200 and c0["chapter"] == other_chs[0] and all(l["chapter"] == other_chs[0] for l in c0["lines"]) and 0 < c1["found"] < call_["found"]
              and st_call == 200 and call_["chapter"] is None and c_bad == [404] * 7 and c_rd == 401
              and c1_csv[-1] == [f"“paragraph 12 of chapter 2” found 1 time in {other_title}, {other_chs[1]}; 1 sentence listed"],
              f"{st_c1} {c1.get('chapter')} {c1.get('found')} of {call_.get('found')} c0 {c0.get('chapter')} bad {c_bad} rd {c_rd} csv {c1_csv[-1:]}")
        codes = []
        while len(codes) < 45 and 429 not in codes:
            codes.append(find("manuscript")[0])
        flog = [l for l in (room / "data" / "room.log").read_text(encoding="utf-8").splitlines() if '"find"' in l]
        check("find needs a sign-in, a real book and 2 to 60 characters; 40 an hour; the log says a search was made, not the words",
              st_anon_f == 401 and st_book_f == 404 and bad == [400] * 6 and codes[-1] == 429 and len(flog) == 40
              and not any(w in l for l in flog for w in ("manuscript", "zebra", "somebody")), f"{st_anon_f} {st_book_f} {bad} {codes[-1]} after {len(flog)}; {flog[-1]}")

        # CL52: the end-of-book card says whether the reader finished by their day
        call(sr_, "/api/room/goal", {"book": slug, "date": day3})
        fin = open_page(sr_, slug, b["pages"] - 1)
        gl_after = json.loads((room / "data" / "goals.json").read_text(encoding="utf-8")).get(sr_id, {}).get(slug)
        fin_again = open_page(sr_, slug, b["pages"] - 1)
        req = urllib.request.Request(base + "/api/room/export")
        with sr_.open(req, timeout=30) as resp:
            fin_exp = json.loads(resp.read().decode("utf-8")).get("finished_by_your_day")
        other_bk = next(x for x in shelf if x["slug"] != slug)
        gl = json.loads((room / "data" / "goals.json").read_text(encoding="utf-8"))
        gl.setdefault(sr_id, {})[other_bk["slug"]] = (today - _dt.timedelta(days=1)).isoformat()  # a day that has since passed
        (room / "data" / "goals.json").write_text(json.dumps(gl), encoding="utf-8")
        fin_late = open_page(sr_, other_bk["slug"], other_bk["pages"] - 1).get("finished_by")
        call(desk, "/api/desk/add", {"name": "No Day Reader", "email": "noday@example.com", "password": "nodaypass1"})
        nd = client()
        call(nd, "/api/login", {"email": "noday@example.com", "password": "nodaypass1", "device": "noday-phone"})
        no_goal = open_page(nd, slug, b["pages"] - 1).get("finished_by", "missing")
        want = {"date": day3, "on": today.isoformat(), "days_before": 2}
        check("the last page says whether a reader finished by their 'Finish by' day (2 days before; 1 day after a passed day); the day is then cleared, the result kept and in their data; nothing for a reader without a day",
              fin.get("finished_by") == want and fin.get("track") is None and gl_after is None and fin_again.get("finished_by") == want
              and fin_exp.get(slug) == want and fin_late == {"date": (today - _dt.timedelta(days=1)).isoformat(), "on": today.isoformat(), "days_before": -1}
              and no_goal is None,
              f"{fin.get('finished_by')} kept {gl_after} again {fin_again.get('finished_by')} export {fin_exp} late {fin_late} none {no_goal}")
        # CL53, CL54: the desk's One reader and the reader's Finished shelf carry the same result
        sr_room = {x["slug"]: x for x in call(sr_, "/api/room")[1]["books"]}
        st_dr_anon, _ = call(anon, f"/api/desk/reader?id={sr_id}")
        sr_desk = {x["title"]: x for x in call(desk, f"/api/desk/reader?id={sr_id}")[1]["books"]}
        nd_id = next(x for x in call(desk, "/api/desk/readers")[1] if x["name"] == "No Day Reader")["id"]
        nd_room = {x["slug"]: x for x in call(nd, "/api/room")[1]["books"]}
        nd_desk = {x["title"]: x for x in call(desk, f"/api/desk/reader?id={nd_id}")[1]["books"]}
        late_want = {"date": (today - _dt.timedelta(days=1)).isoformat(), "on": today.isoformat(), "days_before": -1}
        check("the reader's Finished shelf and the desk's One reader say how each 'Finish by' day went, with the end-of-book card's figures; nothing for a book finished without a day",
              st_dr_anon == 401 and sr_room[slug]["finished_by"] == want and sr_room[other_bk["slug"]]["finished_by"] == late_want
              and sr_desk[ttl]["finished_by"] == want and sr_desk[other_bk["title"]]["finished_by"] == late_want
              and nd_room[slug]["finished"] and nd_room[slug]["finished_by"] is None and nd_desk[ttl]["finished"] and nd_desk[ttl]["finished_by"] is None,
              f"room {sr_room[slug].get('finished_by')} {sr_room[other_bk['slug']].get('finished_by')} desk {sr_desk[ttl].get('finished_by')} none {nd_room[slug].get('finished_by')} {nd_desk[ttl].get('finished_by')}")
        # CL55: the desk's Pulse counts "Finish by" days met and missed in the last 30 days
        from server import goal_tally  # noqa: E402
        gt = goal_tally({"a": {"b1": {"date": "2026-12-20", "on": "2026-12-19", "days_before": 1}, "b2": {"date": "2026-12-01", "on": "2026-12-02", "days_before": -1}},
                         "b": {"b1": {"date": "2026-12-10", "on": "2026-12-10", "days_before": 0}, "b3": {"date": "2026-10-01", "on": "2026-10-01", "days_before": 0}}},
                        {"c": {"b1": "2026-12-22", "b2": "2026-12-23", "b3": "2026-11-01"}}, "2026-12-23")
        pl55 = {x["slug"]: x for x in call(desk, "/api/desk/pulse")[1]["books"]}
        check("the desk's Pulse counts 'Finish by' days met and missed in the last 30 days: kept results by the day finished, a passed day not finished as missed; not today's day, not older ones",
              gt == {"b1": {"met": 2, "missed": 1}, "b2": {"met": 0, "missed": 1}}
              and pl55[slug]["finish_by_30"]["met"] >= 1 and pl55[other_bk["slug"]]["finish_by_30"]["missed"] >= 1,
              f"{gt} live {pl55[slug].get('finish_by_30')} {pl55[other_bk['slug']].get('finish_by_30')}")

        # CL24: the Finished shelf: books read to the last page, with the day
        rid2 = two["id"]
        st_last, _ = call(r2, f"/api/page?book={slug}&n={b['pages'] - 1}")
        books2 = {x["slug"]: x for x in call(r2, "/api/room")[1]["books"]}
        first = books2[slug]["finished"]
        check("Your room gives no time left for a finished book (CL43)", first and books2[slug].get("left_min") is None, str(books2[slug].get("left_min")))
        st_gf, _ = call(r2, "/api/room/goal", {"book": slug, "date": time.strftime("%Y-%m-%d")})
        g_fin = {x["slug"]: x for x in call(r2, "/api/room")[1]["books"]}[slug].get("goal")
        g_kept = json.loads((room / "data" / "goals.json").read_text(encoding="utf-8")).get(rid2, {}).get(slug)
        check("a 'Finish by' day goes once the book is finished (CL45)", st_gf == 200 and g_fin is None and g_kept is None, f"{st_gf} {g_fin} {g_kept}")
        call(r2, f"/api/page?book={slug}&n=0")  # reading again keeps the first day
        again_at = {x["slug"]: x["finished"] for x in call(r2, "/api/room")[1]["books"]}[slug]
        # a place saved before the room kept the day: dated from room.log's first visit to the last page
        two_pages = next(x["pages"] for x in shelf if x["slug"] == "placeholder-edition-two")
        prog = json.loads((room / "data" / "progress.json").read_text())
        prog[rid2]["placeholder-edition-two"] = {"page": two_pages - 1, "furthest": two_pages - 1, "at": int(time.time()), "known": 3}
        (room / "data" / "progress.json").write_text(json.dumps(prog))
        with open(room / "data" / "room.log", "a", encoding="utf-8") as f:
            f.write(json.dumps({"t": "2026-12-01 10:00:00", "event": "page", "reader": rid2, "book": "placeholder-edition-two", "page": two_pages - 1}) + "\n")
        legacy = {x["slug"]: x["finished"] for x in call(r2, "/api/room")[1]["books"]}["placeholder-edition-two"]
        not_yet = {x["slug"]: x["finished"] for x in call(q, "/api/room")[1]["books"]}
        check("a book read to its last page is Finished, dated the first time; an older place is dated from the log",
              st_last == 200 and first and abs(first - time.time()) < 120 and again_at == first
              and legacy == int(time.mktime(time.strptime("2026-12-01 10:00:00", "%Y-%m-%d %H:%M:%S")))
              and not any(not_yet.values()), f"{first} {again_at} {legacy} {not_yet}")

        # CL23: the desk downloads the activity log for a date range, as a spreadsheet file
        def raw(op, path):
            try:
                with op.open(urllib.request.Request(base + path), timeout=60) as r:
                    return r.status, r.read().decode("utf-8"), dict(r.headers)
            except urllib.error.HTTPError as e:
                return e.code, e.read().decode("utf-8"), dict(e.headers)
        import csv as _csv
        import datetime as _dt
        today_s = _dt.date.today().isoformat()
        # a line made to look like a spreadsheet formula must stay text
        with open(room / "data" / "room.log", "a", encoding="utf-8") as f:
            f.write(json.dumps({"t": today_s + " 00:00:01", "event": "card_changed", "book": "=HYPERLINK(1)"}) + "\n")
            f.write(json.dumps({"t": "2020-01-01 10:00:00", "event": "page", "reader": tid, "book": slug, "page": 0}) + "\n")
        st, body, hd = raw(desk, f"/api/desk/log.csv?from={today_s}&to={today_s}")
        rows = list(_csv.reader(body.lstrip("\ufeff").splitlines()))
        names = {r[2] for r in rows[1:]}
        st_q, body_q, _ = raw(desk, f"/api/desk/log.csv?from={today_s}&to={today_s}&event=quote")
        q_rows = list(_csv.reader(body_q.lstrip("\ufeff").splitlines()))[1:]
        st_old, body_old, _ = raw(desk, "/api/desk/log.csv?from=2020-01-01&to=2020-01-01")
        st_def, body_def, _ = raw(desk, "/api/desk/log.csv")
        bad = [raw(desk, u)[0] for u in ("/api/desk/log.csv?from=yesterday", f"/api/desk/log.csv?from={today_s}&to=2020-01-01",
                                         "/api/desk/log.csv?from=2020-01-01&to=2026-12-31")]
        st_anon = raw(anon, "/api/desk/log.csv")[0]
        check("the desk downloads the activity for chosen days as a spreadsheet, with names, books and one event if asked",
              st == 200 and rows[0] == ["time", "event", "reader", "email", "book", "page", "details"]
              and "Test Reader" in names and "free-sample visitor" in names and all(r[0].startswith(today_s) for r in rows[1:])
              and any(r[4] == "Placeholder Edition" for r in rows[1:]) and "attachment" in hd.get("Content-Disposition", "")
              and f"chainline-activity-{today_s}-to-{today_s}.csv" in hd.get("Content-Disposition", "")
              and int(hd.get("X-Rows", 0)) == len(rows) - 1
              and st_q == 200 and len(q_rows) == 10 and all(r[1] == "quote" and "mark=" in r[6] for r in q_rows)
              and st_old == 200 and len(body_old.splitlines()) == 2 and "2020-01-01" not in body_def,
              f"{len(rows) - 1} rows today, {len(q_rows)} quotes, {st_old} {st_def}")
        # CL26: pausing and reopening a reader at the desk is logged, and only real states are taken
        mid = next(x["id"] for x in call(desk, "/api/desk/readers")[1] if x["email"] == "minutes@example.com")
        st_p, _ = call(desk, "/api/desk/status", {"id": mid, "status": "paused"})
        st_in, _ = call(mr, "/api/room")
        st_r, _ = call(desk, "/api/desk/status", {"id": mid, "status": "active"})
        st_bad, _ = call(desk, "/api/desk/status", {"id": mid, "status": "deleted"})
        st_none, _ = call(desk, "/api/desk/status", {"id": "nobody", "status": "paused"})
        st_anon2, _ = call(anon, "/api/desk/status", {"id": mid, "status": "paused"})
        evs = [r[1] for r in _csv.reader(raw(desk, f"/api/desk/log.csv?from={today_s}&to={today_s}")[1].lstrip("\ufeff").splitlines())
               if len(r) > 2 and r[2] == "Minutes Reader"]
        state = next(x["status"] for x in call(desk, "/api/desk/readers")[1] if x["id"] == mid)
        check("pausing and reopening a reader is logged for the activity download; only active or paused is taken",
              (st_p, st_in, st_r, st_bad, st_none, st_anon2) == (200, 401, 200, 400, 404, 401)
              and "reader_paused" in evs and "reader_reopened" in evs and state == "active",
              f"{st_p} {st_in} {st_r} {st_bad} {st_none} {st_anon2} {evs}")
        # CL27: the desk's recent activity names readers and books, and shows one kind of event if asked
        st_l, recent = call(desk, "/api/desk/log")
        st_lq, recent_q = call(desk, "/api/desk/log?event=quote")
        st_la, _ = call(anon, "/api/desk/log")
        old_row = list(_csv.reader(body_old.lstrip("\ufeff").splitlines()))[1]
        check("recent activity names readers and books, newest first, one kind of event if asked; pages count from 1",
              st_l == 200 and 0 < len(recent) <= 60 and recent[0]["time"] >= recent[-1]["time"]
              and any(x["reader"] == "Minutes Reader" for x in recent) and all("reader" in x and "book" in x for x in recent)
              and st_lq == 200 and len(recent_q) == 10 and all(x["event"] == "quote" and x["reader"] == "Test Reader"
                                                               and x["book"] == "Placeholder Edition" for x in recent_q)
              and st_la == 401 and old_row[5] == "1",
              f"{len(recent)} recent, {len(recent_q)} quotes, first page {old_row[5]}")
        # CL32: one reader at the desk — their open requests, bookmarks, and their own activity
        call(desk, "/api/desk/holding", {"id": tid, "book": two_slug, "kind": "none"})
        call(q, "/api/ask", {"book": two_slug, "note": "Placeholder note for CL32."})
        st_r, rdt2 = call(desk, f"/api/desk/reader?id={tid}")
        st_c, body_c, hd_c = raw(desk, f"/api/desk/log.csv?from={today_s}&to={today_s}&reader={tid}")
        c_rows = list(_csv.reader(body_c.lstrip("\ufeff").splitlines()))[1:]
        st_cn = raw(desk, f"/api/desk/log.csv?from={today_s}&to={today_s}&reader=nobody")[0]
        st_lr, recent_r = call(desk, f"/api/desk/log?reader={tid}")
        check("the desk's one-reader view lists their open requests and bookmarks, and their activity alone downloads",
              st_r == 200 and rdt2["id"] == tid and [(x["book"], x["note"]) for x in rdt2["requests"]] == [("Placeholder Edition Two", "Placeholder note for CL32.")]
              and rdt2["bookmarks"] == 2 and rdt2["bookmarks_by_book"] == [{"title": "Placeholder Edition", "count": 2}]
              and st_c == 200 and c_rows and all(r[2] == "Test Reader" for r in c_rows)
              and f"chainline-activity-reader-{rdt2['code']}-{today_s}-to-{today_s}.csv" in hd_c.get("Content-Disposition", "")
              and st_cn == 404 and st_lr == 200 and recent_r and all(x["reader"] == "Test Reader" for x in recent_r),
              f"{rdt2.get('requests')} {rdt2.get('bookmarks')} {len(c_rows)} rows {st_cn}")
        rq_open = [x for x in call(desk, "/api/desk/requests")[1] if x.get("note") == "Placeholder note for CL32."]
        if rq_open:
            call(desk, "/api/desk/request", {"id": rq_open[0]["id"], "action": "dismiss"})
        check("a bad range is refused, a formula stays text, and only the desk downloads",
              bad == [400, 400, 400] and st_anon == 401 and any(r[4] == "'=HYPERLINK(1)" for r in rows[1:]), f"{bad} {st_anon}")

        # CL88: the desk says when the last backup was made, from a note `backup` writes (nothing about readers)
        st_b0, b0 = call(desk, "/api/desk/backup")
        st_ba, _ = call(anon, "/api/desk/backup")
        subprocess.run([py, "lab/server.py", "backup", str(tmp / "desk-backups")], cwd=room, check=True, capture_output=True)
        st_b1, b1 = call(desk, "/api/desk/backup")
        note = json.loads((room / "data" / "backup.json").read_text())
        rs_now = json.loads((room / "data" / "readers.json").read_text())
        note_txt = json.dumps(note)
        (room / "data" / "backup.json").write_text(json.dumps({**note, "at": note["at"] - 3 * 86400}))
        st_b2, b2 = call(desk, "/api/desk/backup")
        (room / "data" / "backup.json").write_text(json.dumps(note))
        check("the desk says when the last backup was made and how big it was, warns when it's old or missing, and the note holds nothing about readers",
              st_b0 == 200 and b0["last"] is None and b0["stale"] and st_ba == 401
              and st_b1 == 200 and b1["last"]["files"] > 5 and b1["last"]["bytes"] > 0 and not b1["stale"] and b1["last"]["with_key"] is False
              and b1["checked"] is None and st_b2 == 200 and b2["stale"] and set(note) == {"at", "files", "bytes", "with_key", "name"}
              and not any(r["email"] in note_txt or r["name"] in note_txt for r in rs_now.values()),
              f"{b0} {b1} {b2.get('stale')}")
        call(desk, "/api/desk/reader-note", {"id": two["id"], "text": "Placeholder note for the second reader."})  # CL39, seen in the browser
        # QA95: a reader partway through with a "Finish by" day, seen at the desk (written directly: their session has ended by now)
        gl = json.loads((room / "data" / "goals.json").read_text(encoding="utf-8")) if (room / "data" / "goals.json").exists() else {}
        gl.setdefault(mr_id, {})[slug] = day3
        gl[mr_id][other_slug_g] = (today - _dt.timedelta(days=1)).isoformat()  # QA100: a passed day, for CL56's suggestion in the browser
        (room / "data" / "goals.json").write_text(json.dumps(gl), encoding="utf-8")
        try:
            ROOM_DIR[:] = [room]
            pages_check(base, slug, b["pages"])
        except Exception as e:  # a broken page shows as a failure, not a crash
            import traceback; traceback.print_exc()
            check("page checks ran", False, f"{type(e).__name__}: {str(e)[:300]}")
        srv.terminate()
        srv.wait()
        backup_check_check(room, py, tmp)
        restore_check(room, py, tmp)
        if not books_arg:
            new_chapters_check(room, py, tmp)
        online_check(room, py, slug)
    finally:
        srv.terminate()
        shutil.rmtree(tmp, ignore_errors=True)

    failed = [r for r in results if not r[1]]
    for s in skipped:
        print("SKIP " + s)
    print(f"\n{len(results) - len(failed)} of {len(results)} passed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
