"""Classes: a catalog, a page per class (modules and lessons) and a full-window lesson screen.
Which series are classes is set in classes.json. Everything else comes from the library itself."""
import json
import re
import shutil
from pathlib import Path
from urllib.parse import quote

import features
from features import esc

ROOT = Path(__file__).resolve().parent
DOT = " \u00b7 "


def _settings():
    f = ROOT / "classes.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}


def _name(title):
    """'Lesson 4: Institution of Marriage Pt. 1' -> ('4', 'Institution of Marriage Pt. 1')"""
    m = re.match(r"^Lesson (\d+)\s*[:\-\u2013]?\s*(.*)$", title)
    return (m[1], m[2] or title) if m else ("", title)


def _stem(title):
    return re.sub(r"[\s,\-\u2013]*\(?\b(?:Pt|Part)\b\.?\s*(?:\d+|[IVX]+)\)?\s*$", "", _name(title)[1], flags=re.I)


def modules(sermons):
    """Lessons in a row that share a name ('... Pt. 1', '... Pt. 2') make one module."""
    groups = []
    for m in sermons:
        stem = _stem(m["title"])
        if groups and groups[-1][0] == stem:
            groups[-1][1].append(m)
        else:
            groups.append((stem, [m]))
    if len(sermons) < 1.5 * len(groups):           # names rarely repeat: one plain list
        return [("All lessons", list(sermons))]
    return groups


def _video(cfg, s, m):
    found = re.search(r'<iframe src="([^"]+)"', features.player(cfg, s, m))
    return found[1] if found else ""


def firebase_tags(root):
    """The sign-in and visit-count scripts, when classes.json has a Firebase project."""
    fb = _settings().get("firebase")
    if not fb:
        return ""
    data = json.dumps(fb).replace("<", "")
    return (f'<script type="application/json" id="fb-config">{data}</script>\n'
            f'<script type="module" src="{root}assets/analytics.js"></script>\n')


CHURCH = "https://twincitiesgracefellowship.com/"
# the church website's menu: (name, page, sub-pages). Change it here if the church menu changes.
LOGO = "https://storage1.snappages.site/7FMT35/assets/images/26277712_294x78_500.png"   # the church website's logo
CHURCH_MENU = [
    ("Home", "", [("Plan Your Visit", "visit"), ("Good News", "good-news"), ("Members Only", "members-only"),
        ("Groups + Chat", "https://messaging.subsplash.com/7FMT35"), ("TCGF App", "tcgf-app")]),
    ("About", "about", [("What to Expect", "what-to-expect"), ("What We Believe", "what-we-believe"),
        ("Our History", "our-history"), ("Our Leadership", "our-leadership")]),
    ("Church Life", "church-life", [("Groups", "groups"), ("Children", "children"), ("Men", "men"),
        ("Women", "women"), ("Marriage", "marriage"), ("Annual Conference", "annual-conference")]),
    ("Sermons", "sermons", [("Live Stream", "live-stream")]),
    ("Resources", "resources", [("Beholding Christ", "https://beholdingchrist.substack.com/"),
        ("Download Media", "https://subsplash.com/twincitiesgracefellowshi"),
        ("Resource Library", "resource-library"), ("Book Studies", "book-studies")]),
    ("Events", "events", [("TCGF Bulletin", "tcgf-bulletin"), ("TCGF Calendar", "tcgf-calendar"), ("Services", "services")]),
    ("Give", "give", []),
]


