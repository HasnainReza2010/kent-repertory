// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './support/fake-dom.js';
import { el, svgEl } from '../public/js/dom.js';
import { icon } from '../public/js/components/icons.js';

test('SVG elements receive classes as attributes, not via readonly className', () => {
  const document = installFakeDom();

  const raw = svgEl('svg');
  assert.throws(() => {
    // Mirrors Chrome strict-mode behaviour for SVGElement.className.
    /** @type {any} */ (raw).className = 'bad';
  }, TypeError);

  const svg = svgEl('svg', { class: 'icon-lg', viewBox: '0 0 24 24' });
  assert.equal(svg.getAttribute('class'), 'icon-lg');
  assert.equal(svg.getAttribute('viewBox'), '0 0 24 24');

  const div = el('div', { class: 'card' });
  assert.equal(div.className, 'card');
  assert.equal(div.getAttribute('class'), 'card');

  const searchIcon = icon('search', 'search-field-icon');
  assert.equal(searchIcon.getAttribute('class'), 'search-field-icon');
  const plainIcon = icon('page');
  assert.equal(plainIcon.getAttribute('class'), '');
});
