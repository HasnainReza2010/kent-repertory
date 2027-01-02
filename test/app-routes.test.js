// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bootRoute } from './support/app-harness.js';
import { FakeNode } from './support/fake-dom.js';
import { scoreCase } from '../lib/scoring.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CSS_FILES = ['tokens.css', 'base.css', 'components.css'];

/**
 * Find CSS rules with display:none that could match a visible tab panel.
 * Rules requiring [hidden] are excluded because the active panel is not hidden.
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

test('index.html panels start hidden and base.css enforces [hidden]', async () => {
  const html = await readFile(path.join(ROOT, 'public/index.html'), 'utf8');
  assert.match(html, /id="panel-search"[^>]*>/);
  assert.doesNotMatch(html, /id="panel-search"[^>]*\shidden/);
  assert.match(html, /id="panel-clarify"[^>]*\shidden/);
  assert.match(html, /id="panel-matrix"[^>]*\shidden/);

  const cssText = (
    await Promise.all(CSS_FILES.map((file) => readFile(path.join(ROOT, 'public/css', file), 'utf8')))
  ).join('\n');
  assert.match(cssText, /\[hidden\]\s*\{[^}]*display:\s*none\s*!important/);
  for (const tab of ['search', 'clarify', 'matrix']) {
    assert.deepEqual(
      findPanelDisplayNoneRules(cssText, tab),
      [],
      `panel-${tab} must not be matched by a non-[hidden] display:none rule`,
    );
  }
});

test('disclaimer starts expanded on first visit and remembers collapsed/expanded choice', async () => {
  const first = await bootRoute('#/search');
  assert.equal(first.shell.disclaimerText.hidden, false);
  assert.equal(first.shell.disclaimerToggle.getAttribute('aria-expanded'), 'true');
  const firstSaved = JSON.parse(first.storage.get('kent-repertory') ?? '{}');
  assert.equal(firstSaved.disclaimerCollapsed, true);
  assert.equal(firstSaved.filtersOpen, false);

  const seeded = new Map([
    [
      'kent-repertory',
      JSON.stringify({
        v: 1,
        basket: [],
        theme: null,
        language: 'bn',
        filtersOpen: true,
        disclaimerCollapsed: true,
      }),
    ],
  ]);
  const second = await bootRoute('#/search', { storage: seeded });
  assert.equal(second.shell.disclaimerText.hidden, true);
  assert.equal(second.shell.disclaimerToggle.getAttribute('aria-expanded'), 'false');
  assert.match(second.shell.disclaimerToggle.textContent, /পড়ুন/);
  const searchPanel = second.shell.panels.get('search');
  assert.equal(searchPanel.querySelector('.filters-toggle').getAttribute('aria-expanded'), 'true');

  const previousStorage = globalThis.localStorage;
  globalThis.localStorage = /** @type {any} */ ({
    getItem(key) {
      return seeded.has(key) ? seeded.get(key) : null;
    },
    setItem(key, value) {
      seeded.set(key, String(value));
    },
    removeItem(key) {
      seeded.delete(key);
    },
  });
  try {
    second.shell.disclaimerToggle.dispatch('click');
  } finally {
    if (previousStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previousStorage;
  }
  assert.equal(second.shell.disclaimerText.hidden, false);
  assert.equal(second.shell.disclaimerToggle.getAttribute('aria-expanded'), 'true');
  const expandedSaved = JSON.parse(seeded.get('kent-repertory') ?? '{}');
  assert.equal(expandedSaved.disclaimerCollapsed, false);
  assert.equal(expandedSaved.filtersOpen, true);
});

