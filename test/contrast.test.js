// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOKENS_PATH = path.join(ROOT, 'public/css/tokens.css');

/** @param {string} css @param {string} selector */
function extractBlock(css, selector) {
  const start = css.indexOf(selector);
  assert.ok(start >= 0, `missing selector ${selector}`);
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  throw new Error(`unclosed block for ${selector}`);
}

/** @param {string} block */
function colorVars(block) {
  /** @type {Record<string, string>} */
  const vars = {};
  const re = /(--color-[a-z0-9-]+):\s*(#[0-9a-fA-F]{3,8})\s*;/g;
  let match;
  while ((match = re.exec(block))) {
    vars[match[1]] = match[2].toLowerCase();
  }
  return vars;
}

/** @param {string} hex */
function luminance(hex) {
  let value = hex.replace('#', '');
  if (value.length === 3) value = value.split('').map((char) => char + char).join('');
  const channels = [0, 2, 4].map((index) => Number.parseInt(value.slice(index, index + 2), 16) / 255);
  const linear = channels.map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

/** @param {string} a @param {string} b */
function contrast(a, b) {
  const l1 = luminance(a);
  const l2 = luminance(b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const TEXT_PAIRS = [
  ['--color-text', '--color-bg', 4.5],
  ['--color-text', '--color-surface', 4.5],
  ['--color-text', '--color-surface-alt', 4.5],
  ['--color-text-muted', '--color-bg', 4.5],
  ['--color-text-muted', '--color-surface', 4.5],
  ['--color-text-muted', '--color-surface-alt', 4.5],
  ['--color-accent', '--color-surface', 4.5],
  ['--color-accent', '--color-bg', 4.5],
  ['--color-accent', '--color-accent-soft', 4.5],
  ['--color-accent-contrast', '--color-accent', 4.5],
  ['--color-focus', '--color-bg', 3],
  ['--color-focus', '--color-surface', 3],
  ['--color-border-strong', '--color-surface', 3],
  ['--color-border-strong', '--color-bg', 3],
  ['--color-grade-1', '--color-grade-1-bg', 4.5],
  ['--color-grade-2', '--color-grade-2-bg', 4.5],
  ['--color-grade-3', '--color-grade-3-bg', 4.5],
  ['--color-warning-text', '--color-warning-soft', 4.5],
  ['--color-danger', '--color-danger-soft', 4.5],
  ['--color-accent-contrast', '--color-accent-hover', 4.5],
];

for (const theme of ['light', 'dark']) {
  test(`${theme} theme tokens meet WCAG AA contrast`, async () => {
    const css = await readFile(TOKENS_PATH, 'utf8');
    const vars =
      theme === 'light'
        ? colorVars(extractBlock(css, ':root {'))
        : colorVars(extractBlock(css, ':root[data-theme="dark"] {'));
    for (const [foreground, background, minimum] of TEXT_PAIRS) {
      assert.ok(vars[foreground], `missing ${foreground} in ${theme}`);
      assert.ok(vars[background], `missing ${background} in ${theme}`);
      const ratio = contrast(vars[foreground], vars[background]);
      assert.ok(
        ratio >= minimum,
        `${theme}: ${foreground} (${vars[foreground]}) on ${background} (${vars[background]}) is ${ratio.toFixed(2)}:1, needs ${minimum}:1`,
      );
    }
  });
}

test('prefers-color-scheme dark block mirrors the explicit dark tokens', async () => {
  const css = await readFile(TOKENS_PATH, 'utf8');
  const explicit = colorVars(extractBlock(css, ':root[data-theme="dark"] {'));
  const media = extractBlock(css, '@media (prefers-color-scheme: dark)');
  const auto = colorVars(media);
  assert.deepEqual(auto, explicit);
});
