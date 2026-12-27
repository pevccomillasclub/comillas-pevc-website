#!/usr/bin/env python3
"""The search of "Look it up": the text and a picture of every page of the courses and the deal reports.

    python3 -m pip install pymupdf pillow     # once
    python3 scripts/search_index.py           # reads again the PDFs that have changed
    python3 scripts/search_index.py lipton    # reads that one again, whatever has changed

Writes content/pages.json, which scripts/build.py turns into assets/search.json, and assets/search/<document>-<page>.webp
(960 px wide). Covers, section dividers, course maps and the pages about the Club, the team or the disclaimers are left out:
no names of analysts, nothing that answers no question.
"""
import json
import re
import sys
from pathlib import Path

import fitz
from PIL import Image

from content import ROOT, curly, search_docs

OUT = ROOT / "assets" / "search"
FILE = ROOT / "content" / "pages.json"
WIDTH = 960
SKIP = re.compile(r"(?i)^(disclaimers?|anal[yi]s\w+ team|forward.looking statements|map of the course|table of contents|contents|agenda|index|about us)\b"
                  r"|important disclosures|\b(board member|senior analyst)\b")
MAP = re.compile(r"(?i)map of the course|private equity modules")
TITLES = {"alter-domus-12": "Company Overview", "microsoft-activision-4": "Activision Blizzard"}   # where the largest letters are not the title
BULLET = re.compile(r"^[\s\u2022\u25cf\u25aa\u25a0\u25e6\u2023\u27a2\u2713\u2714\uf0a7\uf0b7\u00b7*\u2013\u2014-]+(?=\S)")
CLEAN = {"\u00a0": " ", "\u200b": "", "\u00ad": "", "\ufb01": "fi", "\ufb02": "fl", "\u2028": " ", "\t": " ", "\u2011": "-"}


def tidy(s):
    for a, b in CLEAN.items():
        s = s.replace(a, b)
    return re.sub(r"\s+", " ", s).strip()


def lines(page):
    """[y, x, size, block, text, middle] of every line that reads from left to right, in the order of the file."""
    out = []
    for b in page.get_text("dict")["blocks"]:
        for l in b.get("lines", []):
            t, end = "", None
            for s in l["spans"]:
                if s["flags"] & 1 and re.fullmatch(r"[\d,\s*]+", s["text"]):   # the number of a footnote
                    continue
                if end is not None and s["bbox"][0] - end > s["size"] * .13 and t[-1:].strip() and s["text"][:1].strip():
                    t += " "   # bold and plain words with no space written between them
                t, end = t + s["text"], s["bbox"][2]
            t = tidy(t)
            if t and abs(l["dir"][1]) < .1:
                out.append([l["bbox"][1], l["bbox"][0], max(s["size"] for s in l["spans"] if s["text"].strip()), b["number"], t, (l["bbox"][0] + l["bbox"][2]) / 2])
    return out


def title_of(ls, h):
    top = [l for l in ls if l[0] < h * .2 and l[2] >= 15 and re.search(r"[A-Za-z]{2}", l[4])]
    if not top:
        top = [l for l in ls if l[2] >= 18 and re.search(r"[A-Za-z]{3}", l[4])]
        if not top:
            return "", []
    big = max(l[2] for l in top)
    if min(l[0] for l in top) >= h * .2:   # a slide that is one sentence in large letters
        t = [l for l in top if l[2] >= big * .92]
        return " ".join(l[4] for l in t), t
    first = min((l for l in top if l[2] >= big * .92), key=lambda l: (l[0], l[1]))
    t = [l for l in top if l[2] >= big * .92 and abs(l[0] - first[0]) < big * 2.6 and l[3] == first[3]] or [first]
    t.sort(key=lambda l: (round(l[0] / 6), l[1]))
    return " ".join(l[4] for l in t), t


