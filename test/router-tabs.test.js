// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tabFromHash, createRouter } from '../public/js/router.js';
import { initTabs } from '../public/js/components/tabs.js';
import { installFakeDom } from './support/fake-dom.js';

test('tabFromHash maps known hashes and falls back to search', () => {
  assert.equal(tabFromHash('#/search'), 'search');
  assert.equal(tabFromHash('#/clarify'), 'clarify');
  assert.equal(tabFromHash('#/matrix'), 'matrix');
  assert.equal(tabFromHash('#/matrix/'), 'matrix');
  assert.equal(tabFromHash('#/unknown'), 'search');
  assert.equal(tabFromHash(''), 'search');
  assert.equal(tabFromHash('#/search?x=1'), 'search');
});

test('router normalises an empty hash and follows hashchange navigation', () => {
  const listeners = new Map();
  const win = {
    location: { hash: '' },
    history: {
      replaceState(_state, _title, next) {
        win.location.hash = next;
      },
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
    fire(type) {
      for (const fn of listeners.get(type) ?? []) fn();
    },
  };
  const changes = [];
  const router = createRouter({ win, onChange: (tab) => changes.push(tab) });
  router.start();
  assert.equal(win.location.hash, '#/search');
  assert.deepEqual(changes, ['search']);

  router.navigate('clarify');
  assert.equal(win.location.hash, '#/clarify');
  win.fire('hashchange');
  assert.deepEqual(changes, ['search', 'clarify']);

  router.navigate('clarify');
  assert.deepEqual(changes, ['search', 'clarify', 'clarify']);

  win.location.hash = '#/bogus';
  win.fire('hashchange');
  assert.equal(changes.at(-1), 'search');

  router.stop();
  win.fire('hashchange');
  assert.equal(changes.length, 4);
});

test('tabs implement roving tabindex, panels and arrow/Home/End keys', () => {
  const document = installFakeDom();
  const tablist = document.createElement('div');
  tablist.setAttribute('role', 'tablist');
  const tabs = [];
  const panels = [];
  for (const name of ['search', 'clarify', 'matrix']) {
    const tab = document.createElement('button');
    tab.setAttribute('role', 'tab');
    tab.setAttribute('id', `tab-${name}`);
    tab.setAttribute('aria-controls', `panel-${name}`);
    tab.setAttribute('aria-selected', name === 'search' ? 'true' : 'false');
    tab.tabIndex = name === 'search' ? 0 : -1;
    tab.dataset.tab = name;
    const panel = document.createElement('section');
    panel.setAttribute('id', `panel-${name}`);
    panel.hidden = name !== 'search';
    tablist.appendChild(tab);
    tabs.push(tab);
    panels.push(panel);
  }
  const selected = [];
  const controller = initTabs({ tablist, onSelect: (name) => selected.push(name) });
  controller.setActive('search');
  assert.deepEqual(panels.map((panel) => panel.hidden), [false, true, true]);
  assert.deepEqual(tabs.map((tab) => tab.getAttribute('aria-selected')), ['true', 'false', 'false']);
  assert.deepEqual(tabs.map((tab) => tab.tabIndex), [0, -1, -1]);

  tabs[1].dispatch('click');
  assert.deepEqual(selected, ['clarify']);
  assert.deepEqual(panels.map((panel) => panel.hidden), [true, false, true]);

  tabs[1].dispatch('keydown', { key: 'ArrowRight' });
  assert.deepEqual(selected, ['clarify', 'matrix']);
  assert.equal(document.activeElement, tabs[2]);
  assert.deepEqual(panels.map((panel) => panel.hidden), [true, true, false]);

  tabs[2].dispatch('keydown', { key: 'ArrowRight' });
  assert.deepEqual(selected.at(-1), 'search');
  tabs[0].dispatch('keydown', { key: 'End' });
  assert.deepEqual(selected.at(-1), 'matrix');
  tabs[2].dispatch('keydown', { key: 'Home' });
  assert.deepEqual(selected.at(-1), 'search');
});
