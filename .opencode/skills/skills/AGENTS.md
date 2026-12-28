# Kent Repertory — agent instructions (AGENTS.md)

These rules apply to every task in this repository. Detailed, task-specific guidance lives in skills under `.opencode/skills/` — load the matching skill with the `skill` tool by name before you start.

## What this project is

**Kent Repertory** is a bilingual (Bangla + English) homeopathic repertorization web app built on J.T. Kent's Repertory. Users search rubrics (symptoms), clarify them, add them to a case, and see a deterministic grade-weighted remedy matrix.

- Source documents: `docs/PRD_Kents_Repertory_RAG.md` (product), `docs/ROADMAP.md` (phases and "Done when" criteria), `docs/DECISIONS.md` (open questions and decisions).
- MVP scope: Search tab, Clarify tab, Case Matrix tab. **No AI embeddings, no vector search, no LLM calls in the MVP.**
- Later (not now): patient management, appointments, prescriptions (Morshed Holistic Care). Do not build these, but keep core logic cleanly separated so they can be added.

## Stack — no frameworks

- Backend: plain Node.js (LTS, ES modules, `"type": "module"`). Built-in modules only (`node:http`, `node:fs`, `node:path`, `node:crypto`, global `fetch`).
- Frontend: plain HTML + CSS + vanilla JavaScript (ES modules in the browser). **No build step, no bundler, no transpiler.**
- Tests: `node:test` and `node:assert`.
- Hosting: Vercel (static `public/` + serverless functions in `api/`), later a VPS. Code must run the same in both.

### Dependency rule (important)

**Do not add any npm package, CDN script, or external library.** If you believe one is truly needed, stop, write the reason, the alternatives, and the size cost in `docs/DECISIONS.md`, and ask. Do not "just add Express/React/Tailwind/lodash". The only expected future exception is a database driver, and only after a decision is recorded.

## Repository layout

```
public/          static site (index.html, css/, js/, fonts/)
api/             Vercel serverless handlers, one file per route
lib/             framework-free core logic (search, scoring, translation) — used by api/ and tests
scripts/         crawler and ingestion (run manually, never from the app)
data/            dictionary/, fixtures/, processed/ (raw/ is git-ignored)
test/            node:test files mirroring lib/ and scripts/
docs/            PRD, ROADMAP, DECISIONS, DESIGN, GRADE_ENCODING
server.js        local dev server that mounts api/ handlers
```

Core principle: **business logic lives in `lib/` as pure functions with no DOM, no `req`/`res`, no I/O.** UI and API are thin layers over it.

## How to work

1. Work **one roadmap phase at a time** from `docs/ROADMAP.md`. Never start the next phase on your own.
2. At the end of each phase: run `node --test`, summarise what was built, check every "Done when" item explicitly (pass/fail), commit, and **stop for review**.
3. When something is ambiguous or a decision is needed, add it to `docs/DECISIONS.md` and ask — do not guess, especially about data, grades, or clinical logic.
4. Keep changes small and committed in meaningful steps (`feat:`, `fix:`, `test:`, `docs:`).
5. Prefer boring, readable code. Files under ~300 lines; split modules by responsibility.

## Code conventions

- ES modules everywhere. `const`/`let`, no `var`. No global variables except the app entry.
- JSDoc type comments on public functions; `// @ts-check` is welcome (editor only, no TypeScript build).
- Never build HTML from data with `innerHTML` or string concatenation. Use `textContent` and DOM APIs (see `vanilla-web` skill).
- No `eval`, no `new Function`, no inline event-handler attributes.
- Validate and bound all API inputs (query length, limits, enum values). Return JSON with proper status codes.
- Handle loading, empty, and error states in every view.
- Code, comments, commit messages, and docs: English. **User-facing UI text: Bangla first with English where it aids clinicians** (see `bangla-ui`).

## Clinical and data integrity rules

- **Never invent, "fix", or normalise rubric/remedy/grade data.** If parsing is uncertain, log it and flag it; do not guess.
- Scoring is **deterministic**: same input → same output. No randomness, no AI in scoring.
- Every rubric shown must keep its source link, page number, chapter, and depth.
- The app is a reference tool. Show the clinical disclaimer on the main screen and in exports: rankings and scores reflect only the repertory's source grades and the stated scoring logic; they are not medical advice or a prescription.
- No analytics, tracking, or third-party requests at runtime. User case data stays in the browser (`localStorage`) in the MVP.

## Accessibility and quality bar

- Mobile-first, works from 360px wide to desktop. Touch targets ≥ 44px.
- WCAG AA contrast (4.5:1 text). Never encode meaning by colour alone (grades also differ by weight/shape).
- Full keyboard operation, visible focus, correct ARIA for tabs and tables, respect `prefers-reduced-motion` and `prefers-color-scheme`.

## Environment: Termux on Android

Development happens in Termux on a phone, using OpenCode. Plan for it:

- Keep the repo in Termux's home directory (e.g. `~/kent-repertory`), **not** in shared storage (`/sdcard`): git, file modes and speed misbehave there.
- Node.js comes from `pkg install nodejs-lts git`. Do not assume any other system tool exists (no Chrome/Playwright, no Docker, no Python packages). Use Node built-ins only.
- Long jobs (crawl, parse, index build) must be **resumable and chunked**, print progress, and work with a screen that may turn off. Run them inside `tmux` (and `termux-wake-lock`), a few chapters at a time. Never start an unbounded multi-hour command in the foreground without telling the user how to resume it.
- Keep memory use modest: stream or process one chapter at a time instead of loading the whole dataset when possible.
- Local server: `node server.js` on port 3000; the user opens `http://localhost:3000` in the phone's browser. Deployment is `git push` to GitHub, which Vercel builds automatically — do not require the Vercel CLI.
- Ask before running anything destructive or very long, and keep shell commands short and copy-pasteable.

## Skills to use

Load a skill with the `skill` tool (e.g. `skill({ name: "repertory-domain" })`) before starting the matching task.

| Task | Skill |
|---|---|
| Any browser-side code | `vanilla-web` |
| Visual design, layout, theming | `frontend-design` |
| Bangla text, fonts, search normalisation | `bangla-ui` |
| Repertory concepts, grades, scoring, data model | `repertory-domain` |
| Crawling and parsing the source site | `data-ingestion` |
| Deploying or adding API routes | `vercel-deploy` |
| Writing tests, QA, phase sign-off | `testing-qa` |
