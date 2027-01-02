// @ts-check
/**
 * Dev-only overflow detector enabled with ?debug=overflow.
 * Safe DOM only: banner text and list items use textContent via `el()`.
 */
import { el, replaceChildren } from './dom.js';

const BANNER_ID = 'overflow-debug-banner';
const OUTLINE_CLASS = 'overflow-debug-outline';
const MAX_ITEMS = 50;

/** @param {string | null | undefined} search @returns {boolean} */
export function isOverflowDebugEnabled(search) {
  if (typeof search !== 'string' || !search) return false;
  try {
    return new URLSearchParams(search)
      .getAll('debug')
      .some((value) => value.split(',').map((part) => part.trim()).includes('overflow'));
  } catch {
    return false;
  }
}

/** @param {any} node @returns {any} */
function parentElementOf(node) {
  const parent = node?.parentElement ?? node?.parentNode ?? null;
  if (!parent || parent.nodeType === 3) return null;
  return parent;
}

/** @param {any} node @param {any} ancestor @returns {boolean} */
function isDescendantOf(node, ancestor) {
  let current = parentElementOf(node);
  while (current) {
    if (current === ancestor) return true;
    current = parentElementOf(current);
  }
  return false;
}

/** @param {any} win @param {any} node @returns {any} */
function computedStyle(win, node) {
  try {
    if (win && typeof win.getComputedStyle === 'function') return win.getComputedStyle(node);
    if (typeof getComputedStyle === 'function') return getComputedStyle(node);
  } catch {
    // Ignore and treat the ancestor as unclipped.
  }
  return null;
}

/**
 * True when an ancestor scroll/clip container already contains the overflow.
 * @param {any} node
 * @param {{ right: number }} rect
 * @param {any} win
 * @param {any} body
 */
function isClippedByAncestor(node, rect, win, body) {
  let ancestor = parentElementOf(node);
  while (ancestor && ancestor !== body) {
    const style = computedStyle(win, ancestor);
    const overflowX = style?.overflowX ?? '';
    if (overflowX === 'auto' || overflowX === 'scroll' || overflowX === 'hidden' || overflowX === 'clip') {
      const ancestorRect = ancestor.getBoundingClientRect?.();
      if (ancestorRect && rect.right > ancestorRect.right + 0.5) return true;
    }
    ancestor = parentElementOf(ancestor);
  }
  return false;
}

/**
 * Find top-level visible elements whose right edge extends past the viewport
 * and is not clipped by an ancestor scroll container.
 * @param {any} doc
 * @param {any} win
 */
export function findOverflowingElements(doc, win) {
  const innerWidth = Number(win?.innerWidth) || 0;
  const scrollWidth = Number(doc?.documentElement?.scrollWidth) || innerWidth;
  if (!doc || !doc.body || innerWidth <= 0) {
    return { innerWidth, scrollWidth, items: [], clippedCount: 0 };
  }
  const banner = typeof doc.getElementById === 'function' ? doc.getElementById(BANNER_ID) : null;
  const nodes = [doc.documentElement, doc.body, ...doc.body.querySelectorAll('*')].filter(Boolean);
  /** @type {{ node: any, tag: string, cls: string, right: number, width: number }[]} */
  const candidates = [];
  let clippedCount = 0;

  for (const node of nodes) {
    if (node === banner || (banner && isDescendantOf(node, banner))) continue;
    if (typeof node.getBoundingClientRect !== 'function') continue;
    const rect = node.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) continue;
    if (!(rect.right > innerWidth + 0.5)) continue;
    if (isClippedByAncestor(node, rect, win, doc.body)) {
      clippedCount += 1;
      continue;
    }
    candidates.push({
      node,
      tag: String(node.tagName ?? '').toLowerCase(),
      cls: typeof node.getAttribute === 'function' ? (node.getAttribute('class') ?? '') : '',
      right: Math.round(rect.right),
      width: Math.round(rect.width),
    });
  }

  const candidateNodes = new Set(candidates.map((entry) => entry.node));
  const items = candidates.filter((entry) => {
    let ancestor = parentElementOf(entry.node);
    while (ancestor && ancestor !== doc.body) {
      if (candidateNodes.has(ancestor)) return false;
      ancestor = parentElementOf(ancestor);
    }
    return true;
  });

  return { innerWidth, scrollWidth, items, clippedCount };
}

/** @param {any} node @param {string} name */
function addClass(node, name) {
  const current = String(node.getAttribute?.('class') ?? '').split(/\s+/).filter(Boolean);
  if (current.includes(name)) return;
  current.push(name);
  node.setAttribute('class', current.join(' '));
}

/** @param {any} node @param {string} name */
function removeClass(node, name) {
  const current = String(node.getAttribute?.('class') ?? '').split(/\s+/).filter(Boolean);
  const next = current.filter((item) => item !== name);
  if (next.length === current.length) return;
  if (next.length) node.setAttribute('class', next.join(' '));
  else node.removeAttribute?.('class');
}