def church_bar():
    """The church website's menu across the top of every page, styled like theirs.
    Hidden while the site sits inside a church page."""
    def a(name, page, cls=""):
        url = page if page.startswith("http") else CHURCH + page
        extra = f' class="{cls}"' if cls else ""
        return f'<a{extra} href="{url}" target="_top">{name.replace("&", "&amp;")}</a>'
    wide, small = "", ""
    for name, page, subs in CHURCH_MENU:
        items = "".join(a(n, p) for n, p in subs)
        wide += f'<li>{a(name, page)}<div class="cb-drop">{items}</div></li>' if subs else f"<li>{a(name, page)}</li>"
        small += a(name, page) + "".join(a(n, p, "sub") for n, p in subs)
    logo = f'<img src="{LOGO}" alt="Twin Cities Grace Fellowship" width="200" height="53">'
    return ("<script>if(window.self!==window.top)document.documentElement.classList.add('embedded')</script>\n"
            '<link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;700&display=swap" rel="stylesheet">\n'
            f'<div class="churchbar"><div class="cb-in"><a class="cb-name" href="{CHURCH}" target="_top">{logo}</a>'
            f'<nav aria-label="Twin Cities Grace Fellowship"><ul>{wide}</ul></nav>'
            f'<details class="cb-menu"><summary aria-label="Menu"><span></span></summary><div>{small}</div></details></div></div>\n'
            "<script>(function(){var b=document.querySelector('.churchbar');if(/(^| )(lesson|reader-page)( |$)/.test(document.body.className))return;"
            "function f(){b.classList.toggle('stuck',window.pageYOffset>b.offsetHeight)}addEventListener('scroll',f,{passive:true});f()})()</script>\n")


def footer(cfg, root):
    """The footer under every browsing page; it sets the site apart from the church website's own footer."""
    privacy = f'<a href="{root}privacy/">Privacy</a>' if _settings().get("firebase") else ""
    def nav(label, links):
        items = "".join(f'<a href="{root}{u}">{t}</a>' for u, t in links)
        return f'<nav aria-label="{label}"><b>{label}</b>{items}'
    return (f'<footer class="sitefoot"><div class="band-foot"><div class="in"><div><p class="name">{esc(cfg["site_title"])}</p>'
            '<p>Immerse yourself in the study of God&#8217;s Word.</p></div>'
            + nav("Study", [("study/", "Study on Your Own"), ("classes/", "Beholding Christ Academy"), ("bible/", "Bible Reader")]) + '</nav>'
            + nav("Browse", [("series/", "Series"), ("scripture/", "Scripture"), ("topics/", "Topics")])
            + features.gospel_link("", "The Gospel") + '</nav></div>'
            f'<div class="base"><a href="{CHURCH}" target="_top">Twin Cities Grace Fellowship</a>{privacy}</div></div></footer>\n')


def _icon(d):
    return f'<svg viewBox="0 0 24 24" aria-hidden="true">{d}</svg>'


ICONS = {
    "slides": '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/>',
    "transcript": '<path d="M7 4h12v13a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-2h10v2a3 3 0 0 0 3 3M7 4v11M10 8h6M10 11h6"/>',
    "study-guide": '<path d="M6 3h13v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM4 19a2 2 0 0 1 2-2h13M8.5 9.5l2.2 2.2 4.3-4.4"/>',
    "notes": '<path d="M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7"/>',
    "my-notes": '<path d="M11 5H5v14h14v-6M17.5 3.5l3 3L12 15l-4 1 1-4z"/>',
    "bible": '<path d="M12 6c-2-1.5-5-2-9-1v14c4-1 7-.5 9 1 2-1.5 5-2 9-1V5c-4-1-7-.5-9 1zM12 6v14"/>',
    "split": '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
    "stack": '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 12h18"/>',
    "right": '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M11 4v16M11 12h10"/>',
    "three": '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
    "video": '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9l5 3-5 3z"/>',
    "full": '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>',
    "dots": '<path d="M12 5.5v.01M12 12v.01M12 18.5v.01" stroke-width="3"/>',
    "back": '<path d="M15 5l-7 7 7 7"/>',
    "page": '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.500 8h7M8.500 12h7M8.500 16h4.500"/>',
    "download": '<circle cx="12" cy="12" r="9"/><path d="M12 7.500v8M8.500 12.500l3.500 3.500 3.500-3.500"/>',
    "close": '<path d="M6 6l12 12M18 6L6 18"/>',
}


ABOUT_FILE = {
    "slides": "The slides shown with this lesson.",
    "transcript": "The teaching written out, to read at your own pace.",
    "study-guide": "Key ideas and passages from the lesson to work through.",
    "notes": "The teacher\u2019s own notes for this lesson.",
}


