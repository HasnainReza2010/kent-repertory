// @ts-check
/** Accessible ARIA tablist with roving tabindex and arrow-key navigation. */

/**
 * @param {{ tablist: HTMLElement, onSelect: (tab: string) => void }} options
 */
export function initTabs({ tablist, onSelect }) {
  const tabs = [...tablist.querySelectorAll('[role="tab"]')];
  /** @type {Map<string, HTMLElement>} */
  const panels = new Map();
  for (const tab of tabs) {
    const id = tab.getAttribute('aria-controls');
    const panel = id ? document.getElementById(id) : null;
    if (id && panel) panels.set(tab.dataset.tab ?? '', panel);
  }

  /** @param {string} name */
  function setActive(name) {
    for (const tab of tabs) {
      const active = tab.dataset.tab === name;
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.tabIndex = active ? 0 : -1;
      const panel = panels.get(tab.dataset.tab ?? '');
      if (panel) panel.hidden = !active;
    }
  }

  /**
   * @param {HTMLElement} tab
   * @param {boolean} focus
   */
  function activate(tab, focus) {
    const name = tab.dataset.tab ?? 'search';
    setActive(name);
    if (focus) tab.focus();
    onSelect(name);
  }

  for (const tab of tabs) {
    tab.addEventListener('click', () => activate(tab, false));
    tab.addEventListener('keydown', (event) => {
      const index = tabs.indexOf(tab);
      let nextIndex = -1;
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') nextIndex = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') nextIndex = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = tabs.length - 1;
      if (nextIndex < 0) return;
      event.preventDefault();
      activate(tabs[nextIndex], true);
    });
  }

  return { setActive };
}
