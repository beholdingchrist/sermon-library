"""When each transcript paragraph was spoken, taken from the Sermon Clipper's captions.

The captions are only used for their times; the words shown on the site are always the transcript's own.
Times are saved in timings/, so the site still builds when the clipper drive is unplugged.
"""
import difflib
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SAVED = ROOT / "timings"
VERSION = "2"


def _norm(text):
    return [t.replace("'", "") for t in re.findall(r"[a-z0-9]+(?:'[a-z]+)?", text.lower().replace("\u2019", "'"))]


def _slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def _lesson_number(m):
    num = re.match(r"^Lesson (\d+)\b", m["title"])
    return int(num[1]) if num else int(m.get("order") or 0)


def clipper_projects(folder):
    """{(series slug, lesson number): project.json path} for projects named "... | Series | Lesson N"."""
    found = {}
    root = Path(folder) if folder else None
    if not root or not root.is_dir():
        return found
    for f in root.glob("*/project.json"):
        try:
            name = json.loads(f.read_text(encoding="utf-8")).get("name", "")
        except (OSError, ValueError):
            continue
        parts = [p.strip() for p in name.split("|")]
        num = re.match(r"^Lesson (\d+)$", parts[-1]) if len(parts) >= 2 else None
        if num:
            key = (_slug(parts[-2]), int(num[1]))
            if key not in found or f.stat().st_mtime > found[key].stat().st_mtime:
                found[key] = f
    return found


def align(blocks, words):
    """{block number: second it starts}. blocks: [[kind, text]]; words: [{"w", "s"}]."""
    spoken, when = [], []
    for w in words:
        for t in _norm(w["w"]):
            spoken.append(t)
            when.append(w["s"])
    written, spans = [], []
    for kind, text in blocks:
        start = len(written)
        if kind != "h":
            written.extend(_norm(text))
        spans.append((start, len(written)))
    at = {}
    for a, b, size in difflib.SequenceMatcher(None, written, spoken, autojunk=False).get_matching_blocks():
        if size >= 3:                      # ignore one or two words that happen to agree
            for k in range(size):
                at[a + k] = b + k
    times, latest = {}, 0.0
    for n, (start, end) in enumerate(spans, 1):
        hits = [i for i in range(start, end) if i in at]
        if end - start < 3 or len(hits) < max(3, (end - start) * 0.35):
            continue                       # not in the recording, or too different to be sure
        first = hits[0]
        sec = when[max(0, at[first] - min(first - start, 3))]   # a few misheard words at most
        if sec + 1 >= latest:
            times[n] = max(0, int(sec - 1))   # a breath early, so the first word is not clipped
            latest = sec
    return times


def word_times(blocks, words, starts):
    """{block number: [second for each word of the transcript]} for the blocks listed in starts."""
    spoken, when = [], []
    for w in words:
        for t in _norm(w["w"]):
            spoken.append(t)
            when.append(w["s"])
    written, spans = [], []
    for kind, text in blocks:
        start = len(written)
        if kind != "h":
            written.extend(_norm(text))
        spans.append((start, len(written)))
    at = {}
    for a, b, size in difflib.SequenceMatcher(None, written, spoken, autojunk=False).get_matching_blocks():
        if size >= 3:
            for k in range(size):
                at[a + k] = when[b + k]
    out, latest = {}, 0.0
    for n, (start, end) in enumerate(spans, 1):
        if n not in starts:
            continue
        known = [i for i in range(start, end) if i in at]
        if not known:
            continue
        row, j = [], 0
        for i in range(start, end):
            while j < len(known) and known[j] < i:
                j += 1
            if i in at:
                sec = at[i]
            else:                          # a word the captions have differently: place it between its neighbours
                lo = known[j - 1] if j else None
                hi = known[j] if j < len(known) else None
                if lo is None:
                    sec = at[hi] - 0.3 * (hi - i)
                elif hi is None:
                    sec = at[lo] + 0.3 * (i - lo)
                else:
                    sec = at[lo] + (at[hi] - at[lo]) * (i - lo) / (hi - lo)
            latest = max(latest, sec)
            row.append(round(latest, 2))
        out[n] = row
    return out


def apply(cfg, series_list):
    """Give each lesson that has captions m["times"] = {block number: seconds}."""
    projects = clipper_projects(cfg.get("clipper_folder"))
    lessons = 0
    for s in series_list:
        for m in s["sermons"]:
            if not m.get("blocks"):
                continue
            num = _lesson_number(m)
            saved = SAVED / f"{_slug(s['title'])}-{num}.json"
            text_key = hashlib.sha1(json.dumps([VERSION, m["blocks"]]).encode("utf-8")).hexdigest()
            old = None
            if saved.exists():
                try:
                    old = json.loads(saved.read_text(encoding="utf-8"))
                except ValueError:
                    pass
            src = projects.get((_slug(s["title"]), num))
            key = f"{_slug(s['title'])}-{num}"
            read_along = key in cfg.get("audio_lessons", []) and cfg.get("audio_base")
            stamp = int(src.stat().st_mtime) if src else None
            words = None
            if (old and old.get("text") == text_key and (not src or old.get("captions") == stamp)
                    and not (read_along and src and not old.get("words"))):
                times, words = old["times"], old.get("words")
            elif src:
                data = json.loads(src.read_text(encoding="utf-8"))
                times = align(m["blocks"], data.get("words") or [])
                if read_along:
                    words = word_times(m["blocks"], data.get("words") or [], times)
                SAVED.mkdir(exist_ok=True)
                saved.write_text(json.dumps({"text": text_key, "captions": stamp, "duration": data.get("duration"),
                                             "times": times, "words": words}), encoding="utf-8")
            else:
                continue                   # no captions, or the transcript changed since they were matched
            if times:
                m["times"] = {int(k): v for k, v in times.items()}
                lessons += 1
                if read_along and words:
                    m["words"] = {int(k): v for k, v in words.items()}
                    m["audio"] = cfg["audio_base"].rstrip("/") + "/" + key + ".mp3"
    if lessons:
        print(f"Click-to-play transcripts: {lessons} lesson(s).")
