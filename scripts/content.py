"""Turns content/library.json into the lists of the site (reports, courses, external documents).

index.html holds <!-- GEN:name --> ... <!-- /GEN:name --> blocks; build.py replaces what is
between the marks. To add a report: put the PDF in resources/, its photo in assets/reports/
(<id>.webp, 480 px high, and <id>@2x.webp, 960 px high), add one entry to content/library.json
and run python3 scripts/build.py. Counts update by themselves.
"""
import hashlib
import html
import json
import re
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
e = lambda s: html.escape(str(s), quote=True)
url = lambda f: quote(f, safe="/(),'!")


def links(file, title, extra=""):
    u, t = url(file), e(title)
    return (f'<p class="acts"><a class="tlink" href="{u}" target="_blank" rel="noopener" aria-label="View {t}">View</a>'
            f'<a class="tlink" href="{u}" download aria-label="Download {t} (PDF)">Download</a>{extra}</p>')


def photo(r, alt=False, lazy=True):
    h = 480
    w = round(h * r["ar"])
    a = e(r["alt"]) if alt else ""
    lz = ' loading="lazy"' if lazy else ""
    return (f'<img src="assets/reports/{r["id"]}.webp" srcset="assets/reports/{r["id"]}.webp 1x, assets/reports/{r["id"]}@2x.webp 2x" '
            f'width="{w}" height="{h}" alt="{a}"{lz} decoding="async" draggable="false">')


def strip(L):
    out = []
    for r in L["reports"]:
        u = url(r["file"])
        out.append(
            f'<li class="rep" style="--ar:{r["ar"]}">'
            f'<a class="rep-ph" href="{u}" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true" draggable="false">{photo(r)}</a>'
            f'<div class="rep-tx"><h3>{e(r["title"])}</h3><p class="rep-d">{e(r["desc"])}</p>'
            f'<p class="rep-m">{e(r["year"])}, {r["pages"]} pages</p>{links(r["file"], r["title"])}</div></li>')
    return "\n".join(out)


def reports(L):
    rows, plates, year = [], [], None
    for i, r in enumerate(L["reports"]):
        if r["year"] != year:
            year = r["year"]
            rows.append(f'<h2 class="list-y">Academic year {e(year)}</h2>')
        rows.append(
            f'<article class="row" data-row="{i}"><div class="row-ph">{photo(r)}</div>'
            f'<h3>{e(r["title"])}</h3><p class="row-d">{e(r["desc"])}</p>'
            f'<div class="row-f"><p class="row-m">{r["pages"]} pages</p>{links(r["file"], r["title"])}</div></article>')
        plates.append(f'<div class="plate{" on" if i == 0 else ""}" data-plate="{i}">{photo(r, alt=True)}</div>')
    return ('<div class="list" data-list><div class="list-rows">' + "\n".join(rows) +
            '</div><div class="list-side"><div class="plates" aria-hidden="true">' + "\n".join(plates) + "</div></div></div>")


def course(L, c):
    rows, plates = [], []
    for i, s in enumerate(L["courses"][c]):
        pdf = s["files"][0]
        xl = [f for f in s["files"] if f.endswith(".xlsx")]
        extra = f'<a class="tlink" href="{url(xl[0])}" download aria-label="Download the Excel model of {e(s["title"])}">Excel model</a>' if xl else ""
        n = s["n"].lstrip("0") if not s["n"].startswith("0.") else "0"
        rows.append(
            f'<article class="row row-n" data-row="{i}"><span class="row-num">{e(n)}</span><div>'
            f'<div class="row-ph sl"><img src="assets/slides/{s["slides"][1]}.webp" width="1120" height="630" alt="" loading="lazy" decoding="async"></div>'
            f'<h3>{e(s["title"])}</h3><p class="row-d">{e(s["desc"])}</p>'
            f'<div class="row-f"><p class="row-m">{s["pages"][0]} slides</p>{links(pdf, s["title"], extra)}</div></div></article>')
        src = "src" if i == 0 else "data-src"
        first = ['class="on" ', ""]
        imgs = "".join(
            f'<img {first[min(k, 1)]}{src}="assets/slides/{x}.webp" width="1120" height="630" alt="" decoding="async">'
            for k, x in enumerate(s["slides"]))
        plates.append(f'<div class="plate sl{" on" if i == 0 else ""}" data-plate="{i}">{imgs}</div>')
    return ('<div class="list list-course" data-list><div class="list-rows">' + "\n".join(rows) +
            '</div><div class="list-side"><div class="plates sl" aria-hidden="true">' + "\n".join(plates) + "</div></div></div>")


def topics(L):
    """Topics of the Deal Analyst Program, each beside something the Club has already made."""
    by = {r["id"]: r for r in L["reports"]}
    bank = {q["id"]: q for q in json.loads((ROOT / "tools/purple-institute/data/questions.json").read_text())["questions"]}
    rows, plates = [], []
    for i, t in enumerate(L["topics"]):
        if "example" in t:
            r = by[t["example"]]
            plate = photo(r, alt=True)
            small = f'<div class="row-ph">{photo(r)}</div>'
            more = f'For example, <a class="tlink" href="{url(r["file"])}" target="_blank" rel="noopener">{e(r["title"])}</a>'
        else:
            plate = (f'<div class="cover"><p>{e(bank[t["question"]]["question"])}</p><span>Purple Institute, question bank</span></div>')
            small = f'<div class="row-ph">{plate}</div>'
            more = 'Practice in the <a class="tlink" href="tools/purple-institute/" target="_blank" rel="noopener noreferrer">Purple Institute</a>'
        rows.append(f'<article class="row" data-row="{i}">{small}<h3>{e(t["title"])}</h3><p class="row-d">{e(t["desc"])}</p><p class="row-x">{more}</p></article>')
        plates.append(f'<div class="plate{" on" if i == 0 else ""}" data-plate="{i}">{plate}</div>')
    return ('<div class="list" data-list><div class="list-rows">' + "\n".join(rows) +
            '</div><div class="list-side"><div class="plates" aria-hidden="true">' + "\n".join(plates) + "</div></div></div>")


