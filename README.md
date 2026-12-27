# Comillas PE&VC Club: official website

Official website and knowledge platform for the **Comillas Private Equity & Venture Capital Club** at Universidad Pontificia Comillas (ICAI · ICADE), Madrid. Live at https://comillaspevcclub.es (GitHub Pages, `main` branch, root folder).

---

## Where things are

One page (`index.html`) with client-side views: Home, Deal Analyst Program, Resources (two courses, Analyst Insights, Industry Reports, Specialized Reports), Analyst Portal, Contact, Legal and "not found". Each deal report also has a light page of its own (`/resources/analyst_insights/<id>/`): the menu, the report and the footer, written by `report_page` in `scripts/content.py`.

| To change | Edit |
| --- | --- |
| Texts, layout and behavior of any page | `index.html` (**the only page source**) |
| Styles | `scripts/tailwind.in.css` |
| Deal reports, course sessions, library documents | `content/library.json` |
| Events and the applications notice | `content/club.json` |
| "Look it up" (terms explained) | `content/lookup.json` |
| The search inside "Look it up" | Nothing by hand: `scripts/search_index.py` reads the PDFs and writes `content/pages.json` |
| Questions and glossary of the Purple Institute | `tools/purple-institute/data/*.json` |
| Debt Structure Simulator | `tools/debt-simulator/` |
| Titles, descriptions and addresses of the pages | `ROUTES` in `scripts/build.py` |

Everything between `<!-- GEN:name -->` and `<!-- /GEN:name -->` in `index.html`, and every other `index.html` outside `tools/`, is generated: do not edit it by hand.

## Editing workflow (important)

After **every** change, run:

```bash
python3 scripts/build.py
```

and commit the generated files together with the source. Pushing to `main` publishes in about a minute. The build checks that every file named in `content/` exists, fills the lists and counts, compiles the styles, writes one real page per view, one per deal report and `sitemap.xml`. It needs Python 3.9 or later and Node.

A GitHub Action (`.github/workflows/build-check.yml`) fails if something was pushed without rebuilding or if a test of the two tools fails. Run the tests yourself with:

```bash
node --test tools/*/test/*.test.js
```

`404.html` sends old addresses (`/apply`, `/contacto`, ...) to their page and any other to the "not found" view.

## How to

**Open the applications.** In `content/club.json`, `intake`: set `"open": true`, put the form's address in `form` and one sentence with the deadline in `note`. To close them again: `"open": false`, the next window in `next` and the one just closed in `last`. Home and Deal Analyst Program change together.

**Add an event.** One line in `events`: `date` (YYYY-MM-DD), `who` (the firm), `what` (one sentence). Role and firm only, no personal names. Home shows one year at a time; the first event of a new year adds its button.

**Change a number of the Club.** In `index.html`, `data-target` of the three `.counter` in `#numbers`. The drawing follows the numbers: one person for each member, the analysts step forward, one tower for each deal.

**Change a screen of Home.** Home moves one screen per push. `data-stop` marks where the page rests: a new section needs that attribute and the height of the window. Wheel, trackpad and keyboard are in "Home: one screen at a time" in the script; with a finger the browser does it (`scroll-snap`, in the styles). The small people are drawn in "The crowd": one function per scene, all with the same 48 people.

**Change the options of Contact.** The `<option>` of `#say-who` and `#say-what`. The page draws its own lists from them and writes the email with the ones chosen.

**Add a deal report.**
1. PDF in `resources/Analyst Insights/`, with the Club's legal notice as its last page.
2. Its photo in `assets/reports/`: `<id>.webp` (480 px high) and `<id>@2x.webp` (960 px high).
3. One entry in `reports`: `id`, `title` (`Company: the idea`, the second half goes in italics on its page), `desc`, `file`, `pages`, `year`, `ar` (width divided by height of the photo), `alt`. The list is shown in this order, newest first. With this the report already has its page.
4. To complete that page, add to the entry (all of it is optional):
   - `finding`: what the team concluded, two or three sentences.
   - `figures`: three of `["14x", "what the figure is", page]`.
   - `inside`: about six pages worth seeing, `[page, "title of the slide"]`.
   - `terms`: `[id of content/lookup.json, page]`, the words a reader needs first.
   - `paid`: only for a deal that happened and whose report works out the price: `{"x": 14, "by": "CVC", "year": 2021, "page": 5, "at": "30% 50%"}`. `x` is enterprise value divided by EBITDA and `at` the part of the photo that has to be seen. It adds a column to "What each buyer paid", at the end of Analyst Insights.
