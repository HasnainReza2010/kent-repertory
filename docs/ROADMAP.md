# Kent Repertory — Roadmap

| Phase | Work | Done when |
|---|---|---|
| 0 | Scaffold (public/, api/, lib/, scripts/, data/, test/, docs/), package.json (type: module, scripts dev/test, zero dependencies), server.js, /api/health, minimal vercel.json, .gitignore (data/raw), .vercelignore, docs/DECISIONS.md | `node server.js` serves public/index.html and /api/health; `node --test` runs with at least one real test; Vercel deploy works |
| 1 | Ingestion: crawler, lib/html-lite.js, parser, validator, golden fixtures. Pilot on 1–2 chapters FIRST; document grade encoding in docs/GRADE_ENCODING.md; STOP for my approval before the full crawl | Chapter count matches the index; rubric count reported vs PRD ~91,999; 50 random rubrics verified; parser and grade tests pass |
| 2 | normalize, translate, bn-en dictionary (~200–300 terms), index builder, search, /api/search, /api/chapters, /api/rubric/:id | Bangla and English queries return relevant rubrics; cold-start time and data size recorded in DECISIONS.md |
| 3 | DESIGN CHECKPOINT: propose 2–3 directions in docs/DESIGN.md and wait for my choice; then UI shell, tokens, themes, tabs/nav with basket badge, Search tab | Works at phone width and in desktop-site mode, light/dark, Bangla/English |
| 4 | scoring.js (deterministic), basket R1..Rn, Case Matrix tab, CSV export, localStorage | Hand-calculated cases match exactly; export includes the disclaimer |
| 5 | Clarify tab: empty state, modality chips, rule-based Bangla/English questions | Correct chips, questions, path/page/chapter |
| 6 | Polish, accessibility, states, disclaimer, manual QA, production deploy | testing-qa checklist done with evidence |
| 7 | Holistic Care merge — OUT OF SCOPE until I ask | — |
