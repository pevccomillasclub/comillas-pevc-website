#!/usr/bin/env python3
"""Build step for the Comillas PE&VC Club site (GitHub Pages, no server).

index.html is the single source file. Run this after every edit to it:

    python3 scripts/build.py          # rebuild everything
    python3 scripts/build.py --check  # exit 1 if generated files are stale (used by CI)

What it generates:
  0. the lists inside index.html (<!-- GEN:... --> blocks), from content/library.json
  1. assets/site.css   compiled + minified Tailwind (replaces the runtime CDN)
  2. assets/icons.js   only the Lucide icons the page uses (replaces lucide@latest, ~400 KB)
  3. <route>/index.html  one real page per view, with its own <title>, description,
     canonical and social tags, and that view pre-activated. GitHub Pages then
     answers 200 (not 404) for /deal-analyst/, /contact/, ... so Google indexes them
     and link previews work.
  4. resources/analyst_insights/<id>/index.html  one light page per deal report: the menu,
     the report (content.report_page) and the footer, without the other views.
  5. sitemap.xml

Needs: python3 and node/npx (Tailwind is fetched by npx at a pinned version).
"""
import hashlib
import json
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import content  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://comillaspevcclub.es"
TAILWIND = "tailwindcss@3.4.17"
LUCIDE = "1.86.0"
CHECK = "--check" in sys.argv

# Google Search Console ownership check ("HTML tag" method). Paste only the content
# value of the tag Google gives you, e.g. 'AbC123...'. Leave empty to omit the tag.
# Not needed if the property is verified via DNS (Domain property).
GSC_VERIFICATION = "oKUuUKO0DH4FAHe-8sJFSZnWGYOCClfM0xWOyoXJWb0"

# view id -> (path, title, description). Home is index.html itself.
ROUTES = {
    "home": ("/", "Comillas PE&VC Club | Private Equity & Venture Capital",
             "The official student-led Private Equity and Venture Capital Club at Universidad Pontificia Comillas (ICAI & ICADE)."),
    "deal-analyst": ("/deal-analyst/", "Deal Analyst Program | Comillas PE&VC Club",
                     "Hands-on dealmaking: 1–2 week sprint projects in small teams of 4–5 analysts, guided by mentors. No prior finance background required."),
    "resources": ("/resources/", "Resources & Curriculum | Comillas PE&VC Club",
                  "Private Markets 101, Venture Capital 201, analyst deal briefs, industry reports and interactive tools (Purple Institute, Debt Structure Simulator)."),
    "pm101": ("/resources/private_markets_101/", "Private Markets 101 | Comillas PE&VC Club",
              "Foundational course on the alternative asset ecosystem: Private Equity, Venture Capital, Private Credit, Real Estate and Infrastructure."),
    "vc201": ("/resources/venture_capital_201/", "Venture Capital 201: The Deal Room | Comillas PE&VC Club",
              "Case-method VC course: seven decisions on one startup, from the first check and term sheet to exits and the fund model. Slide decks and Excel models."),
    "analyst-insights": ("/resources/analyst_insights/", "Analyst Insights & Deal Briefs | Comillas PE&VC Club",
                         "Deal analyses and reports prepared by the analysts of the Comillas PE&VC Club."),
    "industry-reports": ("/resources/industry_reports/", "Industry & Sector Reports | Comillas PE&VC Club",
                         "Curated private markets reports from Bain, McKinsey, BCG, PwC and CB Insights."),
    "specialized-reports": ("/resources/specialized_reports/", "Specialized External Reports | Comillas PE&VC Club",
                            "Playbooks, primers and learning materials on Private Equity and Venture Capital."),
    "analyst-portal": ("/analyst-portal/", "Deal Analyst Portal | Comillas PE&VC Club",
                       "Internal portal for Deal Analysts of the Comillas PE&VC Club."),
    "contact": ("/contact/", "Contact | Comillas PE&VC Club",
                "Get in touch with the Comillas PE&VC Club for partnerships, events and opportunities."),
    "legal": ("/legal/", "Legal Notice, Privacy & Disclaimers | Comillas PE&VC Club",
              "Independence, educational use, financial disclaimer and privacy notice of the Comillas PE&VC Club website."),
}
NOINDEX = {"analyst-portal"}
# picture shown when the page is shared; the others use the one of the home page
OG = {"deal-analyst": "deal-analyst", "resources": "resources", "pm101": "pm101", "vc201": "vc201",
      "analyst-insights": "insights", "analyst-portal": "portal"}

stale = []


def write(path: Path, content, binary=False):
    old = path.read_bytes() if path.exists() else None
    new = content if binary else content.encode()
    if old != new:
        stale.append(str(path.relative_to(ROOT)))
        if not CHECK:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(new)


