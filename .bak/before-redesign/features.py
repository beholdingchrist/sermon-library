"""Study features added on top of build.py: reading view, KJV pop-ups, browse by
Scripture, topic pages, start here / latest lessons, sharing and Subsplash media."""
import json
import re
from collections import Counter, defaultdict
from html import escape
from pathlib import Path

import reader

ROOT = Path(__file__).resolve().parent
CACHE = ROOT / ".cache"
READER_VERSION = "3"


def esc(s):
    return escape(str(s), quote=True)


def _load(name, default):
    p = ROOT / name
    try:
        return json.loads(p.read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        return default
    except Exception as e:
        print(f"  ! Could not read {name}: {e}")
        return default


# --------------------------------------------------------------------------- Scripture references
def bslug(name):
    return re.sub(r"[^a-z0-9]", "", name.lower())


BOOKS = json.loads((ROOT / "assets" / "kjv" / "_books.json").read_text(encoding="utf-8"))
NAMES = {bslug(b): b for b in BOOKS}
VERSES = {bslug(b): [len(c) for c in json.loads((ROOT / "assets" / "kjv" / f"{bslug(b)}.json").read_text(encoding="utf-8"))]
          for b in BOOKS}
ALIAS = {}
for b in BOOKS:
    ALIAS[b] = bslug(b)
    m = re.match(r"^([123]) (.+)$", b)
    if m:
        for pre in {"1": ("First", "I", "1st"), "2": ("Second", "II", "2nd"), "3": ("Third", "III", "3rd")}[m[1]]:
            ALIAS[f"{pre} {m[2]}"] = bslug(b)
ALIAS.update({"Psalm": "psalms", "Revelations": "revelation", "Song of Songs": "songofsolomon"})
ONE_CHAPTER = {k for k, v in VERSES.items() if len(v) == 1}
WORDS = ("one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen "
         "seventeen eighteen nineteen twenty").split()
NUMW = {w: i + 1 for i, w in enumerate(WORDS)}
NUMW.update({f"twenty-{w}": 21 + i for i, w in enumerate(WORDS[:9])})
NUMW["thirty"] = 30
_N = r"(?:\d{1,3}|(?:%s)\b)" % "|".join(sorted(NUMW, key=len, reverse=True))
_BOOK = "|".join(re.escape(a) for a in sorted(ALIAS, key=len, reverse=True))
REF = re.compile(
    rf"(?<![\w-])(?P<book>{_BOOK})(?P<ch_word>,?\s+chapter)?\s+(?P<ch>{_N})(?![\w:]*\d{{3}})"
    rf"(?:(?:\s*:\s*|,?\s+(?:and\s+)?(?:in\s+)?verses?\s+)(?P<v>{_N})(?:\s*(?:[-\u2013\u2014]|through|to)\s*(?P<e>\d{{1,3}}))?)?",
)


def _num(s):
    return int(s) if s.isdigit() else NUMW[s.lower()]


def find_refs(text):
    """Yield (start, end, book, chapter, verse or 0, end verse or 0)."""
    for m in REF.finditer(text):
        book = ALIAS[m["book"]]
        if not m["ch"].isdigit() and not m["ch_word"]:
            continue
        ch, v, e = _num(m["ch"]), _num(m["v"]) if m["v"] else 0, int(m["e"] or 0)
        if book in ONE_CHAPTER and not m["ch_word"] and not v:
            ch, v = 1, ch
        counts = VERSES[book]
        if not 1 <= ch <= len(counts):
            continue
        end = m.end()
        if v > counts[ch - 1]:
            v = e = 0
        if not v or e <= v or e > counts[ch - 1]:
            e = 0
        yield m.start(), end, book, ch, v, e


def link_refs(text, root):
    out, last = [], 0
    for a, b, book, ch, v, e in find_refs(text):
        out.append(esc(text[last:a]))
        out.append(f'<a class="ref" href="{root}scripture/{book}/#c{ch}" data-b="{book}" data-c="{ch}" '
                   f'data-v="{v}" data-e="{e}">{esc(text[a:b])}</a>')
        last = b
    out.append(esc(text[last:]))
    return "".join(out)


# --------------------------------------------------------------------------- reading view
def read_blocks(path, digest):
    CACHE.mkdir(exist_ok=True)
    f = CACHE / f"{digest}.read{READER_VERSION}.json"
    if f.exists():
        return json.loads(f.read_text(encoding="utf-8"))
    try:
        from pypdf import PdfReader
        b = reader.blocks(PdfReader(str(path)))
    except Exception as e:
        print(f"  ! No reading view for {path.parent.name}: {e}")
        b = []
    f.write_text(json.dumps(b), encoding="utf-8")
    return b


def reading_panel(blocks, root):
    parts, toc, n = [], [], 0
    for kind, text in blocks:
        n += 1
        if kind == "h":
            toc.append(f'<li><a href="#read/b{n}">{esc(text)}</a></li>')
            parts.append(f'<h2 id="b{n}">{esc(text)}</h2>')
        elif kind == "q":
            parts.append(f'<blockquote id="b{n}">{link_refs(text, root)}</blockquote>')
        else:
            parts.append(f'<p id="b{n}">{link_refs(text, root)}</p>')
    outline = (f'<nav class="outline" aria-label="In this lesson"><details open><summary>In this lesson</summary>'
               f'<ol>{"".join(toc)}</ol></details></nav>') if len(toc) > 1 else ""
    find = ('<div class="find" role="search" data-read="1"><label for="find-read">Find in this lesson</label>'
            '<input id="find-read" type="search" autocomplete="off" placeholder="Type a word or phrase">'
            '<div class="find-drop"><div class="find-status" aria-live="polite"></div><ul class="find-list"></ul></div></div>')
    return (f'<section class="panel" id="panel-read" data-panel="read" hidden>\n'
            f'<div class="toolbar"><button type="button" class="btn ghost" data-size="-1" aria-label="Smaller text">A&minus;</button>'
            f'<button type="button" class="btn ghost" data-size="1" aria-label="Larger text">A+</button>'
            f'<button type="button" class="btn ghost" data-dark aria-pressed="false">Dark mode</button>{find}</div>\n'
            f'<div class="reader-wrap{"" if outline else " solo"}">{outline}<article class="reader">{"".join(parts)}</article></div>\n</section>')


# --------------------------------------------------------------------------- media
def prepare(cfg, series_list):
    media = _load("media-links.json", {})
    cfg["_media"] = media
    cfg["_features"] = _load("site-features.json", {})
    for s in series_list:
        entry = media.get("series", {}).get(s["title"])
        if entry and not s.get("subsplash"):
            s["subsplash"] = media["base"] + "l/" + entry["list"]


def player(cfg, s, m):
    media = cfg.get("_media", {})
    entry = media.get("series", {}).get(s["title"])
    num = re.match(r"^Lesson (\d+)\b", m["title"])
    num = num[1] if num else str(m.get("order") or "")
    code = entry and entry["lessons"].get(num)
    if not code:
        return ""
    embed = f"https://subsplash.com/u/-{media['app_key']}/media/embed/d/{code}"
    return (f'<div class="player-slot"><div class="player"><button type="button" class="player-close" hidden '
            f'aria-label="Close the small player">&times;</button>'
            f'<iframe src="{embed}" title="Watch or listen: {esc(m["title"])}" loading="lazy" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe></div></div>'
            f'<p class="player-link"><a href="{media["base"]}d/{code}" target="_blank" rel="noopener">Open this lesson on Subsplash &#8599;</a></p>')


def share_button(cfg, path, title, cls="btn ghost"):
    url = cfg["base_url"].rstrip("/") + "/" + path
    return (f'<button type="button" class="{cls} share" data-url="{esc(url)}" data-title="{esc(title)}">'
            f'Share</button>')


# --------------------------------------------------------------------------- home page
def _lessons(series_list):
    for s in series_list:
        for m in s["sermons"]:
            yield s, m


def _tile(s, m, note, pretty_date):
    meta = " &middot; ".join(x for x in (esc(s["title"]), esc(pretty_date(m["date"]))) if x)
    extra = f'<p>{esc(note)}</p>' if note else ""
    return (f'<a class="tile" href="s/{s["slug"]}/{m["slug"]}/"><span class="eyebrow">{meta}</span>'
            f'<strong>{esc(m["title"])}</strong>{extra}</a>')


def home_sections(cfg, series_list, pretty_date):
    by_key = {}
    for s, m in _lessons(series_list):
        num = re.match(r"^Lesson (\d+)\b", m["title"])
        by_key[(s["title"], int(num[1]) if num else m.get("order"))] = (s, m)
    start = [_tile(*by_key[(t, n)], note, pretty_date)
             for t, n, note in cfg.get("_features", {}).get("start_here", []) if (t, n) in by_key]
    dated = sorted((x for x in _lessons(series_list) if re.match(r"^\d{4}-\d\d-\d\d$", x[1]["date"])),
                   key=lambda x: x[1]["date"], reverse=True)[:4]
    out = ('<div class="ways"><a class="way" href="scripture/">Browse by Scripture</a>'
           '<a class="way" href="topics/">Browse by topic</a></div>')
    if start:
        out += f'<h2>Start here</h2><div class="tiles">{"".join(start)}</div>'
    if dated:
        out += (f'<h2>Latest lessons</h2><div class="tiles">'
                f'{"".join(_tile(s, m, "", pretty_date) for s, m in dated)}</div>')
    return out


# --------------------------------------------------------------------------- Scripture and topic pages
def _rows(items, pretty_date, root):
    rows = []
    for s, m, note in items:
        meta = " &middot; ".join(x for x in (esc(s["title"]), esc(pretty_date(m["date"])), note) if x)
        rows.append(f'<li><div class="row-main"><a class="row-title" href="{root}s/{s["slug"]}/{m["slug"]}/">'
                    f'{esc(m["title"])}</a><div class="meta">{meta}</div></div></li>')
    return rows


def _banner(eyebrow, title, sub):
    return (f'<div class="eyebrow">{esc(eyebrow)}</div><h1>{esc(title)}</h1>'
            f'<p class="sub">{esc(sub)}</p>')


def _crumbs(root, *trail):
    sep = ' <span class="sep" aria-hidden="true">&rsaquo;</span> '
    parts = [f'<a href="{root}index.html">Library</a>']
    for label, href in trail:
        parts.append(f'<a href="{href}">{esc(label)}</a>' if href else f'<span aria-current="page">{esc(label)}</span>')
    return sep.join(parts)


def write_pages(cfg, series_list, texts, out, page, pretty_date):
    """texts: {id(sermon): plain text of all its documents}."""
    refs = defaultdict(lambda: defaultdict(list))   # book -> chapter -> [(s, m, count, verses)]
    for s, m in _lessons(series_list):
        found = defaultdict(lambda: [0, set()])
        for _, _, book, ch, v, e in find_refs(" . ".join([m["scripture"], texts.get(id(m), "")])):
            f = found[(book, ch)]
            f[0] += 1
            if v:
                f[1].add((v, e))
        for (book, ch), (n, verses) in found.items():
            refs[book][ch].append((s, m, n, verses))

    def emit(rel, title, body, root, banner, crumbs):
        d = out / rel
        d.mkdir(parents=True, exist_ok=True)
        (d / "index.html").write_text(page(cfg, f"{title} | {cfg['site_title']}", body, root,
                                           banner=banner, crumbs=crumbs), encoding="utf-8")

    groups = [("Old Testament", BOOKS[:39]), ("New Testament", BOOKS[39:])]
    body = ""
    for label, books in groups:
        cells = []
        for b in books:
            k = bslug(b)
            if k in refs:
                n = len({id(m) for c in refs[k].values() for _, m, _, _ in c})
                cells.append(f'<a class="book" href="{k}/">{esc(b)}<span>{n} lesson{"s" if n != 1 else ""}</span></a>')
            else:
                cells.append(f'<span class="book none">{esc(b)}</span>')
        body += f'<h2>{label}</h2><div class="books">{"".join(cells)}</div>'
    emit("scripture", "Browse by Scripture", body, "../",
         _banner("Library", "Browse by Scripture", "Pick a book to see every lesson that refers to it."),
         _crumbs("../", ("Browse by Scripture", "")))

    for k, chapters in refs.items():
        name = NAMES[k]
        jump = "".join(f'<a class="chip" href="#c{c}">{c}</a>' for c in sorted(chapters))
        body = f'<div class="chapters" aria-label="Chapters">{jump}</div>'
        for c in sorted(chapters):
            items = []
            for s, m, n, verses in sorted(chapters[c], key=lambda x: -x[2]):
                vs = sorted(verses)[:8]
                note = ("verse" + ("s " if len(vs) > 1 or vs[0][1] else " ") + ", ".join(
                    f"{v}\u2013{e}" if e else str(v) for v, e in vs) + ("\u2026" if len(verses) > 8 else "")) if vs else ""
                items.append((s, m, note))
            rows = _rows(items, pretty_date, "../../")
            more = (f'<details class="more"><summary>Show {len(rows) - 6} more</summary><ul class="rows">'
                    f'{"".join(rows[6:])}</ul></details>') if len(rows) > 6 else ""
            body += (f'<section class="chapter" id="c{c}"><h2><a class="ref" href="#c{c}" data-b="{k}" data-c="{c}" '
                     f'data-v="0" data-e="0">{esc(name)} {c}</a></h2><ul class="rows">{"".join(rows[:6])}</ul>{more}</section>')
        emit(f"scripture/{k}", name, body, "../../",
             _banner("Browse by Scripture", name, "Lessons are listed by how often they refer to each chapter."),
             _crumbs("../../", ("Browse by Scripture", "../"), (name, "")))

    cards = []
    for t in cfg.get("_features", {}).get("topics", []):
        rx = re.compile(r"\b(?:%s)\b" % "|".join(re.escape(x) for x in t["terms"]), re.I)
        hits = []
        for s, m in _lessons(series_list):
            text = texts.get(id(m), "")
            words = max(len(text.split()), 1)
            n = len(rx.findall(text))
            if n >= 8 and n / words >= 0.0025:
                hits.append((n / words, s, m))
        if not hits:
            continue
        hits.sort(key=lambda x: -x[0])
        slug = bslug(t["title"])
        rows = _rows([(s, m, "") for _, s, m in hits[:30]], pretty_date, "../../")
        emit(f"topics/{slug}", t["title"], f'<ul class="rows">{"".join(rows)}</ul>', "../../",
             _banner("Topic", t["title"], t["blurb"]),
             _crumbs("../../", ("Topics", "../"), (t["title"], "")))
        cards.append(f'<a class="tile" href="{slug}/"><strong>{esc(t["title"])}</strong><p>{esc(t["blurb"])}</p>'
                     f'<span class="eyebrow">{min(len(hits), 30)} lessons</span></a>')
    emit("topics", "Topics", f'<div class="tiles topics">{"".join(cards)}</div>', "../",
         _banner("Library", "Browse by topic", "Lessons on one subject, gathered from every series."),
         _crumbs("../", ("Topics", "")))
