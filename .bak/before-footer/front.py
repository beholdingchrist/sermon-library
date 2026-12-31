"""The main page (three sections) and the Bible Reader. Built alongside the classes."""
import json
import shutil
from collections import defaultdict
from pathlib import Path
from urllib.parse import quote

import classes
import features
from features import esc

ROOT = Path(__file__).resolve().parent

ICONS = {
    "study": '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="21" cy="21" r="12"/><path d="M30 30l11 11M16 18h10M16 24h7"/></svg>',
    "class": '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="5" y="9" width="38" height="26" rx="4"/><path d="M20 16l11 6-11 6zM16 42h16M24 35v7"/></svg>',
    "bible": '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 11C19 7 11 7 5 10v28c6-3 14-3 19 1 5-4 13-4 19-1V10c-6-3-14-3-19 1zM24 11v28"/></svg>',
}


def _latest(series_list, pretty_date):
    cards = []
    for s, m in features._dated(series_list)[:4]:
        cards.append(f'<a class="card" href="s/{s["slug"]}/{m["slug"]}/">{classes._art(s, "./")}'
                     f'<span class="kicker">{esc(s["title"])}</span><h3>{esc(m["title"])}</h3><p>{esc(pretty_date(m["date"]))}</p></a>')
    return "".join(cards)


def _home(cfg, ver, series_list, chosen, pretty_date):
    root = "./"
    verse = json.loads((ROOT / "assets" / "kjv" / "2timothy.json").read_text(encoding="utf-8"))[2][15]
    class_art = "".join(f'<a href="{root}classes/{s["slug"]}/">{classes._art(s, root)}<strong>{esc(s["title"])}</strong>'
                        f'<span>{len(s["sermons"])} lesson{"s" if len(s["sermons"]) != 1 else ""}</span></a>' for s in chosen[:3])
    three = [("study", "study/", "Study on Your Own", "Search and read every lesson, with its notes, slides and study guide."),
             ("class", "classes/", "Beholding Christ Academy", "Work through a series one lesson at a time and keep your place."),
             ("bible", "bible/", "Bible Reader", "Read the King James Bible and find the lessons that teach each chapter.")]
    cols = "".join(f'<a class="way" href="{root}{h}">{ICONS[i]}<h3>{t}</h3><p>{d}</p></a>' for i, h, t, d in three)
    body = f"""{classes._nav(cfg, root, "")}
<section class="hero">
  <p class="kicker">{esc(cfg['church_name'])}</p>
  <h1>Immerse Yourself<br>in God&rsquo;s Word</h1>
  <p>Do more than visit the Scriptures. Stay in them. Read a passage, then read it again, and give the Word time to shape how you think and live.</p>
  <p><a class="btn light" href="{root}classes/">Start a class &rarr;</a></p>
  <p class="gospel-line">{features.gospel_link("", "New here? Hear the good news")}</p>
</section>
<section class="band center">
  <h2>Study, Learn, and Read.</h2>
  <p>Three ways into the Scriptures.</p>
  <div class="ways">{cols}</div>
</section>
<section class="panel-home tint">
  <h2>Study on Your Own</h2>
  <p>Look up a passage, a subject or a phrase across every lesson.</p>
  <form action="{root}study/" method="get" role="search"><input type="search" name="q" placeholder="Search by lesson, series, verse or phrase" aria-label="Search the Study Center"><button class="btn dark">Search</button></form>
  <p class="links"><a href="{root}series/">Browse by series</a><a href="{root}scripture/">Browse by Scripture</a><a href="{root}topics/">Browse by topic</a></p>
</section>
<section class="panel-home sea">
  <h2>Beholding Christ Academy</h2>
  <p>Video, slides and study material side by side, with your progress saved.</p>
  <div class="strip-art">{class_art}</div>
  <p><a class="btn dark" href="{root}classes/">Enter the Academy</a></p>
</section>
<section class="panel-home navy">
  <h2>Bible Reader</h2>
  <blockquote>{esc(verse)}<cite>2 Timothy 3:16, KJV</cite></blockquote>
  <p><a class="btn light" href="{root}bible/">Open the Bible</a></p>
</section>
<section class="band">
  <h2 class="center">Latest Lessons</h2>
  <div class="latest4">{_latest(series_list, pretty_date)}</div>
</section>
<p class="foot"><a href="{root}privacy/">Privacy</a></p>"""
    return classes._shell(cfg, ver, cfg["site_title"], body, root, "home")


