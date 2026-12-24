---
name: frontend-design
description: Visual design direction and UI quality bar for Kent Repertory — design tokens, layout for the Search, Clarify and Case Matrix screens, tabs/navigation, rubric cards, grade badges, the matrix table, theming and motion — in plain CSS. Use this skill whenever you create or restyle any screen, component, colour, font pairing, icon or layout, or write CSS, so the result looks intentional and distinctive rather than like a generic template.
---

# Frontend design

## Source of truth

1. `docs/DESIGN.md` — the chosen design direction (palette, fonts, mood, component sketches). **If it does not exist or is incomplete, stop and ask; do not invent a look.**
2. Any screenshot or mockup the user shares is a **mood reference, not a spec**. Don't copy it pixel for pixel and don't treat its colours or layout as mandatory unless `docs/DESIGN.md` says so.
3. Functional requirements come from the PRD and are fixed; the look is flexible (see below).

## What is fixed vs. flexible

**Fixed (from the PRD):**
- Three main areas: Search, Clarify, Case Matrix, with a live count badge for the case basket.
- Rubric card content: page number, depth, match %, path, grade-styled remedy badges, source link, `+ Add to Case` and `Clarify` actions.
- Clarify: empty state, selected rubric info, sub-rubric modality chips with counts, patient questions, clear (✕) button.
- Case Matrix: basket tags R1…Rn with remove/Clear All, remedy filter, "Showing X of Y", Show All toggle, Export CSV, ranked matrix with Rank, Remedy, Abbr, Coverage bar, Score and one column per rubric; Winner highlighted.
- Light and dark themes; mobile and desktop usability; visible clinical disclaimer.

**Flexible:** colours, typography, icon style, tab vs bottom navigation (a common good pattern: bottom bar on phones, top tabs on wide screens), card shape, illustration/ornament, motion.

## Tokens first

All visual decisions live in `public/css/tokens.css` as CSS custom properties; components use only tokens, never raw hex values.

```css
:root {
  /* colour roles, not colour names */
  --color-bg: ; --color-surface: ; --color-surface-alt: ;
  --color-text: ; --color-text-muted: ; --color-border: ;
  --color-accent: ; --color-accent-contrast: ; --color-focus: ;
  --color-grade-1: ; --color-grade-2: ; --color-grade-3: ;
  --color-winner: ;
  /* type */
  --font-display: ; --font-body: ; --font-mono: ;
  --text-sm: ; --text-md: ; --text-lg: ; --text-xl: ;
  /* space, radius, shadow, motion */
  --space-1: .25rem; --space-2: .5rem; --space-3: .75rem; --space-4: 1rem; --space-6: 1.5rem; --space-8: 2rem;
  --radius-sm: ; --radius-md: ; --radius-lg: ;
  --shadow-1: ; --shadow-2: ;
  --dur-fast: 120ms; --dur-med: 240ms; --ease: cubic-bezier(.2,.7,.2,1);
}
:root[data-theme="dark"] { /* redefine the same roles */ }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { /* same dark values */ } }
```

Changing the whole look must be possible by editing tokens (and a few component rules) only.

## Design quality bar

- **Intentional identity.** Choose one clear aesthetic direction from `docs/DESIGN.md` and commit to it: a characterful display font for the logo/headings paired with a highly legible body font, a limited palette with one strong accent, consistent shapes. Avoid default-looking UI: stock blue buttons, grey boxes, uniform shadows, generic system-font stacks everywhere.
- **Clinical clarity beats decoration.** This is a data-dense professional tool: scan-ability, hierarchy and calm spacing come first. Ornament is allowed but must not reduce legibility.
- **Hierarchy.** On a rubric card the rubric path and remedy badges are primary; page/depth/match are secondary; source link is tertiary.
- **Grades.** Grade 1/2/3 must be distinguishable by more than colour: e.g. weight (normal/italic/bold), outline vs fill, or a small numeral. Provide a legend.
- **Matrix.** Dense but breathable; Winner row clearly marked (icon + label + colour); coverage bar with the `n/m` numbers as text; zebra or hairline rows; sticky header and first column; numbers use tabular figures (`font-variant-numeric: tabular-nums`).
- **Bangla first.** Pair fonts so Bangla and Latin look balanced (see `bangla-ui`). Test every heading in Bangla.
- **Motion.** Subtle and purposeful (tab switch, card add-to-case feedback, winner reveal). Use transitions on `transform`/`opacity`, keep under ~300ms, and disable under `prefers-reduced-motion: reduce`.
- **States.** Design hover, focus-visible, active, disabled, loading (skeleton), empty and error for every interactive element.
- **Icons.** Inline SVG (single sprite or per-icon files in `public/`), `aria-hidden="true"` when decorative, accessible names when functional. Don't import icon libraries.

## Layout guidance

- Mobile-first CSS: base styles for 360px, enhance with `min-width` media queries (≈ 768px, 1100px). Use CSS grid/flexbox and `clamp()` for fluid type and spacing.
- Content max-width on desktop (≈ 1100–1200px) with a two-pane option for Search (results + Clarify/preview) if it improves workflow — propose it in `docs/DESIGN.md` before building.
- Bottom navigation on phones must respect safe areas: `padding-bottom: env(safe-area-inset-bottom)` and `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`.
- Don't hide primary actions behind hover; everything works by touch and keyboard.

## Accessibility (non-negotiable)

Contrast ≥ 4.5:1 for text, ≥ 3:1 for UI borders/icons; visible `:focus-visible` outline using `--color-focus`; targets ≥ 44px; semantic elements (`nav`, `main`, `button`, `table`); colour never the only signal; both themes meet contrast.

## Process

1. Read `docs/DESIGN.md`; if missing, propose 2–3 short design directions (palette, fonts, mood, one sketch of the rubric card and the matrix) and wait for the user's choice.
2. Build `tokens.css` and `base.css` first, then components, then screens.
3. Review each screen at 360px and 1280px in both themes, in Bangla and English, before reporting done (see `testing-qa`).
