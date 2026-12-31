"""Lesson descriptions. Drop the Word files (or the zip Google Drive gives you when you
download the "lesson descriptions" folder) into the descriptions folder, then publish.

In each document a lesson starts with a heading ending "| Lesson N"; the description is the
text under it, up to the "Lesson N in the ... series" line, the church links or CHAPTERS."""
import html
import io
import json
import re
import zipfile
from pathlib import Path

FOLDER = Path(__file__).resolve().parent / "descriptions"
STOP = re.compile(r"^(lesson \d+ (of \d+ )?in |twin cities grace fellowship:|more sermons:|beholding christ\b.*https?:|chapters$|taught by |#)", re.I)


def _key(title):
    return re.sub(r"[^a-z0-9]+", "", title.lower())


def _paragraphs(data):
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        xml = z.read("word/document.xml").decode("utf-8")
    for p in re.findall(r"<w:p[ >].*?</w:p>", xml, re.S):
        p = re.sub(r"<w:(br|cr)\b[^>]*/>", "<w:t>\n</w:t>", p)
        text = html.unescape("".join(re.findall(r"<w:t(?: [^>]*)?>(.*?)</w:t>", p, re.S)))
        yield from (line.strip() for line in text.split("\n") if line.strip())


def _documents():
    if not FOLDER.exists():
        return
    for f in sorted(FOLDER.rglob("*"), key=lambda x: (x.stat().st_mtime, x.name)):   # newest wins
        try:
            if f.suffix.lower() == ".docx" and not f.name.startswith("~"):
                yield f.name, list(_paragraphs(f.read_bytes()))
            elif f.suffix.lower() == ".zip":
                with zipfile.ZipFile(f) as z:
                    for n in z.namelist():
                        if n.lower().endswith(".docx"):
                            yield n.split("/")[-1], list(_paragraphs(z.read(n)))
        except (OSError, KeyError, zipfile.BadZipFile):
            print(f"  ! Could not read {f.name} in the descriptions folder")


def load():
    """{(series key, lesson number): [paragraphs]}; messages without a number are keyed by their title."""
    found = {}

    def keep(series, title, num, paras):
        if paras:
            found[(series, num) if num else ("title", _key(title))] = paras

    for name, lines in _documents():
        # the series is named by the document's first line, or by its file name
        series = _key(re.split(r"\s+[\u2013\u2014-]\s+Lesson Desc", Path(name).stem)[0])
        if lines and "|" not in lines[0]:
            series = _key(lines[0])
        title = num = paras = None
        collecting = False
        for line in lines:
            if "|" in line and len(line) < 180 and "http" not in line:        # a heading starts a new lesson
                if title:
                    keep(series, title, num, paras)
                head = re.search(r"\|\s*Lesson (\d+)\s*(?:\||$)", line)
                title, num, paras, collecting = line.split("|")[0].strip(), int(head[1]) if head else None, [], True
            elif title:
                of = re.match(r"lesson (\d+) (?:of \d+ )?in ", line, re.I)    # "Lesson 1 of 7 in The Family series"
                if of and not num:
                    num = int(of[1])
                if STOP.match(line) or line.lower().startswith("a standalone"):
                    collecting = False
                elif collecting:
                    paras.append(line)
        if title:
            keep(series, title, num, paras)
    return found


def _plain():
    """Reword descriptions so they only say what is taught. about-rewrites.json holds hand-written sentences;
    anything new that still names the teacher gets the name taken out."""
    try:
        known = json.loads((FOLDER.parent / "about-rewrites.json").read_text(encoding="utf-8-sig"))["sentences"]
    except (OSError, ValueError, KeyError):
        known = {}

    def one(s):
        if s in known:
            return known[s]
        s = re.sub(r"^In this (\w+ )?(lesson|sermon|message)( (of|from) [^,]+)?, ", "", s)
        s = re.sub(r"\b(Pastor Josh( Strelecki)?|Josh Strelecki|the pastor|Josh)\b", "the lesson", s)
        return s[:1].upper() + s[1:]

    return lambda paragraph: " ".join(one(s) for s in re.split(r"(?<=[.?!])\s+", paragraph))


def apply(series_list):
    found = load()
    used = set()
    plain = _plain()
    for s in series_list:
        for m in s["sermons"]:
            num = re.search(r"Lesson (\d+)", m["title"])
            key = (_key(s["title"]), int(num[1])) if num else None
            if key not in found:
                key = ("title", _key(re.sub(r"^Lesson \d+:?\s*", "", m["title"])))
            m["about"] = [plain(p) for p in found.get(key, [])]
            if m["about"]:
                used.add(key)
    if found:
        print(f"Lesson descriptions: {len(used)} added, {len(found) - len(used)} with no matching lesson.")