def layout_switch(series, number, root):
    """On a Study on Your Own lesson: the page as it is, or the same lesson in columns."""
    want = _settings().get("classes", "all")
    if want != "all" and series["title"] not in want:
        return ""
    url = f'{root}classes/{series["slug"]}/{number}/'
    links = "".join(f'<a href="{url}?from=study&amp;layout={k}" title="{t}" aria-label="{t}">{_icon(ICONS[k])}</a>'
                    for k, t in (("split", "Side by side"), ("stack", "Stacked"), ("three", "Three columns"),
                                 ("right", "Video beside two stacked panels")))
    return (f'<div class="study-layout" role="group" aria-label="Layout"><span>Layout</span>'
            f'<a class="on" aria-current="true" title="Page" aria-label="Page">{_icon(ICONS["page"])}</a>{links}</div>')


def _summaries():
    try:
        return json.loads((ROOT / "summaries.json").read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return {}


def _opening(paragraphs):
    """The first sentence or two of a description."""
    if not paragraphs:
        return ""
    parts = re.split(r'(?<=[.?!])\s+(?=[A-Z"\u201c])', paragraphs[0].strip())
    two = " ".join(parts[:2])
    return two if len(two) <= 260 else parts[0]


def _share(cfg, path, title, label, cls=""):
    url = cfg["base_url"].rstrip("/") + "/" + path
    style = f' class="{cls}"' if cls else ""
    return f'<button type="button"{style} data-share="{esc(url)}" data-title="{esc(title)}">{label}</button>'


def notes_box(series, lesson):
    """The personal notes pad for one lesson, shared by the class page and the study page."""
    title = f"{series['title']} - {lesson['title']}"
    return (f'<div class="notes" data-notes="{series["slug"]}/{lesson["slug"]}" data-title="{esc(title)}">'
            '<div class="notes-tools"><button type="button" data-note-export>Download (Word)</button>'
            '<button type="button" data-note-print>Print or save PDF</button><span data-note-status aria-live="polite"></span></div>'
            '<div class="notes-bar" role="toolbar" aria-label="Formatting">'
            '<button type="button" data-cmd="bold" title="Bold"><b>B</b></button>'
            '<button type="button" data-cmd="italic" title="Italic"><em>I</em></button>'
            '<button type="button" data-cmd="underline" title="Underline"><u>U</u></button>'
            '<button type="button" data-cmd="mark" title="Highlight"><mark>ab</mark></button><i class="sep"></i>'
            '<button type="button" data-cmd="h3" title="Heading">H</button>'
            '<button type="button" data-cmd="insertUnorderedList" title="Bulleted list">&bull; List</button>'
            '<button type="button" data-cmd="insertOrderedList" title="Numbered list">1. List</button>'
            '<button type="button" data-cmd="blockquote" title="Quote">&ldquo;&rdquo;</button>'
            '<button type="button" data-cmd="undo" title="Undo">&#8630;</button>'
            '<button type="button" data-cmd="redo" title="Redo">&#8631;</button><i class="sep"></i>'
            '<button type="button" data-note-size="-1" title="Smaller text">A&minus;</button>'
            '<button type="button" data-note-size="1" title="Larger text">A+</button>'
            '<select data-note-font aria-label="Typeface"><option value="serif">Serif</option><option value="sans">Sans</option></select></div>'
            '<div class="note-text" data-note-text contenteditable="true" role="textbox" aria-multiline="true" aria-label="My notes for this lesson" data-placeholder="Write your notes for this lesson. They save as you type."></div>'
            '<p class="notes-signin" data-note-signin hidden><button type="button" data-note-login>Sign in</button> to keep your notes on every device.</p></div>')


def _shell(cfg, ver, title, body, root, cls, extra=""):
    extra += firebase_tags(root)
    if extra and cls != "plain":
        extra += f'<script type="module" src="{root}assets/login.js?v={ver["login.js"]}"></script>\n'
    return f"""<!doctype html>
<html lang="en" data-root="{root}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script>try{{if(localStorage.getItem('tcgf-dark')==='1')document.documentElement.setAttribute('data-theme','dark')}}catch(e){{}}</script>
<title>{esc(title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Lato:wght@400;700;900&family=DM+Serif+Display&display=swap" rel="stylesheet">
<link rel="stylesheet" href="{root}assets/classes.css?v={ver['classes.css']}">
</head>
<body class="{cls}">
{church_bar()}{body}
{extra}<script src="{root}assets/classes.js?v={ver['classes.js']}"></script>
</body>
</html>
"""


def _nav(cfg, root, on="classes/"):
    links = "".join(f'<a{" class=on" if on == h else ""} href="{root}{h or "index.html"}">{t}</a>' for h, t in
                    (("study/", "Study on Your Own"), ("classes/", "Beholding Christ Academy"), ("bible/", "Bible Reader")))
    return (f'<header class="nav"><a class="brand" href="{root}index.html">{esc(cfg["site_title"])}</a><nav>{links}</nav>'
            f'<span data-account></span><button type="button" class="theme" data-theme-btn>Dark</button></header>')


def _art(s, root):
    if s.get("image"):
        return f'<img class="art" src="{root}covers/{quote(s["image"])}" alt="">'
    return f'<div class="art ph">{esc(s["title"])}</div>'


def _class_page(cfg, ver, s, pretty_date, note):
    root = "../../"
    blocks, n = [], 0
    mods = modules(s["sermons"])
    words = _summaries()
    insight = words.get("series", {}).get(s["title"]) or _opening(s.get("about"))
    for i, (name, lessons) in enumerate(mods, 1):
        rows = []
        first = n + 1
        for m in lessons:
            n += 1
            kinds = ["Video"] if _video(cfg, s, m) else []
            kinds += [d["label"] for d in m["docs"]]
            brief = words.get("lessons", {}).get(f'{s["slug"]}/{m["slug"]}') or _opening(m.get("about"))
            brief = f'<span class="brief">{esc(brief)}</span>' if brief else ""
            rows.append(f'<li data-lesson="{m["slug"]}"><i class="dot" aria-hidden="true"></i><a href="{n}/">'
                        f'<span class="kicker">Lesson {n}</span><strong>{esc(_name(m["title"])[1])}</strong>'
                        f'{brief}<span class="meta">{esc(", ".join(kinds))}</span></a></li>')
        span = f"Lesson {first}" if first == n else f"Lessons {first}\u2013{n}"
        head = f"Module {i} \u00b7 {span}" if len(mods) > 1 else span
        lead = ""
        if len(mods) == 1:  # one plain list: head it with the series and what it is about
            name, lead = s["title"], f'<p class="insight">{esc(insight)}</p>' if insight else ""
        blocks.append(f'<details class="module" open><summary><span class="ring" data-ring>0/{len(lessons)}</span>'
                      f'<span><span class="kicker">{head}</span><h2>{esc(name)}</h2>{lead}</span></summary>'
                      f'<ol>{"".join(rows)}</ol></details>')
    speakers = sorted({m["speaker"] for m in s["sermons"] if m["speaker"]})
    count = f"{n} lessons" + (f" \u00b7 {len(mods)} modules" if len(mods) > 1 else "")
    about = [note] if note else s.get("about") or [s.get("description") or ""]
    body = f"""{_nav(cfg, root)}
<main class="page" data-class="{s['slug']}">
<section class="intro">
  <div>
    <h1>{esc(s['title'])}</h1>
    {f'<p class="by">{esc(", ".join(speakers))}</p>' if speakers else ''}
    {''.join(f'<p class="about">{esc(p)}</p>' for p in about if p)}
    <p class="count">{count}</p>
    <p class="progress-label" data-progress>Not started</p><div class="bar"><i data-bar></i></div>
    <p class="start"><a class="btn dark" href="1/" data-begin>&#9654; Begin class</a> {_share(cfg, "classes/" + s["slug"] + "/", s["title"] + " | Beholding Christ Academy", "Share class", "btn")}</p>
  </div>
  {_art(s, root)}
</section>
{''.join(blocks)}
</main>
{footer(cfg, root)}"""
    return _shell(cfg, ver, f"{s['title']} | Beholding Christ Academy | {cfg['site_title']}", body, root, "catalog")


def _catalog(cfg, ver, chosen):
    root = "../"
    def card(s):
        n = len(s["sermons"])
        words = " ".join([s["title"]] + [_name(m["title"])[1] for m in s["sermons"]]).lower()
        return (f'<a class="card" data-words="{esc(words)}" href="{s["slug"]}/">{_art(s, root)}<h2>{esc(s["title"])}</h2>'
                f'<p>{n} lesson{"" if n == 1 else "s"}</p></a>')

    cards = "".join(card(s) for s in chosen)
    body = f"""{_nav(cfg, root)}
<main class="page">
<section class="lead"><p class="kicker">{esc(cfg['site_title'])}</p><h1>Beholding Christ Academy</h1>
<p>Work through a series one lesson at a time, with the video, slides and study material side by side.</p>
<input class="find-class" type="search" data-find-class placeholder="Search classes by name or lesson title" aria-label="Search classes"></section>
<div class="cards">{cards}</div>
<p class="none" data-none hidden>No class matches that.</p>
</main>
{footer(cfg, root)}"""
    return _shell(cfg, ver, f"Beholding Christ Academy | {cfg['site_title']}", body, root, "catalog")


def _lesson_page(cfg, ver, s, i, file_urls, pretty_date):
    root = "../../../"
    m = s["sermons"][i]
    total = len(s["sermons"])
    video = _video(cfg, s, m)
    tabs, panes, files = [], [], []

    def tab(key, label, content):
        short = "Transcript" if key == "transcript" else "Bible" if key == "bible" else label
        tabs.append(f'<button type="button" data-tab="{key}" title="{esc(label)}">{_icon(ICONS.get(key, ICONS["notes"]))}<span>{esc(short)}</span></button>')
        panes.append(f'<section class="pane" data-pane="{key}" hidden>{content}</section>')

    def find(d, key):
        src = f' data-text="{root}text/{d["di"]}.txt"' if "di" in d else ""
        return (f'<div class="find"{src}><input type="search" placeholder="Find in this document" aria-label="Find in {esc(d["label"])}" autocomplete="off">'
                f'<div class="find-status" aria-live="polite"></div><ul class="find-list"></ul></div>')

    docs = sorted(m["docs"], key=lambda d: d["type"] != "slides")
    for d in docs:
        url = root + file_urls[id(d)]
        get = ""  # downloads live together in the Downloads panel
        files.append(f'<li><i>{_icon(ICONS.get(d["slug"], ICONS["notes"]))}</i><div><h3>{esc(d["label"])}</h3>'
                     f'<p>{esc(ABOUT_FILE.get(d["slug"], "A file for this lesson."))}</p>'
                     f'<a href="{url}" download="{esc(s["title"] + " - " + m["title"] + " - " + d["label"] + d["ext"])}">{_icon(ICONS["download"])}Download</a> '
                     f'<a href="{url}" target="_blank" rel="noopener">Open</a></div></li>')
        if d["type"] == "slides" and d["viewable"]:
            tab(d["slug"], d["label"], f'<div class="deck" data-deck="{url}"><div class="stage"><canvas></canvas></div>'
                f'<div class="deck-bar"><button type="button" class="btn" data-go="-1" aria-label="Previous slide">&lsaquo;</button>'
                f'<span data-count>Loading&hellip;</span><button type="button" class="btn" data-go="1" aria-label="Next slide">&rsaquo;</button></div></div><div class="deck-tools">{find(d, "deck")}{get}</div>')
        elif d["type"] == "transcript" and m.get("blocks"):
            times = (m.get("times") or {}) if video else {}
            parts = []
            for n, (kind, text) in enumerate(m["blocks"], 1):
                play = (f'<button type="button" class="at" data-t="{times[n]}">&#9654; {features._stamp(times[n])}</button> '
                        if n in times else "")
                tag = {"h": "h3", "q": "blockquote"}.get(kind, "p")
                parts.append(f"<{tag}>{play}{esc(text) if kind == 'h' else features.link_refs(text, root)}</{tag}>")
            tab(d["slug"], d["label"], f'{find(d, "text").replace(" data-text=", " data-article data-none=")}{get}<article class="text">{"".join(parts)}</article>')
        elif d["viewable"]:
            tab(d["slug"], d["label"], f'<div class="doc-head">{find(d, "pdf")}{get}</div><div class="hl" hidden><div class="hl-bar"><button type="button" class="btn" data-hl="-1" aria-label="Previous page">&lsaquo;</button>'
                f'<span data-hl-status aria-live="polite"></span><button type="button" class="btn" data-hl="1" aria-label="Next page">&rsaquo;</button>'
                f'<button type="button" class="btn" data-hl="close">Show whole document</button></div><div class="hl-page"></div></div>'
                f'<div class="pdf" data-pdf="{url}"></div>')
        else:
            tab(d["slug"], d["label"], '<p>This file type cannot be shown here. Get it from Downloads.</p>')

    book, ch = m.get("passage") or ("john", 1)
    books = "".join(f'<option value="{features.bslug(b)}" data-chapters="{len(features.VERSES[features.bslug(b)])}">{esc(b)}</option>'
                    for b in features.BOOKS)
    tab("my-notes", "My Notes", notes_box(s, m))
    tab("bible", "Bible (KJV)", f'<div class="tools bible" data-book="{book}" data-chapter="{ch}"><select data-bk aria-label="Book">{books}</select>'
        f'<select data-ch aria-label="Chapter"></select><button type="button" class="btn" data-step="-1" aria-label="Previous chapter">&lsaquo;</button>'
        f'<button type="button" class="btn" data-step="1" aria-label="Next chapter">&rsaquo;</button></div>'
        f'<article class="text" data-verses></article>')

    num = i + 1
    name = _name(m["title"])[1]
    listing = "".join(
        f'<li data-lesson="{x["slug"]}"{" class=here" if k == num else ""}><i class="dot"></i><a href="../{k}/">{k}. {esc(_name(x["title"])[1])}</a></li>'
        for k, x in enumerate(s["sermons"], 1))
    screen = (f'<iframe src="{video}" data-src="{video}" title="{esc(m["title"])}" scrolling="no" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>'
              if video else f'<div class="novideo">{_art(s, root)}<p>No video for this lesson yet.</p></div>')
    prev = f'<a class="btn" href="../{num - 1}/">&larr; Previous</a>' if i else '<span></span>'
    nxt = f'<a class="btn dark" href="../{num + 1}/" data-done>Next lesson &rarr;</a>' if num < total else '<a class="btn dark" href="../" data-done>Finish class</a>'
    about = ""
    if m.get("about"):
        about = ('<details class="lesson-about" open><summary>About this lesson</summary>'
                 + "".join(f"<p>{esc(p)}</p>" for p in m["about"]) + "</details>")
    ways = [("split", "Side by side"), ("stack", "Stacked"), ("three", "Three columns"), ("right", "Video beside two stacked panels"), ("video", "Video only")]
    switch = "".join(f'<button type="button" data-layout="{k}" title="{t}" aria-label="{t}">{_icon(ICONS[k])}</button>' for k, t in ways)
    switch += f'<button type="button" data-full title="Full screen" aria-label="Full screen">{_icon(ICONS["full"])}</button>'
    dl_button = drawer = ""
    if files:
        dl_button = f'<button type="button" data-downloads aria-expanded="false" title="Downloads">{_icon(ICONS["download"])}<span>Downloads</span></button>'
        drawer = (f'<aside class="drawer" aria-label="Downloads" hidden><div class="drawer-head"><h2>Downloads</h2>'
                  f'<button type="button" class="round" data-close aria-label="Close">{_icon(ICONS["close"])}</button></div>'
                  f'<ul>{"".join(files)}</ul></aside>')
    share_lesson = _share(cfg, f"classes/{s['slug']}/{num}/", f"{name} | {s['title']}", "Share this lesson")
    share_class = _share(cfg, f"classes/{s['slug']}/", f"{s['title']} | Beholding Christ Academy", "Share this class")
    body = f"""<header class="bar-top">
  <a class="round" href="../" aria-label="Back to the class">{_icon(ICONS["back"])}</a>
  <details class="pick"><summary><span class="kicker">Beholding Christ Academy &middot; {num} of {total}</span><strong>{esc(name)}</strong></summary><ol>{listing}</ol></details>
  <details class="more"><summary class="round" aria-label="More">{_icon(ICONS["dots"])}</summary><div class="menu">{share_lesson}{share_class}<button type="button" data-theme-btn>Dark</button><a href="../">All lessons in this class</a><a href="{root}index.html">Study Center home</a></div></details>
  <div class="layout" role="group" aria-label="Layout">{switch}</div>
  <div class="tabs">{''.join(tabs)}{dl_button}</div>
  <span data-account></span>
</header>
<main class="stage-wrap" data-class="{s['slug']}" data-lesson="{m['slug']}">
  <section class="screen"><div class="pn top">{prev}{nxt}</div>{screen}
    <div class="under"><h1>{esc(name)}</h1><p class="meta">{esc(DOT.join(x for x in (s["title"], pretty_date(m["date"]), m["speaker"]) if x))}</p>
    {about}</div>
  </section>
  <div class="grip" aria-hidden="true"></div>
  <div class="mid" hidden></div>
  <div class="grip grip2" aria-hidden="true"></div>
  <aside class="side">{''.join(panes)}</aside>
</main>{drawer}"""
    notes = (f'<link rel="stylesheet" href="{root}assets/notes.css?v={ver["notes.css"]}">\n'
             f'<script defer src="{root}assets/notes.js?v={ver["notes.js"]}"></script>\n')
    return _shell(cfg, ver, f"{m['title']} | {s['title']} | {cfg['site_title']}", body, root, "lesson", notes)


def _privacy(cfg, ver):
    root = "../"
    church = '<a href="https://twincitiesgracefellowship.com/" target="_blank" rel="noopener">Twin Cities Grace Fellowship</a>'
    body = f"""{_nav(cfg, root, "none")}
<main class="page text">
<h1>Privacy</h1>
<p>{esc(cfg["site_title"])} is free to use, from {church}. You can use all of it without an account.</p>
<h2>If you sign in</h2>
<p>We keep your email address, your name if you sign in with Google, which class lessons you have finished, and any notes you write
on a lesson, so they follow you from one device to another. Passwords are handled by Google's Firebase service; we never see them.</p>
<h2>Visit counts</h2>
<p>We use Google Analytics to see how many people visit and which pages are used. It sets cookies and tells us about visits in
general, such as the kind of device and the rough location.</p>
<h2>Your choices</h2>
<p>We do not sell or rent your information. To delete your account and saved progress, sign in, open your account and choose
<strong>Delete account</strong>, or contact us through {church}.</p>
</main>
{footer(cfg, root)}"""
    return _shell(cfg, ver, f"Privacy | {cfg['site_title']}", body, root, "plain")


def write(cfg, series_list, out, file_urls, pretty_date, file_hash):
    st = _settings()
    want = st.get("classes", "all")  # "all", or a list of series titles
    chosen = (list(series_list) if want == "all"
              else [s for t in want for s in series_list if s["title"] == t])
    base = out / "classes"
    shutil.rmtree(base, ignore_errors=True)
    if not chosen:
        return
    ver = {n: file_hash(ROOT / "assets" / n)[:8] for n in ("classes.css", "classes.js", "login.js", "notes.css", "notes.js")}

    def emit(folder, html):
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "index.html").write_text(html, encoding="utf-8")

    emit(out / "privacy", _privacy(cfg, ver))
    emit(base, _catalog(cfg, ver, chosen))
    for s in chosen:
        emit(base / s["slug"], _class_page(cfg, ver, s, pretty_date, st.get("about", {}).get(s["title"], "")))
        for i in range(len(s["sermons"])):
            emit(base / s["slug"] / str(i + 1), _lesson_page(cfg, ver, s, i, file_urls, pretty_date))
    print(f"  classes: {len(chosen)} series")