def build_css():
    out = ROOT / "scripts" / ".site.css.tmp"
    subprocess.run(
        ["npx", "--yes", TAILWIND, "-c", "tailwind.config.js", "-i", "scripts/tailwind.in.css",
         "-o", str(out), "--minify"],
        cwd=ROOT, check=True, capture_output=True)
    write(ROOT / "assets" / "site.css", out.read_text())
    out.unlink()


def build_icons(html):
    names = sorted(set(re.findall(r'data-lucide="([a-z0-9-]+)"', html)))
    icons = {}
    for n in names:
        url = f"https://unpkg.com/lucide-static@{LUCIDE}/icons/{n}.svg"
        svg = urllib.request.urlopen(url, timeout=20).read().decode()
        inner = re.search(r">\s*(.*)\s*</svg>", svg, re.S).group(1)
        icons[n] = re.sub(r"\s+", " ", inner).replace(" />", "/>").strip()
    js = (
        f"/* Lucide icons subset (lucide-static {LUCIDE}, ISC license). Generated by scripts/build.py. */\n"
        "(function(){var I=" + json.dumps(icons, separators=(",", ":")) + ";\n"
        "function createIcons(){document.querySelectorAll('i[data-lucide]').forEach(function(el){"
        "var n=el.getAttribute('data-lucide');if(!I[n])return;"
        "var s=document.createElementNS('http://www.w3.org/2000/svg','svg');"
        "s.setAttribute('xmlns','http://www.w3.org/2000/svg');s.setAttribute('width','24');s.setAttribute('height','24');"
        "s.setAttribute('viewBox','0 0 24 24');s.setAttribute('fill','none');s.setAttribute('stroke','currentColor');"
        "s.setAttribute('stroke-width','2');s.setAttribute('stroke-linecap','round');s.setAttribute('stroke-linejoin','round');"
        "s.setAttribute('aria-hidden','true');"
        "s.setAttribute('class',('lucide lucide-'+n+' '+(el.getAttribute('class')||'')).trim());"
        "s.innerHTML=I[n];el.replaceWith(s);});}\n"
        "window.lucide={createIcons:createIcons};})();\n"
    )
    write(ROOT / "assets" / "icons.js", js)


def esc(s):
    return s.replace("&", "&amp;").replace('"', "&quot;").replace("<", "&lt;")


def head_tags(view, report=None):
    titles = {v: t for v, (_, t, _) in ROUTES.items()}
    if report:
        path, desc = content.page_of(report), content.curly(report["desc"])
        title = titles[view] = f'{content.curly(report["title"])} | Comillas PE&VC Club'
        picture = f'assets/og/report-{report["id"]}.jpg'  # drawn with scripts/og.html?k=report&id=...
        if not (ROOT / picture).exists():
            picture = "assets/og/insights.jpg"
    else:
        path, title, desc = ROUTES[view]
        picture = f"assets/og/{OG[view]}.jpg" if view in OG else "assets/og-image.jpg"  # drawn with scripts/og.html
    url = SITE + path
    robots = '<meta name="robots" content="noindex" />' if view in NOINDEX else ""
    if view == "home":  # its first picture, asked for before the browser finds it in the page
        robots += ('\n  <link rel="preload" as="image" href="assets/icade_architectural_trace.webp" '
                   'imagesrcset="assets/icade_architectural_trace.webp 960w, assets/icade_architectural_trace@2x.webp 1920w" '
                   'imagesizes="(max-width: 760px) 190vw, 80vw" type="image/webp" />')
    if report:  # where the page is, for search engines
        steps = [("Resources", "/resources/"), ("Analyst Insights", "/resources/analyst_insights/"), (report["title"], path)]
        robots += '\n  <script type="application/ld+json">' + json.dumps({
            "@context": "https://schema.org", "@type": "BreadcrumbList",
            "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": content.curly(n), "item": SITE + p} for i, (n, p) in enumerate(steps)]},
            ensure_ascii=False).replace("<", "\\u003c") + "</script>"
    if GSC_VERIFICATION:
        robots += f'\n  <meta name="google-site-verification" content="{esc(GSC_VERIFICATION)}" />'
    return (
        f"<title>{esc(title)}</title>\n"
        f'  <meta name="description" content="{esc(desc)}" />\n'
        f'  <link rel="canonical" href="{url}" />\n'
        f'  {robots}\n'
        f'  <meta property="og:type" content="website" />\n'
        f'  <meta property="og:site_name" content="Comillas PE&amp;VC Club" />\n'
        f'  <meta property="og:title" content="{esc(title)}" />\n'
        f'  <meta property="og:description" content="{esc(desc)}" />\n'
        f'  <meta property="og:url" content="{url}" />\n'
        f'  <meta property="og:image" content="{SITE}/{picture}" />\n'
        f'  <meta property="og:image:width" content="1200" />\n'
        f'  <meta property="og:image:height" content="630" />\n'
        f'  <meta name="twitter:card" content="summary_large_image" />\n'
        f'  <script>window.PEVC_TITLES={json.dumps(titles, ensure_ascii=False)};</script>'
    )


