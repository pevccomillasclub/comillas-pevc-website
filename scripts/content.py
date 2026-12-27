"""Turns content/library.json (reports, courses, external documents) and content/club.json (events, intake) into the lists of the site.

index.html holds <!-- GEN:name --> ... <!-- /GEN:name --> blocks; build.py replaces what is
between the marks. To add a report: put the PDF in resources/, its photo in assets/reports/
(<id>.webp, 480 px high, and <id>@2x.webp, 960 px high), add one entry to content/library.json
and run python3 scripts/build.py. Counts update by themselves, and the report gets a page of
its own (see report_page below and README.md). To add an event, or to open or close the
applications, edit content/club.json and run the same command.
"""
import hashlib
import html
import json
import re
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
def curly(s):
    """Straight apostrophes and quotation marks as a printer would set them: don’t, ‘DPI’."""
    return re.sub(r"(^|[\s(\[\"“])'(?=\w)", r"\1‘", str(s)).replace("'", "’")


e = lambda s: html.escape(curly(s), quote=True)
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


def title(r):
    """The title of a report. Take-Private and Mid-Market never break at their hyphen."""
    return whole(r["title"])


def whole(t):
    return re.sub(r"[^\s]+-[^\s]+", r'<span class="nb">\g<0></span>', e(t))


def page_of(r):
    """The address of a report's own page."""
    return f'/resources/analyst_insights/{r["id"]}/'


def strip(L):
    out = []
    for r in L["reports"]:
        u = page_of(r)
        out.append(
            f'<li class="rep" style="--ar:{r["ar"]}">'
            f'<a class="rep-ph" data-photo="{r["id"]}" href="{u}" tabindex="-1" aria-hidden="true" draggable="false">{photo(r)}</a>'
            f'<div class="rep-tx"><h3><a href="{u}" draggable="false">{title(r)}</a></h3><p class="rep-d">{e(r["desc"])}</p>'
            f'<p class="rep-m">{e(r["year"])}, {r["pages"]} pages</p>{links(r["file"], r["title"])}</div></li>')
    return "\n".join(out)


def reports(L):
    rows, plates, year = [], [], None
    for i, r in enumerate(L["reports"]):
        if r["year"] != year:
            year = r["year"]
            rows.append(f'<h2 class="list-y">Academic year {e(year)}</h2>')
        rows.append(
            f'<article class="row" data-row="{i}"><a class="row-ph" data-photo="{r["id"]}" href="{page_of(r)}" tabindex="-1" aria-hidden="true">{photo(r)}</a>'
            f'<h3><a href="{page_of(r)}">{title(r)}</a></h3><p class="row-d">{e(r["desc"])}</p>'
            f'<div class="row-f"><p class="row-m">{r["pages"]} pages</p>{links(r["file"], r["title"])}</div></article>')
        plates.append(f'<a class="plate{" on" if i == 0 else ""}" data-plate="{i}" data-photo="{r["id"]}" href="{page_of(r)}" tabindex="-1">{photo(r, alt=True)}</a>')
    return ('<div class="list" data-list><div class="list-rows">' + "\n".join(rows) +
            '</div><div class="list-side"><div class="plates" aria-hidden="true">' + "\n".join(plates) + "</div></div></div>")


