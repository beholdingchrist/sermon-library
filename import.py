#!/usr/bin/env python3
"""
Sermon Library importer
-----------------------
Pulls PDFs from your Google Drive sync folder (Google Drive for desktop) into
library/<Series>/<NN - Lesson N>/ so build.py can publish them.

  python import.py --plan     Show what WOULD be imported (writes import-plan.csv). Changes nothing.
  python import.py            Import new/changed files (safe to run every week).

Expected Drive layout (under the "source" folder in config.json):

  <source>/
    Hebrews/                     <- a series (any folder that contains the type folders below)
      Polished Transcripts/      -> "Polished Transcript" tab
      Study Guides/              -> "Study Guide" tab
      PowerPoint PDFs/ or Slides/ -> "Slides" tab (PDFs only)
      Sermon Notes/              -> "Sermon Notes" tab
      Booklets/, Readable PDFs/  -> ignored
    Letters to the Nations/
      ...
    Raw Transcripts/             <- ignored (has none of the type folders)
"""
import csv
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LIB = ROOT / "library"
CACHE = ROOT / ".cache"
STATE = CACHE / "import-state.json"
OVERRIDES = ROOT / "import-overrides.json"

DEFAULT_IMPORT = {
    "source": "",
    # Drive folder name  ->  file name used in the library (build.py turns it into a tab)
    "folders": {
        "Polished Transcripts": "Polished Transcript",
        "Study Guides": "Study Guide",
        "PowerPoint PDFs": "Slides",
        "Slides": "Slides",
        "Sermon Notes": "Sermon Notes",
    },
    # Ceremonies pages (funerals, dedications) name people, so they never go on the public site.
    "exclude_series": ["Ceremonies"],
}
SKIP_NAME = re.compile(r"(^\s*old\b)|do not use|\(before corrections\)|\(first version\)", re.I)
NOT_PDF_HINT = {".gdoc": "Google Doc", ".gslides": "Google Slides", ".gsheet": "Google Sheet",
                ".docx": "Word file", ".doc": "Word file", ".pptx": "PowerPoint file", ".html": "HTML file"}


def load_json(p, default):
    try:
        return json.loads(p.read_text(encoding="utf-8-sig"))
    except Exception:
        return default


def norm(s):
    return s.lower().strip()


def key(s):
    """Match file names loosely: ignore case and treat en/em dashes like a plain hyphen."""
    return re.sub(r"[\u2013\u2014\u2212]", "-", s).lower().strip()


def parse_file(name):
    """Returns (lesson number or None, date or '', title or '')."""
    m = re.search(r"lesson[\s_\-]*(\d+)", name, re.I)
    lesson = int(m.group(1)) if m else None
    d = re.match(r"\s*(\d{4}-\d{2}-\d{2})", name)
    t = re.search(r"\blesson\s+\d+\s+[-\u2013\u2014:]\s+(.+?)(?:\s*\(|\.pdf\s*$|$)", name, re.I)
    return lesson, (d.group(1) if d else ""), (t.group(1).strip() if t else "")


def _load_title_fixes():
    p = ROOT / "title-overrides.json"
    try:
        return {k: v for k, v in json.loads(p.read_text(encoding="utf-8-sig")).items() if not k.startswith("_")}
    except Exception:
        return {}


TITLE_FIXES = _load_title_fixes()


