// @ts-check
/** Clarify tab shell. Full modalities and questions arrive in Phase 5. */
import { el, replaceChildren } from '../dom.js';
import { t } from '../i18n.js';
import { createStateCard } from '../components/state-card.js';
import { icon } from '../components/icons.js';

/**
 * @param {{ container: HTMLElement, store: any, navigate: (tab: string) => void }} options
 */
export function mountClarifyView({ container, store, navigate }) {
  function createSelectedSummary(rubric) {
    const lang = store.get().language;
    const text = typeof rubric.text === 'string' ? rubric.text : '';
    const path = Array.isArray(rubric.path)
      ? rubric.path.filter((part) => typeof part === 'string')
      : [];
    let ancestors = path;
    if (path.length && path[path.length - 1].toLowerCase() === text.toLowerCase()) {
      ancestors = path.slice(0, -1);
    }
    const pathNode = ancestors.length
      ? el(
          'p',
          { class: 'rubric-path' },
          ancestors.flatMap((part, index) => [
            index > 0 ? el('span', { class: 'path-sep', 'aria-hidden': 'true', text: '›' }) : null,
            el('span', { lang: 'en', text: part }),
          ]),
        )
      : null;
    return el(
      'section',
      { class: 'selected-rubric', 'aria-label': t(lang, 'clarify.selectedLabel') },
      el('p', { class: 'term-summary-empty', text: t(lang, 'clarify.selectedLabel') }),
      pathNode,
      el('h3', { class: 'rubric-text', lang: 'en', text }),
      el(
        'div',
        { class: 'card-meta' },
        el('span', { class: 'meta-item' }, icon('page'), t(lang, 'results.page', { page: rubric.page })),
        el('span', { class: 'meta-item' }, icon('layers'), t(lang, 'results.depth', { depth: rubric.depth })),
      ),
    );
  }

  function render() {
    const state = store.get();
    const lang = state.language;
    const backButton = el(
      'button',
      {
        type: 'button',
        class: 'btn btn-primary',
        onClick: () => navigate('search'),
      },
      icon('search'),
      t(lang, 'clarify.back'),
    );

    const children = [
      el(
        'div',
        { class: 'search-intro' },
        el('h2', { text: t(lang, 'clarify.heading') }),
        el('p', { text: t(lang, 'clarify.intro') }),
      ),
    ];

    if (!state.selectedRubric) {
      children.push(
        createStateCard({
          iconName: 'sparkle',
          title: t(lang, 'clarify.emptyTitle'),
          text: t(lang, 'clarify.emptyText'),
          actions: [backButton],
        }),
      );
    } else {
      children.push(
        createSelectedSummary(state.selectedRubric),
        createStateCard({
          iconName: 'sparkle',
          title: t(lang, 'clarify.phaseTitle'),
          text: t(lang, 'clarify.phaseNote'),
          actions: [backButton],
          compact: true,
        }),
      );
    }

    replaceChildren(container, el('div', { class: 'placeholder-view' }, children));
  }

  render();
  let lastLanguage = store.get().language;
  let lastSelected = store.get().selectedRubric;
  const unsubscribe = store.subscribe((state) => {
    if (state.language === lastLanguage && state.selectedRubric === lastSelected) return;
    lastLanguage = state.language;
    lastSelected = state.selectedRubric;
    render();
  });

  return { destroy: unsubscribe };
}