HEAD_RE = re.compile(r"<!-- SEO:START -->.*?<!-- SEO:END -->", re.S)
VIEWS_RE = re.compile(r"<!-- VIEWS:START -->.*<!-- VIEWS:END -->", re.S)
GENERATED = "<!-- GENERATED from index.html by scripts/build.py. Do not edit: edit index.html and rebuild. -->\n"


def build_routes(html):
    if not HEAD_RE.search(html):
        sys.exit("index.html is missing the <!-- SEO:START --> ... <!-- SEO:END --> block")
    # index.html itself always carries the home tags
    home = HEAD_RE.sub("<!-- SEO:START -->\n  " + head_tags("home") + "\n  <!-- SEO:END -->", html)
    write(ROOT / "index.html", home)
    for view, (path, *_ ) in ROUTES.items():
        if view == "home":
            continue
        page = HEAD_RE.sub("<!-- SEO:START -->\n  " + head_tags(view) + "\n  <!-- SEO:END -->", home)
        # pre-activate the right view so there is no flash of the home page
        page = page.replace('id="view-home" class="view-container active"', 'id="view-home" class="view-container"', 1)
        page = page.replace(f'id="view-{view}" class="view-container', f'id="view-{view}" class="view-container active', 1)
        page = page.replace("<!DOCTYPE html>\n", "<!DOCTYPE html>\n" + GENERATED, 1)
        write(ROOT / path.strip("/") / "index.html", page)
    urls = "".join(
        f"  <url><loc>{SITE}{p}</loc></url>\n" for p in
        [p for v, (p, *_ ) in ROUTES.items() if v not in NOINDEX] + build_reports(home))
    write(ROOT / "sitemap.xml",
          '<?xml version="1.0" encoding="UTF-8"?>\n'
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls + "</urlset>\n")


def build_reports(home):
    """One page per report of content/library.json. Returns their addresses."""
    L = json.loads((ROOT / "content" / "library.json").read_text())
    if len(VIEWS_RE.findall(home)) != 1:
        sys.exit("index.html is missing the <!-- VIEWS:START --> ... <!-- VIEWS:END --> marks")
    for r in L["reports"]:
        page = HEAD_RE.sub(lambda _: "<!-- SEO:START -->\n  " + head_tags("report", r) + "\n  <!-- SEO:END -->", home)
        page = VIEWS_RE.sub(lambda _: content.report_page(L, r), page)
        page = page.replace("<!DOCTYPE html>\n", "<!DOCTYPE html>\n" + GENERATED, 1)
        write(ROOT / content.page_of(r).strip("/") / "index.html", page)
    # a report that is no longer in the library loses its page
    now = {r["id"] for r in L["reports"]}
    for f in (ROOT / "resources" / "analyst_insights").glob("*/index.html"):
        if f.parent.name not in now and GENERATED in f.read_text():
            stale.append(str(f.relative_to(ROOT)) + " (removed)")
            if not CHECK:
                f.unlink()
    return [content.page_of(r) for r in L["reports"]]


def stamp(html):
    """assets/site.css?v=<hash>: a browser never pairs a new page with an old stylesheet."""
    for name in ("site.css", "icons.js", "lookup.json", "search.json"):
        v = hashlib.sha256((ROOT / "assets" / name).read_bytes()).hexdigest()[:10]
        html = re.sub(rf'assets/{re.escape(name)}(\?v=[0-9a-f]+)?"', f'assets/{name}?v={v}"', html)
    return html


def main():
    missing = content.check()
    if missing:
        sys.exit("Missing files named in content/library.json:\n" + "\n".join("  " + m for m in missing))
    html = content.fill((ROOT / "index.html").read_text())
    write(ROOT / "assets" / "lookup.json", content.lookup_file())
    write(ROOT / "assets" / "search.json", content.search_file())
    write(ROOT / "index.html", html)   # Tailwind reads index.html, so it goes first
    if "data-lucide" in html:         # no page uses icons since the December 2026 redesign
        build_icons(html)
    build_css()
    build_routes(stamp(html))
    if CHECK and stale:
        print("Generated files are out of date. Run: python3 scripts/build.py")
        print("\n".join("  " + s for s in stale))
        sys.exit(1)
    print("up to date" if not stale else "rebuilt: " + ", ".join(stale))


if __name__ == "__main__":
    main()
