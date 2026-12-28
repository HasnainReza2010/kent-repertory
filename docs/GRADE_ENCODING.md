# Kent's Repertory — grade encoding (Phase 1 pilot)

Status: **approved by the user and applied to the full crawl** (roadmap Phase 1, 2026-12-28).
Source: `http://homeoint.org/books/kentrep/index.htm` and its chapter pages.
Pilot chapters: **Hearing** (pp. 321–323) and **Vertigo** (pp. 96–106).
Raw HTML was downloaded once to `data/raw/` (git-ignored) on 2026-12-28 and decoded as
`windows-1252`.

## Finding

Each remedy token in a rubric's remedy list is encoded by **font styling**, not by a
separate digit or symbol:

| Grade | Meaning in Kent | HTML styling observed |
|---|---|---|
| **1** | plain / least characteristic | plain text — no `<b>`, no `<i>`, no `<font color>` |
| **2** | italic | italic + blue: `<i>` with `<font color="#0000ff">` |
| **3** | bold / most characteristic | bold + red: `<b>` with `<font color="#ff0000">` |

No other remedy styling was found in either pilot chapter: all `color=` attributes in
the cached pilot HTML are `#0000ff` or `#ff0000`, and the parser found **0**
remedy-style anomalies across 5,044 remedy tokens.

## Raw HTML examples

Hearing p. 321, rubric `ACUTE` (the first remedies and a later mixed-style stretch):

```html
<p>ACUTE</b> : <b><font COLOR="#ff0000">Acon.</b></font>, agar., aloe., alum., am-c.,
<i><font COLOR="#0000ff">anac.</font>, </i>ang., apis., arn., ars-i., ars.,
<i><font COLOR="#0000ff">asar.</font>, </i>atro., ...
```

- `Acon.` → grade **3** (`<b>` + red `#ff0000`)
- `agar.` → grade **1** (plain)
- `anac.` → grade **2** (`<i>` + blue `#0000ff`)

The same rule holds when the source reuses an open italic/color state across several
remedies:

```html
<i><font COLOR="#0000ff">cact.</font>, <font COLOR="#0000ff">cham.</font>,
<font COLOR="#0000ff">coff.</font>, <font COLOR="#0000ff">lyc.</font>,
<font COLOR="#0000ff">nat-c.</font>, </i>
```

Here `cact.`, `cham.`, `coff.`, `lyc.` and `nat-c.` are all grade **2**: the outer
`<i>` remains open even though only the color is repeated on later tokens.

Vertigo p. 96 has the same three patterns (`aesc.` grade 2, `Acon.` grade 3, `act-sp.`
grade 1, etc.). Old, malformed markup is common: tags cross paragraph boundaries and
close out of order (for example a `<p>ACUTE</b> : <b><font ...>` block whose italic/font
state continues into the next paragraph). The tokenizer therefore tracks bold, italic
and color state across malformed tags and paragraph boundaries, and only classifies a
remedy after the complete token is assembled.

## Parser rule

`lib/kent-parser.js` → `gradeFromStyle(bold, italic, color)`:

| bold | italic | color | Grade |
|---|---|---|---|
| false | false | none | 1 |
| false | true | `#0000ff` | 2 |
| true | false | `#ff0000` | 3 |

Color hex is matched case-insensitively; black (`#000000`) is treated as no color.
Any other combination (wrong color, bold+italic, red-only, blue-only, a token split
across style changes, etc.) is **not** assigned a grade. That token is omitted from
`remedies` and reported in `data/processed/parse-report.json` with chapter, page,
position, snippet and detail, so the issue is reviewed instead of guessed. Text is
kept exactly as in the source (only whitespace is trimmed/collapsed); remedy
abbreviation casing and punctuation are preserved.

## Pilot result

| Chapter | Pages | Rubrics | Remedies | Grade 1 | Grade 2 | Grade 3 | Grade-style anomalies |
|---|---|---:|---:|---:|---:|---:|---:|
| Hearing | 321–323 (3 pages) | 145 | 827 | 470 | 271 | 86 | 0 |
| Vertigo | 96–106 (11 pages) | 430 | 4,217 | 2,836 | 1,163 | 218 | 0 |
| **Total** | **14 pages** | **575** | **5,044** | **3,306** | **1,434** | **304** | **0** |

Rubrics with no remedies (cross-references, e.g. Hearing `mechanical injuries (See
Concussion)`) are kept with `remedies: []`; they are not assigned a grade or dropped.

Other parse-report items are structural, not grade-related: `depth_clamped` for
malformed extra `<dir>` nesting (4 in Vertigo) and `duplicate_page` for page files that
overlap at a page boundary (2 in Vertigo). See `docs/DECISIONS.md`.

## Reproduce

```sh
node scripts/crawl.js --chapters hearing,vertigo
node scripts/parse.js --chapters hearing,vertigo
node scripts/validate.js --allow-partial
```

The 50-rubric manual spot-check list (25 Hearing p. 321, 25 Vertigo p. 100, compared
against the cached raw HTML) is in `data/fixtures/spot-check.json` and asserted by
`test/kent-parser.test.js`.

## Full-crawl confirmation (all 38 chapters)

The approved encoding was applied to all 38 chapters: **65,607 rubrics, 447,776
remedies**, grade histogram **292,328 / 121,683 / 33,765** (grade 1/2/3), with **0**
remedy-style or abbreviation anomalies in `parse-report.json` (only the structural
`depth_clamped=838` and `duplicate_page=281` items remain; see `docs/DECISIONS.md`
D-009/D-010).