def paid(L):
    """Analyst Insights: what each buyer paid, as a multiple of EBITDA. The columns are the photographs of the reports."""
    R = sorted((r for r in L["reports"] if r.get("paid")), key=lambda r: r["paid"]["x"])
    out = []
    for k, r in enumerate(R):
        p, to, x = r["paid"], page_of(r), f'{r["paid"]["x"]:g}x'
        out.append(
            f'<li style="--x:{p["x"]};--k:{k}"><a class="paid-c" href="{to}" tabindex="-1" aria-hidden="true"><b>{x}</b>'
            f'<span class="paid-p" data-photo="{r["id"]}" style="--at:{p["at"]}">{photo(r)}</span></a>'
            f'<h3><a href="{to}">{e(r["title"].partition(":")[0])}</a></h3>'
            f'<p><span><span class="sr-only">{x} EBITDA, </span>{e(p["by"])}, {p["year"]}</span> '
            f'<a class="tlink" href="{url(r["file"])}#page={p["page"]}" target="_blank" rel="noopener" aria-label="{x}, page {p["page"]} of the report">Page {p["page"]}</a></p></li>')
    return f'<ol style="--max:{R[-1]["paid"]["x"]}">' + "\n".join(out) + "</ol>"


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
            small = f'<div class="row-ph" data-photo="{r["id"]}">{photo(r)}</div>'
            more = f'For example, <a class="tlink" href="{page_of(r)}">{title(r)}</a>'
        else:
            plate = (f'<div class="cover"><p>{e(bank[t["question"]]["question"])}</p><span>Purple Institute, question bank</span></div>')
            small = f'<div class="row-ph">{plate}</div>'
            more = 'Practice in the <a class="tlink" href="tools/purple-institute/" target="_blank" rel="noopener noreferrer">Purple Institute</a>'
        rows.append(f'<article class="row" data-row="{i}">{small}<h3>{e(t["title"])}</h3><p class="row-d">{e(t["desc"])}</p><p class="row-x">{more}</p></article>')
        same = f' data-photo="{t["example"]}"' if "example" in t else ""
        plates.append(f'<div class="plate{" on" if i == 0 else ""}" data-plate="{i}"{same}>{plate}</div>')
    return ('<div class="list" data-list><div class="list-rows">' + "\n".join(rows) +
            '</div><div class="list-side"><div class="plates" aria-hidden="true">' + "\n".join(plates) + "</div></div></div>")


def latest(L):
    """The three most recent reports, on the Home page."""
    out = []
    for r in L["reports"][:3]:
        u = page_of(r)
        out.append(f'<li><a class="work-p" data-photo="{r["id"]}" href="{u}" tabindex="-1" aria-hidden="true">{photo(r)}</a>'
                   f'<h3><a href="{u}">{title(r)}</a></h3>{links(r["file"], r["title"])}</li>')
    return '<ul class="work-l">' + "\n".join(out) + "</ul>"


MONTHS = "January February March April May June July August September October November December".split()


def events(C):
    years = {}
    for v in C["events"]:
        years.setdefault(v["date"][:4], []).append(v)
    out = []
    for i, (y, vs) in enumerate(years.items()):
        rows = "\n".join(f'<li><h4>{e(v["who"]).replace("J.P. ", "J.P.&nbsp;")}</h4><p>{e(v["what"])}</p><time datetime="{e(v["date"])}">{MONTHS[int(v["date"][5:7]) - 1]}</time></li>' for v in vs)
        out.append(f'<div class="ev-y"><h3>{y}</h3><ol>{rows}</ol></div>')
    old = "".join(out[1:])
    ys = list(years)[1:]
    label = " and ".join([", ".join(ys[:-1]), ys[-1]]) if len(ys) > 1 else "".join(ys)
    return out[0] + (f'<details class="ev-old"><summary class="btn btn-line"><span class="ev-more">Show {label}</span><span class="ev-less">Hide {label}</span></summary>{old}</details>' if old else "")


WHATSAPP = "https://chat.whatsapp.com/HLazwxHRJiKKeSJCA5w662?s=cl&p=i&ilr=0"


def intake(C, id, home=False):
    """When applications open: set "open" to true, and give the form's address and a note with the deadline."""
    k = C["intake"]
    if k["open"]:
        head = "Applications are <em>open.</em>"
        text = e(k["note"])
        main = f'<a class="btn btn-w" href="{e(k["form"])}" target="_blank" rel="noopener noreferrer">Apply now</a>'
    else:
        head = f'The next intake opens in <em>{e(k["next"]).replace(" ", "&nbsp;")}.</em>'
        text = f'Applications for {e(k["last"])} are closed. We announce the next window in our WhatsApp group.'
        main = f'<a class="btn btn-w" href="{WHATSAPP}" target="_blank" rel="noopener noreferrer">Get notified on WhatsApp</a>'
    more = '<a class="tlink" href="/deal-analyst/" data-view="deal-analyst" data-to="da-application-section">How to apply</a>' if home else ""
    return (f'<section class="intake" aria-labelledby="{id}"><div class="wrap"><h2 id="{id}">{head}</h2><p>{text}</p>'
            f'<div class="intake-a">{main}{more}</div></div></section>')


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
        out.append({"q": curly(q["question"]), "o": [curly(x) for x in o], "a": o.index(q["answer"]), "x": curly(q["explanation"])})
    return json.dumps(out, ensure_ascii=False).replace("<", "\\u003c")