for (const tab of ['search', 'clarify', 'matrix']) {
  test(`direct first load on #/${tab} mounts non-empty visible content and sets the booted flag`, async () => {
    const { document, shell, win } = await bootRoute(`#/${tab}`);

    assert.equal(win.__kentBooted, true, 'app.js must set window.__kentBooted after start');
    const panel = /** @type {any} */ (document.getElementById(`panel-${tab}`));
    assert.ok(panel, `missing panel-${tab}`);
    assert.equal(panel.hidden, false, `panel-${tab} must be visible on first load`);
    assert.ok(panel.textContent.trim().length > 0, `panel-${tab} must contain rendered content`);

    for (const other of ['search', 'clarify', 'matrix']) {
      const otherPanel = document.getElementById(`panel-${other}`);
      if (!otherPanel) continue;
      assert.equal(otherPanel.hidden, other !== tab, `panel-${other} visibility on #/${tab}`);
    }

    const tabButton = document.getElementById(`tab-${tab}`);
    assert.ok(tabButton);
    assert.equal(tabButton.getAttribute('aria-selected'), 'true');
    assert.equal(shell.panels.get(tab).hidden, false);

    if (tab === 'search') {
      assert.equal(panel.querySelector('h2')?.textContent, 'লক্ষণ খুঁজুন');
      assert.ok(panel.querySelector('#search-query'));
      assert.equal(panel.querySelector('.state-title')?.textContent, 'লক্ষণ লিখে খুঁজুন');
    } else if (tab === 'clarify') {
      assert.equal(panel.querySelector('h2')?.textContent, 'রুব্রিক স্পষ্ট করুন');
      assert.equal(panel.querySelector('.state-title')?.textContent, 'কোনো রুব্রিক নির্বাচিত হয়নি');
      assert.ok(panel.querySelector('.state-actions')?.querySelector('button'));
    } else {
      assert.equal(panel.querySelector('h2')?.textContent, 'কেস ম্যাট্রিক্স');
      assert.equal(
        panel.querySelector('.state-title')?.textContent,
        'কেসে এখনো কোনো রুব্রিক নেই। Search ট্যাব থেকে রুব্রিক যোগ করুন।',
      );
      assert.match(panel.textContent, /কোনো রুব্রিক নেই/);
    }
  });
}


test('Case notes and basket persist together and the live badge follows removals', async () => {
  const seeded = new Map([
    [
      'kent-repertory',
      JSON.stringify({
        v: 1,
        basket: ['head-132-32', 'cough-780-28'],
        theme: null,
        language: 'bn',
        filtersOpen: false,
        disclaimerCollapsed: true,
        caseNotes: 'পুরোনো নোট',
      }),
    ],
  ]);
  const booted = await bootRoute('#/matrix', { storage: seeded });
  assert.equal(booted.shell.badge.textContent, '2');
  const panel = booted.shell.panels.get('matrix');
  assert.equal(panel.querySelector('#case-notes').value, 'পুরোনো নোট');
  assert.equal(panel.querySelectorAll('.matrix-row').length, 2);

  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  const oldStorage = globalThis.localStorage;
  const oldFetch = globalThis.fetch;
  globalThis.document = booted.document;
  globalThis.window = /** @type {any} */ ({
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  });
  globalThis.localStorage = /** @type {any} */ ({
    getItem: (key) => (seeded.has(key) ? seeded.get(key) : null),
    setItem: (key, value) => seeded.set(key, String(value)),
    removeItem: (key) => seeded.delete(key),
  });
  globalThis.fetch = /** @type {any} */ (async (url) => {
    const parsed = new URL(String(url), 'http://localhost');
    const ids = (parsed.searchParams.get('ids') ?? '').split(',').filter(Boolean);
    const rubrics = ids.map((id) => ({
      id,
      chapterId: id.replace(/-\d+-\d+$/, ''),
      depth: 0,
      path: ['CHAPTER', `RUBRIC ${id}`],
      text: `RUBRIC ${id}`,
      page: 132,
      sourceUrl: 'http://homeoint.org/books/kentrep/kent0132.htm#P132',
      remedies: [{ abbr: 'Acon.', grade: 3 }],
    }));
    return { ok: true, status: 200, json: async () => ({ rubrics, missing: [], scoring: scoreCase(rubrics) }) };
  });
  try {
    const notes = panel.querySelector('#case-notes');
    notes.value = 'নতুন নোট';
    notes.dispatch('input');
    let saved = JSON.parse(seeded.get('kent-repertory') ?? '{}');
    assert.equal(saved.caseNotes, 'নতুন নোট');
    assert.deepEqual(saved.basket, ['head-132-32', 'cough-780-28']);

    panel.querySelector('.tag-remove-btn').dispatch('click');
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(booted.shell.badge.textContent, '1');
    saved = JSON.parse(seeded.get('kent-repertory') ?? '{}');
    assert.deepEqual(saved.basket, ['cough-780-28']);
    assert.equal(saved.caseNotes, 'নতুন নোট');
    assert.equal(panel.querySelectorAll('.matrix-row').length, 1);
  } finally {
    globalThis.document = oldDocument;
    globalThis.window = oldWindow;
    globalThis.localStorage = oldStorage;
    globalThis.fetch = oldFetch;
  }
});


