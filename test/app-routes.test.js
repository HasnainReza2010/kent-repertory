// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bootRoute } from './support/app-harness.js';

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
      assert.equal(panel.querySelector('.state-title')?.textContent, 'কেস ম্যাট্রিক্স পরবর্তী ফেজে যুক্ত হবে');
      assert.match(panel.textContent, /কোনো রুব্রিক নেই/);
    }
  });
}
