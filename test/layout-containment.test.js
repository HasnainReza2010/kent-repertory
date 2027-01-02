// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');

/** @param {string} css @param {string} selector */
function ruleBody(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  return match ? match[1] : '';
}

test('viewport meta opts into safe-area layout and CSS never uses 100vw widths', async () => {
  const html = await readFile(path.join(PUBLIC, 'index.html'), 'utf8');
  assert.match(
    html,
    /<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">/,
  );
  const css = [
    await readFile(path.join(PUBLIC, 'css', 'base.css'), 'utf8'),
    await readFile(path.join(PUBLIC, 'css', 'components.css'), 'utf8'),
  ].join('\n');
  assert.doesNotMatch(css, /\b100vw\b/i, '100vw ignores scrollbars and causes page overflow');
  assert.doesNotMatch(css, /\b100dvw\b/i);
});

test('matrix view chain is width-contained and only the table wrapper scrolls horizontally', async () => {
  const base = await readFile(path.join(PUBLIC, 'css', 'base.css'), 'utf8');
  const components = await readFile(path.join(PUBLIC, 'css', 'components.css'), 'utf8');
  const css = `${base}\n${components}`;

  assert.equal((css.match(/overflow-x:\s*auto/g) ?? []).length, 1, 'overflow-x auto belongs only to the table wrapper');
  const wrapper = ruleBody(components, '.matrix-table-wrap');
  assert.match(wrapper, /width:\s*100%/);
  assert.match(wrapper, /max-width:\s*100%/);
  assert.match(wrapper, /min-width:\s*0/);
  assert.match(wrapper, /overflow-x:\s*auto/);
  assert.match(wrapper, /contain:\s*inline-size/);

  const table = ruleBody(components, '.matrix-table');
  assert.doesNotMatch(table, /width:\s*100vw/i);
  assert.match(table, /width:\s*max-content/);
  assert.match(table, /min-width:\s*100%/);

  for (const selector of [
    '.app-main',
    '.tab-panel',
    '.search-view',
    '.rubric-card',
    '.placeholder-view',
    '.clarify-view',
    '.clarify-section',
    '.child-detail',
    '.modality-group',
    '.matrix-view',
    '.matrix-results',
    '.matrix-card',
  ]) {
    assert.match(
      ruleBody(css, selector),
      /min-width:\s*0/,
      `${selector} must allow shrinking inside flex/grid parents`,
    );
  }
  assert.doesNotMatch(ruleBody(base, 'body'), /overflow-x:\s*hidden/);
});
