// @ts-check
/** Case Matrix tab shell. Full scoring, matrix table and CSV arrive in Phase 4. */
import { el, replaceChildren } from '../dom.js';
import { t } from '../i18n.js';
import { createStateCard } from '../components/state-card.js';
import { icon } from '../components/icons.js';

/**
 * @param {{ container: HTMLElement, store: any, navigate: (tab: string) => void }} options
 */
export function mountMatrixView({ container, store, navigate }) {
  function render() {
    const state = store.get();
    const lang = state.language;
    const count = Array.isArray(state.basket) ? state.basket.length : 0;
    const goSearch = el(
      'button',
      {
        type: 'button',
        class: 'btn btn-primary',
        onClick: () => navigate('search'),
      },
      icon('search'),
      t(lang, 'matrix.goSearch'),
    );

    replaceChildren(
      container,
      el(
        'div',
        { class: 'placeholder-view' },
        el(
          'div',
          { class: 'search-intro' },
          el('h2', { text: t(lang, 'matrix.heading') }),
          el('p', { text: t(lang, 'matrix.intro') }),
        ),
        createStateCard({
          iconName: 'table',
          title: t(lang, 'matrix.placeholderTitle'),
          text:
            count > 0
              ? t(lang, 'matrix.placeholderText', { count })
              : t(lang, 'matrix.emptyText'),
          actions: [goSearch],
        }),
      ),
    );
  }

  render();
  let lastLanguage = store.get().language;
  let lastBasket = store.get().basket;
  const unsubscribe = store.subscribe((state) => {
    if (state.language === lastLanguage && state.basket === lastBasket) return;
    lastLanguage = state.language;
    lastBasket = state.basket;
    render();
  });

  return { destroy: unsubscribe };
}