def shelf(groups):
    out = []
    for g in groups:
        items = []
        for d in g["items"]:
            u, (w, h) = url(d["file"]), d["size"]
            by = e(d["by"]) + (f', {e(d["date"])}' if d["date"] else "")
            items.append(
                f'<li class="doc"><a class="doc-c" href="{u}" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true">'
                f'<img src="assets/covers/{d["cover"]}.webp" width="{w}" height="{h}" alt="" loading="lazy" decoding="async"></a>'
                f'<div class="doc-t"><h3>{e(d["title"])}</h3><p class="doc-by">{by}</p><p class="doc-d">{e(d["desc"])}</p>'
                f'<div class="row-f"><p class="row-m">{d["pages"]} pages</p>{links(d["file"], d["title"])}</div></div></li>')
        out.append(f'<section class="shelf"><h2>{e(g["group"])}</h2><ul>' + "\n".join(items) + "</ul></section>")
    return "\n".join(out)


def folder(groups, picks):
    by = {d["cover"]: d for g in groups for d in g["items"]}
    return "".join(
        f'<img src="assets/covers/{c}.webp" width="{by[c]["size"][0]}" height="{by[c]["size"][1]}" alt="" loading="lazy" decoding="async">'
        for c in picks)


def quiz(L):
    """The taster questions are read from the Purple Institute bank, so they can never differ from it."""
    bank = {q["id"]: q for q in json.loads((ROOT / "tools/purple-institute/data/questions.json").read_text())["questions"]}
    out = []
    for i in L["quiz"]:
        q = bank[i]
        o = sorted(q["options"], key=lambda s: hashlib.sha256(f"{i}{s}".encode()).hexdigest())
        out.append({"q": q["question"], "o": o, "a": o.index(q["answer"]), "x": q["explanation"]})
    return json.dumps(out, ensure_ascii=False).replace("<", "\\u003c")


def blocks():
    L = json.loads((ROOT / "content" / "library.json").read_text())
    n = lambda gs: sum(len(g["items"]) for g in gs)
    words = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
             "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"]
    w = lambda k: words[k] if k < len(words) else str(k)
    pages = lambda c: sum(s["pages"][0] for s in L["courses"][c])
    models = lambda c: sum(f.endswith(".xlsx") for s in L["courses"][c] for f in s["files"])
    return {
        "strip": strip(L), "reports": reports(L), "topics": topics(L), "pm101": course(L, "pm101"), "vc201": course(L, "vc201"),
        "quiz": quiz(L), "industry": shelf(L["industry"]), "specialized": shelf(L["specialized"]),
        "folder-industry": folder(L["industry"], ["private-credit-bcg", "pe-report-2025-mckinsey", "pe-report-2026-bain", "pe-report-2026-mckinsey"]),
        "folder-specialized": folder(L["specialized"], ["pe-private-equity-101", "vc-corporate-venture-capital", "vc-raising-funding", "vc-how-venture-capital-works"]),
        "n-reports": str(len(L["reports"])), "w-reports": w(len(L["reports"])).capitalize(),
        "n-industry": str(n(L["industry"])), "n-specialized": str(n(L["specialized"])), "n-library": str(n(L["industry"]) + n(L["specialized"])),
        "s-pm101": str(pages("pm101")), "s-vc201": str(pages("vc201")), "x-vc201": w(models("vc201")),
    }


def fill(page):
    B = blocks()
    used = set()

    def sub(m):
        used.add(m.group(1))
        if m.group(1) not in B:
            raise SystemExit(f"Unknown GEN block: {m.group(1)}")
        return f"<!-- GEN:{m.group(1)} -->{B[m.group(1)]}<!-- /GEN:{m.group(1)} -->"

    page = re.sub(r"<!-- GEN:([a-z0-9-]+) -->.*?<!-- /GEN:\1 -->", sub, page, flags=re.S)
    return re.sub(r'(<script type="application/json" id="quiz-data">).*?(</script>)', lambda m: m.group(1) + B["quiz"] + m.group(2), page, flags=re.S)


def check():
    """Every file named in library.json must exist."""
    L = json.loads((ROOT / "content" / "library.json").read_text())
    need = [r["file"] for r in L["reports"]]
    need += [f"assets/reports/{r['id']}{x}.webp" for r in L["reports"] for x in ("", "@2x")]
    need += [f for c in L["courses"].values() for s in c for f in s["files"] + [f"assets/slides/{x}.webp" for x in s["slides"]]]
    need += [x for g in L["industry"] + L["specialized"] for d in g["items"] for x in (d["file"], f"assets/covers/{d['cover']}.webp")]
    return [f for f in need if not (ROOT / f).exists()]