def terms(L):
    """content/lookup.json: each term, the slide that explains it and other places to read about it.

    Definitions come from the Purple Institute glossary ("glossary": id) or, when it has none, from "text".
    Places are [document, page]: "pm101 2.6" is a session, "txu" a deal report, "VC Term Sheet Guide.pdf" a file of the library.
    """
    T = json.loads((ROOT / "content" / "lookup.json").read_text())["terms"]
    G = {g["id"]: g for g in json.loads((ROOT / "tools/purple-institute/data/glossary.json").read_text())["terms"]}
    course = {"pm101": "Private Markets 101", "vc201": "Venture Capital 201"}
    docs = {f"{c} {s['n']}": (f"{course[c]}: {s['title']}", s["files"][0], "Slide", s["pages"][0], f"{c}-{'intro' if s['n'] == '0.1' else s['n'].replace('.', '')}")
            for c in L["courses"] for s in L["courses"][c]}
    docs.update({r["id"]: (r["title"], r["file"], "Page", r["pages"], r["id"]) for r in L["reports"]})
    docs.update({d["file"].split("/")[-1]: (d["title"], d["file"], "Page", d.get("pages"), "")
                 for g in L["industry"] + L["specialized"] for d in g["items"]})
    used, out = [], []
    for t in T:
        places = {}
        for k, p in [t["slide"]] + t["also"]:
            if k not in docs or p < 1 or (docs[k][3] and p > docs[k][3]):
                raise SystemExit(f"content/lookup.json, {t['id']}: there is no page {p} in {k}")
            if k not in used:
                used.append(k)
            places.setdefault(used.index(k), []).append(p)
        g = t.get("glossary")
        ask = re.sub(r"^(an?|the) ", lambda m: m.group(1) + "\u00a0", curly(t["ask"]))   # the article stays with its noun
        out.append({"q": ["are" if t.get("are") else "is", ask], "d": curly(G[g]["definition"] if g else t["text"]),
                    "g": g or 0, "i": f"{docs[t['slide'][0]][4]}-{t['slide'][1]}", "m": t["slide"][1],
                    "p": [[k, sorted(set(v))] for k, v in places.items()], "n": curly(t["name"]), "id": t["id"]})
    return {"docs": [[curly(docs[k][0]), url(docs[k][1]), docs[k][2]] for k in used], "terms": out}


FIRST_TERM = "j-curve"   # the one on show when the page opens


def term_index(D):
    out, letter = [], ""
    for i, t in enumerate(D["terms"]):
        first = t["n"][0].upper()
        mark = f' data-l="{first}"' if first != letter else ""
        letter = first
        now = ' aria-current="true"' if t["id"] == FIRST_TERM else ""
        gl = f"#glossary/{t['g']}" if t["g"] else "#glossary"
        out.append(f'<li{mark}><a href="tools/purple-institute/{gl}" data-term="{i}"{now}>{html.escape(t["n"])}</a></li>')
    return "\n".join(out)


