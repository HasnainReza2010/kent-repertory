// @ts-check
/** Rubric result card with source metadata, grade badges and case actions. */
import { el, isSafeExternalUrl, replaceChildren, svgEl } from '../dom.js';
import { t } from '../i18n.js';
import { icon } from './icons.js';
import { createRemedyBadge } from './remedy-badge.js';

const REMEDY_PREVIEW = 18;

/**
 * @param {{
 *   rubric: any,
 *   lang: string,
 *   added: boolean,
 *   onAdd: (rubric: any) => void,
 *   onClarify: (rubric: any) => void,
 * }} options
 */
export function createRubricCard({ rubric, lang, added, onAdd, onClarify }) {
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
        { class: 'rubric-path', 'aria-label': t(lang, 'results.pathAria') },
        ancestors.flatMap((part, index) => [
          index > 0 ? el('span', { class: 'path-sep', 'aria-hidden': 'true', text: '›' }) : null,
          el('span', { lang: 'en', text: part }),
        ]),
      )
    : null;

  const percent = Math.max(0, Math.min(100, Math.round(Number(rubric.matchPercent) || 0)));
  const ring = el(
    'div',
    {
      class: 'match-ring',
      role: 'img',
      'aria-label': t(lang, 'results.matchAria', { percent }),
    },
    svgEl(
      'svg',
      { viewBox: '0 0 54 54', 'aria-hidden': 'true', focusable: 'false' },
      svgEl('circle', { class: 'match-ring-track', cx: '27', cy: '27', r: '22', pathLength: '100' }),
      svgEl('circle', {
        class: 'match-ring-value',
        cx: '27',
        cy: '27',
        r: '22',
        pathLength: '100',
        'stroke-dasharray': `${percent} 100`,
      }),
    ),
    el('span', { class: 'match-value', 'aria-hidden': 'true', text: `${percent}%` }),
  );

  const source = isSafeExternalUrl(rubric.sourceUrl)
    ? el(
        'a',
        {
          class: 'source-link',
          href: rubric.sourceUrl,
          target: '_blank',
          rel: 'noopener noreferrer',
          referrerpolicy: 'no-referrer',
        },
        t(lang, 'results.source'),
        icon('externalLink'),
      )
    : el('span', { class: 'muted', text: t(lang, 'results.sourceUnavailable') });

  const meta = el(
    'div',
    { class: 'card-meta' },
    el('span', { class: 'meta-item' }, icon('page'), t(lang, 'results.page', { page: rubric.page })),
    el('span', { class: 'meta-item' }, icon('layers'), t(lang, 'results.depth', { depth: rubric.depth })),
    source,
  );

  const remedies = Array.isArray(rubric.remedies)
    ? rubric.remedies.filter(
        (remedy) =>
          remedy &&
          typeof remedy.abbr === 'string' &&
          (remedy.grade === 1 || remedy.grade === 2 || remedy.grade === 3),
      )
    : [];

  const remedyList = el('div', { class: 'remedy-list' });
  const preview = remedies.slice(0, REMEDY_PREVIEW);
  remedyList.append(...preview.map((remedy) => createRemedyBadge(remedy, lang)));

  const remediesBlock = el(
    'div',
    { class: 'remedies-block' },
    el(
      'div',
      { class: 'remedies-head' },
      el('span', { text: t(lang, 'results.remedies') }),
      el('span', { class: 'remedy-count', text: t(lang, 'results.remedyCount', { count: remedies.length }) }),
    ),
  );

  if (remedies.length === 0) {
    remediesBlock.append(el('p', { class: 'term-summary-empty', text: t(lang, 'results.noRemedies') }));
  } else {
    remediesBlock.append(remedyList);
    const remaining = remedies.slice(REMEDY_PREVIEW);
    if (remaining.length > 0) {
      const moreButton = el('button', {
        type: 'button',
        class: 'btn-link remedy-more',
        text: t(lang, 'results.showMoreRemedies', { count: remaining.length }),
        onClick: () => {
          const fragment = document.createDocumentFragment();
          for (const remedy of remaining) fragment.append(createRemedyBadge(remedy, lang));
          remedyList.append(fragment);
          moreButton.remove();
        },
      });
      remediesBlock.append(moreButton);
    }
  }

  const addButton = el('button', {
    type: 'button',
    class: 'btn btn-primary add-btn',
    dataset: { addId: String(rubric.id ?? '') },
    onClick: () => onAdd(rubric),
  });

  /**
   * @param {boolean} isAdded
   */
  function syncAdded(isAdded) {
    addButton.disabled = isAdded;
    replaceChildren(
      addButton,
      icon(isAdded ? 'check' : 'plus'),
      t(lang, isAdded ? 'results.added' : 'results.add'),
    );
  }
  syncAdded(Boolean(added));

  const clarifyButton = el(
    'button',
    {
      type: 'button',
      class: 'btn btn-secondary clarify-btn',
      onClick: () => onClarify(rubric),
    },
    icon('sparkle'),
    t(lang, 'results.clarify'),
  );

  const actions = el('div', { class: 'card-actions' }, addButton, clarifyButton);

  const card = el(
    'article',
    { class: 'rubric-card', dataset: { rubricId: String(rubric.id ?? '') } },
    el(
      'div',
      { class: 'card-top' },
      el(
        'div',
        { class: 'rubric-heading' },
        pathNode,
        el('h3', { class: 'rubric-text', lang: 'en', text }),
      ),
      ring,
    ),
    meta,
    remediesBlock,
    actions,
  );

  return { element: card, syncAdded };
}
