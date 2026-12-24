---
name: bangla-ui
description: Bangla (Bengali) typography, bilingual UI copy, text normalisation and the Bangla-to-English medical dictionary used for Kent Repertory search. Use this skill whenever you write or change user-facing text, choose or load fonts, style text, format numbers/dates, handle Bangla input in the search box, or build/extend the translation dictionary — even if the task looks like plain English UI work, because every screen is bilingual.
---

# Bangla UI and search

## Language policy

- UI is **Bangla-first with English alongside where clinicians need it** (rubric text and remedy names stay in the original English). Provide a language toggle (BN / EN) if the design calls for it; keep all strings in one place, e.g. `public/js/i18n.js` exporting `{ bn: {...}, en: {...} }`. No hard-coded user-facing strings inside components.
- Mark languages in HTML: `<html lang="bn">`, and `lang="en"` on English fragments (rubric text, abbreviations) so screen readers and font fallback behave.
- Keep medical English terms in parentheses when a Bangla explanation might be ambiguous: `মাথাব্যথা (Headache)`.

## Typography

- Fonts: use a Bangla-capable family. Good defaults: **Noto Sans Bengali** or **Hind Siliguri** for body/UI, **Noto Serif Bengali** for headings if a serif look is wanted. Self-host WOFF2 files in `public/fonts/` (preferred, no third-party request) or document the chosen CDN in `docs/DECISIONS.md`.
- A decorative Latin display font for the logo/headings **usually lacks Bangla glyphs**. Always declare a fallback stack with a Bangla font right after it, e.g. `font-family: "Display Font", "Noto Serif Bengali", serif;`, and test a Bangla heading.
- Use `font-display: swap`. Preload only the primary body font weight.
- Sizing: body ≥ 16px. Bangla needs more vertical room: `line-height: 1.6–1.8` for body, ≥ 1.4 for headings. Never clip with fixed heights; conjunct characters and matras extend above/below the line.
- No `letter-spacing` on Bangla text, no `text-transform: uppercase` expectations (Bangla has no case), no italic-for-emphasis (synthetic italics look poor) — use weight or colour instead.
- Truncation: avoid ellipsis cutting inside a word on narrow screens; prefer wrapping (`overflow-wrap: anywhere` where needed).
- Numerals: store/compute with ASCII digits. Display with `Intl.NumberFormat('bn-BD')` only if the user selects Bangla digits; otherwise keep Latin digits for page numbers, scores and grades so they match the source.

## Input and normalisation (search box)

Users type Bangla via different keyboards, so normalise before matching. Put this in `lib/normalize.js` (pure, tested):

1. `String.prototype.normalize('NFC')`.
2. Trim; collapse repeated whitespace; lowercase Latin letters.
3. Remove zero-width joiner/non-joiner (U+200D, U+200C) **for matching only**, never in displayed text.
4. Map common variant forms to one form (e.g. precomposed `ড়` `ঢ়` `য়` vs. base letter + nukta) — keep a documented table.
5. Strip punctuation except hyphen and apostrophe that occur inside words.

Listen to `compositionstart`/`compositionend` on the input so debounced search does not fire in the middle of IME composition.

Mixed-script queries (e.g. "মাথা pain") are valid: tokenise by whitespace, translate Bangla tokens, keep Latin tokens as they are.

## Bangla → English dictionary

- File: `data/dictionary/bn-en.json`. Shape:

```json
{
  "version": 1,
  "entries": [
    { "bn": ["মাথাব্যথা", "মাথা ব্যথা", "মাথার যন্ত্রণা"], "en": ["headache", "head pain"], "chapter": "head" }
  ]
}
```

- Every entry lists **all spellings** a user may type (with and without space, colloquial/formal) and the **repertory-style English** terms (Kent uses terms like "sadness", "weeping", "fear", "restlessness" rather than modern phrasing). Check candidate terms against the ingested rubric text — a translation that matches no rubric is useless.
- Support multi-word phrases first (longest match wins), then single words. Support simple suffix stripping for common Bangla inflections (-টা, -টি, -গুলো, -র, -ে, -তে) in a documented list.
- Start with ~200–300 high-value symptoms (head, mind/emotions, fever, cough, stomach, sleep, skin, pain types, sides, times of day, aggravation/amelioration words) and extend it from real queries.
- Provide a tested function `translateQuery(text) -> { tokens, englishTerms, unmatched }`. Surface `unmatched` words in the UI ("couldn't translate: …") instead of silently dropping them.
- No LLM or network translation in the MVP. A cloud fallback may be added later behind a flag; record it in `docs/DECISIONS.md` first.

## Bilingual copy guidelines

- Short, clear, clinician-friendly Bangla; avoid heavy Sanskritised words when a common one exists.
- Buttons: verbs. e.g. `কেসে যোগ করুন` (Add to Case), `স্পষ্ট করুন` (Clarify), `সব মুছুন` (Clear All), `CSV এক্সপোর্ট` (Export CSV).
- Empty/error states say what happened and what to do next, in Bangla and English.
- Clinical disclaimer text lives in `repertory-domain`; reuse it verbatim.

## Checks before you finish

- Render a Bangla heading, a long Bangla paragraph and a mixed Bangla/English line at 360px and 1280px: no clipped matras, no tofu boxes (□).
- Type queries with and without spaces, with ZWJ variants — results should match.
- Tests for `normalize` and `translateQuery` pass (`node --test`).
