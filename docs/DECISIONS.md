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

### D-011 — Phase 2 normalisation, Bangla→English dictionary and query translation (Phase 2, 2026-12-28) — Decided

- `lib/normalize.js` is pure and used for matching only; displayed source text is never normalised. It applies Unicode NFC, strips ZWJ/ZWNJ, canonicalises decomposed Bangla nukta forms (ড/ঢ/য + ় → ড়/ঢ়/য়), lowercases Latin, expands `œ→oe` and `æ→ae`, collapses whitespace, and for search keys strips punctuation while keeping inner hyphens/apostrophes (needed for source forms such as `small-pox` and `whooping-cough`).
- `lib/translate.js` is rule-based, with no network or LLM calls. It matches the longest Bangla phrase first, keeps Latin/digit tokens as English terms, ignores filler stopwords, strips a documented Bangla suffix (`গুলো`, `গুলি`, `দের`, `ের`, `তে`, `টা`, `টি`, `র`, `য়`, `ে`) once when an exact form is absent, merges `englishTerms`/`concepts`, and reports unknown Bangla tokens in `unmatched`.
- `data/dictionary/bn-en.json` contains **238 entries, 435 Bangla phrases and 320 unique English terms**. Every `en` term and every `chapter` hint is validated by `scripts/build-index.js` against the processed corpus/manifest; all 320 terms matched and all chapter hints are valid manifest chapter ids.

### D-012 — Search scoring and API contract (Phase 2, 2026-12-28) — Decided

- `lib/search.js` is deterministic and pure. Per translated concept: own rubric text match = 1.0; ancestor path/chapter match = 0.6; if the dictionary concept has a chapter hint equal to the rubric's chapter, a path-only match receives +0.4 (capped at 1.0). Match percentage = `round(100 * sum(concept weights) / concept count)`. Rubrics matching at least one concept are returned (partial matches score lower). Tie-breaks are deterministic: weighted score desc, matched concepts desc, chapter hints desc, exact own-text matches desc, depth asc, id asc (code-point comparison, not locale).
- Search handles English plural folding (`ies→y`, `es`, trailing `s`) and preserves source `path`, `text`, `page`, `sourceUrl`, `depth`, `parentId` and grade-tagged `remedies` in every result.
- API handlers are plain `(req, res)` files:
  - `GET|HEAD /api/search?q=...&chapter=...&limit=...` — `q` required and trimmed (missing → 400 `missing_query`; >200 chars → 400 `query_too_long`); `chapter` optional, `all` or empty = all chapters, otherwise must be a manifest chapter id (else 400 `invalid_chapter`); `limit` defaults to 20 and must be an integer 1–100 (else 400 `invalid_limit`). Response: `{ query, chapter, limit, translated: { original, tokens, englishTerms, concepts, unmatched }, total, results }`.
  - `GET|HEAD /api/chapters` — `{ chapters, totals, parserVersion }`.
  - `GET|HEAD /api/rubric/:id` — `{ chapter, rubric }`; malformed id → 400 `invalid_id`, valid-but-missing → 404 `not_found`.
  - Wrong method → 405 with `Allow: GET, HEAD` and JSON `{ error: 'method_not_allowed' }`; unexpected failures → 500 `{ error: 'internal_error' }` without leaking details. All API responses use JSON and `Cache-Control: no-store`.
- `server.js` maps `/api/rubric/<id>` to `api/rubric/[id].js` and sets `req.query.id` like Vercel; ids remain restricted to `^[a-z0-9-]+$` so encoded traversal and extra segments return JSON 404. Unknown API routes still return JSON 404.

### D-013 — Search index format and determinism (Phase 2, 2026-12-28) — Decided

- `scripts/build-index.js` (`npm run build:index`) reads `data/processed/` and the dictionary and writes `data/index/search-index.json` (version 1). It refuses to write if any dictionary English term or chapter hint is missing from the corpus/manifest.
- Entry fields: `id`, `chapterId`, `depth`, `path`, `text`, `page`, `sourceUrl`, `parentId`, `remedies`, `searchText`, `searchPath`. `remedies` is stored as a flat `[abbr, grade, abbr, grade, ...]` array for size/parse speed and expanded to `{ abbr, grade }` objects by `lib/search.js` only for returned results.
- Re-running the builder twice produced byte-identical output (SHA-256 `e608d362…` → same bytes; file size 28,238,812 bytes). `store.js` lazily loads and caches the dictionary, index, manifest and per-chapter files; `lib/` stays pure.

