// @ts-check
/**
 * Classic (non-module) boot failure safety net.
 * Loaded before the module entry so it still works when the module graph fails.
 * Uses only document.createElement/textContent — never HTML strings.
 */
(function () {
  'use strict';

  const BOOT_TIMEOUT_MS = 3000;
  const win = window;
  const doc = document;

  let banner = null;
  let titleNode = null;
  let messageNode = null;
  let locationNode = null;
  let reloadButton = null;
  let shown = false;
  let pending = null;
  let waitingForBody = false;

  /** @param {unknown} value */
  function asText(value) {
    if (typeof value === 'string') return value;
    if (value === null || value === undefined) return '';
    try {
      return String(value);
    } catch (_) {
      return '';
    }
  }

  /** @param {unknown} stack */
  function parseStack(stack) {
    if (typeof stack !== 'string') return { filename: '', line: 0, column: 0 };
    for (const rawLine of stack.split('\n')) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;
      const match = /(?:\(|\bat\s+)([^()\s]+):(\d+):(\d+)\)?$/.exec(trimmed);
      if (!match) continue;
      return {
        filename: match[1],
        line: Number.parseInt(match[2], 10) || 0,
        column: Number.parseInt(match[3], 10) || 0,
      };
    }
    return { filename: '', line: 0, column: 0 };
  }

  /**
   * @param {string} filename
   * @param {number} line
   * @param {number} column
   */
  function formatLocation(filename, line, column) {
    let file = typeof filename === 'string' ? filename : '';
    if (file) {
      try {
        const origin = win.location && typeof win.location.origin === 'string' ? win.location.origin : '';
        if (origin && file.indexOf(origin) === 0) file = file.slice(origin.length) || '/';
      } catch (_) {
        // Keep the raw filename when location is unavailable.
      }
    }
    if (!file) return line ? `line ${line}` : '';
    if (!line) return file;
    return column ? `${file}:${line}:${column}` : `${file}:${line}`;
  }

  function buildBanner() {
    if (banner) return banner;
    if (!doc.body) return null;

    banner = doc.createElement('div');
    banner.className = 'boot-banner';
    banner.setAttribute('id', 'boot-banner');
    banner.setAttribute('role', 'alert');

    const body = doc.createElement('div');
    body.className = 'boot-banner-body';

    titleNode = doc.createElement('p');
    titleNode.className = 'boot-banner-title';

    messageNode = doc.createElement('p');
    messageNode.className = 'boot-banner-message';

    locationNode = doc.createElement('p');
    locationNode.className = 'boot-banner-location';
    locationNode.hidden = true;

    reloadButton = doc.createElement('button');
    reloadButton.className = 'boot-banner-reload';
    reloadButton.setAttribute('type', 'button');
    reloadButton.textContent = 'রিলোড করুন / Reload';
    reloadButton.addEventListener('click', function () {
      if (win.location && typeof win.location.reload === 'function') win.location.reload();
    });

    body.appendChild(titleNode);
    body.appendChild(messageNode);
    body.appendChild(locationNode);
    banner.appendChild(body);
    banner.appendChild(reloadButton);
    banner.hidden = true;

    doc.body.insertBefore(banner, doc.body.firstChild || null);
    return banner;
  }

  function applyPending() {
    if (!pending) return;
    if (!buildBanner()) return;

    titleNode.textContent = pending.title;
    messageNode.textContent = pending.message;
    if (pending.location) {
      locationNode.textContent = pending.location;
      locationNode.hidden = false;
    } else {
      locationNode.textContent = '';
      locationNode.hidden = true;
    }
    banner.hidden = false;
    shown = true;
  }

  function waitForBody() {
    if (doc.body || waitingForBody || typeof doc.addEventListener !== 'function') return;
    waitingForBody = true;
    doc.addEventListener('DOMContentLoaded', function () {
      waitingForBody = false;
      applyPending();
    });
  }

  /**
   * @param {string} message
   * @param {string} location
   */
  function showError(message, location) {
    pending = {
      title: 'রানটাইম ত্রুটি / Runtime error',
      message,
      location,
    };
    if (!buildBanner()) waitForBody();
    else applyPending();
  }

  function onError(event) {
    const ev = event && typeof event === 'object' ? event : {};
    let message = typeof ev.message === 'string' ? ev.message : '';
    const error = ev.error;
    let filename = typeof ev.filename === 'string' ? ev.filename : '';
    let line = Number.isFinite(ev.lineno) ? ev.lineno : 0;
    let column = Number.isFinite(ev.colno) ? ev.colno : 0;

    if (!message && error && typeof error.message === 'string') message = error.message;
    if ((!filename || !line) && error && typeof error.stack === 'string') {
      const parsed = parseStack(error.stack);
      if (!filename) filename = parsed.filename;
      if (!line) {
        line = parsed.line;
        column = parsed.column;
      }
    }
    if (!message && ev.target && ev.target !== win) {
      const source = asText(ev.target.src || ev.target.href || ev.target.tagName);
      message = source ? `Failed to load resource: ${source}` : 'Failed to load resource';
      if (!filename && /^https?:/i.test(source)) filename = source;
    }
    if (!message) message = 'Unknown script error';

    showError(message, formatLocation(filename, line, column));
  }

  function onRejection(event) {
    const reason = event && typeof event === 'object' && 'reason' in event ? event.reason : event;
    let message = '';
    let filename = '';
    let line = 0;
    let column = 0;

    if (reason && typeof reason === 'object' && typeof reason.message === 'string') {
      message = reason.message;
    }
    if (!message && typeof reason === 'string') message = reason;
    if (!message && reason !== undefined) message = asText(reason);
    if (reason && typeof reason === 'object' && typeof reason.stack === 'string') {
      const parsed = parseStack(reason.stack);
      filename = parsed.filename;
      line = parsed.line;
      column = parsed.column;
    }

    showError(message || 'Unhandled promise rejection', formatLocation(filename, line, column));
  }

  function onTimeout() {
    if (win.__kentBooted) return;
    const failureTitle = 'অ্যাপ চালু হতে ব্যর্থ হয়েছে / App failed to start';
    if (shown) {
      if (titleNode) titleNode.textContent = failureTitle;
      if (messageNode && !messageNode.textContent) {
        messageNode.textContent = '৩ সেকেন্ডের মধ্যে অ্যাপ শুরু হয়নি। / The app did not start within 3 seconds.';
      }
      return;
    }
    pending = {
      title: failureTitle,
      message: '৩ সেকেন্ডের মধ্যে অ্যাপ শুরু হয়নি। / The app did not start within 3 seconds.',
      location: '',
    };
    if (!buildBanner()) waitForBody();
    else applyPending();
  }

  win.addEventListener('error', onError, true);
  win.addEventListener('unhandledrejection', onRejection);
  win.setTimeout(onTimeout, BOOT_TIMEOUT_MS);
})();
