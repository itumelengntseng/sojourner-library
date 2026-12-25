"""Turn manuscripts into reading-room book folders (book.json + chNN.md).

Author's notes ("About this draft", "Revision notes", contents lists) stay out of
the reader's text. Nothing is rewritten: only headings and breaks are mapped.

Two ways in:

    python lab/import_books.py edition <file.md or .zip> books [--slug the-ledger] [--check]
        An edition sent from the Library: the Writer's Room "Download Markdown"
        file (front matter, "# Title", "## Chapter"), or the "Send to Chainline"
        zip, which also carries the book's card (colour, subtitle, blurb, free
        chapters). This is the normal road.
        --check says what the edition would change (chapters added, removed,
        renamed, reworded or moved, and the free chapters) and writes nothing.
        It prints chapter numbers, titles and word counts, never the book's text.

    python lab/import_books.py drafts <folder> books
        The three December drafts as you sent them (The Ledger .md, Seriti and
        Figments .docx), matched by file name.
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from docx2md import convert  # noqa: E402

WORDS_PER_PAGE = 230  # same as lab/prepare.py
GLOSSARY_NOTE = ("Your words and their meanings, e.g. \"seriti\": \"<your meaning>\". Readers tap a marked word to "
                 "see its meaning. Only you write these; run prepare.py after any change.")


def clean_italics(t):
    return t.replace("*", "")


def chapter_body(lines):
    return "\n\n".join(l for l in lines if l is not None)


def free_of(meta, chapters):
    """The free chapters (chapter one unless the card says more) and the pages they make, as prepare.py will."""
    free = max(1, min(int(meta.get("free_chapters") or 1), len(chapters)))
    pages = 0
    for _, lines in chapters[:free]:
        n, count = 1, 0
        for l in lines:
            w = len(l.split()) if l != "---" else 0
            if count and count + w > WORDS_PER_PAGE:
                n, count = n + 1, 0
            count += w
        pages += n
    return free, pages


def write_book(out, slug, meta, chapters):
    d = out / slug
    d.mkdir(parents=True, exist_ok=True)
    for old in d.glob("ch*.md"):
        old.unlink()
    for n, (title, lines) in enumerate(chapters, 1):
        (d / f"ch{n:02d}.md").write_text(f"## {title}\n\n{chapter_body(lines)}\n", encoding="utf-8")
    free, pages = free_of(meta, chapters)
    meta["free_chapters"] = free
    meta["free_pages"] = pages
    meta["words"] = sum(len(l.split()) for _, ls in chapters for l in ls if l != "---")
    meta["chapter_count"] = len(chapters)
    (d / "book.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False), encoding="utf-8")
    gl = d / "glossary.json"
    if not gl.exists():  # starts empty: the meanings are the author's to write
        gl.write_text(json.dumps({"note": GLOSSARY_NOTE, "words": {}}, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{slug}: {len(chapters)} chapters, {meta['words']:,} words, "
          f"{'chapter one' if free == 1 else f'the first {free} chapters'} = {pages} free pages")


def ledger(src):
    return ledger_text(src.read_text(encoding="utf-8"))


def ledger_text(text):
    chapters, cur, act, started = [], None, None, False
    for raw in text.splitlines():
        line = raw.strip()
        if line.startswith("## "):
            started = True
            cur = [line[3:].strip(), []]
            if act:
                cur[1].append(f"*{act}*")
                cur[1].append("---")
                act = None
            chapters.append(cur)
            continue
        if line.startswith("# "):
            if line[2:].lower().startswith("act"):
                act = line[2:].strip()
            continue
        if not started or not line:
            continue
        if line.startswith("### "):
            cur[1].append("---")
            cur[1].append(f"*{clean_italics(line[4:].strip())}*")
            continue
        cur[1].append(line)
    # a trailing break is noise
    for _, ls in chapters:
        while ls and ls[-1] == "---":
            ls.pop()
    return chapters


def seriti(src):
    rows = convert(src)
    chapters, cur, pending, movement, skip = [], None, [], None, True
    for style, t in rows:
        t = t.strip()
        if style == "Heading1":
            continue
        if style == "Heading2":
            skip = t.lower().startswith("about this draft")
            if t.lower().startswith("movement"):
                movement, skip = t, False
            continue
        if skip:
            continue
        if style == "Heading3":
            cur = [t, []]
            if movement:
                cur[1] += [f"*{movement}*"]
                movement = None
            if pending:
                cur[1] += pending + ["---"]
                pending = []
            chapters.append(cur)
            continue
        if not t:
            continue
        is_fragment_head = t.startswith("Fragment.")
        if is_fragment_head or style in ("BlockText", "Quote") or (pending and style in ("BlockText", "Quote")):
            pending.append(f"*{clean_italics(t)}*")
            continue
        if cur is None:
            # the closing lines before chapter one (e.g. the meaning of seriti) open the book
            pending.append(t)
            continue
        cur[1].append(t)
    if pending and chapters:
        chapters[-1][1] += ["---"] + pending
    return chapters


def figments(src):
    rows = convert(src)
    chapters, cur = [], None
    for style, t in rows:
        t = t.strip()
        if style == "Heading2":
            if t.lower().startswith("chapter"):
                cur = [t.replace(": ", " · ", 1), []]
                chapters.append(cur)
            else:
                cur = None  # revision notes: author's eyes only
            continue
        if cur is None or style.startswith("Heading"):
            continue
        if not t:
            if cur[1] and cur[1][-1] != "---":
                cur[1].append("---")
            continue
        cur[1].append(t)
    for _, ls in chapters:
        while ls and ls[-1] == "---":
            ls.pop()
        while ls and ls[0] == "---":
            ls.pop(0)
    return chapters


def front_matter(text):
    meta = {}
    m = re.match(r"^---\n(.*?)\n---\n", text, re.S)
    if m:
        for line in m.group(1).splitlines():
            if ":" in line:
                k, v = line.split(":", 1)
                v = v.strip()
                try:
                    v = json.loads(v)
                except ValueError:
                    pass
                meta[k.strip()] = v
    return meta


def slugify(title):
    return re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-") or "work"


CARD_FIELDS = ("subtitle", "colour", "series", "blurb", "blurb_status", "free_chapters")


def read_send(src):
    """The Library's "Send to Chainline" zip: one edition (.md) and its book.json card."""
    import zipfile
    with zipfile.ZipFile(src) as z:
        names = [n for n in z.namelist() if not n.endswith("/")]
        mds = [n for n in names if n.endswith(".md") and "/" not in n]
        if len(mds) != 1 or "book.json" not in names:
            sys.exit("This zip isn't a 'Send to Chainline' file: it needs one edition (.md) and a book.json.")
        if any(z.getinfo(n).file_size > 50_000_000 for n in names):
            sys.exit("That zip is too large to be an edition.")
        text = z.read(mds[0]).decode("utf-8")
        try:
            card = json.loads(z.read("book.json").decode("utf-8"))
        except ValueError:
            sys.exit("The zip's book.json isn't valid.")
        words = {}
        if "glossary.json" in names:  # the author's glossary, written in the Library
            try:
                words = json.loads(z.read("glossary.json").decode("utf-8")).get("words", {})
            except (ValueError, AttributeError):
                sys.exit("The zip's glossary.json isn't valid.")
            words = {k: v for k, v in words.items() if isinstance(k, str) and isinstance(v, str) and k.strip() and v.strip()} \
                if isinstance(words, dict) else {}
    card = {k: card[k] for k in CARD_FIELDS if k in card}
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", str(card.get("colour", ""))):
        card.pop("colour", None)
    if not isinstance(card.get("free_chapters"), int):
        card.pop("free_chapters", None)
    for k in ("subtitle", "blurb", "blurb_status", "series"):
        if k in card and not isinstance(card[k], str):
            card.pop(k)
    return text, card, words


