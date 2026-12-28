# Kent Repertory — design directions (Phase 3 checkpoint)

Status: **awaiting the user's choice** before any UI code is written.
Roadmap Phase 3 requires this checkpoint: propose 2–3 directions, then build the chosen one.

## Fixed requirements (do not change with the direction)

- Three main areas: **Search**, **Clarify**, **Case Matrix**, with a live basket count badge.
- Rubric card: page number, depth, match %, path breadcrumb, grade-styled remedy badges,
  source link, `কেসে যোগ করুন / + Add to Case` and `স্পষ্ট করুন / Clarify`.
- Clarify: empty state, selected rubric info, sub-rubric modality chips with counts,
  patient questions, clear (✕) button (built in Phase 5; the Phase 3 shell has the tab
  and its empty state).
- Case Matrix: basket tags R1…Rn with remove/Clear All, remedy filter, “Showing X of Y”,
  Show All toggle, Export CSV, ranked matrix with Winner highlight (built in Phase 4;
  the Phase 3 shell has the tab and basket badge).
- Light and dark themes; mobile-first from 360px to desktop; Bangla-first UI with a
  BN/EN toggle; the verbatim clinical disclaimer is visible on the main screen.
- Tests with `node:test`; no framework, no bundler, no runtime third-party requests,
  no CDN scripts/fonts.
- **Grade encoding:** 1 = plain, 2 = italic blue, 3 = bold red. In the UI we keep the
  source hue family but tune the exact token values for WCAG AA contrast, and add
  non-colour cues (weight: normal / italic / bold + numeral `1`/`2`/`3` + badge shape).
  A legend explains the three grades.
- **Fonts:** self-host WOFF2 files in `public/fonts/` with `font-display: swap`; preload
  only the primary body font weight. Bangla body `line-height` 1.6–1.8; no
  `letter-spacing` or uppercase transform on Bangla text.
- **Shell navigation:** mobile bottom tab bar with safe-area padding
  (`env(safe-area-inset-bottom)`); top tab bar on wide screens; ARIA tab pattern with
  arrow-key navigation. Header carries the wordmark, BN/EN toggle and light/dark toggle.

## Shared layout default (same in all three directions unless you prefer otherwise)

- Mobile: single-column Search tab; sticky search/filter bar below the header; result
  cards in a vertical feed; pagination/“আরও দেখান / Load more” rather than rendering
  thousands of nodes.
- Desktop ≥ 1100px: max-width ~1160px; Search shows a narrow sticky filter/summary rail
  (chapter select, limit, active filters, grade legend, translated terms/unmatched
  warning) beside the results column. Phase 5 can upgrade the right side into a Clarify
  preview pane without changing the card design.
- Every interactive state has hover, focus-visible, active, disabled, loading skeleton,
  empty and error-with-retry styling. Touch targets are at least 44px.
- No raw hex values in components: all colours, spacing, radii, shadows and motion live
  in `public/css/tokens.css`.

---

## Direction A — “Vaidya's Ledger” (warm botanical editorial) — recommended

**Mood:** a calm apothecary ledger — warm paper, deep forest green, terracotta/gold
accents. Feels specific to homeopathy and readable for long clinical sessions without
being decorative or old-fashioned. A serif Bangla display face gives the wordmark and
chapter headings character; a humanist Bangla sans keeps dense remedy lists clear.

**Palette (light):** warm paper `#F6F1E7` background, `#FFFDF7` cards, `#EFE7D8`
alternate surface, deep ink `#1F2A24` text, muted `#526158` secondary text, `#D8CDBB`
hairlines, forest `#1F5C45` primary accent with white contrast text, terracotta
`#B4532A` focus/active accent, ochre `#A16207` winner highlight.
**Palette (dark):** `#111713` background, `#19221C` cards, `#223028` alt surface,
`#EDF3EC` text, `#A9B8AD` muted, `#34443A` borders, mint `#7BD3AD` accent with dark
contrast text, amber `#F0B46A` focus/winner.

**Typography:** headings `Noto Serif Bengali` (self-hosted, 600/700); body/UI
`Hind Siliguri` (self-hosted 400/600). Latin rubric text/remedies use the body family;
Latin fragments in headings fall back to a serif face (`Noto Serif` or Georgia) beside
the Bangla serif.

**Shape & feel:** 12px card radius, 3px left rule in the accent colour, subtle paper
shadow, remedy badges as small rounded rectangular chips with numeral + grade weight,
section dividers as warm hairlines. Motion: gentle card lift/add feedback, tab ink-slide
under 240ms.

**Rubric card sketch:**

```
┌─▌ HEAD › PAIN, headache in general › morning          [৯২% মিল] ─┐
│  ▌ morning                                                        │
│  পৃষ্ঠা ১৩৩ · গভীরতা ১ ·                      [উৎস দেখুন ↗]       │
│                                                                    │
│  Acon.³  Bell.³  Nux-v.²  Sulph.²  Puls.¹  Nat-m.¹  ...           │
│  [১ সাধারণ]   [২ ইটালিক নীল]   [৩ বোল্ড লাল]                      │
│                                                                    │
│  [ + কেসে যোগ করুন ]                         [ স্পষ্ট করুন ]       │
└────────────────────────────────────────────────────────────────────┘
```

**Matrix sketch:** ledger rows with alternating warm paper bands, hairline rules,
sticky Remedy column and sticky header, winner row with ochre crown + left rule and
text label “Winner / বিজয়ী”, coverage as `3/6` + thin bar, tabular numerals.

