#!/usr/bin/env python3
"""
TCGF Sermon Library builder
---------------------------
Reads PDFs from  library/<Series>/<Sermon>/  and generates a static, searchable
website in  docs/  (ready for GitHub Pages) plus  embed-snippet.html  for Subsplash.

Usage:   python build.py
"""
import hashlib
import html
import json
import re
import shutil
import sys
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path
from urllib.parse import quote

import features
import classes
import front
import timings
import lesson_about

try:
    from pypdf import PdfReader
except ImportError:
    sys.exit("Missing dependency. Run this once:   pip install pypdf")

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "library"
OUT = ROOT / "docs"
CACHE = ROOT / ".cache"
ASSETS = ROOT / "assets"
COVERS = ROOT / "covers"

DEFAULT_CONFIG = {
    "site_title": "Beholding Christ Study Center",
    "church_name": "Twin Cities Grace Fellowship",
    "tagline": "Slides, polished transcripts and study guides.",
    "base_url": "https://YOUR-GITHUB-NAME.github.io/sermon-library/",
    "doc_labels": {
        "slides": "Slides",
        "transcript": "Polished Transcript",
        "study-guide": "Study Guide",
        "notes": "Sermon Notes",
    },
}

# Tab order on every sermon page
TYPE_ORDER = ["slides", "transcript", "study-guide", "notes"]
VIEWABLE = {".pdf"}
DOWNLOAD_ONLY = {".pptx", ".ppt", ".docx", ".doc", ".key"}

STOPWORDS = sorted(set("""
the and of to a in is it that for with as was be are on by at or an this but not from have has had he his him
she her we our you your they them their who which what were been will would so if then there these those do
does did its
""".split()))


# --------------------------------------------------------------------------- helpers
def esc(s):
    return html.escape(str(s), quote=True)


