"""Step 1: lock the books.

Reads every book folder in books/, splits each into pages, encrypts every page
with AES-256-GCM, and builds the pool of scrambled reading fonts.

Run it again whenever you change a book. It keeps your keys and readers.

    python lab/prepare.py
"""
import json
import os
import random
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "lab"))

try:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF
    from cryptography.hazmat.primitives import hashes
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer
    from fontTools import subset
except ImportError as e:
    sys.exit(f"Missing a library ({e.name}). Run the install line in README.md first.")

from marks import prf

BOOKS = ROOT / "books"
DATA = ROOT / "data"
FONT_POOL = 16
WORDS_PER_PAGE = 230
# A twin pair marks a book only when the author already uses BOTH forms in that
# book, at least this often each. So a swap never puts a word in a book that
# its own voice doesn't use (The Ledger says "toward", Seriti says "towards").
SWAP_MIN_EACH = 5

# Letters and digits get shuffled inside each class, so copied text still looks
# like words, just the wrong ones.
CLASSES = [
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    "abcdefghijklmnopqrstuvwxyz",
    "0123456789",
]
KEEP = (
    [chr(c) for c in range(32, 127)]
    + [chr(c) for c in range(160, 256)]
    + list("‘’“”–—…•")
)


def master_key():
    kf = DATA / "keys" / "master.key"
    kf.parent.mkdir(parents=True, exist_ok=True)
    if not kf.exists():
        kf.write_bytes(os.urandom(32))
        try:
            os.chmod(kf, 0o600)
        except OSError:
            pass
        print("Made a new master key in data/keys/master.key. Keep it out of any upload.")
    return kf.read_bytes()


def derive(master, label):
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=None, info=label.encode()).derive(master)


def runs(line):
    """Split a line into [text, italic] runs on single *asterisks*."""
    out = []
    for n, piece in enumerate(re.split(r"(?<!\*)\*(?!\*)", line)):
        if piece:
            out.append([piece.replace("**", ""), n % 2 == 1])
    return out or [[line, False]]


def parse_book(folder):
    chapters = []
    for md in sorted(folder.glob("*.md")):
        title, paras = md.stem, []
        for raw in md.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line:
                continue
            if line.startswith("#"):
                title = line.lstrip("#").strip()
                continue
            if line == "---":
                paras.append([["· · ·", False]])
                continue
            paras.append(runs(line))
        chapters.append({"title": title, "paras": paras})
    return chapters


def paginate(chapters):
    pages = []
    for c_no, ch in enumerate(chapters):
        cur, count = [], 0
        for p in ch["paras"]:
            w = sum(len(t.split()) for t, _ in p)
            if cur and count + w > WORDS_PER_PAGE:
                pages.append({"chapter": ch["title"], "ch": c_no, "paras": cur})
                cur, count = [], 0
            cur.append(p)
            count += w
        if cur:
            pages.append({"chapter": ch["title"], "ch": c_no, "paras": cur})
    return pages


def book_swaps(chapters, pairs, override=None):
    """Pick the twin pairs this book's own voice uses both ways."""
    if override is not None:  # book.json "swaps": [...] wins: the author's own choice
        return [list(p) for p in override]
    counts = {}
    for ch in chapters:
        for para in ch["paras"]:
            for text, _ in para:
                for w in re.findall(r"[A-Za-z]+", text):
                    counts[w.lower()] = counts.get(w.lower(), 0) + 1
    return [[a, b] for a, b in pairs
            if counts.get(a.lower(), 0) >= SWAP_MIN_EACH and counts.get(b.lower(), 0) >= SWAP_MIN_EACH]


def load_glossary(folder):
    """books/<slug>/glossary.json: {"words": {"word": "meaning"}}, written by the author.
    Only entries with a meaning count; an empty or missing file means no marked words."""
    p = folder / "glossary.json"
    if not p.exists():
        return {}
    try:
        words = json.loads(p.read_text(encoding="utf-8")).get("words", {})
    except (ValueError, AttributeError):
        print(f"  {folder.name}/glossary.json isn't valid JSON, so no words are marked.")
        return {}
    return {w.strip(): m.strip() for w, m in words.items()
            if isinstance(w, str) and isinstance(m, str) and w.strip() and m.strip()}


def lock_book(master, slug, folder, pairs):
    meta = json.loads((folder / "book.json").read_text(encoding="utf-8"))
    chapters = parse_book(folder)
    meta["swaps"] = book_swaps(chapters, pairs, meta.get("swaps"))
    meta["glossary"] = load_glossary(folder)
    pages = paginate(chapters)
    key = derive(master, f"book:{slug}")
    aes = AESGCM(key)
    out = DATA / "books" / slug
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob("*.bin"):
        old.unlink()
    for n, page in enumerate(pages):
        nonce = os.urandom(12)
        blob = aes.encrypt(nonce, json.dumps(page).encode(), f"{slug}:{n}".encode())
        (out / f"{n:04d}.bin").write_bytes(nonce + blob)
    meta.update(slug=slug, pages=len(pages),
                chapters=sorted({p["ch"]: p["chapter"] for p in pages}.items()))
    meta["chapters"] = [t for _, t in meta["chapters"]]
    (out / "meta.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    pairs_txt = ", ".join("/".join(p) for p in meta["swaps"]) or "none (space marks only)"
    gl = len(meta["glossary"])
    print(f"Locked {meta['title']}: {len(pages)} pages in {len(meta['chapters'])} chapters. Word swaps: {pairs_txt}. "
          f"Glossary: {gl} word{'' if gl == 1 else 's'}.")
    return meta


def permutation(master, k):
    rng = random.Random(prf(master, "font", k))
    perm = {}
    for cls in CLASSES:
        shuffled = list(cls)
        rng.shuffle(shuffled)
        perm.update(zip(cls, shuffled))
    return perm  # real letter -> letter written in the page


def build_fonts(master):
    src = ROOT / "fonts" / "Literata-variable.ttf"
    base_path = DATA / "fonts" / "base.ttf"
    base_path.parent.mkdir(parents=True, exist_ok=True)
    vf = TTFont(src)
    static = instancer.instantiateVariableFont(vf, {"wght": 400, "opsz": 12})
    opts = subset.Options()
    opts.layout_features = ["kern", "liga", "clig", "calt"]
    opts.name_IDs = ["*"]
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=[ord(c) for c in KEEP])
    sub.subset(static)
    static.save(base_path)

    for k in range(FONT_POOL):
        f = TTFont(base_path)
        cmap = f.getBestCmap()
        perm = permutation(master, k)
        new = {cp: g for cp, g in cmap.items() if chr(cp) not in perm}
        for real, shown in perm.items():
            new[ord(shown)] = cmap[ord(real)]
        for table in f["cmap"].tables:
            if table.isUnicode():
                table.cmap = dict(new)
        for rec in f["name"].names:
            if rec.nameID in (1, 4, 6, 16):
                rec.string = f"Room{k:02d}"
        f.save(DATA / "fonts" / f"room{k:02d}.ttf")
    print(f"Built {FONT_POOL} scrambled reading fonts.")


def main():
    master = master_key()
    pairs = json.loads((ROOT / "swaps.json").read_text(encoding="utf-8"))["pairs"]
    shelf = []
    for folder in sorted(BOOKS.iterdir()):
        if (folder / "book.json").exists():
            shelf.append(lock_book(master, folder.name, folder, pairs))
    (DATA / "shelf.json").write_text(json.dumps(shelf, indent=1), encoding="utf-8")
    build_fonts(master)
    print("Done. Next: python lab/server.py setup")


if __name__ == "__main__":
    main()