async function withBootedGlobals(booted, run) {
  const previous = {
    document: globalThis.document,
    window: globalThis.window,
    Node: globalThis.Node,
    fetch: globalThis.fetch,
    localStorage: globalThis.localStorage,
  };
  globalThis.document = booted.document;
  globalThis.window = /** @type {any} */ (booted.win);
  globalThis.Node = FakeNode;
  globalThis.fetch = booted.fetch;
  globalThis.localStorage = /** @type {any} */ ({
    getItem(key) {
      return booted.storage.has(key) ? booted.storage.get(key) : null;
    },
    setItem(key, value) {
      booted.storage.set(key, String(value));
    },
    removeItem(key) {
      booted.storage.delete(key);
    },
  });
  try {
    await run();
  } finally {
    if (previous.document === undefined) delete globalThis.document;
    else globalThis.document = previous.document;
    if (previous.window === undefined) delete globalThis.window;
    else globalThis.window = previous.window;
    if (previous.Node === undefined) delete globalThis.Node;
    else globalThis.Node = previous.Node;
    if (previous.fetch === undefined) delete globalThis.fetch;
    else globalThis.fetch = previous.fetch;
    if (previous.localStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous.localStorage;
  }
}

function wait(ms = 25) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('Clarify restores the persisted rubric on reload and clearing persists the empty selection', async () => {
  const seeded = new Map([
    [
      'kent-repertory',
      JSON.stringify({
        v: 1,
        basket: [],
        theme: null,
        language: 'bn',
        filtersOpen: false,
        disclaimerCollapsed: true,
        caseNotes: '',
        selectedRubricId: 'head-132-32',
      }),
    ],
  ]);
  const booted = await bootRoute('#/clarify', { storage: seeded });
  const panel = booted.shell.panels.get('clarify');
  assert.equal(panel.hidden, false);
  assert.ok(booted.requests.includes('/api/rubric/head-132-32?childrenLimit=24'));
  assert.equal(panel.querySelector('.rubric-text').textContent, 'RUBRIC head-132-32');
  assert.match(panel.querySelector('.selected-rubric').textContent, /Page\s*132|পৃষ্ঠা 132/);
  assert.equal(panel.querySelectorAll('.modality-chip').length, 1);
  assert.equal(panel.querySelector('.modality-chip').querySelector('.modality-chip-label').textContent, 'সকাল');
  assert.match(panel.querySelector('.question-text').textContent, /morning/);
  assert.match(panel.querySelector('.clarify-questions').textContent, /রোগ নির্ণয় বা চিকিৎসা পরামর্শ নয়/);

  await withBootedGlobals(booted, async () => {
    panel.querySelector('.clarify-clear-btn').dispatch('click');
    assert.equal(
      panel.querySelector('.state-title').textContent,
      'কোনো রুব্রিক নির্বাচিত হয়নি',
    );
    const saved = JSON.parse(booted.storage.get('kent-repertory') ?? '{}');
    assert.equal(saved.selectedRubricId, null);
  });

  const reloaded = await bootRoute('#/clarify', { storage: seeded });
  assert.equal(
    reloaded.shell.panels.get('clarify').querySelector('.state-title').textContent,
    'কোনো রুব্রিক নির্বাচিত হয়নি',
  );
  assert.ok(!reloaded.requests.some((url) => url.startsWith('/api/rubric/')));
});

test('Clarify ignores an invalid persisted rubric id', async () => {
  const seeded = new Map([
    [
      'kent-repertory',
      JSON.stringify({
        v: 1,
        basket: [],
        theme: null,
        language: 'bn',
        filtersOpen: false,
        disclaimerCollapsed: true,
        caseNotes: '',
        selectedRubricId: '../head-132-32',
      }),
    ],
  ]);
  const booted = await bootRoute('#/clarify', { storage: seeded });
  const panel = booted.shell.panels.get('clarify');
  assert.equal(panel.querySelector('.state-title').textContent, 'কোনো রুব্রিক নির্বাচিত হয়নি');
  assert.ok(!booted.requests.some((url) => url.startsWith('/api/rubric/')));
});

test('Search card Clarify button opens Clarify, loads the rubric and persists the id', async () => {
  const booted = await bootRoute('#/search');
  const searchPanel = booted.shell.panels.get('search');
  await withBootedGlobals(booted, async () => {
    const input = searchPanel.querySelector('#search-query');
    input.value = 'মাথা ব্যথা';
    searchPanel.querySelector('form').dispatch('submit');
    await wait(40);
    assert.equal(searchPanel.querySelectorAll('.rubric-card').length, 1);
    const clarifyButton = searchPanel.querySelector('.clarify-btn');
    assert.ok(clarifyButton);
    clarifyButton.dispatch('click');
    await wait(40);

    assert.equal(booted.win.location.hash, '#/clarify');
    const clarifyPanel = booted.shell.panels.get('clarify');
    assert.equal(clarifyPanel.hidden, false);
    assert.equal(searchPanel.hidden, true);
    assert.ok(booted.requests.includes('/api/rubric/head-132-32?childrenLimit=24'));
    assert.equal(clarifyPanel.querySelector('.rubric-text').textContent, 'RUBRIC head-132-32');
    assert.ok(clarifyPanel.querySelector('.modality-chip'));
    const saved = JSON.parse(booted.storage.get('kent-repertory') ?? '{}');
    assert.equal(saved.selectedRubricId, 'head-132-32');
  });
});

test('Case Matrix basket rubric tap opens Clarify with the selected rubric', async () => {
  const seeded = new Map([
    [
      'kent-repertory',
      JSON.stringify({
        v: 1,
        basket: ['head-132-32'],
        theme: null,
        language: 'bn',
        filtersOpen: false,
        disclaimerCollapsed: true,
        caseNotes: '',
        selectedRubricId: null,
      }),
    ],
  ]);
  const booted = await bootRoute('#/matrix', { storage: seeded });
  const matrixPanel = booted.shell.panels.get('matrix');
  await withBootedGlobals(booted, async () => {
    matrixPanel.querySelector('.tag-code-btn').dispatch('click');
    const openButton = matrixPanel.querySelector('.rubric-path-open');
    assert.ok(openButton);
    assert.equal(openButton.tagName, 'BUTTON');
    assert.match(openButton.getAttribute('aria-label'), /R1 — RUBRIC head-132-32: স্পষ্ট করুন/);
    openButton.dispatch('click');
    await wait(40);

    assert.equal(booted.win.location.hash, '#/clarify');
    const clarifyPanel = booted.shell.panels.get('clarify');
    assert.equal(clarifyPanel.hidden, false);
    assert.ok(booted.requests.includes('/api/rubric/head-132-32?childrenLimit=24'));
    assert.equal(clarifyPanel.querySelector('.rubric-text').textContent, 'RUBRIC head-132-32');
    const saved = JSON.parse(booted.storage.get('kent-repertory') ?? '{}');
    assert.equal(saved.selectedRubricId, 'head-132-32');
  });
});