def paragraphs(ls):
    """Lines that belong together, joined. Loose labels (axes, small tables) go in runs separated by a dot."""
    out, now, dot = [], None, False
    for y, x, size, block, t, mid in ls:
        if re.fullmatch(r"[\u2022\u25cf\u25aa\u25a0\u25e6\u2023\u27a2\u2713\u2714\uf0a7\uf0b7\u00b7o-]", t):
            dot = True   # a bullet drawn on its own: what comes next is a new paragraph
            continue
        bullet = dot or bool(BULLET.match(t)) and not re.match(r"^[-\u2013\u2014]\s?[\d$\u20ac]", t)
        t, dot = BULLET.sub("", t) if bullet else t, False
        down = y - now["y"] if now else 0
        row = now and not bullet and now["b"] == block and abs(down) < size * .5
        near = now and (abs(x - now["x"]) < 3 or abs(mid - now["m"]) < 3)   # aligned to the left, or centered
        more = now and not bullet and abs(size - now["s"]) < 1.6 and 0 < down < size * (1.75 if now["b"] == block else 1.5) and (now["b"] == block or near)
        if row or more:
            now["t"] += ("" if now["t"].endswith("-") and not row else " ") + t
            now["y"] = y
        else:
            now = {"b": block, "y": y, "x": x, "m": mid, "s": size, "t": t}
            out.append(now)
    res, run = [], []
    for p in (q["t"] for q in out):
        if len(p) < 26 and not re.search(r"[.:;]$", p):
            if p not in run:
                run.append(p)
            continue
        if run:
            res.append(" \u00b7 ".join(run)); run = []
        res.append(p)
    if run:
        res.append(" \u00b7 ".join(run))
    return res


def read(page):
    ls = lines(page)
    title, used = title_of(ls, page.rect.height)
    rest = [l for l in ls if l not in used and not re.fullmatch(r"\d{1,3}", l[4])]
    text = paragraphs(rest)
    title = re.sub(r"\s*[\u2013\u2014]\s+", ": ", re.sub(r"^\d+ \| ", "", title)).strip(" :")
    slide = bool(used) and used[0][0] < 60 and used[0][2] < 32   # an ordinary slide, not a divider, even if all it has is a picture
    return title, text, slide


def main():
    again = set(sys.argv[1:])
    old = json.loads(FILE.read_text()) if FILE.exists() else {}
    new = {}
    OUT.mkdir(parents=True, exist_ok=True)
    for key, name, file, word, link in search_docs():
        size = (ROOT / file).stat().st_size
        if key in old and old[key]["bytes"] == size and key not in again:
            new[key] = old[key]
            continue
        pdf, pages = fitz.open(ROOT / file), []
        new[key] = {"bytes": size, "pages": pages}
        for i, p in enumerate(pdf, 1):
            title, text, slide = read(p)
            whole = " ".join(text)
            title = TITLES.get(f"{key}-{i}", title)
            if i == 1 or not title or (word == "Slide" and title.isupper()) or (len(whole) < 40 and not (slide and word == "Page")) or SKIP.search(title) or SKIP.search(whole[:4000]) or MAP.search(whole[:80]):
                continue
            pages.append([i, curly(title), "\n".join(curly(t) for t in text)])
            z = 1920 / p.rect.width
            x = p.get_pixmap(matrix=fitz.Matrix(z, z), alpha=False)
            im = Image.frombytes("RGB", (x.width, x.height), x.samples).resize((WIDTH, round(WIDTH * p.rect.height / p.rect.width)), Image.LANCZOS)
            im.save(OUT / f"{key}-{i}.webp", quality=55, method=6)
        print(f"{key}: {len(pages)} of {len(pdf)} pages")
    FILE.write_text("{\n" + ",\n".join(
        f'{json.dumps(k)}: {{"bytes": {d["bytes"]}, "pages": [\n' + ",\n".join(json.dumps(p, ensure_ascii=False) for p in d["pages"]) + "\n]}" for k, d in new.items()) + "\n}\n")
    want = {f"{k}-{p[0]}.webp" for k, d in new.items() for p in d["pages"]}
    for f in sorted(OUT.glob("*.webp")):
        if f.name not in want:
            print("not used any more, can be deleted:", f.relative_to(ROOT))
    print(sum(len(d["pages"]) for d in new.values()), "pages. Now: python3 scripts/build.py")


if __name__ == "__main__":
    main()
