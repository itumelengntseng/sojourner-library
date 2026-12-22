"""Reader marks: how each reader's copy of a page is made slightly different.

Plain version
-------------
Every page has "sites": some of the spaces between words, and every word that
has an approved twin (somebody / someone). For each reader, a secret key decides
what goes in each site: a normal space or a no-break space, this twin or that one.
The reader sees ordinary prose. A leaked passage carries the pattern, and only
one reader's pattern fits it.

The secret key never leaves the server, so nobody can tell which sites are
marked or forge another reader's pattern.
"""
import hashlib
import hmac
import re

NBSP = "\u00a0"
SITE_RATE = 48  # out of 256: about 1 space in 5 is a mark site


def prf(key: bytes, *parts) -> bytes:
    msg = "|".join(str(p) for p in parts).encode("utf-8")
    return hmac.new(key, msg, hashlib.sha256).digest()


def is_space_site(key, page_id, i):
    return prf(key, "site", page_id, i)[0] < SITE_RATE


def bit(key, code, page_id, site):
    return prf(key, "bit", code, page_id, site)[0] & 1


class Swaps:
    """Approved word twins. Index 0 is form A, index 1 is form B."""

    def __init__(self, pairs):
        self.pairs = [(a.lower(), b.lower()) for a, b in pairs]
        self.lookup = {}
        for n, (a, b) in enumerate(self.pairs):
            self.lookup[a] = (n, 0)
            self.lookup[b] = (n, 1)

    def find(self, word):
        """Return (pair index, form) if the bare word is one of the twins."""
        return self.lookup.get(word.lower())

    def form(self, n, side, like):
        w = self.pairs[n][side]
        if like[:1].isupper():
            w = w[:1].upper() + w[1:]
        return w

    def canon(self, word):
        hit = self.find(word)
        return f"~{hit[0]}" if hit else word.lower()


WORD = re.compile(r"^([^\w]*)([\w'’-]+)([^\w]*)$", re.UNICODE)


def split_word(tok):
    m = WORD.match(tok)
    return (m.group(1), m.group(2), m.group(3)) if m else ("", tok, "")


def mark_page(paras, key, code, page_id, swaps, every=False):
    """paras: list of paragraphs, each a list of [text, italic] runs.
    Returns the same shape with this reader's marks applied.
    Space site i counts every space on the page in order; swap site j counts
    every twin word on the page in order.
    every=True (accessible mode, real text) makes every space a site, so a copy
    that can't carry the scrambled font still carries plenty of marks."""
    i = 0
    j = 0
    out = []
    for para in paras:
        new_para = []
        for text, em in para:
            parts = text.split(" ")
            buf = []
            for k, tok in enumerate(parts):
                pre, core, post = split_word(tok)
                hit = swaps.find(core)
                if hit:
                    side = bit(key, code, page_id, f"w{j}")
                    core = swaps.form(hit[0], side, core)
                    j += 1
                buf.append(pre + core + post)
                if k < len(parts) - 1:
                    if (every or is_space_site(key, page_id, i)) and bit(key, code, page_id, f"s{i}"):
                        buf.append(NBSP)
                    else:
                        buf.append(" ")
                    i += 1
            new_para.append(["".join(buf), em])
        out.append(new_para)
    return out


def page_words(paras):
    """Plain words of a page in order, with the space index that follows each
    word (None at the end of a run, where no counted space follows)."""
    words = []
    i = 0
    for para in paras:
        for text, _em in para:
            parts = text.split(" ")
            for k, tok in enumerate(parts):
                after = None
                if k < len(parts) - 1:
                    after = i
                    i += 1
                if tok:
                    words.append((tok, after))
    return words


def chain_gaps(code, n=14):
    """Spacing of the visible chain lines: each line's gap spells one bit."""
    return [30 + 14 * ((code >> (b % 12)) & 1) for b in range(n)]
