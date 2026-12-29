"""Study features added on top of build.py: reading view, KJV pop-ups, browse by
Scripture, topic pages, start here / latest lessons, sharing and Subsplash media."""
import json
import re
from collections import Counter, defaultdict
from html import escape, unescape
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


def _stamp(sec):
    h, rest = divmod(int(sec), 3600)
    m, s = divmod(rest, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


def _word_spans(html, times):
    """Wrap each spoken word of a paragraph so it can be lit as it is heard."""
    out, k = [], 0
    for part in re.split(r"(<[^>]+>)", html):
        if part.startswith("<"):
            out.append(part)
            continue
        text, last = unescape(part), 0
        for hit in re.finditer(r"[A-Za-z0-9]+(?:['\u2019][A-Za-z]+)?", text):
            out.append(esc(text[last:hit.start()]))
            out.append(f'<span class="w" data-t="{times[min(k, len(times) - 1)]}">{esc(hit[0])}</span>')
            last, k = hit.end(), k + 1
        out.append(esc(text[last:]))
    return "".join(out)


def reading_panel(blocks, root, times=None, words=None, audio=""):
    """times: {block number: seconds into the recording}, only when the lesson has a player."""
    times = times or {}

    def play(n):
        if n not in times:
            return ""
        return (f'<button type="button" class="at" data-t="{times[n]}" '
                f'aria-label="Play from {_stamp(times[n])}">&#9654; {_stamp(times[n])}</button> ')

    words = words if audio and words else {}

    def body(n, text):
        html = link_refs(text, root)
        return _word_spans(html, words[n]) if n in words else html

    parts, toc, n = [], [], 0
    for kind, text in blocks:
        n += 1
        if kind == "h":
            toc.append(f'<li><a href="#read/b{n}">{esc(text)}</a></li>')
            parts.append(f'<h2 id="b{n}">{esc(text)}</h2>')
        elif kind == "q":
            parts.append(f'<blockquote id="b{n}">{play(n)}{body(n, text)}</blockquote>')
        else:
            parts.append(f'<p id="b{n}">{play(n)}{body(n, text)}</p>')
    outline = (f'<nav class="outline" aria-label="In this lesson"><details open><summary>In this lesson</summary>'
               f'<ol>{"".join(toc)}</ol></details></nav>') if len(toc) > 1 else ""
    find = ('<div class="find" role="search" data-read="1"><label for="find-read">Find in this lesson</label>'
            '<input id="find-read" type="search" autocomplete="off" placeholder="Type a word or phrase">'
            '<div class="find-drop"><div class="find-status" aria-live="polite"></div><ul class="find-list"></ul></div></div>')
    tip = ('<p class="at-tip">Click a time to hear that part of the lesson.</p>') if times else ""
    if words:
        tip = ('<p class="at-tip">Press play, or click a time, and each word lights up as it is spoken.</p>'
               f'<div class="ra-slot"><div class="ra-box"><audio class="ra" controls preload="none" src="{esc(audio)}"></audio></div></div>')
    return (f'<section class="panel" id="panel-read" data-panel="read" hidden>\n'
            f'<div class="toolbar"><button type="button" class="btn ghost" data-size="-1" aria-label="Smaller text">A&minus;</button>'
            f'<button type="button" class="btn ghost" data-size="1" aria-label="Larger text">A+</button>'
            f'<button type="button" class="btn ghost" data-dark aria-pressed="false">Dark mode</button>{find}</div>\n'
            f'<div class="reader-wrap{"" if outline else " solo"}">{outline}<article class="reader">{tip}{"".join(parts)}</article></div>\n</section>')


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


def _dated(series_list):
    return sorted((x for x in _lessons(series_list) if re.match(r"^\d{4}-\d\d-\d\d$", x[1]["date"])),
                  key=lambda x: x[1]["date"], reverse=True)


def hero_feature(cfg, series_list, pretty_date, thumb_html):
    """The newest lesson, shown large at the top of the home page."""
    dated = _dated(series_list)
    if not dated:
        return ""
    s, m = dated[0]
    base = f's/{s["slug"]}/{m["slug"]}/'
    watch = (f'<a class="pill ghost" href="{base}#watch">&#9654; Watch or listen</a>'
             if player(cfg, s, m) else "")
    return (f'<div class="feature"><div class="feature-text"><div class="eyebrow">Latest lesson</div>'
            f'<h2><a href="{base}">{esc(m["title"])}</a></h2>'
            f'<p class="feature-meta">{esc(s["title"])} <span aria-hidden="true">|</span> {esc(pretty_date(m["date"]))}</p>'
            f'<div class="pills"><a class="pill" href="{base}">Read the lesson</a>{watch}</div></div>'
            f'<a class="feature-art" href="{base}" tabindex="-1" aria-hidden="true">{thumb_html(s, "./")}</a></div>')


def browse_strip():
    cols = [("Series", "Study a book or subject in order", "series/"),
            ("Scripture", "Find lessons by book and chapter", "scripture/"),
            ("Topic", "Follow one subject across series", "topics/")]
    return '<nav class="strip" aria-label="Browse the library">' + "".join(
        f'<div class="strip-col"><div class="eyebrow">Browse by {t.lower()}</div><p>{esc(d)}</p>'
        f'<a class="pill ghost" href="{h}">Browse by {t.lower()} &rarr;</a></div>' for t, d, h in cols) + '</nav>'


def latest_section(series_list, pretty_date, thumb_html):
    cards = []
    for s, m in _dated(series_list)[1:5]:
        cards.append(f'<a class="tile" href="s/{s["slug"]}/{m["slug"]}/">{thumb_html(s, "./")}'
                     f'<span class="tile-body"><span class="eyebrow">{esc(s["title"])}</span>'
                     f'<strong>{esc(m["title"])}</strong><span class="meta">{esc(pretty_date(m["date"]))}</span></span></a>')
    return f'<h2 class="rule">Latest lessons</h2><div class="tiles latest">{"".join(cards)}</div>' if cards else ""


# --------------------------------------------------------------------------- welcome
def gospel_link(cls, label):
    # without JavaScript this is an ordinary link to the church's good news page
    return (f'<a class="{cls}" data-gospel href="https://twincitiesgracefellowship.com/good-news" '
            f'target="_blank" rel="noopener" aria-haspopup="dialog">{label}</a>')


def gospel_box(cfg):
    g = cfg.get("_features", {}).get("gospel")
    if not g:
        return ""
    parts = "".join(f'<p>{esc(t)}</p><blockquote>{esc(q)} <cite>{esc(r)}</cite></blockquote>' for t, q, r in g["parts"])
    links = "".join(f'<a class="pill {"solid" if not i else "line"}" href="{esc(u)}" target="_blank" rel="noopener">{esc(n)}</a>'
                    for i, (n, u) in enumerate(g["links"]))
    return (f'<div class="gospel" id="gospel" hidden><div class="gospel-card" role="dialog" aria-modal="true" '
            f'aria-labelledby="gospel-title" tabindex="-1"><button type="button" class="gospel-close" aria-label="Close">&times;</button>'
            f'<h2 id="gospel-title">{esc(g["title"])}</h2>{parts}<p>{esc(g["closing"])}</p>'
            f'<div class="pills">{links}</div></div></div>')


def steps_band():
    steps = [("Read", "the passage in the KJV"), ("Observe", "what the text says"),
             ("Interpret", "what it means"), ("Apply", "it to your life")]
    cells = "".join(f'<li><strong>{a}</strong><span>{b}</span></li>' for a, b in steps)
    return f'<div class="stepsband"><ol class="steps">{cells}</ol></div>'


def immerse_section():
    return ('<section class="immerse">'
            '<h2>Immerse yourself in God&rsquo;s Word</h2>'
            '<p>Do more than visit the Scriptures. Stay in them. Read a passage, then read it again. '
            'Listen to the lesson, follow each reference back to your Bible, and give the Word time to '
            'shape how you think and live.</p>'
            '</section>')


# --------------------------------------------------------------------------- Bible tab
def mark_passages(series_list, texts):
    """Choose the passage each lesson's Bible tab opens at."""
    for s, m in _lessons(series_list):
        count = Counter()
        for _, _, book, ch, _, _ in find_refs(texts.get(id(m), "")):
            count[(book, ch)] += 1
        own = bslug(s["title"])
        given = next(((b, c) for _, _, b, c, _, _ in find_refs(m["scripture"] or "")), None)
        best = next((k for k, _ in count.most_common() if k[0] == own), None)
        m["passage"] = given or best or (count.most_common(1)[0][0] if count else (own if own in NAMES else "john", 1))


def bible_panel(m):
    book, ch = m.get("passage") or ("john", 1)
    books = "".join(f'<option value="{bslug(b)}" data-chapters="{len(VERSES[bslug(b)])}">{esc(b)}</option>' for b in BOOKS)
    return (f'<section class="panel" id="panel-bible" data-panel="bible" data-book="{book}" data-chapter="{ch}" hidden>\n'
            f'<div class="toolbar bible-bar"><button type="button" class="btn ghost bible-back" hidden>&larr; Back to the lesson</button>'
            f'<label>Book <select class="bible-book">{books}</select></label>'
            f'<label>Chapter <select class="bible-chapter"></select></label>'
            f'<button type="button" class="btn ghost" data-step="-1" aria-label="Previous chapter">&lsaquo;</button>'
            f'<button type="button" class="btn ghost" data-step="1" aria-label="Next chapter">&rsaquo;</button></div>\n'
            f'<article class="reader bible" aria-live="polite"><h2></h2><div class="bible-text">Loading&hellip;</div></article>\n</section>')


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