### D-014 — Phase 2 data size, cold-start measurements and Vercel bundling (Phase 2, 2026-12-28) — Decided

- Data sizes on disk: processed data **57,543,414 bytes (~55 MiB)**; search index **28,238,812 bytes (~26.9 MiB)** for 65,607 entries; dictionary **40,781 bytes**. Raw HTML remains git-ignored and excluded from Vercel.
- Measured on the Termux Android phone (Node 24.24.0), fresh process, no warm cache: dictionary load ~0.10 s; index + manifest load ~1.53 s; cold start to first search result **~2.21 s**; cold `api/search` handler **~2.17 s**; warm searches ~0.33 s and ~0.20 s (first search includes ~0.58 s JIT/warm-up); RSS ~232 MB, heap used ~129 MB.
- Initial index with nested remedy objects was 35.85 MB, ~4.2 s load and ~321 MB RSS; flattening remedies reduced it to the numbers above. 232 MB RSS is within the 1 GB MVP budget, and the Vercel function bundle (~86 MB data + code) is within common 250 MB uncompressed limits (verify on first deploy). If a real Vercel cold start is still too slow, the next step is splitting the index per chapter and loading only filtered chapters (still no database/dependency), documented before changing.
- `vercel.json` now sets `functions["api/**/*.js"].includeFiles = "data/{dictionary,index,processed}/**"`; `.vercelignore` excludes `data/raw`, fixtures, docs, scripts and tests but **no longer excludes `data/dictionary`** (supersedes the Phase 0 deferral in D-004). Deployment remains unverified because O-004 (GitHub credentials/push) is still open.

### D-015 — Phase 3 UI shell, Ink & Mint theme and Search tab (Phase 3, 2026-12-29) — Decided

