---
name: data-ingestion
description: How to politely crawl, parse, validate and store Kent's Repertory from the source site (homeoint.org/books/kentrep) with zero dependencies — chapters, ~92k rubrics, hierarchy, remedies and grades. Use this skill whenever you write or modify anything in scripts/, data/ or the parser, run or plan a crawl, change the rubric JSON schema, or investigate wrong/missing rubric or grade data. Always use it before the first crawl, even a small test.
---

# Data ingestion

Ingestion is the highest-risk part of the project: a wrong grade means a wrong score. Be slow, careful and test-driven.

## Ground rules

- Source: `http://homeoint.org/books/kentrep/index.htm` and the chapter pages it links to. Keep the `sourceUrl` and page number for every rubric.
- **Be polite.** One request at a time, a delay of at least 1–2 seconds between requests, a descriptive `User-Agent` (project name + contact in `docs/`), honour `robots.txt` if present, back off on 429/5xx, never run parallel crawls. A full crawl is deliberately slow — that is fine.
- **Cache raw HTML** in `data/raw/` (git-ignored). Parse from the cache. Re-running must not re-download pages already cached. The crawler is **resumable and idempotent**.
- Scripts run manually in a terminal (Termux on Android, or any terminal) with `node scripts/<name>.js`. **Never** run ingestion inside the web app or a serverless function.
- Node built-ins only (`fetch`, `fs/promises`, `path`). No HTML-parsing library.

## Pipeline

```
scripts/crawl.js      index → chapter URLs → raw HTML in data/raw/<chapter>/…
scripts/parse.js      raw HTML → data/processed/<chapter>.json (+ parse-report.json)
scripts/validate.js   checks processed data, prints a summary, exits non-zero on failure
scripts/build-index.js  processed JSON → search index files (Phase 2)
```

### Phase 1 order (do not skip)

1. **Pilot on 1–2 small chapters** (e.g. one short chapter plus one with deep nesting). Download, parse, and compare output **by eye against the live site** for at least 30 rubrics.
2. Work out how grades are encoded in the HTML (font style, `<b>`, `<i>`, colour, `<font color>`…). Write the finding and examples into `docs/GRADE_ENCODING.md`. **Stop and show it to the user before the full crawl.**
3. Add golden fixtures (saved HTML snippets + expected JSON) under `data/fixtures/` and tests in `test/`.
4. Only then crawl the remaining chapters, a few at a time, validating after each.

## Parsing approach (no library)

Write a small tokenizer/state machine in `lib/html-lite.js`:

- Read the page text with the correct charset (check the `<meta charset>`/headers; legacy pages are often `windows-1252` — decode with `TextDecoder`).
- Produce a stream of tokens: tag open/close (with attributes), text, entities (`&amp;`, `&nbsp;`, numeric). Tolerate unclosed/malformed tags — the source is old hand-written HTML.
- On top of it, a rubric extractor that tracks **indentation/nesting** (often via `<dir>`, `<ul>`, `<blockquote>`, `&nbsp;` runs or similar — confirm in the pilot) to compute `depth` and `parentId`, and a remedy-list parser that yields `{ abbr, grade }` for each remedy with its formatting state.
- Preserve text exactly (trim only whitespace). Keep original remedy abbreviation casing and punctuation.
- Anything unrecognised goes to `parse-report.json` with chapter, position and a snippet. Do not guess, do not drop silently.

## Output schema

Defined in the `repertory-domain` skill (chapter, rubric, remedy fields). One JSON file per chapter in `data/processed/`, plus `data/processed/manifest.json` (chapters, counts, generation date, parser version). IDs must be deterministic so re-runs produce identical files (diff-friendly).

Decide with the user whether `data/processed/` is committed (check total size first and record the decision in `docs/DECISIONS.md`; GitHub has per-file size limits and the repo should stay cloneable).

## Validation (scripts/validate.js)

Fail loudly if:
- chapter count ≠ the count on the index page
- total rubrics deviate strongly from the PRD's ~91,999 (report the actual number; the PRD figure is approximate — don't force it)
- any rubric has depth jumps > 1, a missing parent, an empty path, or text with leftover tags/entities
- any remedy has a grade outside 1–3, an empty abbreviation, or duplicate abbreviations in one rubric
- grade distribution per chapter looks implausible (e.g. 0 bold entries) — print the distribution for human review

Always print a summary: chapters, rubrics, remedies, grade histogram, unparsed snippets.

## Regression tests (`node --test`)

- Golden fixtures: HTML snippet → exact expected JSON (nesting, grades, entities).
- Grade parsing: plain/italic/bold (and colour variants found in the source) → 1/2/3.
- Idempotency: running parse twice yields byte-identical output.
- A "spot-check list" of rubrics verified manually against the live site, asserted by id.

## Reporting back

After any crawl/parse run, report: pages fetched vs cached, rubrics parsed, items in the parse report, validation result. If anything is uncertain, stop and ask rather than continuing.