def slugify(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    s = re.sub(r"[^a-zA-Z0-9]+", "-", s).strip("-").lower()
    return s or "item"


def unique(slug, used):
    base, n = slug, 2
    while slug in used:
        slug = f"{base}-{n}"
        n += 1
    used.add(slug)
    return slug


def parse_name(name):
    """'01 - Intro' -> (1, 'Intro').  '2 Timothy' stays (None, '2 Timothy')."""
    m = re.match(r"^\s*(\d+)\s*[-._)]\s*(.+)$", name)
    if m:
        return int(m.group(1)), m.group(2).strip(" -_")
    return None, name.strip()


def load_json(path):
    if path.exists():
        try:
            return json.loads(path.read_text(encoding="utf-8-sig"))
        except Exception as e:
            print(f"  ! Could not read {path.name} in {path.parent.name}: {e}")
    return {}


def pretty_date(s):
    return ""   # the site shows no dates; lessons are still ordered by them


def classify(stem, ext):
    s = stem.lower()
    if re.search(r"slide|power ?point|ppt|deck|presentation", s):
        return "slides"
    if "transcript" in s:
        return "transcript"
    if "sermon notes" in s:
        return "notes"
    if re.search(r"study|guide|worksheet|handout|question", s):
        return "study-guide"
    return None


def tokens(text):
    """Must match tok() in assets/app.js exactly."""
    t = unicodedata.normalize("NFKD", text)
    t = re.sub(r"[\u0300-\u036f]", "", t).lower()
    t = re.sub(r"[\u2019\u2018`]", "'", t)
    out = []
    for w in re.findall(r"[a-z0-9']+", t):
        w = w.replace("'", "")
        if w and (len(w) > 1 or w.isdigit()):
            out.append(w)
    return out


def file_hash(path):
    h = hashlib.sha1()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def extract_pages(path):
    """Return list of page texts (cached by file hash so rebuilds are fast)."""
    CACHE.mkdir(exist_ok=True)
    cache_file = CACHE / f"{file_hash(path)}.json"
    if cache_file.exists():
        return json.loads(cache_file.read_text(encoding="utf-8"))
    pages = []
    try:
        reader = PdfReader(str(path))
        if reader.is_encrypted:
            try:
                reader.decrypt("")
            except Exception:
                pass
        for p in reader.pages:
            try:
                t = p.extract_text() or ""
            except Exception:
                t = ""
            pages.append(re.sub(r"\s+", " ", t).strip())
    except Exception as e:
        print(f"  ! Could not read text from {path.name}: {e}")
    cache_file.write_text(json.dumps(pages), encoding="utf-8")
    return pages


# --------------------------------------------------------------------------- scan
def scan(cfg):
    labels = cfg["doc_labels"]
    if not SRC.exists():
        sys.exit(f"No 'library' folder found at {SRC}")
    used_series = set()
    series_list = []

    for sdir in sorted(p for p in SRC.iterdir() if p.is_dir() and not p.name.startswith((".", "_"))):
        sj = load_json(sdir / "series.json")
        s_order, s_name = parse_name(sdir.name)
        series = {
            "title": sj.get("title") or s_name,
            "description": sj.get("description", ""),
            "order": sj.get("order", s_order),
            "slug": unique(slugify(sj.get("slug") or sj.get("title") or s_name), used_series),
            "sermons": [],
        }
        used_sermons = set()
        for mdir in sorted(p for p in sdir.iterdir() if p.is_dir() and not p.name.startswith((".", "_"))):
            mj = load_json(mdir / "sermon.json")
            m_order, m_name = parse_name(mdir.name)
            sermon = {
                "title": mj.get("title") or m_name,
                "order": mj.get("order", m_order),
                "date": str(mj.get("date", "")),
                "scripture": mj.get("scripture", ""),
                "speaker": mj.get("speaker", ""),
                "description": mj.get("description", ""),
                "slug": unique(slugify(mj.get("slug") or mj.get("title") or m_name), used_sermons),
                "docs": [],
                "series": series,
            }
            overrides = mj.get("types", {})
            taken = set()
            files = sorted(f for f in mdir.iterdir()
                           if f.is_file() and f.suffix.lower() in (VIEWABLE | DOWNLOAD_ONLY))
            # PDFs first so a PDF wins the main tab over a .pptx with the same role
            files.sort(key=lambda f: (f.suffix.lower() not in VIEWABLE, f.name.lower()))
            for f in files:
                ext = f.suffix.lower()
                t = overrides.get(f.name) or classify(f.stem, ext)
                if t and t in taken:
                    label = f"{labels.get(t, t.replace('-', ' ').title())} ({ext[1:].upper()})"
                    slug = f"{t}-{ext[1:]}"
                elif t:
                    label = labels.get(t, t.replace("-", " ").title())
                    slug = t
                    taken.add(t)
                else:
                    label = re.sub(r"[_]+", " ", f.stem).strip()
                    slug = slugify(f.stem)
                if slug in {d["slug"] for d in sermon["docs"]}:
                    slug = f"{slug}-{ext[1:]}"
                sermon["docs"].append({
                    "path": f, "ext": ext, "type": t or "other", "slug": slug, "label": label,
                    "viewable": ext in VIEWABLE,
                })
            sermon["docs"].sort(key=lambda d: (
                TYPE_ORDER.index(d["type"]) if d["type"] in TYPE_ORDER else 99, d["label"]))
            if not sermon["docs"]:
                print(f"  ! '{sdir.name}/{mdir.name}' has no PDF/PPTX/DOCX files - skipped")
                continue
            series["sermons"].append(sermon)

        series["sermons"].sort(key=lambda m: (m["order"] if m["order"] is not None else 10**6,
                                              m["date"], m["title"].lower()))
        if series["sermons"]:
            series_list.append(series)
        else:
            print(f"  ! Series '{sdir.name}' has no sermons - skipped")

    series_list.sort(key=lambda s: (s["order"] if s["order"] is not None else 10**6, s["title"].lower()))
    return series_list


def apply_series_config(series_list):
    """Adds category, Subsplash link and cover image from series-config.json and the covers folder."""
    global CAT_ORDER
    sc = load_json(ROOT / "series-config.json")
    if isinstance(sc.get("_category_order"), list):
        CAT_ORDER = sc["_category_order"]
    exts = (".jpg", ".jpeg", ".png", ".webp")
    about = load_json(ROOT / "descriptions.json").get("series", {})
    for s in series_list:
        s["about"] = about.get(s["title"], [])
        c = sc.get(s["title"], {}) if isinstance(sc.get(s["title"]), dict) else {}
        s["category"] = c.get("category") or "More series"
        s["subsplash"] = (c.get("subsplash") or "").strip()
        img = c.get("image") or ""
        if img and not (COVERS / img).exists():
            print(f"  ! Cover '{img}' for {s['title']} is not in the covers folder")
            img = ""
        if not img and COVERS.exists():
            for ext in exts:
                for stem in (s["slug"], slugify(s["title"]), s["title"]):
                    if (COVERS / (stem + ext)).exists():
                        img = stem + ext
                        break
                if img:
                    break
        s["image"] = img
        if not img:
            print(f"  (no cover image for {s['title']} - using a placeholder)")


# --------------------------------------------------------------------------- html
def study_page(html):
    """The old front page, moved one folder down to /study/: point its relative links back up."""
    html = html.replace('data-root="./"', 'data-root="../"', 1)
    html = html.replace('action="index.html"', 'action=""')
    return re.sub(r'(href|src|action)="(?![a-z]+:|#|/|\.\./|")(?:\./)?', r'\1="../', html)


def page(cfg, title, body, root, desc="", banner="", topbar=True, crumbs="", notes=False):
    bar = ""
    # lesson pages: the notes pad, and sign-in so notes follow the person
    pad_css = pad_js = slot = ""
    if notes:
        names = ["notes.css", "notes.js"]
        if classes.firebase_tags(root):
            names += ["account.css", "login.js"]
            slot = '<span data-account></span>'
        v = {n: file_hash(ASSETS / n)[:8] for n in names}
        pad_css = "".join(f'<link rel="stylesheet" href="{root}assets/{n}?v={v[n]}">\n' for n in names if n.endswith(".css"))
        pad_js = f'<script src="{root}assets/notes.js?v={v["notes.js"]}"></script>\n'
        if "login.js" in v:
            pad_js += f'<script type="module" src="{root}assets/login.js?v={v["login.js"]}"></script>\n'
    if topbar:
        bar = f"""<div class="topbar">
    <a class="brand" href="{root}index.html">{esc(cfg['site_title'])}</a>
    <div class="toplinks"><a href="{root}study/">Study on Your Own</a><a href="{root}classes/">Beholding Christ Academy</a><a href="{root}bible/">Bible Reader</a><button type="button" class="theme-btn" data-theme-btn aria-pressed="false">&#9790; Dark</button>{slot}</div>
    <nav class="sublinks" aria-label="Study on Your Own"><a href="{root}series/">Series</a><a href="{root}scripture/">Scripture</a><a href="{root}topics/">Topics</a>{features.gospel_link("", "The Gospel")}</nav>
    <form class="mini-search" action="{root}study/" method="get" role="search">
      <input type="search" name="q" placeholder="Search lessons &amp; documents" aria-label="Search the Study Center">
    </form>
  </div>"""
    # The navigation path gets its own full-width strip, apart from the title block below it.
    head = bar
    if crumbs:
        head = f"""{bar}
  </div>
  <nav class="crumbs" aria-label="You are here"><div class="wrap">{crumbs}</div></nav>
  <div class="wrap">"""
    # a new address whenever a file changes, so browsers never pair new pages with old styles
    ver = {n: file_hash(ASSETS / n)[:8] for n in ("style.css", "app.js")}
    meta_desc = f'<meta name="description" content="{esc(desc)}">' if desc else ""
    return f"""<!doctype html>
<html lang="en" data-root="{root}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script>try{{if(localStorage.getItem('tcgf-dark')==='1')document.documentElement.setAttribute('data-theme','dark')}}catch(e){{}}</script>
<title>{esc(title)}</title>
{meta_desc}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Lato:ital,wght@0,400;0,700;0,900;1,400&family=DM+Serif+Display&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400&display=swap" rel="stylesheet">
<link rel="stylesheet" href="{root}assets/style.css?v={ver["style.css"]}">
{pad_css}</head>
<body>
{classes.church_bar()}<header class="banner">
  <div class="wrap">
  {head}
  {banner}
  </div>
</header>
<main class="wrap main">
{body}
</main>
{features.gospel_box(cfg)}
{classes.footer(cfg, root)}{classes.firebase_tags(root)}<script src="{root}assets/app.js?v={ver["app.js"]}"></script>
{pad_js}</body>
</html>
"""


def meta_line(m):
    bits = [b for b in (m["scripture"], pretty_date(m["date"]), m["speaker"]) if b]
    return " &middot; ".join(esc(b) for b in bits)


BADGES = [("transcript", "Transcript"), ("study-guide", "Study Guide"), ("slides", "Slides"), ("notes", "Notes")]
CAT_ORDER = ["Edification", "Topical Series", "Courses"]


def series_types(s):
    return {d["type"] for m in s["sermons"] for d in m["docs"]}


def thumb_html(s, root):
    if s.get("image"):
        return f'<div class="thumb"><img src="{root}covers/{quote(s["image"])}" alt="" loading="lazy"></div>'
    return f'<div class="thumb ph"><span>{esc(s["title"])}</span></div>'


def series_grid(series_list, root):
    cats = [c for c in CAT_ORDER if any(s["category"] == c for s in series_list)]
    cats += sorted({s["category"] for s in series_list} - set(CAT_ORDER))
    present = set().union(*[series_types(s) for s in series_list])
    sections = []
    for c in cats:
        cards = []
        for s in [x for x in series_list if x["category"] == c]:
            n = len(s["sermons"])
            types = series_types(s)
            badges = "".join(f'<span class="badge">{lab}</span>' for key, lab in BADGES if key in types)
            desc = f'<p class="desc">{esc(s["description"])}</p>' if s["description"] else ""
            sub = (f'<a class="sub-link" href="{esc(s["subsplash"])}" target="_blank" rel="noopener">'
                   f'Watch on Subsplash <span aria-hidden="true">&#8599;</span></a>') if s.get("subsplash") else '<div class="card-gap"></div>'
            cards.append(f"""<article class="card" data-types="{' '.join(sorted(types))}">
  <a class="card-link" href="{root}s/{s['slug']}/">
    {thumb_html(s, root)}
    <div class="card-body">
      <h3>{esc(s['title'])}</h3>
      <p class="count">{n} lesson{'s' if n != 1 else ''}</p>
      {desc}
      <div class="badges">{badges}</div>
    </div>
  </a>
  {sub}
</article>""")
        sections.append(f"""<section class="cat" data-cat="{esc(c)}">
  <h2>{esc(c)}</h2>
  <div class="grid">
{chr(10).join(cards)}
  </div>
</section>""")
    cat_chips = '<button class="fchip" type="button" data-cat="all" aria-pressed="true">All series</button>' + "".join(
        f'<button class="fchip" type="button" data-cat="{esc(c)}" aria-pressed="false">{esc(c)}</button>' for c in cats)
    has_chips = "".join(
        f'<button class="fchip" type="button" data-has="{key}" aria-pressed="false">Has {lab.lower()}</button>'
        for key, lab in BADGES if key in present)
    return f"""<div class="filters" role="group" aria-label="Filter series">{cat_chips}<span class="sep" aria-hidden="true"></span>{has_chips}</div>
  <p id="no-match" class="empty" hidden>No series match those filters.</p>
{chr(10).join(sections)}"""


def build_all_series_page(cfg, series_list):
    banner = (f'<div class="eyebrow">{esc(cfg["church_name"])}</div><h1>All series</h1>'
              '<p class="sub">Study a book or subject in order.</p>')
    crumbs = ('<a href="../study/">Study on Your Own</a> <span class="sep" aria-hidden="true">&rsaquo;</span> '
              '<span aria-current="page">All series</span>')
    return page(cfg, f"All series | {cfg['site_title']}", series_grid(series_list, "../"), "../",
                banner=banner, crumbs=crumbs)


def build_index_page(cfg, series_list):
    banner = f"""<div class="hero">
  <div class="kicker">{esc(cfg['site_title'])}</div>
  <h1>Study on Your Own</h1>
  {features.immerse_section()}
  <div class="searchbar">
  <form id="search-form" role="search" action="index.html" method="get">
    <input id="q" name="q" type="search" autocomplete="off" aria-label="Search the Study Center"
           placeholder="Search by lesson, series, verse, or any phrase&hellip;">
  </form>
  <p class="hint">Tip: put quotes around a phrase, like <em>"grace alone"</em></p>
  </div>
</div>"""
    body = f"""<section id="results" hidden></section>
<section id="browse">
  <div class="featurebar">{features.hero_feature(cfg, series_list, pretty_date, thumb_html)}</div>
  <div class="actions"><a class="dark" href="#all-series">Explore all series &darr;</a>{features.gospel_link("", "New here? Hear the good news")}</div>
  {features.steps_band()}
  {features.browse_strip()}
  {features.latest_section(series_list, pretty_date, thumb_html)}
  {features.series_wall(series_list, thumb_html)}
</section>"""
    return page(cfg, cfg["site_title"], body, "./", banner=banner)


def build_series_page(cfg, s):
    rows = []
    for k, m in enumerate(s["sermons"], 1):
        chips = "".join(
            f'<a class="chip" href="{m["slug"]}/#{d["slug"]}">{esc(d["label"])}</a>' for d in m["docs"])
        if m.get("blocks"):
            chips = f'<a class="chip" href="{m["slug"]}/#read">Read</a>' + chips
        ml = " &middot; ".join(esc(b) for b in (m["scripture"], m["speaker"]) if b)   # no dates in the list
        rows.append(f"""<li>
  <span class="num">{k:02d}</span>
  <div class="row-main"><a class="row-title" href="{m['slug']}/">{esc(m['title'])}</a>
  {'<div class="meta">' + ml + '</div>' if ml else ''}</div>
  <div class="chips">{chips}</div>
</li>""")
    n = len(s["sermons"])
    crumbs = (f'<a href="../../study/">Study on Your Own</a> <span class="sep" aria-hidden="true">&rsaquo;</span> '
              f'<span aria-current="page">{esc(s["title"])}</span>')
    # "More series" only means no category yet, so it is not shown
    tag = f"{esc(s['category'])} &middot; " if s["category"] != "More series" else ""
    words = s["about"] or ([s["description"]] if s["description"] else [])
    about = ('<div class="series-intro">' + "".join(f"<p>{esc(p)}</p>" for p in words) + "</div>") if words else ""
    banner = f"""<div class="series-head">
  <div class="txt">
    <div class="eyebrow">{tag}{n} lesson{'s' if n != 1 else ''}</div>
    <h1>{esc(s['title'])}</h1>
    {about}
  </div>
  {thumb_html(s, '../../')}
</div>"""
    body = f"""<ul class="rows">
{chr(10).join(rows)}
</ul>"""
    return page(cfg, f"{s['title']} | {cfg['site_title']}", body, "../../", desc=s["description"] or " ".join(s["about"][:1]), banner=banner,
                crumbs=crumbs)


def build_sermon_page(cfg, s, i, file_urls):
    m = s["sermons"][i]
    tabs, panels = [], []
    if m.get("blocks"):
        tabs.append('<a href="#read" role="tab" data-tab="read">Read</a>')
        # times are only useful when there is a player to jump
        times = m.get("times") if features.player(cfg, s, m) else None
        panels.append(features.reading_panel(m["blocks"], "../../../", times))
    for d in m["docs"]:
        url = file_urls[id(d)]
        dl_name = f"{s['title']} - {m['title']} - {d['label']}{d['ext']}"
        tabs.append(f'<a href="#{d["slug"]}" role="tab" data-tab="{d["slug"]}">{esc(d["label"])}</a>')
        if d["viewable"]:
            viewer = f'<div class="viewer" data-src="../../../{url}"></div>'
            open_btn = f'<a class="btn" href="../../../{url}" target="_blank" rel="noopener">Open full screen</a>'
            find = (f'<div class="find" role="search" data-text="../../../text/{d["di"]}.txt" data-slug="{d["slug"]}">'
                    f'<label for="find-{d["slug"]}">Find in this document</label>'
                    f'<input id="find-{d["slug"]}" type="search" autocomplete="off" placeholder="Type a word or phrase">'
                    f'<div class="find-drop"><div class="find-status" aria-live="polite"></div>'
                    f'<ul class="find-list"></ul></div></div>')
            layout = viewer
        else:
            layout = ('<div class="viewer-note">This file type can\'t be previewed in the browser. '
                      'Use the download button.</div>')
            open_btn = find = ""
        panels.append(f"""<section class="panel" id="panel-{d['slug']}" data-panel="{d['slug']}" hidden>
  <div class="toolbar">{open_btn}<a class="btn ghost" href="../../../{url}" download="{esc(dl_name)}">Download</a>{find}</div>
  {layout}
  <p class="nopdf" hidden>Your device can't show PDFs inside the page. Use <strong>Open full screen</strong> or <strong>Download</strong> above.</p>
</section>""")
    ml = meta_line(m)
    desc = f'<p class="lead">{esc(m["description"])}</p>' if m["description"] else ""
    prev_link = next_link = ""
    if i > 0:
        pv = s["sermons"][i - 1]
        prev_link = f'<a class="pn" href="../{pv["slug"]}/">&larr; {esc(pv["title"])}</a>'
    if i < len(s["sermons"]) - 1:
        nx = s["sermons"][i + 1]
        next_link = f'<a class="pn next" href="../{nx["slug"]}/">{esc(nx["title"])} &rarr;</a>'
    sep = '<span class="sep" aria-hidden="true">&rsaquo;</span>'
    crumbs = (f'<a href="../../../study/">Study on Your Own</a> {sep} <a href="../">{esc(s["title"])}</a> {sep} '
              f'<span aria-current="page">{esc(m["title"])}</span>')
    head = f"""<div class="lesson-head"><div class="eyebrow">{esc(s['title'])}</div>
<h1>{esc(m['title'])}</h1>
{'<div class="meta-banner">' + ml + '</div>' if ml else ''}</div>"""
    lesson_path = f"s/{s['slug']}/{m['slug']}/"
    # under the video: the layouts on the left, the description on the right (no Subsplash link here)
    video = features.player(cfg, s, m).partition('<p class="player-link">')[0]
    about = ""
    if m.get("about"):
        about = ('<details class="about-pop"><summary>About this lesson</summary><div class="about-box">'
                 + "".join(f"<p>{esc(p)}</p>" for p in m["about"]) + "</div></details>")
    under = (f'<div class="under-video">{classes.layout_switch(s, i + 1, "../../../")}'
             f'<div class="about-side">{about}</div></div>')
    body = f"""{head}
{video}
{under}
{desc}
<div class="tabs" role="tablist">{''.join(tabs)}<a href="#my-notes" role="tab" data-tab="my-notes">My Notes</a><a href="#bible" role="tab" data-tab="bible">Bible (KJV)</a>{features.share_button(cfg, lesson_path, f"{m['title']} | {s['title']}", "share-tab")}</div>
{''.join(panels)}
<section class="panel notes" id="panel-my-notes" data-panel="my-notes" hidden>{classes.notes_box(s, m)}</section>
{features.bible_panel(m)}
<div class="prevnext">{prev_link}{next_link}</div>"""
    return page(cfg, f"{m['title']} | {s['title']} | {cfg['site_title']}", body, "../../../",
                desc=m["description"], crumbs=crumbs, notes=True)


# --------------------------------------------------------------------------- build
def sync_files(expected):
    """Copy only new/changed files into docs/files and remove leftovers."""
    files_root = OUT / "files"
    for src, rel in expected:
        dst = files_root / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        if (not dst.exists() or dst.stat().st_size != src.stat().st_size
                or int(dst.stat().st_mtime) < int(src.stat().st_mtime)):
            shutil.copy2(src, dst)
    keep = {(files_root / rel).resolve() for _, rel in expected}
    if files_root.exists():
        for p in sorted(files_root.rglob("*"), reverse=True):
            if p.is_file() and p.resolve() not in keep:
                p.unlink()
            elif p.is_dir() and not any(p.iterdir()):
                p.rmdir()


def main():
    cfg = json.loads(json.dumps(DEFAULT_CONFIG))
    user_cfg = load_json(ROOT / "config.json")
    for k, v in user_cfg.items():
        if isinstance(v, dict) and isinstance(cfg.get(k), dict):
            cfg[k].update(v)
        else:
            cfg[k] = v

    print("Scanning library...")
    series_list = scan(cfg)
    apply_series_config(series_list)
    lesson_about.apply(series_list)
    features.prepare(cfg, series_list)
    if not series_list:
        sys.exit("Nothing to build. Add PDFs under library/<Series>/<Sermon>/ and run again.")

    OUT.mkdir(exist_ok=True)
    for sub in ("s", "series", "text", "assets"):
        shutil.rmtree(OUT / sub, ignore_errors=True)
    (OUT / "s").mkdir()
    (OUT / "text").mkdir()
    shutil.copytree(ASSETS, OUT / "assets")
    shutil.rmtree(OUT / "covers", ignore_errors=True)
    if COVERS.exists():
        shutil.copytree(COVERS, OUT / "covers")

    # files -> docs/files/<series>/<sermon>/<type>.<ext>
    expected, file_urls = [], {}
    for s in series_list:
        for m in s["sermons"]:
            for d in m["docs"]:
                rel = f"{s['slug']}/{m['slug']}/{d['slug']}{d['ext']}"
                expected.append((d["path"], rel))
                file_urls[id(d)] = "files/" + quote(rel)
    print("Copying files...")
    sync_files(expected)

    # search index
    sermons_js, docs_js = [], []
    postings = defaultdict(list)  # term -> [doc, count, doc, count...]
    stop = set(STOPWORDS)
    doc_counter = 0
    unreadable = []

    def add_doc(sermon_idx, kind, label, url, text):
        nonlocal doc_counter
        idx = doc_counter
        doc_counter += 1
        counts = Counter(w for w in tokens(text) if w not in stop)
        for term, c in counts.items():
            postings[term] += [idx, c]
        return idx

    texts = {}
    for s in series_list:
        for m in s["sermons"]:
            sidx = len(sermons_js)
            entry = {"t": m["title"], "se": s["title"], "u": f"s/{s['slug']}/{m['slug']}/",
                     "sc": m["scripture"], "d": pretty_date(m["date"]), "ds": m["description"], "docs": []}
            meta_text = " ".join([m["title"]] * 3 + [s["title"], m["scripture"], m["speaker"], m["description"]])
            mi = add_doc(sidx, "meta", "", "", meta_text)
            docs_js.append({"m": sidx, "k": "meta"})
            entry["docs"].append(mi)
            for d in m["docs"]:
                di = doc_counter
                d["di"] = di
                if d["viewable"]:
                    print(f"  indexing {s['title']} / {m['title']} / {d['label']}")
                    pages = extract_pages(d["path"])
                    full = " ".join(pages)
                    texts[id(m)] = texts.get(id(m), "") + " " + full
                    if d["type"] == "transcript" and d["slug"] == "transcript":
                        m["blocks"] = features.read_blocks(d["path"], file_hash(d["path"]))
                        # leave the date off the transcript's title lines (the speaker's words are not touched)
                        m["blocks"] = [(k, re.sub(r"\s*\u00b7\s*((Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day, )?(January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, 20\d\d", "", t) if n < 4 else t)
                                       for n, (k, t) in enumerate(m["blocks"] or [])]
                    if pages and len(full) < 40 * max(1, len(pages)) // 4:
                        unreadable.append(f"{s['title']} / {m['title']} / {d['label']}")
                    add_doc(sidx, d["type"], d["label"], "", full)
                    (OUT / "text" / f"{di}.txt").write_text("\f".join(pages), encoding="utf-8")
                    docs_js.append({"m": sidx, "k": d["slug"], "l": d["label"], "x": 1})
                else:
                    add_doc(sidx, d["type"], d["label"], "", "")
                    docs_js.append({"m": sidx, "k": d["slug"], "l": d["label"], "x": 0})
                entry["docs"].append(di)
            sermons_js.append(entry)

    index = {"stop": STOPWORDS, "sermons": sermons_js, "docs": docs_js, "terms": postings}
    (OUT / "search-index.json").write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")

    # pages
    (OUT / "study").mkdir(exist_ok=True)
    (OUT / "study" / "index.html").write_text(study_page(build_index_page(cfg, series_list)), encoding="utf-8")
    (OUT / "series").mkdir(exist_ok=True)
    (OUT / "series" / "index.html").write_text(build_all_series_page(cfg, series_list), encoding="utf-8")
    features.mark_passages(series_list, texts)
    # click-to-play transcript times are switched off (2026-12-30); restore with: timings.apply(cfg, series_list)
    for s in series_list:
        sdir = OUT / "s" / s["slug"]
        sdir.mkdir(parents=True, exist_ok=True)
        (sdir / "index.html").write_text(build_series_page(cfg, s), encoding="utf-8")
        for i, m in enumerate(s["sermons"]):
            mdir = sdir / m["slug"]
            mdir.mkdir(exist_ok=True)
            (mdir / "index.html").write_text(build_sermon_page(cfg, s, i, file_urls), encoding="utf-8")

    for sub_dir in ("scripture", "topics"):
        shutil.rmtree(OUT / sub_dir, ignore_errors=True)
    features.write_pages(cfg, series_list, texts, OUT, page, pretty_date)
    classes.write(cfg, series_list, OUT, file_urls, pretty_date, file_hash)
    front.write(cfg, series_list, OUT, texts, pretty_date, file_hash)

    (OUT / ".nojekyll").write_text("", encoding="utf-8")

    # Subsplash embed snippet
    base = cfg["base_url"].rstrip("/") + "/"
    snippet = EMBED_SNIPPET.replace("__BASE__", base)
    (ROOT / "embed-snippet.html").write_text(snippet, encoding="utf-8")

    n_sermons = sum(len(s["sermons"]) for s in series_list)
    n_docs = sum(len(m["docs"]) for s in series_list for m in s["sermons"])
    print(f"\nDone: {len(series_list)} series, {n_sermons} sermons, {n_docs} documents.")
    if unreadable:
        print("\nHeads up - these PDFs have little or no text layer (scanned?), so they can't be searched:")
        for u in unreadable:
            print("   -", u)
    print(f"\nOutput folder: {OUT}")
    print("Embed code for Subsplash: embed-snippet.html")


EMBED_SNIPPET = """<!-- TCGF Sermon Library: paste this whole block into a Subsplash/SnapPages code (HTML) block -->
<div id="tcgf-library-wrap" style="width:100%;">
  <iframe id="tcgf-library"
          src="__BASE__"
          title="Beholding Christ Study Center"
          loading="lazy"
          style="width:100%;height:900px;border:0;display:block;"></iframe>
</div>
<script>
(function () {
  var frame = document.getElementById('tcgf-library');
  var origin = new URL(frame.src).origin;
  window.addEventListener('message', function (e) {
    if (e.origin !== origin || !e.data) return;
    if (e.data.type === 'tcgf-library-height') {
      frame.style.height = Math.max(400, e.data.height) + 'px';
    } else if (e.data.type === 'tcgf-library-top') {
      frame.scrollIntoView({behavior: 'smooth', block: 'start'});
    }
  });
})();
</script>
<!--
  To show just ONE series or ONE sermon on a page, change the src, for example:
  __BASE__s/romans/
  __BASE__s/romans/chapter-1/
-->
"""

if __name__ == "__main__":
    main()
