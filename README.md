# Kent Repertory

Bilingual (Bangla/English) homeopathic repertorization web app built on J.T. Kent's Repertory.
Plain Node.js backend + plain HTML/CSS/vanilla JS frontend. Zero npm dependencies, no build step.

## Run locally

Requires Node.js LTS (installed in Termux with `pkg install nodejs-lts git`).

```sh
node server.js
```

Then open `http://localhost:3000` on the phone. Check `http://localhost:3000/api/health`.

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