/** @param {string} cls @returns {string} */
function classLabel(cls) {
  const parts = cls.split(/\s+/).filter(Boolean);
  return parts.length ? `.${parts.join('.')}` : '';
}

/**
 * Mount the dev overflow banner when ?debug=overflow is present.
 * @param {{ doc?: any, win?: any, search?: string }} [options]
 * @returns {{ destroy: () => void, scan: () => any } | null}
 */
export function initOverflowDebug(options = {}) {
  const doc = options.doc ?? (typeof document !== 'undefined' ? document : null);
  const win = options.win ?? (typeof window !== 'undefined' ? window : null);
  if (!doc || !win) return null;
  const search = options.search ?? (win.location?.search ?? '');
  if (!isOverflowDebugEnabled(search)) return null;

  let destroyed = false;
  let banner = null;
  let outlined = [];
  let observer = null;
  let timer = 0;
  let lastResult = null;

  const schedule = () => {
    if (destroyed) return;
    const setTimer = typeof win.setTimeout === 'function' ? win.setTimeout.bind(win) : setTimeout;
    const clearTimer = typeof win.clearTimeout === 'function' ? win.clearTimeout.bind(win) : clearTimeout;
    if (timer) clearTimer(timer);
    timer = setTimer(() => {
      timer = 0;
      scan();
    }, 150);
  };

  const connectObserver = () => {
    if (!observer || !doc.body) return;
    observer.observe(doc.body, { childList: true, subtree: true });
  };

  const ensureBanner = () => {
    if (banner) return banner;
    banner = el('aside', {
      id: BANNER_ID,
      class: 'overflow-debug-banner',
      role: 'region',
      'aria-label': 'Overflow debug',
    });
    doc.body.appendChild(banner);
    return banner;
  };

  const removeOutlines = () => {
    for (const node of outlined) removeClass(node, OUTLINE_CLASS);
    outlined = [];
  };

  const scan = () => {
    if (destroyed) return null;
    if (observer) observer.disconnect();
    lastResult = findOverflowingElements(doc, win);
    removeOutlines();
    const root = ensureBanner();
    const { innerWidth, scrollWidth, items, clippedCount } = lastResult;
    const title = `Overflow debug: innerWidth ${innerWidth}px · document ${scrollWidth}px · ${items.length} overflowing`;
    const rescan = el('button', {
      type: 'button',
      class: 'btn btn-secondary',
      onClick: () => scan(),
      text: 'Rescan',
    });
    const close = el('button', {
      type: 'button',
      class: 'btn btn-secondary',
      onClick: () => destroy(),
      text: 'Close',
    });
    const header = el(
      'div',
      { class: 'overflow-debug-head' },
      el('p', { class: 'overflow-debug-title', text: title }),
      el('div', { class: 'overflow-debug-actions' }, rescan, close),
    );
    const children = [header];
    if (items.length === 0) {
      const note = clippedCount
        ? `No unclipped element extends past the viewport (${clippedCount} clipped descendant${clippedCount === 1 ? '' : 's'} inside scroll containers ignored).`
        : 'No unclipped element extends past the viewport.';
      children.push(el('p', { class: 'overflow-debug-empty', text: note }));
    } else {
      const visible = items.slice(0, MAX_ITEMS);
      const list = el(
        'ul',
        { class: 'overflow-debug-list' },
        visible.map((item) => {
          addClass(item.node, OUTLINE_CLASS);
          outlined.push(item.node);
          return el('li', {
            class: 'overflow-debug-item',
            text: `${item.tag}${classLabel(item.cls)} — right ${item.right}px, width ${item.width}px`,
          });
        }),
      );
      children.push(list);
      if (items.length > visible.length) {
        children.push(el('p', {
          class: 'overflow-debug-empty',
          text: `…and ${items.length - visible.length} more overflowing element(s).`,
        }));
      }
      if (clippedCount) {
        children.push(el('p', {
          class: 'overflow-debug-empty',
          text: `${clippedCount} clipped descendant(s) inside scroll containers ignored.`,
        }));
      }
    }
    replaceChildren(root, ...children);
    connectObserver();
    return lastResult;
  };

  const Observer = win.MutationObserver ?? globalThis.MutationObserver;
  if (typeof Observer === 'function') {
    observer = new Observer(() => schedule());
  }
  if (typeof win.addEventListener === 'function') win.addEventListener('resize', schedule);

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    if (timer) {
      const clearTimer = typeof win.clearTimeout === 'function' ? win.clearTimeout.bind(win) : clearTimeout;
      clearTimer(timer);
      timer = 0;
    }
    if (observer) observer.disconnect();
    if (typeof win.removeEventListener === 'function') win.removeEventListener('resize', schedule);
    removeOutlines();
    if (banner && typeof banner.remove === 'function') banner.remove();
    banner = null;
  };

  // Start immediately and again once layout settles (fonts/cards).
  scan();
  const postLoad = typeof win.setTimeout === 'function' ? win.setTimeout.bind(win) : setTimeout;
  postLoad(() => scan(), 300);

  return {
    destroy,
    scan,
    get lastResult() {
      return lastResult;
    },
  };
}