5. `python3 scripts/report_pictures.py` draws the pictures of those pages and says if a figure is not on the page it cites. `python3 scripts/search_index.py` reads the PDF for the search. Then `python3 scripts/build.py`. The first two need `python3 -m pip install pymupdf pillow`, once.
6. The picture shown when its link is shared: open `/scripts/og.html?k=report&id=<id>` at 1200 by 630, capture it and save it as `assets/og/report-<id>.jpg`. Without it, the general one of Analyst Insights is used.

**Add a document to the library.** PDF in `resources/Industry Reports/` or `resources/Specialized External Reports/`, its first page as `assets/covers/<cover>.webp`, and one entry in `industry` or `specialized` (`size` is the width and height of that picture).

**Add a course session.** One entry in `courses`: `n`, `title`, `desc`, `files` (the PDF first, then a workbook if there is one), `pages`, and `slides`, three pictures in `assets/slides/`. Then `python3 scripts/search_index.py`.

**Replace a PDF of a course or a report.** Same name, same folder, then `python3 scripts/search_index.py` and the build. If the search has not read the new version, the build stops and says so. It leaves out the covers, the section dividers and the pages with the team or the legal notice, so no analyst's name can be found with it.

**Add a term to "Look it up".** One entry in `content/lookup.json`:
- `glossary`: the id of its definition in the Purple Institute, or `text` if it has none there.
- `slide`: the document and page that explain it best, such as `["pm101 2.6", 9]`, `["txu", 12]` or `["VC Term Sheet Guide.pdf", 3]`. Its picture, 1120 px wide, goes in `assets/slides/` (the build says the exact name if it is missing).
- `also`: other places to read about it, in the same form.

**Change a question or a definition.** Edit `tools/purple-institute/data/`, run the tests and raise the `?v=` of that file in `tools/purple-institute/js/app.js`. Same rule for the other files of both tools: raise the `?v=` where they are loaded.

**Change the picture shown when a page is shared.** Open `/scripts/og.html?k=resources` (or another page) at 1200 by 630, capture it and save it in `assets/og/`. Home uses `assets/og-image.jpg`.

## Opening of the Deal Analyst Program

The title has the first screen for itself. Below, the slide "Investment recommendation" is plain HTML and CSS and fills in when it comes into view. Its figures are the default case of the simulator (`const DEAL` in `index.html`), and the committee's questions are variations of it (`const CASES`). `tools/debt-simulator/test/site.test.js` recalculates all of them with the simulator's engine: if the engine or a figure changes, the test says which one is wrong.

## Analyst Portal

- Current (temporary, until Comillas SSO with the STIC in Jan 2027): Analysts and Board enter with access codes, checked against SHA-256 hashes in `index.html` (`ANALYST_CODE_HASHES`, `BOARD_CODE_HASHES`). Soft gate only: Board edits use the public key, so the database does not enforce who writes. Do not run `supabase/001_lock_deal_sprints.sql` until SSO is live. Rotate a code: `printf %s 'NEWCODE' | shasum -a 256`.
- The sprints live only in the database. If it cannot be reached, the page says so; there are no sample sprints in the code.
- A shortlist is kept in the analyst's own browser. Choices are sent with the official form.
- Comillas SSO (in progress): "Sign in with your Comillas account" via Supabase Auth's Azure provider, restricted to the Comillas tenant. Built but off (`COMILLAS_SSO_ENABLED = false`); preview at `/analyst-portal/?sso=1`. Setup steps: `supabase/COMILLAS_SSO_SETUP.md`.
- With SSO on: Board = Comillas account listed in `board_members`, enforced by the database. Only emails in the `board_members` table can create, edit or delete sprints. This is enforced by the database (`supabase/001_lock_deal_sprints.sql`), not by the page.

## Local preview

```bash
python3 -m http.server 4000
```

Open http://localhost:4000. Route pages work as folders (`/contact/`).
