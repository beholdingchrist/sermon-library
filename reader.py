"""Turn a polished-transcript PDF into headings, paragraphs and Scripture blocks.
Every word of the body is kept as it is in the PDF; only line breaks are removed."""
import re
import unicodedata
from collections import Counter

SMALL = {"a", "an", "and", "as", "at", "but", "by", "for", "in", "nor", "of", "on", "or", "the", "to", "with", "from", "is"}
END = re.compile(r"[.?!:\u2026\"'\u201d\u2019)\]\-\u2014]\s*$")


def _clean(s):
    return unicodedata.normalize("NFKC", s.replace("\u2026", "\x01")).replace("\x01", "\u2026")


def _is_heading(t):
    letters = [c for c in t if c.isalpha()]
    return len(letters) >= 4 and len(t) < 160 and all(c.isupper() for c in letters)


def _segment(w, vocab):
    """Split a run-together heading word using words that appear in the body."""
    low = w.lower()
    if len(low) < 8 or low.strip(":,.?!") in vocab:
        return w
    best = [(0, [])] + [None] * len(low)
    for i in range(1, len(low) + 1):
        for j in range(max(0, i - 20), i):
            if best[j] is None:
                continue
            piece = low[j:i]
            core = piece.strip(":,.?!\u2013-")
            if core in vocab or core.isdigit() or not core:
                cost = best[j][0] + (1 if core else 0) + (2 if len(core) == 1 and core not in ("a", "i") else 0)
                if best[i] is None or cost < best[i][0]:
                    best[i] = (cost, best[j][1] + [w[j:i]])
    if best[-1] is None:
        return w
    return re.sub(r" ([:,.?!])", r"\1", " ".join(best[-1][1]))


def _heading_text(raw, vocab):
    """Headings are letter-spaced small caps: words are separated by 2+ spaces."""
    parts = [p for p in re.split(r"\s{2,}", raw.strip()) if p]
    spaced = sum(1 for p in raw.split(" ") if len(p) == 1) > len(raw.split(" ")) / 2
    if len(parts) > 1 or spaced:
        parts = [p.replace(" ", "") for p in parts]
    words = " ".join(_segment(w, vocab) for p in parts for w in p.split()).split()
    # rejoin words that the letter spacing pulled apart ("PR AYER")
    i = 0
    while i < len(words) - 1:
        for n in (3, 2):
            chunk = words[i:i + n]
            joined = "".join(chunk).lower().strip(":,.?!")
            if len(chunk) == n and joined in vocab and any(c.lower().strip(":,.?!") not in vocab for c in chunk):
                words[i:i + n] = ["".join(chunk)]
                break
        i += 1
    out = []
    for i, w in enumerate(words):
        if re.fullmatch(r"[IVX]+[:.,]?", w):
            out.append(w)
            continue
        low = w.lower()
        if i and low.strip(":,.") in SMALL and not words[i - 1].endswith((":", "\u2014", "-")):
            out.append(low)
        else:
            out.append(re.sub(r"[a-z]", lambda m: m[0].upper(), low, count=1))
    t = " ".join(out)
    t = re.sub(r"(\d)\s*([\u2013-])\s*(\d)", r"\1\2\3", t)
    return re.sub(r"\s+([:,;])", r"\1", t)


def _drop_running_lines(pages):
    """Removes the running header and footer (name, lesson, page number) printed on each page."""
    def key(line):
        return re.sub(r"[\W\d_]+", "", line).lower()

    def edges(pg):
        full = [i for i, l in enumerate(pg) if l.strip()]
        return sorted(set(full[:2] + full[-2:]))

    seen = Counter()
    for pg in pages:
        seen.update({key(pg[i]) for i in edges(pg) if key(pg[i])})
    need = max(2, len(pages) // 2)
    for pg in pages:
        for i in edges(pg):
            k = key(pg[i])
            if (k and seen[k] >= need and len(k) <= 45) or (k.startswith("beholdingchrist") and len(k) <= 30):
                pg[i] = ""


def blocks(reader):
    """reader: a pypdf PdfReader. Returns [["h"|"p"|"q", text], ...]."""
    pages = []
    for p in reader.pages:
        pages.append([_clean(l.rstrip()) for l in (p.extract_text(extraction_mode="layout") or "").split("\n")])
    _drop_running_lines(pages)
    indents = Counter(len(l) - len(l.lstrip()) for pg in pages for l in pg if len(l.strip()) > 60)
    if not indents:
        return []
    base = indents.most_common(1)[0][0]
    out = []          # [kind, text]
    cur = None        # [kind, [lines]]

    def flush():
        nonlocal cur
        if cur:
            joined = " ".join(cur[1]).strip()
            out.append([cur[0], joined if cur[0] == "h" else re.sub(r"\s+", " ", joined)])
        cur = None

    started = False
    for pn, pg in enumerate(pages):
        first = True
        for line in pg:
            t = line.strip()
            if not t:
                flush()
                continue
            if re.fullmatch(r"[\-\u2013 ]*\d{1,3}[\-\u2013 ]*", t):
                continue
            ind = len(line) - len(line.lstrip()) - base
            if not started:
                # skip the title block: wait for the first heading or first full-width line
                if _is_heading(t) and ind < 6:
                    started = True
                elif len(t) > 70 and -2 <= ind < 2 and "\u00b7" not in t:
                    started = True
                else:
                    continue
            if _is_heading(t) and ind < 6:
                if not (cur and cur[0] == "h"):
                    flush()
                    cur = ["h", []]
                cur[1].append(t)
                cur[1] = ["  ".join(cur[1])]
                first = False
                continue
            kind = "q" if ind >= 2 else "p"
            # a paragraph that runs over a page break carries on
            if first and cur is None and out and out[-1][0] == kind and not END.search(out[-1][1]):
                cur = [kind, [out.pop()[1]]]
            elif cur and cur[0] != kind:
                flush()
            if cur is None:
                cur = [kind, []]
            cur[1].append(t)
            first = False
        flush()
    # a running title printed into the first line of the text is not part of the sermon
    if out and out[0][0] == "p":
        runs = list(re.finditer(r"(?:\b[A-Z]{1,2} ){5,}[A-Z]{1,2}\b\s*", out[0][1][:300]))
        if runs:
            out[0][1] = out[0][1][runs[-1].end():]
    vocab = Counter(w.lower() for k, t in out if k != "h" for w in re.findall(r"[A-Za-z]+(?:['\u2019][A-Za-z]+)?", t))
    vocab = {w for w, n in vocab.items() if len(w) > 1 or w in ("a", "i")} | {"prayer", "breakdown", "introduction", "conclusion", "paradigm", "genealogy", "grace"}
    out = [b for b in out if not (b[0] == "h" and "beholding" in b[1].lower() and b[1][:1].isdigit())]
    return [[k, _heading_text(t, vocab) if k == "h" else t] for k, t in out]
