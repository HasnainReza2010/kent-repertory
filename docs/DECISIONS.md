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

## Open questions (need user input)

### O-001 — Should `data/processed/` be committed? (needed before Phase 1 ends)

Decide after the pilot crawl when total size is known (GitHub per-file and repo-size limits vs cloneability). Default plan: measure first, then ask.

### O-002 — Crawler contact for the User-Agent (needed in Phase 1)

The data-ingestion skill requires a descriptive User-Agent (project name + contact) documented in `docs/`. What contact (email or URL) may the crawler use?

### O-003 — Grade encoding (resolved only by the Phase 1 pilot)

Unknown until the pilot. It will be documented with examples in `docs/GRADE_ENCODING.md` and approved by the user before any full crawl.

### O-004 — Vercel project link and production deploy evidence (Phase 0 done-when)

- The repo has a GitHub remote (`origin https://github.com/HasnainReza2010/kent-repertory.git`).
- Phase 0 commits are local on `main` (`docs:`, `feat:`, `test:`). The agent could not push: `git push origin main` fails with `fatal: could not read Username for 'https://github.com': terminal prompts disabled` (no GitHub credentials in the environment).
- `vercel.json` validates against the official schema (`https://openapi.vercel.sh/vercel.json`: `outputDirectory` and `headers` are valid top-level keys).
- `https://kent-repertory.vercel.app/` and `/api/health` currently return Vercel `404 NOT_FOUND` because the new commits are not pushed/deployed yet.
- Needs the user: push `main` (e.g. `git push origin main` with their GitHub credentials) and confirm the Vercel project is linked to `HasnainReza2010/kent-repertory` with no build command. Then open `https://kent-repertory.vercel.app/` (placeholder page) and `https://kent-repertory.vercel.app/api/health` (expects `{"status":"ok","service":"kent-repertory"}`).