def shelved_chapters(d):
    """The chapters a book folder holds now: [(title, words list)], in order."""
    out = []
    for f in sorted(d.glob("ch*.md")):
        text = f.read_text(encoding="utf-8")
        first, _, body = text.partition("\n")
        title = first[3:].strip() if first.startswith("## ") else f.stem
        out.append((title, [w for w in body.split() if w != "---"]))
    return out


def _plural(n, one, many=None):
    return f"{n:,} {one if n == 1 else (many or one + 's')}"


def _moved(seq):
    """The old places that changed order: everything outside the longest run kept in order."""
    import bisect
    tails, tail_at, prev = [], [], [None] * len(seq)
    for k, v in enumerate(seq):
        pos = bisect.bisect_left(tails, v)
        if pos == len(tails):
            tails.append(v); tail_at.append(k)
        else:
            tails[pos] = v; tail_at[pos] = k
        prev[k] = tail_at[pos - 1] if pos else None
    keep, k = set(), tail_at[-1] if tail_at else None
    while k is not None:
        keep.add(seq[k]); k = prev[k]
    return set(seq) - keep


def compare(old, new):
    """What would change, chapter by chapter. old/new: [(title, words)]. Returns a list of plain lines
    (numbers, titles and counts only) and a summary dict for tests."""
    import difflib
    pairs, used_old, used_new = [], set(), set()
    # 1. the same title
    for j, (t, _) in enumerate(new):
        i = next((i for i, (ot, _) in enumerate(old) if ot == t and i not in used_old), None)
        if i is not None:
            pairs.append((i, j)); used_old.add(i); used_new.add(j)
    # 2. the same words under a new title
    for j, (_, w) in enumerate(new):
        if j in used_new:
            continue
        i = next((i for i, (_, ow) in enumerate(old) if ow == w and i not in used_old), None)
        if i is not None:
            pairs.append((i, j)); used_old.add(i); used_new.add(j)
    # 3. the same place, a new title and mostly the same words
    for j, (_, w) in enumerate(new):
        if j in used_new or j >= len(old) or j in used_old:
            continue
        if difflib.SequenceMatcher(None, old[j][1], w, autojunk=False).ratio() >= 0.5:
            pairs.append((j, j)); used_old.add(j); used_new.add(j)
    pairs.sort(key=lambda p: p[1])
    by_new = {j: i for i, j in pairs}
    lines, summary = [], {"added": [], "removed": [], "renamed": [], "reworded": [], "moved": [], "same": []}
    moved = _moved([i for i, _ in pairs])
    for j, (t, w) in enumerate(new):
        if j not in by_new:
            summary["added"].append(j + 1)
            lines.append(f"  + chapter {j + 1} \"{t}\" is new ({_plural(len(w), 'word')})")
            continue
        i = by_new[j]
        ot, ow = old[i]
        notes = []
        if ot != t:
            summary["renamed"].append(j + 1)
            notes.append(f"renamed from \"{ot}\"")
        if ow != w:
            sm = difflib.SequenceMatcher(None, ow, w, autojunk=False)
            changed = sum(max(i2 - i1, j2 - j1) for tag, i1, i2, j1, j2 in sm.get_opcodes() if tag != "equal")
            summary["reworded"].append(j + 1)
            notes.append(f"reworded: {_plural(len(ow), 'word')} → {len(w):,}, about {_plural(changed, 'word')} changed")
        if i in moved:
            summary["moved"].append(j + 1)
            notes.append(f"moved from chapter {i + 1}")
        elif i != j:
            notes.append(f"was chapter {i + 1}")
        if notes:
            lines.append(f"  ~ chapter {j + 1} \"{t}\": " + "; ".join(notes))
        else:
            summary["same"].append(j + 1)
    for i, (t, w) in enumerate(old):
        if i not in used_old:
            summary["removed"].append(i + 1)
            lines.append(f"  - chapter {i + 1} \"{t}\" would go ({_plural(len(w), 'word')})")
    return lines, summary


