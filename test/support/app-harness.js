// @ts-check
/** Boot the browser app entry in Node with the fake DOM for route tests. */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { installFakeDom } from './fake-dom.js';
import { scoreCase } from '../../lib/scoring.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const APP_URL = pathToFileURL(path.join(ROOT, 'public/js/app.js'));
let importCounter = 0;

export function createFakeWindow(hash = '#/search') {
  const listeners = new Map();
  let reloads = 0;
  const win = {
    location: {
      hash,
      href: `http://localhost:3000/${hash}`,
      origin: 'http://localhost:3000',
      reload() {
        reloads += 1;
      },
    },
    history: {
      replaceState(_state, _title, next) {
        win.location.hash = next;
        win.location.href = `http://localhost:3000/${next}`;
      },
    },
    matchMedia() {
      return { matches: false, addEventListener() {}, addListener() {} };
    },
    addEventListener(type, fn, capture) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push({ fn, capture });
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type) ?? [];
      const index = list.findIndex((entry) => entry.fn === fn);
      if (index >= 0) list.splice(index, 1);
    },
    emit(type, event) {
      for (const entry of [...(listeners.get(type) ?? [])]) entry.fn(event);
    },
    listenerEntries(type) {
      return [...(listeners.get(type) ?? [])];
    },
    setTimeout(fn, ms) {
      return globalThis.setTimeout(fn, ms);
    },
    clearTimeout(id) {
      globalThis.clearTimeout(id);
    },
    get reloads() {
      return reloads;
    },
  };
  return win;
}

export function buildShell(document) {
  const tablist = document.createElement('div');
  tablist.setAttribute('role', 'tablist');
  for (const name of ['search', 'clarify', 'matrix']) {
    const tab = document.createElement('button');
    tab.setAttribute('role', 'tab');
    tab.setAttribute('id', `tab-${name}`);
    tab.setAttribute('aria-controls', `panel-${name}`);
    tab.dataset.tab = name;
    tab.setAttribute('aria-selected', name === 'search' ? 'true' : 'false');
    tab.tabIndex = name === 'search' ? 0 : -1;
    tablist.appendChild(tab);
  }

  const panels = new Map();
  for (const name of ['search', 'clarify', 'matrix']) {
    const panel = document.createElement('section');
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('id', `panel-${name}`);
    panel.setAttribute('aria-labelledby', `tab-${name}`);
    panel.hidden = name !== 'search';
    panels.set(name, panel);
  }

  const live = document.createElement('div');
  live.setAttribute('id', 'live-region');
  const badge = document.createElement('span');
  badge.setAttribute('id', 'basket-badge');
  const themeToggle = document.createElement('button');
  themeToggle.setAttribute('id', 'theme-toggle');
  const langToggle = document.createElement('div');
  langToggle.setAttribute('id', 'lang-toggle');
  const langButtons = ['bn', 'en'].map((lang) => {
    const button = document.createElement('button');
    button.setAttribute('data-lang', lang);
    button.setAttribute('aria-pressed', lang === 'bn' ? 'true' : 'false');
    return button;
  });

  const title = document.createElement('h1');
  title.setAttribute('data-i18n', 'brand.tagline');

  const disclaimer = document.createElement('aside');
  disclaimer.setAttribute('id', 'disclaimer');
  const disclaimerText = document.createElement('p');
  disclaimerText.setAttribute('id', 'disclaimer-text');
  disclaimerText.setAttribute('data-i18n', 'disclaimer.text');
  const disclaimerToggle = document.createElement('button');
  disclaimerToggle.setAttribute('id', 'disclaimer-toggle');
  disclaimerToggle.setAttribute('type', 'button');

  document.title = '';
  return {
    tablist,
    panels,
    langButtons,
    themeToggle,
    badge,
    live,
    title,
    disclaimer,
    disclaimerText,
    disclaimerToggle,
  };
}

/**
 * Import public/js/app.js as if index.html just loaded on the given hash.
 * @param {string} hash
 * @param {{ storage?: Map<string, string> }} [options]
 */
export async function bootRoute(hash, options = {}) {
  const document = installFakeDom();
  const shell = buildShell(document);
  const win = createFakeWindow(hash);
  const oldWindow = globalThis.window;
  const oldDocument = globalThis.document;
  const oldNode = globalThis.Node;
  const oldFetch = globalThis.fetch;
  const oldLocalStorage = globalThis.localStorage;

  const storage = options.storage ?? new Map();
  globalThis.window = /** @type {any} */ (win);
  globalThis.localStorage = /** @type {any} */ ({
    getItem(key) {
      return storage.has(key) ? storage.get(key) : null;
    },
    setItem(key, value) {
      storage.set(key, String(value));
    },
    removeItem(key) {
      storage.delete(key);
    },
  });
  globalThis.fetch = /** @type {any} */ (async (url) => {
    if (String(url) === '/api/chapters') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          chapters: [
            { id: 'head', name: 'Head' },
            { id: 'cough', name: 'Cough' },
          ],
          totals: {},
          parserVersion: '0.1.0',
        }),
      };
    }
    if (String(url).startsWith('/api/rubrics?')) {
      const parsed = new URL(String(url), 'http://localhost');
      const ids = (parsed.searchParams.get('ids') ?? '').split(',').filter(Boolean);
      const rubrics = ids.map((id) => {
        const chapterId = id.replace(/-\d+-\d+$/, '');
        const text = `RUBRIC ${id}`;
        return {
          id,
          chapterId,
          depth: 0,
          path: [chapterId.toUpperCase(), text],
          text,
          page: 132,
          sourceUrl: 'http://homeoint.org/books/kentrep/kent0132.htm#P132',
          remedies: [{ abbr: 'Acon.', grade: 3 }, { abbr: 'Bell.', grade: 1 }],
        };
      });
      return {
        ok: true,
        status: 200,
        json: async () => ({ rubrics, missing: [], scoring: scoreCase(rubrics) }),
      };
    }
    throw new Error(`unexpected fetch ${url}`);
  });

  try {
    importCounter += 1;
    const url = new URL(APP_URL.href);
    url.searchParams.set('boot-test', String(importCounter));
    await import(url.href);
    await new Promise((resolve) => setTimeout(resolve, 10));
  } finally {
    globalThis.window = oldWindow;
    globalThis.document = oldDocument;
    globalThis.Node = oldNode;
    globalThis.fetch = oldFetch;
    if (oldLocalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = oldLocalStorage;
  }

  return { document, shell, win, storage };
}
