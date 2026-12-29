// @ts-check
/** Hash router for the three main tabs. */

export const TABS = ['search', 'clarify', 'matrix'];

/** @param {string} hash */
export function tabFromHash(hash) {
  const match = /^#\/(search|clarify|matrix)\/?$/.exec(String(hash ?? ''));
  return match ? match[1] : 'search';
}

/**
 * @param {{ onChange: (tab: string) => void, win?: Window }} options
 */
export function createRouter(options) {
  const win = options.win ?? window;
  let current = tabFromHash(win.location.hash);

  function handleHashChange() {
    const next = tabFromHash(win.location.hash);
    if (next === current) return;
    current = next;
    options.onChange(next);
  }

  return {
    start() {
      const raw = win.location.hash;
      if (!raw || !/^#\/(search|clarify|matrix)\/?$/.test(raw)) {
        win.history.replaceState(null, '', '#/search');
      }
      current = tabFromHash(win.location.hash);
      options.onChange(current);
      win.addEventListener('hashchange', handleHashChange);
    },
    /** @param {string} tab */
    navigate(tab) {
      const next = TABS.includes(tab) ? tab : 'search';
      const target = `#/${next}`;
      if (win.location.hash === target) {
        options.onChange(next);
      } else {
        win.location.hash = target;
      }
    },
    stop() {
      win.removeEventListener('hashchange', handleHashChange);
    },
  };
}