def term_card(D):
    """The same markup is written by showTerm() in index.html when another term is chosen."""
    t = next(x for x in D["terms"] if x["id"] == FIRST_TERM)
    x = html.escape
    at = lambda k, n: x(f'{D["docs"][k][1]}#page={n}')
    d0, n0 = D["docs"][t["p"][0][0]], t["m"]

    def where(k, v):   # Slide 9, Slides 20 and 21, Pages 5, 7 and 12
        return D["docs"][k][2] + ("s" if v[1:] else "") + " " + ", ".join(map(str, v[:-1])) + (" and " if v[1:] else "") + str(v[-1])

    options = "".join(f'<option{" selected" if o is t else ""}>{x(o["n"])}</option>' for o in D["terms"])
    rows = "".join(f'<li><a href="{at(k, v[0])}" target="_blank" rel="noopener"><span>{x(D["docs"][k][0])}</span><b>{where(k, v)}</b></a></li>' for k, v in t["p"])
    if t["g"]:
        rows += f'<li><a href="tools/purple-institute/#glossary/{t["g"]}" target="_blank" rel="noopener"><span>Purple Institute: glossary</span><b>Example</b></a></li>'
    return (f'<label class="term-c"><span class="sr-only">Choose a term</span><select id="term-s">{options}</select></label>'
            f'<a class="term-f" id="term-f" href="{at(t["p"][0][0], n0)}" target="_blank" rel="noopener" aria-label="Open {d0[2].lower()} {n0} of {x(d0[0])}">'
            f'<img src="assets/slides/{t["i"]}.webp" width="1120" height="630" alt="" loading="lazy" decoding="async"></a>'
            f'<div class="term-h"><h3 class="term-q">What <span id="term-v">{t["q"][0]}</span> <em id="term-q">{x(t["q"][1])}</em>?</h3>'
            '<span class="arrows"><button type="button" class="arrow" data-step="-1" aria-label="Previous term"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg></button>'
            '<button type="button" class="arrow" data-step="1" aria-label="Next term"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></button></span></div>'
            f'<div class="term-t" id="term-t" aria-live="polite"><p id="term-d">{x(t["d"])}</p><ul id="term-p">{rows}</ul></div>')


ARROWS = ('<span class="arrows"><button type="button" class="arrow" data-strip="-1" aria-label="Previous pages"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg></button>'
          '<button type="button" class="arrow" data-strip="1" aria-label="More pages"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></button></span>')


def split_title(r):
    """TXU: The $44bn Buyout That Went Bankrupt -> the second half in italics, on a line of its own."""
    a, _, b = r["title"].partition(": ")
    return f"{whole(a)}: <em>{whole(b)}.</em>" if b else f"<em>{whole(a)}.</em>"


