// @ts-check
/** Collapsible clinical disclaimer with persistent open/collapsed preference. */
import { t } from '../i18n.js';

/**
 * @param {{
 *   root: HTMLElement | null,
 *   text: HTMLElement | null,
 *   toggle: HTMLButtonElement | null,
 *   lang: string,
 *   open: boolean,
 *   onToggle?: (open: boolean) => void,
 * }} options
 */
export function createDisclaimer({ root, text, toggle, lang, open, onToggle }) {
  let isOpen = Boolean(open);
  let language = lang;

  function render() {
    if (text) text.hidden = !isOpen;
    if (root) root.dataset.collapsed = isOpen ? 'false' : 'true';
    if (toggle) {
      toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      toggle.textContent = t(language, isOpen ? 'disclaimer.collapse' : 'disclaimer.expand');
    }
  }

  function handleClick() {
    isOpen = !isOpen;
    render();
    if (typeof onToggle === 'function') onToggle(isOpen);
  }

  if (toggle) toggle.addEventListener('click', handleClick);
  render();

  return {
    isOpen() {
      return isOpen;
    },
    /** @param {string} nextLanguage */
    setLanguage(nextLanguage) {
      language = nextLanguage;
      render();
    },
    destroy() {
      if (toggle) toggle.removeEventListener('click', handleClick);
    },
  };
}
