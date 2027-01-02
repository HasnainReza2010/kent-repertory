// @ts-check
/** Grade-sorted remedy preview used by Clarify sub-rubric details. */
import { el, replaceChildren } from '../dom.js';
import { t } from '../i18n.js';
import { formatCount } from '../format.js';
import { createRemedyBadge } from './remedy-badge.js';

export const REMEDY_PREVIEW = 18;

/**
 * Stable copy sorted grade 3 -> 2 -> 1, preserving source order within a grade.
 * @param {{ abbr: string, grade: number }[]} remedies
 * @returns {{ abbr: string, grade: number }[]}
 */
export function sortRemediesByGrade(remedies) {
  return remedies
    .map((remedy, index) => ({ remedy, index }))
    .sort((a, b) => b.remedy.grade - a.remedy.grade || a.index - b.index)
    .map((item) => item.remedy);
}

/**
 * @param {{ remedies: any, lang: string }} options
 * @returns {HTMLElement}
 */
export function createRemedyPreview({ remedies: source, lang }) {
  const remedies = Array.isArray(source)
    ? source.filter(
        (remedy) =>
          remedy &&
          typeof remedy.abbr === 'string' &&
          (remedy.grade === 1 || remedy.grade === 2 || remedy.grade === 3),
      )
    : [];
  const sortedByGrade = sortRemediesByGrade(remedies);
  const grades = { 1: 0, 2: 0, 3: 0 };
  for (const remedy of remedies) grades[/** @type {1 | 2 | 3} */ (remedy.grade)] += 1;

  const block = el(
    'div',
    { class: 'remedies-block' },
    el(
      'div',
      { class: 'remedies-head' },
      el('span', { text: t(lang, 'clarify.subRubricRemedies') }),
      el('span', {
        class: 'remedy-count',
        text: t(lang, 'results.remedyCount', { count: formatCount(remedies.length) }),
      }),
    ),
  );

  if (remedies.length === 0) {
    block.append(el('p', { class: 'term-summary-empty', text: t(lang, 'results.noRemedies') }));
    return block;
  }

  block.append(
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
  block.append(remedyList, controls);

  if (sortedByGrade.length > REMEDY_PREVIEW) {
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
      byGradeButton.setAttribute('aria-pressed', nextOrder === 'grade' ? 'true' : 'false');
      sourceButton.setAttribute('aria-pressed', nextOrder === 'source' ? 'true' : 'false');
      const list = nextOrder === 'grade' ? sortedByGrade : remedies;
      replaceChildren(remedyList, ...list.map((remedy) => createRemedyBadge(remedy, lang)));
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

  return block;
}