def check_edition(out, slug, meta, chapters, keep):
    """--check: say what the import would change, and write nothing."""
    d = out / slug
    new = [(t, [w for w in chapter_body(ls).split() if w != "---"]) for t, ls in chapters]
    words = sum(len(w) for _, w in new)
    free, pages = free_of(meta, chapters)
    print(f"Check only: nothing has been written.")
    if not d.exists() or not any(d.glob("ch*.md")):
        print(f"{slug}: a new book, \"{meta['title']}\" by {meta['author']}: {_plural(len(new), 'chapter')}, "
              f"{_plural(words, 'word')}; {'chapter one is' if free == 1 else f'the first {free} chapters are'} free "
              f"({_plural(pages, 'page')}).")
        return {"new": True}
    old = shelved_chapters(d)
    lines, summary = compare(old, new)
    old_words = sum(len(w) for _, w in old)
    print(f"{slug}: \"{meta['title']}\" by {meta['author']} is on the shelf with {_plural(len(old), 'chapter')}, "
          f"{_plural(old_words, 'word')}; this edition has {_plural(len(new), 'chapter')}, {_plural(words, 'word')}.")
    if lines:
        print("\n".join(lines))
    else:
        print("  The chapters are the same, word for word.")
    old_free = keep.get("free_chapters") or 1
    old_pages = keep.get("free_pages")
    if old_free != free:
        print(f"  The free chapters move: {'chapter one' if old_free == 1 else f'the first {old_free}'} → "
              f"{'chapter one' if free == 1 else f'the first {free}'} ({_plural(pages, 'free page')}).")
        summary["free_moves"] = True
    elif old_pages is not None and old_pages != pages:
        print(f"  The free chapters stay {'chapter one' if free == 1 else f'the first {free}'}, "
              f"now {_plural(pages, 'page')} (was {old_pages:,}).")
        summary["free_moves"] = False
    else:
        print(f"  The free chapters stay {'chapter one' if free == 1 else f'the first {free}'}.")
        summary["free_moves"] = False
    touched = [n for n in range(1, free + 1) if n not in summary["same"]] + [n for n in summary["removed"] if n <= old_free]
    if touched:
        print(f"  What readers get free changes (chapter{'s' if len(set(touched)) > 1 else ''} "
              f"{', '.join(str(n) for n in sorted(set(touched)))}).")
    summary["free_touched"] = sorted(set(touched))
    for k in ("colour", "subtitle", "blurb"):
        if k in meta and keep.get(k) != meta.get(k) and k in keep:
            print(f"  The card's {k} changes.")
    return summary