def report_page(L, r):
    """What the page of a report shows. "finding", "figures", "inside" and "terms" are optional: without them the page is shorter."""
    u, t = url(r["file"]), e(r["title"])
    at = lambda n: f'href="{u}#page={n}" target="_blank" rel="noopener"'
    out = [
        f'<div id="view-report" class="view-container active pg pg-b rp" data-path="{page_of(r)}">',
        '<div class="wrap rp-h"><div class="rp-t">'
        '<p class="back"><a class="tlink tl-back" href="/resources/analyst_insights/" data-view="analyst-insights">Analyst Insights</a></p>'
        f'<h1>{split_title(r)}</h1><p class="lead">{e(r["desc"])}</p>'
        f'<p class="rp-m">Academic year {e(r["year"])}, {r["pages"]} pages</p>'
        f'<div class="rp-a"><a class="btn" href="{u}" target="_blank" rel="noopener">View the report</a>'
        f'<a class="btn btn-line" href="{u}" download aria-label="Download {t} (PDF)">Download</a>'
        '<button type="button" class="tlink" id="rp-share" hidden>Copy link</button></div></div>'
        f'<div class="rp-ph" style="--ar:{r["ar"]}{";--top:%dpx" % r["max"] if r.get("max") else ""}"><img src="assets/reports/{r["id"]}@2x.webp" width="{round(960 * r["ar"])}" height="960" alt="{e(r["alt"])}" fetchpriority="high" decoding="async"></div></div>']
    if r.get("finding"):
        figs = "".join(f'<li><a {at(p)}><b>{e(n)}</b><span>{e(x)}</span><i>Page {p}</i></a></li>' for n, x, p in r.get("figures", []))
        out.append('<section class="wrap rp-f" aria-labelledby="rp-f-h" data-rv>'
                   f'<div><h2 class="h-sec" id="rp-f-h">What the team found</h2><p class="rp-find">{e(r["finding"])}</p></div>'
                   + (f'<ul class="rp-fig">{figs}</ul>' if figs else "") + '</section>')
    if r.get("inside"):
        pages = "\n".join(
            f'<li class="rep leaf"><a class="rep-ph" {at(p)} draggable="false" aria-label="{e(x)}: open page {p}">'
            f'<img src="assets/pages/{r["id"]}-{p}.webp" srcset="assets/pages/{r["id"]}-{p}.webp 800w, assets/pages/{r["id"]}-{p}@2x.webp 1600w" '
            f'sizes="(max-width: 760px) 86vw, min(66vw, 1000px)" width="1600" height="900" alt="" loading="lazy" decoding="async" draggable="false"></a>'
            f'<p class="rep-tx leaf-c"><b>{e(x)}</b><span>Page {p}</span></p></li>' for p, x in r["inside"])
        out.append('<section class="rp-in" aria-labelledby="rp-in-h">'
                   f'<div class="wrap sec-head"><h2 class="h-sec" id="rp-in-h">Inside the report</h2>{ARROWS}</div>'
                   f'<div class="strip" id="strip" role="region" aria-label="Pages of the report, scrolls sideways" tabindex="0"><ul>{pages}</ul></div>'
                   '<div class="wrap"><div class="rail" id="strip-rail" aria-hidden="true"><i></i></div></div></section>')
    if r.get("terms"):
        D = {x["id"]: x for x in terms(L)["terms"]}
        words = "".join(f'<details><summary>{html.escape(D[k]["n"])}</summary><p>{html.escape(D[k]["d"])} <a class="tlink" {at(p)}>In the report: page {p}</a></p></details>' for k, p in r["terms"])
        out.append('<section class="wrap rp-w" aria-labelledby="rp-w-h">'
                   '<div><h2 class="h-sec" id="rp-w-h">Terms to know first</h2>'
                   f'<p class="rp-wm"><a class="tlink" href="/resources/#terms" data-view="resources" data-to="terms">Look up all {len(D)} terms</a></p></div>'
                   f'<div class="rp-wl">{words}</div></section>')
    all_ = L["reports"]
    n = all_[(all_.index(r) + 1) % len(all_)]
    out.append(f'<section class="rp-n" aria-label="Next report"><a class="rp-np" data-photo="{n["id"]}" href="{page_of(n)}" style="--ar:{n["ar"]}" tabindex="-1" aria-hidden="true">{photo(n)}</a>'
               f'<div><p>Next report</p><h2><a href="{page_of(n)}">{title(n)}</a></h2>'
               f'<p><a class="tlink" href="/resources/analyst_insights/" data-view="analyst-insights">See all {len(all_)}</a></p></div></section>')
    out.append('<div class="wrap"><p class="fine">Prepared by students from public sources, for academic purposes only. Nothing here is investment advice: see the '
               '<a href="/legal/" data-view="legal">legal notice</a>.</p></div></div>')
    return "\n".join(out)


def blocks():
    L = json.loads((ROOT / "content" / "library.json").read_text())
    C = json.loads((ROOT / "content" / "club.json").read_text())
    P = json.loads((ROOT / "content" / "pages.json").read_text())
    D = terms(L)
    n = lambda gs: sum(len(g["items"]) for g in gs)
    words = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
             "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"]
    w = lambda k: words[k] if k < len(words) else str(k)
    pages = lambda c: sum(s["pages"][0] for s in L["courses"][c])
    models = lambda c: sum(f.endswith(".xlsx") for s in L["courses"][c] for f in s["files"])
    return {
        "strip": strip(L), "reports": reports(L), "paid": paid(L), "topics": topics(L), "latest": latest(L), "events": events(C),
        "intake": intake(C, "intake-h"), "intake-home": intake(C, "intake-home-h", home=True), "pm101": course(L, "pm101"), "vc201": course(L, "vc201"),
        "terms": term_index(D), "term": term_card(D), "n-terms": str(len(D["terms"])), "n-pages": str(sum(len(d["pages"]) for d in P.values())), "quiz": quiz(L), "industry": shelf(L["industry"]), "specialized": shelf(L["specialized"]),
        "folder-industry": folder(L["industry"], ["private-credit-bcg", "pe-report-2025-mckinsey", "pe-report-2026-bain", "pe-report-2026-mckinsey"]),
        "folder-specialized": folder(L["specialized"], ["pe-private-equity-101", "vc-corporate-venture-capital", "vc-raising-funding", "vc-how-venture-capital-works"]),
        "n-reports": str(len(L["reports"])), "w-reports": w(len(L["reports"])).capitalize(),
        "n-industry": str(n(L["industry"])), "n-specialized": str(n(L["specialized"])), "n-library": str(n(L["industry"]) + n(L["specialized"])),
        "s-pm101": str(pages("pm101")), "s-vc201": str(pages("vc201")), "x-vc201": w(models("vc201")),
    }


