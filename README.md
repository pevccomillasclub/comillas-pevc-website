# Comillas PE&VC Club — Official Website

Official website and knowledge platform for the **Comillas Private Equity & Venture Capital Club** at Universidad Pontificia Comillas (ICAI · ICADE), Madrid. Live at https://comillaspevcclub.es (GitHub Pages, `main` branch, root folder).

---

## Architecture & Views

One page (`index.html`) with client-side views: Home, Deal Analyst Program, Resources (Private Markets 101, Analyst Insights, Industry Reports, Specialized Reports, tools), Analyst Portal, Contact, Legal.

- `index.html`: **the only file you edit** for site content.
- `scripts/build.py`: generates everything else (see below).
- `tools/purple-institute/`: standalone build of Purple Institute.
- `tools/debt-simulator/`: Debt Structure Simulator. Plain ES modules, no build step: edit `js/*.js` and `css/app.css` directly and bump the `?v=` query in `index.html` and the imports in `js/app.js`. The model lives in `js/engine.js`; run its tests with `node --test tools/debt-simulator/test/*.test.js`.
- `resources/**.pdf`: course and report files.
- `supabase/`: database security policies for the Analyst Portal.

## Editing workflow (important)

After **every** change to `index.html`, run:

```bash
python3 scripts/build.py
```

and commit the generated files together with `index.html`. The build:

1. compiles Tailwind into `assets/site.css` (config in `tailwind.config.js`; needs Node/npx),
2. writes `assets/icons.js` with only the Lucide icons used,
3. generates one real page per view (`deal-analyst/index.html`, `contact/index.html`, ...) with its own title, description and social preview, so every URL answers HTTP 200 and is indexable,
4. writes `sitemap.xml`.

New icon: add `<i data-lucide="name">` and rebuild. New Tailwind class: just rebuild.
A GitHub Action (`.github/workflows/build-check.yml`) fails if someone pushes `index.html` without rebuilding.

`404.html` still redirects old/alias URLs (`/apply`, `/contacto`, ...) into the router.

## Analyst Portal

- Current (temporary, until Comillas SSO with the STIC in Jan 2027): Analysts and Board enter with access codes, checked against SHA-256 hashes in `index.html` (`ANALYST_CODE_HASHES`, `BOARD_CODE_HASHES`). Soft gate only: Board edits use the public key, so the database does not enforce who writes. Do not run `supabase/001_lock_deal_sprints.sql` until SSO is live. Rotate a code: `printf %s 'NEWCODE' | shasum -a 256`.
- Comillas SSO (in progress): "Sign in with your Comillas account" via Supabase Auth's Azure provider, restricted to the Comillas tenant. Built but off (`COMILLAS_SSO_ENABLED = false`); preview at `/analyst-portal/?sso=1`. Setup steps: `supabase/COMILLAS_SSO_SETUP.md`.
- With SSO on: Board = Comillas account listed in `board_members`, enforced by the database. Only emails in the `board_members` table can create, edit or delete sprints. This is enforced by the database (`supabase/001_lock_deal_sprints.sql`), not by the page.

## Local preview

```bash
python3 -m http.server 4000
```

Open http://localhost:4000. Route pages work as folders (`/contact/`).