def edition(src, out, slug=None, check=False):
    src, out = Path(src), Path(out)
    card, words = {}, {}
    if src.suffix.lower() == ".zip":
        text, card, words = read_send(src)
    else:
        text = src.read_text(encoding="utf-8")
    fm = front_matter(text)
    title = fm.get("title") or next((l[2:].strip() for l in text.splitlines() if l.startswith("# ")), src.stem)
    slug = slug or slugify(title)
    old = out / slug / "book.json"
    keep = json.loads(old.read_text(encoding="utf-8")) if old.exists() else {}
    meta = {"title": title, "subtitle": "", "author": fm.get("author") or "Itumeleng Ntseng",
            "kind": "book", "colour": "#121212", "blurb": "", "blurb_status": "yours to write"}
    meta.update({k: v for k, v in keep.items() if k not in ("free_pages", "words", "chapter_count")})
    meta.update(card)  # the card sent from the Library is the author's latest word on these
    meta["title"], meta["author"] = title, fm.get("author") or meta["author"]
    if fm.get("exported"):
        meta["edition_of"] = fm["exported"]
    chapters = ledger_text(text)
    if not chapters:
        sys.exit("No '## Chapter' headings found, so there is nothing to shelve.")
    if check:
        summary = check_edition(out, slug, meta, chapters, keep)
        if words:
            print(f"  The zip brings a glossary of {_plural(len(words), 'word')} from the Library, which would replace this book's.")
        return summary
    write_book(out, slug, meta, chapters)
    if words:  # the Library's glossary replaces this book's; an empty one leaves it alone
        (out / slug / "glossary.json").write_text(json.dumps({"note": GLOSSARY_NOTE, "from": "the Library", "words": words},
                                                             indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"{slug}: glossary from the Library, {len(words)} word{'' if len(words) == 1 else 's'}")


def drafts(up, out):
    up, out = Path(up), Path(out)
    find = lambda frag: next(p for p in up.iterdir() if frag in p.name)
    write_book(out, "the-ledger", {
        "title": "Sojourner: The Ledger", "subtitle": "Book One", "author": "Itumeleng Ntseng",
        "kind": "book", "colour": "#c8102e", "series": "Sojourner",
        "blurb": "A Harlem defence attorney who wins the cases nobody expects her to, and a ledger nobody told her about.",
        "blurb_status": "from the Chainline design round; yours to replace",
    }, ledger(find("The_Ledger___Book_One_Manuscript.md")))
    write_book(out, "seriti", {
        "title": "Seriti", "subtitle": "Book One (working title)", "author": "Itumeleng Ntseng",
        "kind": "book", "colour": "#1b1b1b", "series": "Sojourner",
        "blurb": "In Sesotho, seriti is the shadow only a person casts: their dignity, and the part of them that becomes an ancestor.",
        "blurb_status": "the draft's own opening line; yours to replace",
    }, seriti(find("Seriti-Book-One-draft.docx")))
    write_book(out, "figments", {
        "title": "The Sojourner in Harlem", "subtitle": "Book One · Figments edition", "author": "Itumeleng Ntseng",
        "kind": "book", "colour": "#2a5db0", "series": "Sojourner",
        "blurb": "Book One, 1922 to 1936.",
        "blurb_status": "placeholder; yours to write",
    }, figments(find("Book_One_expanded_draft_Figments.docx")))


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) >= 3 and a[0] == "edition":
        slug = a[a.index("--slug") + 1] if "--slug" in a else None
        edition(a[1], a[2], slug, check="--check" in a)
    elif len(a) == 3 and a[0] == "drafts":
        drafts(a[1], a[2])
    else:
        sys.exit(__doc__)