def main():
    plan_only = "--plan" in sys.argv
    cfg_path = ROOT / "config.json"
    if "--config" in sys.argv:
        cfg_path = Path(sys.argv[sys.argv.index("--config") + 1])
    notes_only = "--notes-only" in sys.argv
    cfg = load_json(cfg_path, {})
    icfg = dict(DEFAULT_IMPORT)
    icfg.update(cfg.get("import", {}))
    src_txt = icfg.get("source", "")
    if not src_txt:
        sys.exit('Set "import" > "source" in config.json to your synced Google Drive folder, e.g.\n'
                 '  "import": {"source": "G:\\\\My Drive\\\\TCGF\\\\Sermon Library"}')
    src = Path(src_txt)
    src_ok = src.is_dir() and not notes_only
    drive_warning = ""
    if not src_ok and not notes_only:
        if icfg.get("notes_sources"):
            drive_warning = (f"Google Drive folder not found ({src}). Skipped the Drive files; "
                             f"imported sermon notes only. Is Google Drive for desktop running?")
            print("WARNING: " + drive_warning)
        else:
            sys.exit(f"Can't find the source folder: {src}\nIs Google Drive for desktop running and signed in?")

    overrides = {key(k): v for k, v in load_json(OVERRIDES, {}).items()}
    type_map = {norm(k): v for k, v in icfg["folders"].items()}
    excluded = {norm(x) for x in icfg.get("exclude_series", [])}

    print("Reading the Google Drive folders (this can take a minute)...", flush=True)
    items, review = [], []          # items: dicts; review: strings
    for sdir in (sorted(p for p in src.iterdir() if p.is_dir() and not p.name.startswith(".")) if src_ok else []):
        if norm(sdir.name) in excluded:
            continue
        tfolders = [(f, type_map[norm(f.name)]) for f in sdir.iterdir()
                    if f.is_dir() and norm(f.name) in type_map]
        if not tfolders:
            continue                                  # not a series (e.g. Raw Transcripts)
        for tdir, label in tfolders:
            for f in sorted(tdir.iterdir()):
                if not f.is_file() or f.name.startswith((".", "~")):
                    continue
                if SKIP_NAME.search(f.name):
                    continue                          # silently skip OLD / do-not-use files
                ov = overrides.get(key(f.name), {})
                if ov.get("ignore"):
                    continue
                if f.suffix.lower() in (".pptx", ".ppt") and f.with_suffix(".pdf").exists():
                    continue                          # the PDF copy beside it is used
                if f.suffix.lower() != ".pdf":
                    what = NOT_PDF_HINT.get(f.suffix.lower(), f.suffix or "file")
                    review.append(f"{sdir.name} / {tdir.name} / {f.name}: this is a {what}, not a PDF. "
                                  f"Save it as a PDF (File > Download > PDF) into the same folder.")
                    continue
                lesson, date, title = parse_file(f.name)
                lesson = ov.get("lesson", lesson)
                if lesson is None:
                    review.append(f"{sdir.name} / {tdir.name} / {f.name}: no lesson number in the name. "
                                  f'Add it to import-overrides.json, e.g.  "{f.name}": {{"lesson": 6}}')
                    continue
                items.append({"series": ov.get("series", sdir.name), "lesson": lesson, "label": label,
                              "date": date, "title": title, "file": f, "mtime": f.stat().st_mtime,
                              "size": f.stat().st_size})

    # Sermon notes: extra sources (e.g. OneDrive). Files like "L01 Eph 1.1-2 Title.pdf" -> lesson 1, "Sermon Notes" tab.
    for ns in icfg.get("notes_sources", []):
        nroot = Path(ns["folder"])
        if not nroot.is_dir():
            review.append(f"Notes source not found: {nroot} (is OneDrive synced to this PC?)")
            continue
        pat = re.compile(ns.get("pattern", r"^L?(\d{1,3})\b"), re.I)
        for f in sorted(nroot.rglob("*.pdf")):
            if f.name.startswith((".", "~")) or SKIP_NAME.search(f.name) or "alt copy" in f.name.lower() or "-DESKTOP-" in f.name:
                continue
            m = pat.match(f.name)
            if not m or int(m.group(1)) == 0:
                continue
            lesson = int(m.group(1))
            stem = f.stem
            tm = re.match(r"^L?\d+\s+(?:\S*\d\S*\s+)?(.+)$", stem)
            title = tm.group(1).strip() if tm else ""
            title = re.sub(r"\s+", " ", title)
            title = re.sub(r"\s+(?:Eph\.?\s*)?[\d._\-\u2013&]+$", "", title).strip()
            items.append({"series": ns["series"], "lesson": lesson, "label": "Sermon Notes", "date": "",
                          "title": title, "file": f, "mtime": f.stat().st_mtime, "size": f.stat().st_size})

    # one file per (series, lesson, tab): newest wins
    best = {}
    for it in items:
        k = (it["series"], it["lesson"], it["label"])
        if k in best:
            old = best[k]
            rank = lambda x: (bool(x["date"]), x["mtime"])   # properly named (dated) file wins, then newest
            keep, drop = (it, old) if rank(it) > rank(old) else (old, it)
            review.append(f"{k[0]} lesson {k[1]} {k[2]}: two files, using ({keep['file'].name}); "
                          f"also found {drop['file'].name}")
            best[k] = keep
        else:
            best[k] = it
    items = sorted(best.values(), key=lambda i: (i["series"].lower(), i["lesson"], i["label"]))

    state = load_json(STATE, {})
    rows, copied, current = [], 0, 0
    sermon_meta = {}   # (series, lesson) -> best title/date
    for it in items:
        m = sermon_meta.setdefault((it["series"], it["lesson"]), {"title": "", "date": ""})
        if it["title"] and (it["label"] == "Polished Transcript" or not m["title"]):
            m["title"] = it["title"]
        if it["date"] and (it["label"] == "Polished Transcript" or not m["date"]):
            m["date"] = it["date"]

    for it in items:
        folder = LIB / it["series"] / f"{it['lesson']:02d} - Lesson {it['lesson']}"
        dest = folder / f"{it['label']}.pdf"
        rel = str(dest.relative_to(LIB))
        sig = [it["size"], int(it["mtime"])]
        if state.get(rel) == sig and dest.exists():
            action = "up to date"
            current += 1
        else:
            action = "NEW" if not dest.exists() else "UPDATE"
        rows.append([it["series"], it["lesson"], it["label"], it["file"].name, rel, action])
        if action != "up to date" and not plan_only:
            folder.mkdir(parents=True, exist_ok=True)
            print(f"  copying {it['series']} / Lesson {it['lesson']} / {it['label']} ...", flush=True)
            tmp = dest.with_name(dest.name + ".part")     # never leave a half-copied PDF behind
            shutil.copy2(it["file"], tmp)
            tmp.replace(dest)
            state[rel] = sig
            copied += 1
            if copied % 20 == 0:                          # so a stopped import picks up where it left off
                CACHE.mkdir(exist_ok=True)
                STATE.write_text(json.dumps(state, indent=1), encoding="utf-8")

    # sermon.json per lesson: stable slug, order, plus title/date when known (other keys are preserved)
    if not plan_only:
        for (series, lesson), m in sermon_meta.items():
            folder = LIB / series / f"{lesson:02d} - Lesson {lesson}"
            if not folder.exists():
                continue
            sj = folder / "sermon.json"
            data = load_json(sj, {})
            data["slug"] = data.get("slug") or f"lesson-{lesson}"
            data["order"] = lesson
            data["title"] = f"Lesson {lesson}: {m['title']}" if m["title"] else data.get("title", f"Lesson {lesson}")
            fixed = TITLE_FIXES.get(f"{series}|{lesson}")
            if fixed:
                # a fix starting with "=" is used exactly as written, without "Lesson N:" (for standalone messages)
                data["title"] = fixed[1:].strip() if fixed.startswith("=") else f"Lesson {lesson}: {fixed}"
            if m["date"]:
                data["date"] = m["date"]
            sj.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
        CACHE.mkdir(exist_ok=True)
        STATE.write_text(json.dumps(state, indent=1), encoding="utf-8")

    # reports
    with open(ROOT / "import-plan.csv", "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.writer(fh)
        w.writerow(["Series", "Lesson", "Tab", "Source file", "Library path", "Action"])
        w.writerows(rows)
    rev_path = ROOT / "import-review.txt"
    if drive_warning:
        review.insert(0, drive_warning)
    rev_path.write_text("\n".join(review) + ("\n" if review else ""), encoding="utf-8")

    new = sum(1 for r in rows if r[5] == "NEW")
    upd = sum(1 for r in rows if r[5] == "UPDATE")
    verb = "Would import" if plan_only else "Imported"
    print(f"{verb}: {new} new, {upd} updated, {current} already up to date "
          f"({len({(r[0], r[1]) for r in rows})} sermons in {len({r[0] for r in rows})} series).")
    print("Details: import-plan.csv")
    if review:
        print(f"\n{len(review)} item(s) need your attention (also saved in import-review.txt):")
        for r in review:
            print("  -", r)
    return 0


if __name__ == "__main__":
    sys.exit(main())