**Trade-offs:** warmest and most distinctive; needs careful contrast checking on paper
tones. Best if you want the app to feel like a modern classical repertory.

---

## Direction B — “Ink & Mint” (modern clinical calm)

**Mood:** clean, contemporary clinical tool — cool off-white/slate, deep teal accent
with mint highlights, generous white space, minimal ornament. The safest fast-scanning
dashboard feel for a busy practitioner.

**Palette (light):** `#F5F8F7` background, `#FFFFFF` cards, `#EAF2EF` alt surface,
`#10201C` text, `#526A62` muted, `#CBDCD5` borders, deep teal `#0E6B5C` accent with
white contrast text, `#0B5D50` focus, `#0F766E` winner highlight.
**Palette (dark):** `#0C1614` background, `#13211E` cards, `#1B2E29` alt surface,
`#E8F1EE` text, `#9DB2AA` muted, `#2D463F` borders, mint `#6ED7BD` accent with dark
contrast text, warm amber focus `#F5C26B`.

**Typography:** all-sans: `Hind Siliguri` (self-hosted 400/600/700) for both Bangla and
UI Latin; `Noto Sans Bengali` fallback. Headings tight, body 16px, strong numeric
weights. No serif anywhere.

**Shape & feel:** 14px cards, soft borders instead of heavy shadows, pill tabs, grade
badges as small filled/outline pills with colour + numeral + font weight; path shown as
a compact breadcrumb with chevrons; match % as a small circular/ring badge. Motion:
quick cross-fade/translate on tab switch and card mount, 180ms.

**Rubric card sketch:**

```
┌────────────────────────────────────────────────────────────────────┐
│ HEAD › PAIN, headache in general › morning             ◯ 92%      │
│ morning                                                            │
│ পৃষ্ঠা 133 · গভীরতা 1 ·                            উৎস ↗           │
│  Acon.³  Bell.³  Nux-v.²  Sulph.²  Puls.¹                         │
│  [ + কেসে যোগ করুন ]                         [ স্পষ্ট করুন ]       │
└────────────────────────────────────────────────────────────────────┘
```

**Matrix sketch:** crisp white table, zebra mint-tinted rows, sticky header + first
column, teal winner row with icon + “Winner” label, coverage bar in teal, tabular
figures.

**Trade-offs:** lowest risk and very legible; less distinctive than A/C. Best if you
want a familiar, modern health-app aesthetic.

---

## Direction C — “Scholar's Folio” (archival print / classical repertory)

**Mood:** a scholarly printed folio — ivory paper, near-black ink, oxblood red and
antique gold, hairline rules, bookish index-tab navigation, tighter editorial grid. It
leans into Kent's historical text and feels like a serious reference desk.

**Palette (light):** `#FBF7EE` background, `#FFFDF8` cards, `#F1E9DA` alt surface,
`#211C16` ink text, `#675B4D` muted, `#D9CDBA` rules, oxblood `#7A2E2E` accent with
white contrast text, `#8A5A00` focus/winner gold.
**Palette (dark):** `#14100C` background, `#1C1712` cards, `#28211A` alt surface,
`#F1E9DC` text, `#BFAF9C` muted, `#443A2E` rules, muted brick `#E08A7A` accent with
dark contrast text, gold `#E2B866` focus/winner.

**Typography:** headings `Noto Serif Bengali` 700, body `Noto Serif Bengali` 400 with
`Hind Siliguri` 400 for dense remedy lists/controls; Latin fragments in `Noto Serif` /
Georgia fallback. Slightly smaller metadata type but body stays ≥16px.

**Shape & feel:** 4–6px radii, 1px ink rules, square-ish chips, book-tab active state
in the top bar, numbered page/meta markers, subtle dotted leaders in the matrix header.
Motion: restrained ink underline/slide, 160ms.

**Rubric card sketch:**

```
┌────────────────────────────────────────────────────────────────────┐
│ HEAD / PAIN, headache in general / morning              [ ৯২% ]     │
│ ────────────────────────────────────────────────────────────────── │
│ morning                                            p. 133 · depth 1 │
│ Acon.³  Bell.³  Nux-v.²  Sulph.²  Puls.¹  Nat-m.¹                  │
│ [ + কেসে যোগ করুন ]                         [ স্পষ্ট করুন ]  উৎস ↗  │
└────────────────────────────────────────────────────────────────────┘
```

**Matrix sketch:** printed-ledger table with double header rule, ivory zebra rows,
sticky first column, winner row in oxblood with gold crown + “Winner / বিজয়ী” text,
coverage as numeric `3/6` + hairline bar.

**Trade-offs:** strongest archival identity; denser/smaller chips need extra attention
on 360px phones, and dark mode needs warm-grey tuning. Best if you want the tool to
feel like a classic repertory volume.

---

## Choice needed

Please pick **A**, **B**, or **C**. You can also mix one detail from another direction
(for example, “Direction A with the matrix from B” or “Direction C with a bottom nav
on phones”). Once chosen, this file will be updated to the selected direction with
exact tokens, and Phase 3 implementation starts:

1. `public/css/tokens.css` + `base.css` + `components.css`
2. `public/index.html` shell, hash router, tabs/nav, theme + BN/EN toggles, basket count
3. Search tab: filters, translated-terms/unmatched feedback, result cards, grade legend,
   loading/empty/error states, `+ Add to Case` and `Clarify` wiring to shared state
4. Tests (`node --test`) and 360px/1280px light/dark BN/EN review
