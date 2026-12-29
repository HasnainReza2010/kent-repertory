// @ts-check
/**
 * Visible runtime error banner for development and bug reports.
 * Installed early so script errors show a readable message and file:line.
 */

/** @type {WeakMap<Document, { destroy: () => void, show: (message: string, location?: string) => void }>} */
const installedByDocument = new WeakMap();

/**
 * @param {unknown} value
 * @returns {string}
 */
function asText(value) {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  try {
    return String(value);
  } catch {
    return '';
  }
}

/**
 * Find the first file:line:column frame in an error stack.
 * @param {unknown} stack
 * @returns {{ filename: string, line: number, column: number }}
 */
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
 * @param {any} win
 * @param {string} filename
 * @param {number} line
 * @param {number} column
 * @returns {string}
 */
function formatLocation(win, filename, line, column) {
  let file = filename ? String(filename) : '';
  if (file) {
    const origin =
      win && win.location && typeof win.location.origin === 'string' ? win.location.origin : '';
    if (origin && file.startsWith(origin)) file = file.slice(origin.length) || '/';
  }
  if (!file) return line ? `line ${line}` : '';
  if (!line) return file;
  return column ? `${file}:${line}:${column}` : `${file}:${line}`;
}

/**
 * Install the global error banner. Calling it twice on the same document returns
 * the existing controller instead of adding duplicate listeners.
 * @param {{ win?: any, doc?: Document }} [options]
 */
export function installErrorBanner(options = {}) {
  const win = options.win ?? (typeof window === 'undefined' ? null : window);
  const doc = options.doc ?? (typeof document === 'undefined' ? null : document);
  if (!win || !doc) {
    return { destroy() {}, show() {} };
  }

  const existing = installedByDocument.get(doc);
  if (existing) return existing;

  const banner = doc.getElementById('error-banner');
  if (!banner) {
    return { destroy() {}, show() {} };
  }
  const messageNode = doc.getElementById('error-banner-message');
  const locationNode = doc.getElementById('error-banner-location');
  const closeButton = doc.getElementById('error-banner-close');

  /**
   * @param {string} message
   * @param {string} [location]
   */
  function show(message, location = '') {
    if (messageNode) messageNode.textContent = message;
    if (locationNode) {
      locationNode.textContent = location;
      locationNode.hidden = !location;
    }
    banner.hidden = false;
  }

  /** @param {any} event */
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
    show(message, formatLocation(win, filename, line, column));
  }

  /** @param {any} event */
  function onRejection(event) {
    const reason =
      event && typeof event === 'object' && 'reason' in event ? event.reason : event;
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
    show(message || 'Unhandled promise rejection', formatLocation(win, filename, line, column));
  }

  const onClose = () => {
    banner.hidden = true;
  };

  win.addEventListener('error', onError);
  win.addEventListener('unhandledrejection', onRejection);
  if (closeButton) closeButton.addEventListener('click', onClose);

  const controller = {
    show,
    destroy() {
      win.removeEventListener('error', onError);
      win.removeEventListener('unhandledrejection', onRejection);
      if (closeButton) closeButton.removeEventListener('click', onClose);
      installedByDocument.delete(doc);
    },
  };
  installedByDocument.set(doc, controller);
  return controller;
}