- Design checkpoint: the user selected **Direction B “Ink & Mint”**; `docs/DESIGN.md` is the implementation spec. Fonts are self-hosted `Hind Siliguri` 400/600/700 (9 WOFF2 subsets under `public/fonts/` plus `OFL.txt`), so there are zero third-party runtime requests.
- UI layout mirrors the agreed architecture: plain shell in `public/index.html`, tokens in `public/css/tokens.css` (the only file with colour/font values), reset/layout in `base.css` and components/views in `components.css`. Browser modules are plain ES modules under `public/js/`: `app.js`, `i18n.js`, `dom.js`, `api.js`, `storage.js`, `store.js`, `router.js`, `components/{icons,tabs,remedy-badge,rubric-card,state-card}.js` and `views/{search,clarify,matrix}.js`.
- Shell/navigation: one `<h1>` bilingual wordmark, BN/EN segmented toggle, light/dark toggle (CSS follows `prefers-color-scheme` until explicitly overridden), verbatim clinical disclaimer visible under the header in both languages, three ARIA tabs (`Search` / `Clarify` / `Case Matrix`) with roving tabindex, arrow/Home/End keys and a live basket count badge. On phones the tab bar is fixed at the bottom with `env(safe-area-inset-bottom)`; at ≥900px it becomes pill tabs under a sticky header. Hash routes are `#/search`, `#/clarify`, `#/matrix` (unknown/empty hashes normalise to `#/search`).
- Search tab: 250 ms debounced search with composition-event handling and `AbortController` (stale responses ignored); chapter filter from `/api/chapters`, limit selector 10/20/50/100 (default 20), load-more steps 20 → 50 → 100 capped at the API maximum of 100; quick-search chips; translated-term chips and unmatched warning; grade legend; loading skeletons, initial/empty/error-with-retry states. Rubric cards keep source order and show ancestor path breadcrumb, rubric heading, SVG match ring (`pathLength="100"`), page, depth, safe HTTP(S)-only source link (`rel="noopener noreferrer"`, exact corpus URL), first 18 grade badges with “show N more”, `+ Add to Case` (changes to disabled added state) and `Clarify`.
- Clarify tab is a Phase 3 shell only: shows empty state with back-to-Search, or the selected rubric context (path, page, depth) plus a note that modality chips/questions arrive in Phase 5. Case Matrix is a placeholder showing the current basket count and a note that scoring/matrix/CSV arrive in Phase 4. No Phase 4/5 scoring or clinical logic is implemented here.
- State/persistence: browser store is an immutable pub/sub object. One versioned localStorage key `kent-repertory` (`v: 1`) holds `{ basket, theme, language }`; basket ids are validated (`^[a-z0-9]+(?:-[a-z0-9]+)*$`, max 80 chars), deduped and capped at 500. Unknown versions, corrupt JSON and invalid values are discarded; if `localStorage` throws or is unavailable, storage falls back to in-memory state. Language defaults to `bn`; the static brand wordmark stays bilingual while all other UI copy is translated through `public/js/i18n.js`.
- Accessibility/safety: all dynamic DOM uses `el()` / `svgEl()` / `textContent` (no `innerHTML`, inline handlers or inline styles); CSP is unchanged (`default-src 'self'`). Grade meaning is conveyed by numeral + weight/style as well as colour, with screen-reader grade suffix text; touch targets are ≥44px; focus-visible styles and reduced-motion support are included. `test/contrast.test.js` verifies the light/dark token pairs against WCAG AA (text ≥4.5:1, UI/focus ≥3:1). The mobile search form is a direct child of the search view so it stays sticky while scrolling results, and switches to static at ≥768px.
- Verification: `node --test` passes **114 tests** including new storage, contrast, i18n/static-shell, API-client, router/tabs, and simulated-DOM view tests (cards, badges, add action, filters, load-more, error/retry, language switch, hostile markup rendering, placeholder views). Local `node server.js` smoke check returned 200 for HTML/CSS/JS/fonts and expected `/api/health` and `/api/search` JSON; CSP/security headers match `vercel.json`. Termux has no browser/DevTools, so physical phone-width/desktop-site visual QA, real fonts and light/dark appearance still need the user's device confirmation; O-004 (push/Vercel deploy) remains open for this phase too.

### D-016 — Phase 3 polish pass: compact Search, rubric remedy ordering and discriminating match % (Phase 3, 2026-12-29) — Decided

- **Search compactness:** the filters card is a disclosure whose one-line summary shows the active chapter and limit (for example `All chapters · 20 results`); its expanded/collapsed state is stored in localStorage as `filtersOpen`. Translated English terms appear as small chips directly under the search box, with unmatched words in warning chips instead of a separate rail card. The grade legend moved to an `ⓘ` toggle in the results header (not persisted). The intro is one short line. The clinical disclaimer keeps the exact verbatim Bangla/English text and stays on the main screen, but with slimmer/smaller type; it is expanded on the first visit and collapses by default on later visits, with a visible Read/পড়ুন control. The user's collapse/expand choice is stored as `disclaimerCollapsed` (`null` = unseen first visit, `true` = collapsed, `false` = explicitly expanded) in the existing versioned `kent-repertory` localStorage payload.
- **Rubric remedy preview:** the 18-badge preview is a stable copy sorted grade 3 → 2 → 1, preserving source order within each grade; stored rubric data is never mutated. A one-line summary shows all three counts (for example `G3: 12 · G2: 40 · G1: 206`). “Show N more” expands the full list and exposes a By grade / Source order toggle. Source-order view is the original API/source array order.
- **Display counts:** result totals, load-more counts, remedy counts and grade summary counts use deterministic ASCII thousands separators (`1234567 → 1,234,567`) through `public/js/format.js`, independent of browser locale.
- **Match percentage (supersedes the scoring part of D-012):** per translated concept, an English phrase/variant must appear in the rubric's own text or in its chapter/ancestor path to match. Weights are:
  - own-text full-phrase match = **0.95**, or **1.0** when the dictionary concept has a chapter hint equal to the rubric's chapter;
  - path-only match = `0.55 / (1 + 0.15 × depth)` (depth decay), plus **0.25 ×** the fraction of the phrase's tokens present in the rubric's own text (for multi-word phrases, so main rubrics under a phrase path get partial credit), plus **0.1** when the dictionary chapter hint matches, capped at **0.85** so path-only never beats an own-text phrase match.
  - Match percentage = `round(100 × sum(concept weights) / concept count)`, with rubrics matching at least one concept returned.
  - Example fixtures: a full own-text English term is 95%; the same term in the hinted chapter is 100%; a depth-1 path-only match is 48% (58% with a matching chapter hint); depth-4 path-only is 34%; a multi-word phrase main rubric with one of two tokens in its own text under the phrase path is 78%.
  - Sort order is **weighted score descending, depth ascending, then original source (index) order ascending**. This replaces the previous extra tie-breakers (matched concepts, chapter hints, exact own-text matches, id code-point order), so equal scores prefer shallower/main rubrics and remain deterministic on every machine. `match` metadata still reports `matchedConcepts`, `conceptCount`, `exactTextMatches`, `chapterMatches` and `weightedScore`.
