// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installFakeDom } from './support/fake-dom.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GUARD_SOURCE = readFile(path.join(ROOT, 'public/js/boot-guard.js'), 'utf8');

async function loadGuard(booted = false) {
  const document = installFakeDom();
  const listeners = new Map();
  const timers = [];
  let reloads = 0;
  const win = {
    __kentBooted: booted,
    location: {
      origin: 'http://localhost:3000',
      href: 'http://localhost:3000/#/search',
      reload() {
        reloads += 1;
      },
    },
    addEventListener(type, fn, capture) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push({ fn, capture: capture === true });
    },
    setTimeout(fn, ms) {
      timers.push({ fn, ms });
      return timers.length;
    },
    emit(type, event) {
      for (const entry of [...(listeners.get(type) ?? [])]) entry.fn(event);
    },
    entries(type) {
      return [...(listeners.get(type) ?? [])];
    },
    get reloads() {
      return reloads;
    },
  };
  const context = vm.createContext({ window: win, document });
  vm.runInContext(await GUARD_SOURCE, context);
  return { document, win, timers };
}

test('boot guard captures script errors, shows message/file:line safely and reloads', async () => {
  const { document, win } = await loadGuard();
  const errorListeners = win.entries('error');
  assert.equal(errorListeners.length, 1);
  assert.equal(errorListeners[0].capture, true, 'error listener must use capture phase');
  assert.equal(win.entries('unhandledrejection').length, 1);

  win.emit('error', {
    message: 'Cannot set property className of #<SVGSVGElement> which has only a getter',
    filename: 'http://localhost:3000/js/dom.js',
    lineno: 33,
    colno: 12,
  });

  const banner = /** @type {any} */ (document.getElementById('boot-banner'));
  assert.ok(banner);
  assert.equal(banner.hidden, false);
  const message = /** @type {any} */ (document.querySelector('.boot-banner-message'));
  const location = /** @type {any} */ (document.querySelector('.boot-banner-location'));
  assert.match(message.textContent, /Cannot set property className/);
  assert.equal(location.textContent, '/js/dom.js:33:12');
  assert.equal(location.hidden, false);

  const reload = /** @type {any} */ (document.querySelector('.boot-banner-reload'));
  assert.match(reload.textContent, /Reload/);
  reload.dispatch('click');
  assert.equal(win.reloads, 1);

  const hostile = '<img src=x onerror=alert(1)>';
  win.emit('unhandledrejection', { reason: hostile });
  assert.equal(message.textContent, hostile);
  assert.equal(message.querySelector('img'), null);

  win.emit('error', { target: { src: 'http://localhost:3000/js/missing.js' } });
  assert.match(message.textContent, /Failed to load resource/);
  assert.match(message.textContent, /missing\.js/);
  assert.equal(location.textContent, '/js/missing.js');
});

test('boot guard shows a failure banner with Reload after 3s only when boot never finishes', async () => {
  const failed = await loadGuard(false);
  assert.equal(failed.timers.length, 1);
  assert.equal(failed.timers[0].ms, 3000);
  failed.timers[0].fn();

  const banner = /** @type {any} */ (failed.document.getElementById('boot-banner'));
  assert.ok(banner);
  assert.equal(banner.hidden, false);
  assert.match(banner.textContent, /App failed to start/);
  assert.match(banner.textContent, /3 seconds/);
  const reload = /** @type {any} */ (failed.document.querySelector('.boot-banner-reload'));
  assert.ok(reload);
  reload.dispatch('click');
  assert.equal(failed.win.reloads, 1);

  const booted = await loadGuard(true);
  assert.equal(booted.timers[0].ms, 3000);
  booted.timers[0].fn();
  assert.equal(booted.document.getElementById('boot-banner'), null);
});
