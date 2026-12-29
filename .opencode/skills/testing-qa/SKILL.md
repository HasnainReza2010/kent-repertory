---
name: testing-qa
description: Testing and quality-assurance workflow for Kent Repertory using only Node's built-in test runner plus a manual device/accessibility checklist, and the per-phase sign-off report. Use this skill whenever you write or run tests, finish a roadmap phase, verify "Done when" criteria, fix a bug (add a regression test first), or are asked to check quality, accessibility, responsiveness or performance.
---

# Testing and QA

No test framework is installed. Use `node:test` and `node:assert/strict`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankRemedies } from '../lib/scoring.js';

test('Acon. outranks Bell. when it has the higher summed grade', () => {
  // arrange hand-calculated fixture, act, assert exact numbers
});
```

Run everything with `node --test` (`npm test`). Tests live in `test/` mirroring `lib/` and `scripts/`, fixtures in `data/fixtures/`.

## What must have automated tests

| Area | Must cover |
|---|---|
| `lib/scoring.js` | hand-calculated cases (1 rubric, many rubrics), score sum, coverage `n/m`, ranking and tie-breaks, duplicates, empty basket, removal recalculation, determinism (run twice → identical) |
| Parser (`lib/html-lite.js`, `scripts/parse.js`) | golden HTML→JSON fixtures, nesting/depth, grade encodings, entities, malformed tags, idempotent output |
| `scripts/validate.js` | each failure rule triggers on a bad fixture |
| `lib/normalize.js`, `lib/translate.js` | NFC, ZWJ/ZWNJ, nukta variants, multi-word phrases, mixed-script queries, `unmatched` reporting |
| `lib/search.js` | known queries return expected rubric ids near the top; chapter filter; limit; empty query |
| API handlers | wrong method → 405, bad/oversized params are bounded, JSON shape, error → 500 without leaking details |
| `storage.js` | works when `localStorage` throws; schema-version migration/discard |

Rules: write the failing test first for every bug; tests never hit the live source site or the network (use fixtures); keep them fast (< a few seconds total) and deterministic.

## Manual QA checklist (do it, don't assume)

Run via `node server.js` and open `http://localhost:3000` in the phone's browser; test Vercel preview deployments on the phone too.

Android Chrome has no DevTools, so the agent cannot measure layout or contrast itself: for widths other than the phone's, use the browser's "Desktop site" option and landscape orientation, and **ask the user to report what they see** (screenshots welcome). Contrast: calculate ratios from the token values with a small Node script (`test/contrast.test.js`) instead of relying on a browser tool.

**Responsive**: 360px, 390px, 768px, 1280px. No horizontal page scroll; matrix table scrolls inside its container with a sticky remedy column; touch targets ≥ 44px.

**Bangla**: headings, paragraphs and mixed-script lines show no clipped matras or missing glyph boxes; BN/EN toggle (if present) changes all UI text.

**Keyboard and screen reader**: tab order logical; visible focus; tabs operable with arrow keys; icon-only buttons have accessible names; basket count announced; table headers associated; page has a single `<h1>`.

**Visual**: light and dark themes both complete; contrast ≥ 4.5:1 for text and ≥ 3:1 for UI boundaries (check with browser devtools); grades distinguishable without colour; `prefers-reduced-motion` respected.

**Resilience**: `localStorage` disabled; offline/slow network (loading and error states appear, retry works); API 500; no results; very long query; query with only punctuation.

**Performance sanity**: first load is small (no unused fonts/scripts), search feels responsive, long result lists don't freeze the page (pagination/"load more").

**Safety**: type `<img src=x onerror=alert(1)>` into search and notes — it must render as text. Disclaimer visible on the main screen and in the CSV export.

## Phase sign-off report (end of every phase)

Post this in the PR/chat and stop for review:

```
Phase N — <name>
Built: <short list>
Tests: <n> passing (node --test), new tests: <list>
Done-when checklist (from docs/ROADMAP.md):
  [x] ... — evidence
  [ ] ... — what's missing
Manual QA: <checklist items run, devices>
Decisions/risks: <added to docs/DECISIONS.md>
Not done / follow-ups: <list>
```

Never mark a "Done when" item as passed without evidence (test name, command output, or a described manual check).
