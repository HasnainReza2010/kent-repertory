# Kent Repertory

Bilingual (Bangla/English) homeopathic repertorization web app built on J.T. Kent's Repertory.
Plain Node.js backend + plain HTML/CSS/vanilla JS frontend. Zero npm dependencies, no build step.

## Run locally

Requires Node.js LTS (installed in Termux with `pkg install nodejs-lts git`).

```sh
node server.js
```

Then open `http://localhost:3000` on the phone. Check `http://localhost:3000/api/health`.

## UI (Phase 3)

Open `http://localhost:3000` in a browser. The app has three hash-routed tabs
(`#/search`, `#/clarify`, `#/matrix`), a Bangla/English toggle, light/dark
themes, and a visible clinical disclaimer. Search accepts Bangla, English or
mixed queries, supports chapter and limit filters, and adds rubrics to the
local case basket (persisted in `localStorage` under `kent-repertory`). Clarify
and Case Matrix are Phase 3 shells/placeholders until Phases 4 and 5.

All UI copy lives in `public/js/i18n.js`; colours, fonts and design tokens live
in `public/css/tokens.css`. Fonts are self-hosted under `public/fonts/` and
there are no third-party runtime requests.

## API (Phase 2)

All endpoints accept `GET` and `HEAD` only and return JSON; other methods return `405` with `Allow: GET, HEAD`.

- `GET /api/health` — liveness probe.
- `GET /api/chapters` — the 38 chapters and dataset totals.
- `GET /api/search?q=<query>&chapter=<id|all>&limit=<1..100>` — Bangla, English or mixed search. `q` is required (max 200 chars), `chapter` is optional (default all), `limit` defaults to 20 (max 100). Returns `query`, `translated` (`englishTerms`, `concepts`, `unmatched`), `total`, and `results` with `id`, `chapterId`, `depth`, `path`, `text`, `page`, `sourceUrl`, `parentId`, `remedies` (grade 1–3) and `matchPercent`/`match`.
- `GET /api/rubric/:id` — one rubric plus its chapter metadata (source link, page, path, depth, remedies).

## Rebuild the search index

```sh
node scripts/build-index.js
```

Reads `data/processed/` and `data/dictionary/bn-en.json`, validates every dictionary term against the corpus, and writes the deterministic compact `data/index/search-index.json`.

## Test

```sh
node --test
```

## Docs

- `docs/kent-repertory-rag.md` — product PRD (Kent's Repertory RAG)
- `docs/Morshed Holistic Care dev proposal.md` — future scope only, not built now
- `docs/ROADMAP.md` — phases and "Done when" criteria
- `docs/DECISIONS.md` — decisions and open questions

Agent rules live in `AGENTS.md`; task skills live in `.opencode/skills/`.