def search_docs():
    """What the search of "Look it up" reads: [key, name, file, what its pages are called, where it is on the site]."""
    L = json.loads((ROOT / "content" / "library.json").read_text())
    course = {"pm101": ("Private Markets 101", "/resources/private_markets_101/"), "vc201": ("Venture Capital 201", "/resources/venture_capital_201/")}
    out = [[f"{c}-{'intro' if s['n'] == '0.1' else s['n'].replace('.', '')}", f"{course[c][0]}: {curly(s['title'])}", s["files"][0], "Slide", course[c][1]]
           for c in L["courses"] for s in L["courses"][c]]
    return out + [[r["id"], curly(r["title"]), r["file"], "Page", page_of(r)] for r in L["reports"]]


def lookup_file():
    """assets/lookup.json, read by the page when "Look it up" comes near."""
    D = terms(json.loads((ROOT / "content" / "library.json").read_text()))
    D["terms"] = [{k: v for k, v in t.items() if k not in ("id", "n")} for t in D["terms"]]
    return json.dumps(D, ensure_ascii=False, separators=(",", ":"))


def search_file():
    """assets/search.json, read by the page when somebody goes to the search of "Look it up"."""
    L = json.loads((ROOT / "content" / "library.json").read_text())
    P = json.loads((ROOT / "content" / "pages.json").read_text())
    docs, pages = [], []
    for key, name, file, word, link in search_docs():
        pages += [[len(docs)] + p for p in P[key]["pages"]]
        docs.append([name, url(file), word, link, key])
    T = terms(L)["terms"]
    G = json.loads((ROOT / "tools/purple-institute/data/glossary.json").read_text())["terms"]
    used = {t["g"] for t in T}
    words = [[t["n"], t["d"], i, t["g"]] for i, t in enumerate(T)] + [[curly(g["term"]), curly(g["definition"]), -1, g["id"]] for g in G if g["id"] not in used]
    books = [[curly(d["title"]), curly(d["by"]), url(d["file"]), curly(d["desc"])] for g in L["industry"] + L["specialized"] for d in g["items"]]
    return json.dumps({"docs": docs, "pages": pages, "words": words, "books": books}, ensure_ascii=False, separators=(",", ":"))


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
    known = {t["id"] for t in terms(L)["terms"]}
    for r in L["reports"]:
        need += [f"assets/pages/{r['id']}-{p}{x}.webp" for p, _ in r.get("inside", []) for x in ("", "@2x")]   # scripts/report_pictures.py
        for p in [f[2] for f in r.get("figures", [])] + [i[0] for i in r.get("inside", [])] + [t[1] for t in r.get("terms", [])] + ([r["paid"]["page"]] if r.get("paid") else []):
            if not 1 <= p <= r["pages"]:
                raise SystemExit(f"content/library.json, {r['id']}: there is no page {p}")
        for t, _ in r.get("terms", []):
            if t not in known:
                raise SystemExit(f"content/library.json, {r['id']}: {t} is not a term of content/lookup.json")
    P = json.loads((ROOT / "content" / "pages.json").read_text())   # scripts/search_index.py
    for key, _, file, _, _ in search_docs():
        if (ROOT / file).exists() and (key not in P or P[key]["bytes"] != (ROOT / file).stat().st_size):
            raise SystemExit(f"{file} is new or has changed. For the search to know it: python3 scripts/search_index.py")
        need += [f"assets/search/{key}-{p[0]}.webp" for p in P.get(key, {}).get("pages", [])]
    need += [f for c in L["courses"].values() for s in c for f in s["files"] + [f"assets/slides/{x}.webp" for x in s["slides"]]]
    need += [f"assets/slides/{t['i']}.webp" for t in terms(L)["terms"]]
    need += [x for g in L["industry"] + L["specialized"] for d in g["items"] for x in (d["file"], f"assets/covers/{d['cover']}.webp")]
    return [f for f in need if not (ROOT / f).exists()]
