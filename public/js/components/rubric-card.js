// @ts-check
/** Rubric result card with source metadata, grade badges and case actions. */
import { el, isSafeExternalUrl, replaceChildren, svgEl } from '../dom.js';
import { t } from '../i18n.js';
import { formatCount } from '../format.js';
import { icon } from './icons.js';
import { createRemedyBadge } from './remedy-badge.js';

const REMEDY_PREVIEW = 18;

/**
 * Stable copy sorted grade 3 -> 2 -> 1, preserving source order within a grade.
 * @param {{ abbr: string, grade: number }[]} remedies
 * @returns {{ abbr: string, grade: number }[]}
 */
function sortRemediesByGrade(remedies) {
  return remedies
    .map((remedy, index) => ({ remedy, index }))
    .sort((a, b) => b.remedy.grade - a.remedy.grade || a.index - b.index)
    .map((item) => item.remedy);
}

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
  const sortedByGrade = sortRemediesByGrade(remedies);

  const grades = { 1: 0, 2: 0, 3: 0 };
  for (const remedy of remedies) grades[/** @type {1 | 2 | 3} */ (remedy.grade)] += 1;

  const remediesBlock = el(
    'div',
    { class: 'remedies-block' },
    el(
      'div',
      { class: 'remedies-head' },
      el('span', { text: t(lang, 'results.remedies') }),
      el('span', {
        class: 'remedy-count',
        text: t(lang, 'results.remedyCount', { count: formatCount(remedies.length) }),
      }),
    ),
  );

  if (remedies.length === 0) {
    remediesBlock.append(el('p', { class: 'term-summary-empty', text: t(lang, 'results.noRemedies') }));
  } else {
    remediesBlock.append(
      el('p', {
        class: 'grade-summary',
        text: t(lang, 'results.gradeSummary', {
          g3: formatCount(grades[3]),
          g2: formatCount(grades[2]),
          g1: formatCount(grades[1]),
        }),
      }),
    );

    const remedyList = el('div', { class: 'remedy-list' });
    const controls = el('div', { class: 'remedy-controls' });
    const preview = sortedByGrade.slice(0, REMEDY_PREVIEW);
    remedyList.append(...preview.map((remedy) => createRemedyBadge(remedy, lang)));
    remediesBlock.append(remedyList, controls);

    if (sortedByGrade.length > REMEDY_PREVIEW) {
      let order = 'grade';
      const byGradeButton = el('button', {
        type: 'button',
        class: 'remedy-order-btn',
        'aria-pressed': 'true',
        text: t(lang, 'results.orderByGrade'),
      });
      const sourceButton = el('button', {
        type: 'button',
        class: 'remedy-order-btn',
        'aria-pressed': 'false',
        text: t(lang, 'results.orderSource'),
      });

      /** @param {'grade' | 'source'} nextOrder */
      function applyOrder(nextOrder) {
        order = nextOrder;
        byGradeButton.setAttribute('aria-pressed', order === 'grade' ? 'true' : 'false');
        sourceButton.setAttribute('aria-pressed', order === 'source' ? 'true' : 'false');
        const list = order === 'grade' ? sortedByGrade : remedies;
        replaceChildren(
          remedyList,
          ...list.map((remedy) => createRemedyBadge(remedy, lang)),
        );
      }

      byGradeButton.addEventListener('click', () => applyOrder('grade'));
      sourceButton.addEventListener('click', () => applyOrder('source'));

      const moreButton = el('button', {
        type: 'button',
        class: 'btn-link remedy-more',
        text: t(lang, 'results.showMoreRemedies', {
          count: formatCount(sortedByGrade.length - REMEDY_PREVIEW),
        }),
        onClick: () => {
          const toggle = el(
            'div',
            {
              class: 'remedy-order-toggle',
              role: 'group',
              'aria-label': t(lang, 'results.orderLabel'),
            },
            byGradeButton,
            sourceButton,
          );
          replaceChildren(controls, toggle);
          applyOrder('grade');
        },
      });
      controls.append(moreButton);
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
