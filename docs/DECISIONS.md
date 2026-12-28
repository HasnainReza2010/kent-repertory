# Decisions & open questions

Each entry is **Decided** (with date) or **Open** (needs the user's answer).
Append new entries at the end of the relevant section.

## Decisions

### D-001 — AGENTS.md location and PRD filename (Phase 0, 2026-12-28) — Decided

- The uploaded `AGENTS.md` lived at `.opencode/skills/skills/AGENTS.md`; copied to repo root `AGENTS.md` (only the stale PRD path was corrected) so editors and agents find it.
- The product PRD is `docs/kent-repertory-rag.md`; the old reference to `docs/PRD_Kents_Repertory_RAG.md` was stale.
- `docs/Morshed Holistic Care dev proposal.md` is future scope only. Nothing from it is built; core logic stays in `lib/` so it can be reused later.
- `docs/ROADMAP.md` was recreated with the exact roadmap table from the brief.

### D-002 — Node.js runtime and package.json (Phase 0) — Decided

- Node.js LTS was not installed in Termux; installed with `pkg install nodejs-lts` → v24.24.0 (bundled npm is unused).
- `package.json`: `"type": "module"`, `"engines": { "node": "24.x" }`, scripts `dev` (`node server.js`), `start` (`node server.js`, for VPS use) and `test` (`node --test`). No dependencies of any kind.
- Tests use only `node:test`, `node:assert/strict` and Node built-ins; no network access.

### D-003 — Local server and handler contract (Phase 0) — Decided

- `server.js` exports `createServer()` and only listens when run directly (`node server.js`, port `PORT` or 3000).
- API handlers are default-exported plain `(req, res)` functions using only `statusCode`, `setHeader`, `end`, so the same files run locally, on Vercel and on a VPS.
- `/api/<name>` maps to `api/<name>.js`; `<name>` must match `^[a-z0-9-]+$` (otherwise JSON 404). Unknown route → JSON 404; unexpected errors → JSON 500 `{ "error": "internal_error" }` without leaking details.
- Static files are served from `public/` (`/` → `index.html`): path traversal outside `public/` → 404, malformed percent-encoding → 400, non-GET/HEAD → 405 with `Allow: GET, HEAD`.
- `GET|HEAD /api/health` → 200 `{ "status": "ok", "service": "kent-repertory" }` with `Cache-Control: no-store`; other methods → 405 with `Allow: GET, HEAD`.

### D-004 — Vercel configuration (Phase 0) — Decided

- `vercel.json` is minimal: `outputDirectory: "public"` and security headers for `/(.*)` (`X-Content-Type-Options`, `Referrer-Policy`, `Content-Security-Policy`). No framework, no build command; `api/*.js` is auto-detected as Node functions.
- CSP: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`. `server.js` sends the same policy; `test/server.test.js` asserts both stay in sync.
- `functions.includeFiles` for processed data is deferred until processed data exists (Phase 1/2); it will be verified by hitting an endpoint that reads a data file on a real deployment.
- Deployment is `git push` to GitHub → Vercel; no Vercel CLI required.
- `.vercelignore` excludes docs, scripts, tests, agent files, raw HTML, fixtures and dictionary from the upload.

### D-005 — Placeholder UI (Phase 0) — Decided

- `public/index.html` is a no-JS, no-CSS, Bangla-first placeholder (`lang="bn"`, Bangla heading + short English line).
- No visual design is invented here. The design checkpoint (2–3 directions in `docs/DESIGN.md`, user picks one) happens in Phase 3 before any UI shell is built.

### D-006 — Phase 1 crawler and raw cache layout (Phase 1, 2026-12-28) — Decided

- Raw HTML cache mirrors the source URL path under `data/raw/` (for example `data/raw/books/kentrep/index.htm`, `data/raw/books/kentrep1/kent0320.htm`, `data/raw/robots.txt`), so paths are predictable, collision-free and safe to check into local storage only. `data/raw/` stays git-ignored.
- Crawler is cache-first (a cached file is never re-requested), sequential, honours `robots.txt` (longest matching rule), waits `DEFAULT_DELAY_MS = 2000` ms between requests, backs off on 429/5xx/network errors (honouring `Retry-After` when present) and is idempotent. A pilot run of `node scripts/crawl.js --chapters hearing,vertigo` fetched 8 files (208,874 bytes) in ~16.7 s with 0 cache hits; an immediate re-run would fetch 0 because all are cached.
- Pilot chapters: Hearing (pp. 321–323, page file `books/kentrep1/kent0320.htm`) and Vertigo (pp. 96–106, page files `books/kentrep/kent0095.htm`, `kent0100.htm`, `kent0105.htm`). Page files overlap at page boundaries (p. 100 and p. 105 are each present in two files); the parser keeps the first copy in TOC/file order and records one `duplicate_page` report item per repeated page instead of emitting duplicate rubrics. All 3/11 expected pages for Hearing/Vertigo were found; missing pages are reported as `missing_page`.
- User-Agent is currently the placeholder `KentRepertoryBot/0.1 (+https://github.com/HasnainReza2010/kent-repertory; phase-1-pilot)` documented here until O-002 provides the contact to use.

### D-007 — Processed data schema, IDs, paths and malformed nesting (Phase 1, 2026-12-28) — Decided

- `scripts/parse.js` reads only the raw cache (never the network) and writes one `<chapter-id>.json` per chapter (`{ chapter, rubrics }`), plus `parse-report.json` and `manifest.json`.
- Chapter object: `{ id, name, slug, sourceUrl, rubricCount }` (`id === slug`, derived from the index name; `sourceUrl` is the chapter TOC URL). Rubric object: `{ id, chapterId, depth, path, text, page, sourceUrl, parentId, remedies }`, where `remedies` is a list of `{ abbr, grade }` (grade integer 1/2/3 only) and `sourceUrl` ends with `#P<page>`.
- Rubric IDs are deterministic: `<chapter-id>-<page>-<seqOnPage>` with `seqOnPage` padded to two digits (for example `hearing-321-01`), in source order after page sorting.
- `path` starts with the chapter name uppercased (`HEARING`, `VERTIGO`), followed by each ancestor label and the rubric's own label, so `path.length === depth + 2`; `text` is the last path segment. Only whitespace is trimmed/collapsed; remedy casing/punctuation is preserved.
- `depth` is the `<dir>` nesting relative to the page-marker block. The source sometimes has malformed extra `<dir>` nesting (for example Vertigo p. 100 `amel.` under `HOUSE, in`; p. 102 `aloud`, `too long`, `walking amel.` under `READING, while`). When a block's source nesting skips a level, depth is clamped to parent + 1 and a `depth_clamped` report item records the page, position, snippet and original depth; no rubric is dropped. Stack state continues across page boundaries, so children that continue at the top of the next page still attach to the preceding page's parent (for example `HEAT, during the` children under Vertigo `HEAT, from`).
- Rubrics with no remedies are retained with `remedies: []` when the source has a cross-reference (for example `mechanical injuries (See Concussion)`), and non-empty remedy text that cannot be parsed is reported rather than coerced.

### D-008 — Manifest determinism (deviation from "generation date") (Phase 1, 2026-12-28) — Decided

- The data-ingestion pipeline description mentions a generation date in `manifest.json`, but deterministic, byte-identical re-runs are required for diff-friendly ingestion and tests. `manifest.json` therefore omits wall-clock `generatedAt` and contains `parserVersion`, `indexUrl`, `indexChapterCount`, `scope` (`partial`/`full`), `chapters`, `totals` (chapters/rubrics/remedies/gradeHistogram) and `parseReport` metadata. Re-running `scripts/parse.js` on the same cache produces byte-identical chapter JSON, manifest and parse report.
- `parse-report.json` contains `parserVersion`, `itemCount` and `items` with `{ chapter, file, page, position, kind, snippet, detail }`; items are deterministically sorted by page, position, kind and snippet.

### D-009 — Full crawl, parse and validation results (Phase 1, 2026-12-28) — Decided

- Full crawl (`node scripts/crawl.js --all`) completed all 38 index chapters: **317 fetched (13,195,458 bytes) + 48 cached (2,185,655 bytes)** in 728.9 s, covering the index, 38 chapter TOC pages and 285 page-content files (1,707 page markers, 1,423 unique pages).
- Full parse (`node scripts/parse.js --all`) produced all 38 chapter files: **65,607 rubrics, 447,776 remedies**, grade histogram **292,328 / 121,683 / 33,765** (grade 1/2/3), pages 1–1423 all present, no missing pages. `parse-report.json` contains 1,119 items: `depth_clamped=838`, `duplicate_page=281`; no unparsed remedy, label or style anomalies.
- Re-running parse on the same raw cache produced byte-identical chapter JSON, `manifest.json` and `parse-report.json` (same SHA-256 hashes).
- Processed data size is **55 MB** across 40 files; largest file is `extremities.json` (~11 MB), well under GitHub's 100 MB per-file limit. The pilot output was already committed in `5586b36`; full processed data is committed the same way so Phase 2/Vercel can use it.

### D-010 — PRD rubric estimate vs actual source rubric count (Phase 1, 2026-12-28) — Decided

- The PRD's ~91,999 rubric estimate is approximate; the actual homeoint HTML source contains **65,607** rubric paragraphs (-28.7%). This was verified rather than "corrected": all 38/38 index chapters parsed; all 1,423 unique page anchors (p. 1–1423) and all 285 page files accounted for; 0 `missing_page` items; every content paragraph after each page separator became a rubric or report item (no silent drops); 281 overlapping duplicate page copies were skipped consistently; the 50-rubric manual spot-check still passes; all 1,707 page markers resolve to a chapter.
- The validator therefore reports a large deviation from the PRD estimate as a prominent **warning** for review instead of failing validation; structural, hierarchy, grade, source-link, manifest and report checks remain hard failures (see `lib/validate.js`). Data is never padded, merged or invented to reach the PRD number.

## Open questions (need user input)

### O-001 — Should `data/processed/` be committed? — Resolved (committed)

Pilot size measured (2 chapters, 575 rubrics, 5,044 remedies): ~565 KB, ~0.98 KB per rubric. Full processed data measured at **55 MB** (largest file ~11 MB, under GitHub's 100 MB limit). The pilot `data/processed/` files were committed in `5586b36`; full processed data is committed with the Phase 1 ingestion commits. `data/raw/` remains git-ignored.

### O-002 — Crawler contact for the User-Agent (needed in Phase 1)

The data-ingestion skill requires a descriptive User-Agent (project name + contact) documented in `docs/`. The placeholder `KentRepertoryBot/0.1 (+https://github.com/HasnainReza2010/kent-repertory; phase-1-pilot)` (see D-006) was used for the full crawl because no contact was supplied. Please provide an email or URL to replace it for any future re-crawl.

### O-003 — Grade encoding — Resolved (approved)

Pilot findings are documented with examples in `docs/GRADE_ENCODING.md`: grade 1 = plain, grade 2 = italic + blue `#0000ff`, grade 3 = bold + red `#ff0000`; 5,044 pilot remedy tokens, 0 remedy-style anomalies across Hearing and Vertigo. **Approved by the user before the full crawl**; the full parse used this encoding with 0 remedy-style anomalies.

### O-004 — Vercel project link and production deploy evidence (Phase 0 done-when)

- The repo has a GitHub remote (`origin https://github.com/HasnainReza2010/kent-repertory.git`).
- Phase 0 commits are local on `main` (`docs:`, `feat:`, `test:`). The agent could not push: `git push origin main` fails with `fatal: could not read Username for 'https://github.com': terminal prompts disabled` (no GitHub credentials in the environment).
- `vercel.json` validates against the official schema (`https://openapi.vercel.sh/vercel.json`: `outputDirectory` and `headers` are valid top-level keys).
- `https://kent-repertory.vercel.app/` and `/api/health` currently return Vercel `404 NOT_FOUND` because the new commits are not pushed/deployed yet.
- Needs the user: push `main` (e.g. `git push origin main` with their GitHub credentials) and confirm the Vercel project is linked to `HasnainReza2010/kent-repertory` with no build command. Then open `https://kent-repertory.vercel.app/` (placeholder page) and `https://kent-repertory.vercel.app/api/health` (expects `{"status":"ok","service":"kent-repertory"}`).
- Still open at the end of the Phase 1 pilot: no GitHub credentials are available here, so all Phase 1 commits remain local on `main`.