- **Tests/verification:** added/updated search scoring fixtures, storage preference validation, disclaimer collapse/expand and app boot persistence tests, Search view compactness/chips/legend/toggle/formatted-count tests, and rubric-card grade summary/order/no-mutation tests. `node --test` passes **132 tests**. Phase 4/5 remain untouched.

### D-017 — Phase 4 Step A audit extension and Step B remedy glossary fallback (2026-12-30) — Decided

- **Step A audit:** `scripts/audit.js` now raw-counts all 38 chapters with independently implemented HTML counting. Raw counts are cached chapter-by-chapter in git-ignored `data/raw/audit-raw-counts.json`; `--raw-only --chunk-size N` processes N uncached chapters per run and re-running the same command resumes automatically (`--restart-raw-cache` recomputes, `--chapters` limits to ids). `docs/AUDIT.md` now has the full 38-chapter raw vs parsed table and block ledger.
- **Audit result:** 37/38 chapters match parsed rubric counts exactly (raw unique rubric blocks 65,606 vs parsed 65,607; all 38 block ledgers reconcile). **`generalities` differs by 1** (raw 1,983 vs parsed 1,984): a trailing bare chapter-name footer block (`<p><a HREF="../kentrep/kentgene.htm">GENERALITIES</a></p>`) on p. 1423 was emitted by the parser as zero-remedy rubric `generalities-1423-10`, because the parser only skips a chapter-name block when it is the chapter's first event. The independent counter treats it as a decoration. No data was modified; this spurious zero-remedy row is flagged in `docs/AUDIT.md` for a future decision (e.g. exclude it from display/search).
- **Step B glossary fetch:** `scripts/crawl-remedies.js` is a cache-first, single-page, robots-honouring crawler (2 s default delay, project User-Agent) for `http://homeoint.org/books/kentrep/kentreme.htm`. Fetching it failed with `UND_ERR_CONNECT_TIMEOUT` on port 80 after polite retries; a single HTTPS check also timed out. `data/raw/robots.txt` allows the path, but the environment has no route to `homeoint.org`. No raw glossary page is cached and no names were invented.
- **Fallback artifact:** `scripts/build-remedies.js` builds `data/processed/remedies.json` from the processed rubric corpus only: 633 entries `{ key, abbr, name }` sorted by canonical key, where `key = abbr.trim().toLowerCase().replace(/\.+$/, '')`, `abbr` is the most frequent raw variant for that key (ties by code point), and `name` is `null`. **All 633 canonical keys (all 1,152 raw variants) have no glossary name.** `scripts/build-remedies.js` refuses to silently ignore a cached `kentreme.htm`; once the page is reachable, inspect its HTML structure and add a verified parser (never guess names). `scripts/validate.js` ignores `remedies.json` when listing chapter files.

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
- Still open at the end of Phase 2: no GitHub credentials are available here, so all Phase 1 and Phase 2 commits remain local on `main`; `/api/search`, `/api/chapters` and `/api/rubric/:id` still need verification on a real Vercel deployment after the user pushes.
