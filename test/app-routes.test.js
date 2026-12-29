// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { installFakeDom } from './support/fake-dom.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CSS_FILES = ['tokens.css', 'base.css', 'components.css'];
let importCounter = 0;

function createFakeWindow(hash) {
  const listeners = new Map();
  const win = {
    location: {
      hash,
      href: `http://localhost:3000/${hash}`,
      origin: 'http://localhost:3000',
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
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type) ?? [];
      const index = list.indexOf(fn);
      if (index >= 0) list.splice(index, 1);
    },
    setTimeout(fn, ms) {
      return globalThis.setTimeout(fn, ms);
    },
    clearTimeout(id) {
      globalThis.clearTimeout(id);
    },
  };
  return win;
}

function buildShell(document) {
  const banner = document.createElement('div');
  banner.setAttribute('id', 'error-banner');
  banner.hidden = true;
  const bannerMessage = document.createElement('p');
  bannerMessage.setAttribute('id', 'error-banner-message');
  const bannerLocation = document.createElement('p');
  bannerLocation.setAttribute('id', 'error-banner-location');
  const bannerClose = document.createElement('button');
  bannerClose.setAttribute('id', 'error-banner-close');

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
    return button;
  });
  const title = document.createElement('h1');
  title.setAttribute('data-i18n', 'app.title');

  return {
    banner,
    bannerMessage,
    bannerLocation,
    bannerClose,
    tablist,
    panels,
    langButtons,
    themeToggle,
    badge,
    live,
    title,
  };
}

/**
 * Extract any CSS rule that sets display: none and could apply to the active panel.
 * Rules requiring [hidden] are excluded because the active panel has hidden=false.
 * @param {string} cssText
 * @param {string} tab
 */
function findPanelDisplayNoneRules(cssText, tab) {
  const matches = [];
  const cleaned = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  let match;
  while ((match = ruleRe.exec(cleaned))) {
    const selectorText = match[1].trim();
    const declarations = match[2];
    if (!/(?:^|;)\s*display\s*:\s*none\b/i.test(declarations)) continue;
    for (const rawSelector of selectorText.split(',')) {
      const selector = rawSelector.trim().replace(/\s+/g, ' ');
      if (!selector) continue;
      if (selector.includes('[hidden]')) continue;
      const targetsPanel =
        selector.includes('.tab-panel') ||
        selector.includes(`#panel-${tab}`) ||
        /\[role=["']?tabpanel/.test(selector);
      if (targetsPanel) matches.push(selector);
    }
  }
  return matches;
}

async function bootRoute(tab) {
  const document = installFakeDom();
  const shell = buildShell(document);
  const win = createFakeWindow(`#/${tab}`);
  const oldWindow = globalThis.window;
  const oldFetch = globalThis.fetch;
  const oldLocalStorage = globalThis.localStorage;

  const storage = new Map();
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
      return { ok: true, status: 200, json: async () => ({ chapters: [], totals: {}, parserVersion: '0.1.0' }) };
    }
    throw new Error(`unexpected fetch ${url}`);
  });

  try {
    importCounter += 1;
    const url = new URL('../public/js/app.js', import.meta.url);
    url.searchParams.set('route-test', String(importCounter));
    await import(url.href);
    await new Promise((resolve) => setTimeout(resolve, 0));
  } finally {
    globalThis.window = oldWindow;
    globalThis.fetch = oldFetch;
    if (oldLocalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = oldLocalStorage;
  }

  return { document, shell };
}

for (const tab of ['search', 'clarify', 'matrix']) {
  test(`direct first load on #/${tab} shows a visible, non-empty active panel`, async () => {
    const { document, shell } = await bootRoute(tab);
    const panel = /** @type {any} */ (document.getElementById(`panel-${tab}`));
    assert.ok(panel, `missing panel-${tab}`);
    assert.equal(panel.hidden, false, `panel-${tab} must not be hidden`);

    const cssText = (
      await Promise.all(CSS_FILES.map((file) => readFile(path.join(ROOT, 'public/css', file), 'utf8')))
    ).join('\n');
    assert.deepEqual(
      findPanelDisplayNoneRules(cssText, tab),
      [],
      `panel-${tab} must not be matched by a display:none rule`,
    );

    assert.ok(panel.textContent.trim().length > 0, `panel-${tab} must have content on first load`);
    assert.equal(shell.banner.hidden, true, 'startup must not raise a runtime error banner');

    for (const other of ['search', 'clarify', 'matrix']) {
      const otherPanel = document.getElementById(`panel-${other}`);
      if (!otherPanel) continue;
      assert.equal(otherPanel.hidden, other !== tab, `panel-${other} visibility`);
    }

    const tabButton = document.getElementById(`tab-${tab}`);
    assert.ok(tabButton);
    assert.equal(tabButton.getAttribute('aria-selected'), 'true');

    if (tab === 'search') {
      assert.equal(panel.querySelector('h2')?.textContent, 'লক্ষণ খুঁজুন');
      assert.ok(panel.querySelector('#search-query'));
    } else if (tab === 'clarify') {
      assert.equal(panel.querySelector('.state-title')?.textContent, 'কোনো রুব্রিক নির্বাচিত হয়নি');
      assert.ok(panel.querySelector('.state-actions')?.querySelector('button'));
    } else {
      assert.equal(panel.querySelector('h2')?.textContent, 'কেস ম্যাট্রিক্স');
      assert.equal(panel.querySelector('.state-title')?.textContent, 'কেস ম্যাট্রিক্স পরবর্তী ফেজে যুক্ত হবে');
    }
  });
}
