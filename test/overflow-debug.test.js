// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './support/fake-dom.js';
import { findOverflowingElements, initOverflowDebug, isOverflowDebugEnabled } from '../public/js/debug-overflow.js';

test('overflow debug flag accepts ?debug=overflow only', () => {
  assert.equal(isOverflowDebugEnabled('?debug=overflow'), true);
  assert.equal(isOverflowDebugEnabled('?debug=overflow,other'), true);
  assert.equal(isOverflowDebugEnabled('?debug=other'), false);
  assert.equal(isOverflowDebugEnabled(''), false);
  assert.equal(isOverflowDebugEnabled(null), false);
});

test('findOverflowingElements reports unclipped overflow and ignores elements clipped by a scroll wrapper', () => {
  const document = installFakeDom();
  document.documentElement.scrollWidth = 900;

  const wrapper = document.createElement('div');
  wrapper.setAttribute('class', 'matrix-table-wrap');
  wrapper.getBoundingClientRect = () => ({ left: 16, right: 344, width: 328, height: 300 });
  const table = document.createElement('table');
  table.setAttribute('class', 'matrix-table');
  table.getBoundingClientRect = () => ({ left: 16, right: 900, width: 884, height: 300 });
  wrapper.appendChild(table);
  document.body.appendChild(wrapper);

  const card = document.createElement('section');
  card.setAttribute('class', 'matrix-card');
  card.getBoundingClientRect = () => ({ left: 16, right: 344, width: 328, height: 200 });
  const culprit = document.createElement('div');
  culprit.setAttribute('class', 'weird-box extra');
  culprit.getBoundingClientRect = () => ({ left: 16, right: 500, width: 484, height: 40 });
  card.appendChild(culprit);
  document.body.appendChild(card);

  const win = {
    innerWidth: 360,
    getComputedStyle(node) {
      return { overflowX: node === wrapper ? 'auto' : 'visible' };
    },
  };
  const result = findOverflowingElements(document, win);
  assert.equal(result.innerWidth, 360);
  assert.equal(result.scrollWidth, 900);
  assert.equal(result.clippedCount, 1, 'table inside the horizontal scroll wrapper must be ignored');
  assert.deepEqual(
    result.items.map((item) => [item.tag, item.cls, item.right, item.width]),
    [['div', 'weird-box extra', 500, 484]],
  );
});

test('initOverflowDebug renders a safe banner, outlines offenders and cleans up', () => {
  const document = installFakeDom();
  const culprit = document.createElement('div');
  culprit.setAttribute('class', 'leaky');
  culprit.textContent = '<img src=x onerror=alert(1)>';
  culprit.getBoundingClientRect = () => ({ left: 16, right: 520, width: 404, height: 40 });
  document.body.appendChild(culprit);

  const win = {
    innerWidth: 360,
    location: { search: '?debug=overflow' },
    setTimeout: () => 1,
    clearTimeout: () => {},
    getComputedStyle: () => ({ overflowX: 'visible' }),
  };

  const debug = initOverflowDebug({ doc: document, win, search: '?debug=overflow' });
  assert.ok(debug);
  const banner = document.getElementById('overflow-debug-banner');
  assert.ok(banner);
  assert.match(banner.textContent, /Overflow debug: innerWidth 360px/);
  assert.match(banner.textContent, /div\.leaky — right 520px, width 404px/);
  assert.equal(banner.querySelectorAll('img').length, 0);
  assert.match(culprit.getAttribute('class'), /overflow-debug-outline/);

  debug.destroy();
  assert.equal(document.body.querySelectorAll('#overflow-debug-banner').length, 0);
  assert.equal(culprit.getAttribute('class'), 'leaky');
  assert.equal(initOverflowDebug({ doc: document, win, search: '?debug=other' }), null);
});
