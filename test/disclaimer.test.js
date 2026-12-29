// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './support/fake-dom.js';
import { createDisclaimer } from '../public/js/components/disclaimer.js';

test('disclaimer toggles text visibility, labels and persists callback state', () => {
  const document = installFakeDom();
  const root = document.createElement('aside');
  const text = document.createElement('p');
  const toggle = document.createElement('button');
  const flips = [];

  const controller = createDisclaimer({
    root,
    text,
    toggle,
    lang: 'bn',
    open: true,
    onToggle: (open) => flips.push(open),
  });

  assert.equal(text.hidden, false);
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(toggle.textContent, 'ছোট করুন');
  assert.equal(root.dataset.collapsed, 'false');

  toggle.dispatch('click');
  assert.equal(text.hidden, true);
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(toggle.textContent, 'পড়ুন');
  assert.equal(root.dataset.collapsed, 'true');
  assert.deepEqual(flips, [false]);

  controller.setLanguage('en');
  assert.equal(toggle.textContent, 'Read');
  toggle.dispatch('click');
  assert.equal(text.hidden, false);
  assert.equal(toggle.textContent, 'Hide');
  assert.deepEqual(flips, [false, true]);

  controller.destroy();
  toggle.dispatch('click');
  assert.deepEqual(flips, [false, true]);
});
