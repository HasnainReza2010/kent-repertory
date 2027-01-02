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
  let currentHash = hash;
  const win = {
    location: {
      get hash() {
        return currentHash;
      },
      set hash(next) {
        const value = String(next);
        if (value === currentHash) return;
        currentHash = value;
        win.emit('hashchange', { type: 'hashchange' });
      },
      get href() {
        return `http://localhost:3000/${currentHash}`;
      },
      origin: 'http://localhost:3000',
      reload() {
        reloads += 1;
      },
    },
    history: {
      replaceState(_state, _title, next) {
        currentHash = String(next);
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
  const requests = [];
  const mockFetch = /** @type {any} */ (async (url) => {
    const href = String(url);
    requests.push(href);
    if (href.startsWith('/api/rubric/')) {
      const id = decodeURIComponent(href.split('?')[0].slice('/api/rubric/'.length));
      const chapterId = id.replace(/-\d+-\d+$/, '');
      const text = `RUBRIC ${id}`;
      const childId = `${chapterId}-999-1`;
      const rubric = {
        id,
        chapterId,
        depth: 0,
        path: [chapterId.toUpperCase(), text],
        text,
        page: 132,
        sourceUrl: 'http://homeoint.org/books/kentrep/kent0132.htm#P132',
        parentId: null,
        remedies: [{ abbr: 'Acon.', grade: 3 }, { abbr: 'Bell.', grade: 1 }],
      };
      const child = {
        id: childId,
        chapterId,
        depth: 1,
        path: [chapterId.toUpperCase(), text, 'morning'],
        text: 'morning',
        page: 132,
        sourceUrl: 'http://homeoint.org/books/kentrep/kent0132.htm#P132',
        parentId: id,
        remedyCount: 1,
        grades: { 1: 1, 2: 0, 3: 0 },
        childCount: 0,
        category: 'time',
        bn: 'সকাল',
      };
      const childVariant = id === 'cough-780-28';
      return {
        ok: true,
        status: 200,
        json: async () => ({
          chapter: { id: chapterId, name: chapterId === 'head' ? 'Head' : chapterId },
          rubric,
          parent: null,
          children: {
            items: childVariant ? [] : [child],
            total: childVariant ? 0 : 1,
            limit: 24,
            offset: 0,
            hasMore: false,
          },
          questions: {
            items: childVariant
              ? []
              : [
                  {
                    id: 'time',
                    label: { bn: 'সময়', en: 'Time of day' },
                    text: { bn: 'কখন বেশি হয় — morning?', en: 'When does it worsen — morning?' },
                    options: [{ text: 'morning', bn: 'সকাল' }],
                    matchedCount: 1,
                  },
                ],
            generic: [
              { id: 'onset', text: { bn: 'কখন শুরু হয়েছিল?', en: 'When did it start?' } },
            ],
            genericLabel: { bn: 'সাধারণ প্রশ্ন', en: 'General question' },
          },
          categories: [
            { id: 'time', label: { bn: 'সময়', en: 'Time of day' } },
            { id: 'other', label: { bn: 'অন্যান্য', en: 'Other modalities' } },
          ],
        }),
      };
    }
    if (href.startsWith('/api/search?')) {
      const parsed = new URL(href, 'http://localhost');
      const query = parsed.searchParams.get('q') ?? '';
      const result = {
        id: 'head-132-32',
        chapterId: 'head',
        depth: 0,
        path: ['HEAD', 'PAIN, headache in general'],
        text: 'PAIN, headache in general',
        page: 132,
        sourceUrl: 'http://homeoint.org/books/kentrep/kent0132.htm#P132',
        parentId: null,
        remedies: [{ abbr: 'Acon.', grade: 3 }, { abbr: 'Bell.', grade: 1 }],
        matchPercent: 100,
      };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          query,
          chapter: null,
          limit: 20,
          translated: {
            original: query,
            tokens: [],
            englishTerms: ['headache'],
            concepts: [],
            unmatched: [],
          },
          total: 1,
          results: [result],
        }),
      };
    }
    if (href === '/api/chapters') {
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
    if (href.startsWith('/api/rubrics?')) {
      const parsed = new URL(href, 'http://localhost');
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
    throw new Error(`unexpected fetch ${href}`);
  });
  globalThis.fetch = mockFetch;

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

  return { document, shell, win, storage, requests, fetch: mockFetch };
}
