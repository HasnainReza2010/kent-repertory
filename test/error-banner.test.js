// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './support/fake-dom.js';
import { installErrorBanner } from '../public/js/components/error-banner.js';

function createBannerDom() {
  const document = installFakeDom();
  const banner = document.createElement('div');
  banner.setAttribute('id', 'error-banner');
  banner.hidden = true;
  const message = document.createElement('p');
  message.setAttribute('id', 'error-banner-message');
  const location = document.createElement('p');
  location.setAttribute('id', 'error-banner-location');
  const close = document.createElement('button');
  close.setAttribute('id', 'error-banner-close');
  return { document, banner, message, location, close };
}

function createFakeWindow() {
  const listeners = new Map();
  const win = {
    location: { origin: 'http://localhost:3000', href: 'http://localhost:3000/#/search' },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type) ?? [];
      const index = list.indexOf(fn);
      if (index >= 0) list.splice(index, 1);
    },
    emit(type, event) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn(event);
    },
    listenerCount(type) {
      return (listeners.get(type) ?? []).length;
    },
  };
  return win;
}

test('error banner shows window errors with message and file:line, and dismisses safely', () => {
  const { document, banner, message, location, close } = createBannerDom();
  const win = createFakeWindow();
  const controller = installErrorBanner({ win, doc: document });

  assert.equal(banner.hidden, true);

  win.emit('error', {
    message: 'Cannot set property className of #<SVGSVGElement> which has only a getter',
    filename: 'http://localhost:3000/js/dom.js',
    lineno: 33,
    colno: 12,
  });
  assert.equal(banner.hidden, false);
  assert.equal(message.textContent, 'Cannot set property className of #<SVGSVGElement> which has only a getter');
  assert.equal(location.textContent, '/js/dom.js:33:12');
  assert.equal(location.hidden, false);

  close.dispatch('click');
  assert.equal(banner.hidden, true);

  win.emit('error', {
    message: 'second failure',
    filename: 'http://localhost:3000/js/app.js',
    lineno: 7,
  });
  assert.equal(banner.hidden, false);
  assert.equal(message.textContent, 'second failure');
  assert.equal(location.textContent, '/js/app.js:7');

  controller.destroy();
  assert.equal(win.listenerCount('error'), 0);
  assert.equal(win.listenerCount('unhandledrejection'), 0);
});

test('error banner handles unhandled rejections and renders hostile text as text', () => {
  const { document, banner, message, location } = createBannerDom();
  const win = createFakeWindow();
  installErrorBanner({ win, doc: document });

  const rejection = new Error('render failed');
  rejection.stack = [
    'Error: render failed',
    '    at render (http://localhost:3000/js/views/clarify.js:92:14)',
    '    at mountClarifyView (http://localhost:3000/js/views/clarify.js:11:3)',
  ].join('\n');
  win.emit('unhandledrejection', { reason: rejection });
  assert.equal(banner.hidden, false);
  assert.equal(message.textContent, 'render failed');
  assert.equal(location.textContent, '/js/views/clarify.js:92:14');

  const hostile = '<img src=x onerror=alert(1)>';
  win.emit('unhandledrejection', { reason: hostile });
  assert.equal(message.textContent, hostile);
  assert.equal(message.children.length, 1);
  assert.equal(message.querySelector('img'), null);
  assert.equal(location.hidden, true);
});
