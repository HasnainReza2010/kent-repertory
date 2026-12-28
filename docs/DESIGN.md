# Kent Repertory — design direction (Phase 3, selected)

Status: **selected by the user — Direction B “Ink & Mint” (2026-12-29)**.
Implementation follows this file; colours, spacing, fonts and motion live in
`public/css/tokens.css`.

## Aesthetic

Modern clinical calm: cool off-white/slate surfaces, deep teal accent, mint
highlights, generous white space and minimal ornament. All-sans typography with
`Hind Siliguri` (self-hosted WOFF2, 400/600/700, Bengali + Latin + Latin-ext
subsets) so Bangla and English UI share one voice. Latin rubric text and remedy
abbreviations use the same body family so source text is never visually altered.

## Tokens (exact values)

### Light

| Role | Value |
|---|---|
| background | `#F5F8F7` |
| surface / card | `#FFFFFF` |
| alternate surface | `#EAF2EF` |
| text | `#10201C` |
| muted text | `#526A62` |
| border (decorative) | `#CBDCD5` |
| border (interactive, ≥3:1) | `#6F8A81` |
| primary accent | `#0E6B5C` |
| accent hover | `#0B5D50` |
| accent contrast text | `#FFFFFF` |
| accent soft fill | `#E6F4F0` |
| focus ring | `#0B5D50` |
| winner highlight | `#0F766E` |
| grade 1 text | `#10201C` (plain weight) |
| grade 2 text | `#1D4ED8` (italic, blue) |
| grade 3 text | `#B91C1C` (bold, red) |
| danger | `#B42318` |
| danger soft | `#FEE4E2` |
| warning text / soft | `#7A4200` / `#FFF4E5` |

### Dark (also applied under `prefers-color-scheme: dark` when no manual theme)

| Role | Value |
|---|---|
| background | `#0C1614` |
| surface / card | `#13211E` |
| alternate surface | `#1B2E29` |
| text | `#E8F1EE` |
| muted text | `#9DB2AA` |
| border (decorative) | `#2D463F` |
| border (interactive, ≥3:1) | `#5F857A` |
| primary accent (mint) | `#6ED7BD` |
| accent hover | `#8BE2CC` |
| accent contrast text | `#06231D` |
| accent soft fill | `#16342D` |
| focus ring | `#F5C26B` |
| winner highlight | `#6ED7BD` |
| grade 1 text | `#E8F1EE` (plain weight) |
| grade 2 text | `#8AB4FF` (italic) |
| grade 3 text | `#FF9B9B` (bold) |
| danger | `#FFB4AB` |
| danger soft | `#3B1212` |
| warning text / soft | `#F5C26B` / `#3A2A12` |

### Shape, type, motion

- Radii: `4px` (chips), `8px` (controls), `14px` (cards), `999px` (pills).
- Spacing scale: `4, 8, 12, 16, 24, 32, 48px`.
- Body text ≥ 16px; line-height 1.7 for Bangla-heavy copy, 1.5 for English
  fragment text; headings line-height ≥ 1.35. No letter-spacing or uppercase
  transform on Bangla.
- Shadows: very soft teal-tinted lift (`--shadow-1`, `--shadow-2`), never heavy.
- Motion: 160–220ms ease-out on transforms/opacity and tab underline; disabled
  under `prefers-reduced-motion: reduce`.
- Transparency/backdrop: header and sticky mobile search bar may use a translucent
  surface with `backdrop-filter`; content remains readable without it.

## Layout

- Header: wordmark with a small ink/mint emblem, tagline, BN/EN segmented toggle
  and light/dark icon toggle. Sticky on desktop, static on phones so content keeps
  vertical room.
- Navigation: one ARIA tablist. Desktop shows pill tabs under the header; phones
  show a fixed bottom tab bar with safe-area padding (`env(safe-area-inset-bottom)`).
  Case Matrix carries a live basket count badge.
- Disclaimer: visible on the main screen under the header (localized verbatim
  clinical disclaimer); never hidden behind a tooltip or modal.
- Search tab:
  - Hero with heading, one-line guidance, search form (Bangla/English/mixed; max
    200 chars, composition-aware 250ms debounce, abort previous request) and
    quick-search chips.
  - Mobile single column: filters/translation/legend rail first, then results.
  - Desktop ≥ 1100px: max-width 1160px, 300px sticky rail (chapter, limit,
    translated terms, unmatched warning, grade legend) beside the wider results
    column.
  - Cards in a vertical feed, initial limit 20, “Load more” steps 20 → 50 → 100.
  - States: loading skeleton, initial empty, no results, error with retry.
- Clarify tab: Phase 3 shell shows the empty state with a back-to-Search button;
  choosing Clarify on a card selects that rubric and shows minimal selected
  context until the full assistant lands in Phase 5.
- Case Matrix tab: Phase 3 shell shows the basket count / placeholder; full
  matrix arrives in Phase 4.

## Rubric card

- Soft 1px border card with a subtle lift on hover; clean white (dark: raised
  deep green) surface.
- Top row: ancestor breadcrumb (`HEAD › PAIN`) + rubric text as card heading
  (`lang="en"`); right side SVG match ring with `%` and accessible match label.
- Meta row: page number, depth, and source link (`rel="noopener noreferrer"`,
  HTTP(S) URLs only). Source link keeps the exact source URL from the corpus.
- Remedy badges: source order, small pills with abbreviation + grade numeral;
  grade 1 plain neutral, grade 2 italic blue, grade 3 bold red. Show first 18
  with a “show N more” button so large rubrics (up to hundreds of remedies) do
  not flood the feed. A three-row legend explains grade meanings.
- Actions: primary `+ কেসে যোগ করুন / + Add to Case` (changes to added/disabled
  state, updates basket badge and persists), secondary `স্পষ্ট করুন / Clarify`.
  Both are ≥44px touch targets and fully keyboard operable.
- Match ring: inline SVG using `pathLength="100"` attributes (no inline styles).

## Accessibility & safety

- Text contrast ≥ 4.5:1; interactive borders and focus rings ≥ 3:1, verified by
  `test/contrast.test.js` against token values.
- Grades differ by numeral, weight and style as well as colour.
- All dynamic DOM built with `el()`/DOM APIs and `textContent`; no `innerHTML`,
  no inline handlers, no inline style. CSP stays `default-src 'self'`.
- Touch targets ≥ 44px; visible `:focus-visible`; skip link; single `<h1>`;
  roving tabindex tabs with arrow/Home/End keys; live announcements for search
  count and add-to-case.
