---
name: repertory-domain
description: Domain knowledge for Kent Repertory — Kent's Repertory structure (chapters, rubrics, sub-rubrics, depth, remedies, grades 1-3), the data model, the deterministic Case Matrix scoring rules, the Clarify tab content, and the clinical disclaimer. Use this skill whenever you touch rubric or remedy data, define schemas, write search ranking, implement or test scoring/coverage/winner logic, build the Clarify questions, or write any user-facing clinical wording.
---

# Repertory domain

## Concepts

- **Repertory**: an index from symptoms to remedies. Kent's Repertory is organised in **chapters** (the source index at `homeoint.org/books/kentrep/index.htm` lists 38 — verify during ingestion).
- **Rubric**: one symptom entry, e.g. `MIND - ANXIETY - night`. Rubrics are hierarchical: a main rubric has **sub-rubrics** (modalities such as time, side, aggravation/amelioration, concomitants). **Depth** = nesting level (0 = main rubric).
- **Remedy**: a medicine listed under a rubric, with an **abbreviation** (e.g. `Acon.`, `Nux-v.`) and a **grade**.
- **Grade** (Kent's three degrees): 1 = lowest (plain type), 2 = medium (italic), 3 = highest (bold/capitals). The source site may encode grades by font style or colour. **The exact encoding must be confirmed during the Phase 1 pilot and recorded in `docs/GRADE_ENCODING.md` before any full crawl.** Do not assume; do not guess when ambiguous.
- **Repertorization**: choosing several rubrics for a case and ranking remedies across them.

## Data model

Keep field names stable; they are shared by ingestion, API, UI and tests.

```
chapter:       { id, name, slug, sourceUrl, rubricCount }
rubric:        { id, chapterId, path: ["MIND","ANXIETY","night"], text, depth,
                 page, sourceUrl, parentId|null, remedies: [{ abbr, grade }] }
remedy:        { abbr, name|null }              // full name only if the source provides it
```

- `id` is deterministic (derived from chapter + position/path), so re-ingesting gives the same ids.
- `grade` is an integer 1, 2 or 3 — nothing else. Unknown/unparseable → record in the ingestion report, never coerce.
- Preserve source order and the source link. Never merge, rename or "clean" rubric text.

## Case Matrix scoring (deterministic)

Input: a list of selected rubrics (the basket, labelled R1, R2, R3…).

For each remedy that appears in at least one selected rubric:

- `gradeInRubric(remedy, Rk)` = its grade (1–3) in that rubric, or absent (shown as `-`)
- **Score** = sum of the grades across all selected rubrics
- **Coverage** = number of selected rubrics containing the remedy, shown as `covered/total` (e.g. `3/6`) with a progress bar

**Default ranking:** Score descending → Coverage descending → abbreviation ascending (alphabetical, stable tie-break). Rank 1 is the "Winner" (crown highlight). Ties share the visible highlight if they share score and coverage, but order stays deterministic.

Implement ranking as a pure function in `lib/scoring.js` taking a `strategy` parameter, so alternative strategies (e.g. coverage-first) can be added later without changing callers. Only the default is in scope for the MVP.

Edge cases that must be handled and tested: empty basket; one rubric; a remedy appearing twice in one rubric (keep the highest grade, log it); the same rubric added twice (ignore the second); removing a rubric recalculates everything; remedy filter text only changes what is shown, never scores; "Showing X of Y" counters.

**Never** use AI, randomness or network calls in scoring. Hand-calculated cases in `test/scoring.test.js` are the source of truth.

## Search result card (fields to show)

Page number, depth, match percentage, rubric path (breadcrumb), remedy badges grouped/styled by grade, source link, and two actions: `+ Add to Case` and `Clarify`. Match percentage comes from the search ranking in `lib/search.js` and must be explainable (term coverage, path weighting) — document it.

## Clarify tab (no AI in the MVP)

For a selected rubric, show: path, page, chapter; **sub-rubric modality chips** with remedy counts (derived from the rubric's children); and **"Questions to ask the patient"**.

Questions are **rule-based templates** keyed by modality type, e.g. time of day/night, side (right/left), aggravation by (motion, cold, heat, touch, eating), amelioration by, associated symptoms, sensation/character, onset/cause, duration. Each template has a Bangla and an English version. Questions are prompts for the clinician to explore — never diagnoses or advice. Empty state: clear message and a button back to Search.

## Clinical disclaimer (use verbatim in UI and exports)

- English: "Rankings and scores are computed only from the repertory's source grades and the stated scoring logic. They are a reference aid, not medical advice, a diagnosis or a prescription."
- Bangla: "র‍্যাংকিং ও স্কোর শুধুমাত্র রেপার্টরির সোর্স গ্রেড ও নির্ধারিত লজিকের ওপর ভিত্তি করে তৈরি। এটি চিকিৎসা পরামর্শ, রোগনির্ণয় বা প্রেসক্রিপশনের বিকল্প নয়।"

## Rules of thumb

1. Data fidelity beats convenience. When unsure, flag; don't fix silently.
2. Keep domain logic in `lib/` (pure, testable). Views only display it.
3. Terminology: use the repertory's own terms (rubric, remedy, grade, modality). Don't invent clinical claims in UI copy.