def _reader(cfg, ver):
    root = "../"
    books = "".join(f'<option value="{features.bslug(b)}" data-chapters="{len(features.VERSES[features.bslug(b)])}">{esc(b)}</option>'
                    for b in features.BOOKS)
    body = f"""<header class="bar-top read-bar">
  <a class="brand" href="{root}index.html">{esc(cfg['site_title'])}</a>
  <div class="picker">
    <button type="button" class="round" data-step="-1" aria-label="Previous chapter">&lsaquo;</button>
    <select data-bk aria-label="Book">{books}</select><select data-ch aria-label="Chapter"></select><span class="ver">KJV</span>
    <button type="button" class="round" data-step="1" aria-label="Next chapter">&rsaquo;</button>
  </div>
  <div class="size"><button type="button" class="btn" data-size="-1" aria-label="Smaller text">A&minus;</button><button type="button" class="btn" data-size="1" aria-label="Larger text">A+</button></div>
  <span data-account></span><button type="button" class="theme" data-theme-btn>Dark</button>
</header>
<nav class="sections"><a href="{root}study/">Study on Your Own</a><a href="{root}classes/">Beholding Christ Academy</a><a class="on" href="{root}bible/">Bible Reader</a></nav>
<div class="read-wrap">
  <aside class="outline">
    <h2 data-explore></h2>
    <div class="chapters" data-grid></div>
    <h3 data-lessons-title></h3>
    <ul data-lessons></ul>
  </aside>
  <article class="scripture" aria-live="polite"><h1 data-title></h1><div data-verses>Loading&hellip;</div>
    <div class="pn"><button type="button" class="btn" data-step="-1">&larr; Previous chapter</button><button type="button" class="btn" data-step="1">Next chapter &rarr;</button></div>
  </article>
</div>"""
    extra = f'<script src="{root}assets/bible.js?v={ver["bible.js"]}"></script>\n'
    return classes._shell(cfg, ver, f"Bible Reader | {cfg['site_title']}", body, root, "reader-page", extra)


def _lesson_index(series_list, texts, out):
    """For each book: the lessons that refer to each chapter, most references first."""
    refs = defaultdict(lambda: defaultdict(list))
    for s, m in features._lessons(series_list):
        count = defaultdict(int)
        for _, _, book, ch, _, _ in features.find_refs(" . ".join([m["scripture"], texts.get(id(m), "")])):
            count[(book, ch)] += 1
        for (book, ch), n in count.items():
            refs[book][ch].append((n, m["title"], s["title"], f's/{s["slug"]}/{m["slug"]}/'))
    out.mkdir(parents=True, exist_ok=True)
    for book, chapters in refs.items():
        data = {ch: [list(x[1:]) for x in sorted(v, key=lambda x: -x[0])[:8]] for ch, v in chapters.items()}
        (out / f"{book}.json").write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")


def write(cfg, series_list, out, texts, pretty_date, file_hash):
    st = classes._settings()
    want = st.get("classes", "all")
    chosen = (list(series_list) if want == "all"
              else [s for t in want for s in series_list if s["title"] == t])
    ver = {n: file_hash(ROOT / "assets" / n)[:8] for n in ("classes.css", "classes.js", "login.js", "bible.js")}
    for name in ("home", "bible"):
        shutil.rmtree(out / name, ignore_errors=True)
        (out / name).mkdir(parents=True)
    home = _home(cfg, ver, series_list, chosen, pretty_date)
    # old search links (/?q=...) still work: hand them to Study on Your Own
    home = home.replace("<head>", "<head>\n<script>if(/[?&]q=/.test(location.search))location.replace('study/'+location.search)</script>", 1)
    (out / "index.html").write_text(home, encoding="utf-8")
    (out / "home" / "index.html").write_text('<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=../"><a href="../">Home</a>', encoding="utf-8")
    (out / "bible" / "index.html").write_text(_reader(cfg, ver), encoding="utf-8")
    _lesson_index(series_list, texts, out / "bible" / "lessons")
