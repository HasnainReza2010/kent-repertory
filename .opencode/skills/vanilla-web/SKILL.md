---
name: vanilla-web
description: How to write the browser-side code for Kent Repertory with plain HTML, CSS and vanilla JavaScript ES modules (no framework, no bundler). Use this skill whenever you create or edit anything under public/ — views, components, routing, state, rendering, localStorage, forms, tables, tabs, or fetch calls — even for small UI changes, so structure and XSS-safe rendering stay consistent.
---

# Vanilla web conventions

There is no framework, no bundler and no build step. Code that is not carefully structured turns into a tangle fast, so follow this layout and these patterns.

## File layout

```
public/
  index.html            single page, loads js/app.js as type="module"
  css/
    tokens.css          ALL colours, fonts, spacing, radii, shadows (CSS variables)
    base.css            reset, typography, layout primitives
    components.css      tabs, cards, badges, table, buttons, chips
  js/
    app.js              entry: init router, state, views
    router.js           hash router (#/search, #/clarify, #/matrix)
    store.js            tiny pub/sub state store
    storage.js          safe localStorage wrapper (versioned)
    api.js              fetch wrappers for /api/*
    dom.js              el() helper and render utilities
    views/              search.js, clarify.js, matrix.js (one per tab)
    components/         rubric-card.js, remedy-badge.js, matrix-table.js, tabs.js ...
  fonts/
```

Each module has one responsibility and exports plain functions. Views never import other views; they communicate through `store.js`.

## Rendering safely (mandatory)

Rubric text, remedy names and user input are data. **Never** put them into `innerHTML`, template-literal HTML, or `insertAdjacentHTML`. Build DOM with a helper:

```js
// dom.js
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.setAttribute('class', v); // never .className: read-only on SVG
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) node.setAttribute(k, '');
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false));
  return node; // strings become text nodes via append()
}
export const clear = (node) => node.replaceChildren();
```

Static, hard-coded markup in `index.html` is fine. Anything derived from data goes through `el()` or `textContent`. External links get `rel="noopener noreferrer"` and only `https:` URLs from our own data.

## State

A small store with subscribe/notify is enough:

```js
// store.js
export function createStore(initial) {
  let state = initial;
  const subs = new Set();
  return {
    get: () => state,
    set(patch) { state = { ...state, ...patch }; subs.forEach((fn) => fn(state)); },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
```

State shape (extend deliberately): `{ activeTab, query, chapter, limit, results, selectedRubric, basket: [rubricId...], remedyFilter, showAll }`. Treat state as immutable — always replace, never mutate in place. Views re-render only the part that changed.

## Persistence

`localStorage` can be unavailable or full. Always go through `storage.js`:

- wrap every read/write in `try/catch`; fall back to in-memory
- store `{ v: 1, basket: [...], notes: ... }` with a schema version; migrate or discard unknown versions
- store rubric IDs plus the minimum needed, not whole API responses
- never store anything beyond the user's case basket, notes and theme preference

## Routing and tabs

Hash routing: `#/search`, `#/clarify`, `#/matrix`. The router reads `location.hash`, updates `store.activeTab`, and handles `hashchange`. Tabs follow the WAI-ARIA tabs pattern: `role="tablist"`, `role="tab"` with `aria-selected`, `role="tabpanel"` with `aria-labelledby`, arrow-key navigation, roving `tabindex`. The Case Matrix tab shows a live basket-count badge (with an accessible label, e.g. `aria-label="Case Matrix, 3 rubrics"`).

## Network

- `api.js` wraps `fetch`, parses JSON, throws typed errors on non-2xx.
- Debounce search input (~250 ms) and cancel the previous request with `AbortController`.
- Every view renders four states: loading, empty, error (with retry), and content.

## Tables (Case Matrix)

Use a real `<table>` with `<th scope="col|row">`. On small screens wrap it in a horizontally scrollable container (`overflow-x: auto`) and keep the remedy-name column `position: sticky; left: 0`. Do not turn it into divs. Winner row is marked with text/icon as well as colour.

## Do / Don't

- Do: event delegation for lists; `DocumentFragment` for large lists; paginate or "load more" instead of rendering thousands of nodes.
- Do: respect `prefers-color-scheme` and a manual `data-theme="light|dark"` on `<html>`; both themes come only from tokens in `tokens.css`.
- Don't: use inline styles for theming, global variables, `document.write`, `eval`, inline `onclick=`, or `innerHTML` with data.
- Don't: add a library "just for this". If you feel the need, record it in `docs/DECISIONS.md` and ask.
- Optional: add `// @ts-check` and JSDoc types to catch mistakes in the editor — no build step.
