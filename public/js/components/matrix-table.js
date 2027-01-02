// @ts-check
/** Ranked Case Matrix table built with safe DOM APIs only. */
import { el, svgEl } from '../dom.js';
import { t } from '../i18n.js';
import { hasRemedyNames, remedyDisplayName } from '../remedy-display.js';
import { icon } from './icons.js';

/**
 * @param {number} grade
 * @param {string} lang
 */
function gradeCell(grade, lang) {
  if (grade === null || grade === undefined) {
    return el(
      'td',
      { class: 'matrix-grade-cell' },
      el('span', { class: 'matrix-none', 'aria-hidden': 'true', text: '-' }),
      el('span', { class: 'sr-only', text: t(lang, 'matrix.noGrade') }),
    );
  }
  const gradeClass = grade === 2 ? 'grade-2' : grade === 3 ? 'grade-3' : 'grade-1';
  return el(
    'td',
    { class: 'matrix-grade-cell' },
    el('span', { class: `matrix-grade ${gradeClass}`, lang: 'en', text: String(grade) }),
    el('span', { class: 'sr-only', text: `, ${t(lang, 'remedy.gradeSuffix', { grade })}` }),
  );
}

/**
 * @param {any} entry
 * @param {any} rubric
 * @param {string} lang
 * @param {boolean} showNameColumn
 */
function matrixRow(entry, rubric, lang, showNameColumn) {
  const grades = Array.isArray(entry.grades) ? entry.grades : [];
  const percent = Math.round((Number(entry.coverageRatio) || 0) * 100);
  const coverageLabel = t(lang, 'matrix.coverageAria', {
    coverage: entry.coverage,
    total: rubric.basketSize,
    percent,
  });
  const rankCell = el(
    'th',
    {
      scope: 'row',
      class: entry.winner ? 'matrix-rank-cell winner-rank' : 'matrix-rank-cell',
    },
    el(
      'span',
      { class: 'rank-stack' },
      el('span', { class: 'rank-number', text: String(entry.rank) }),
      entry.winner
        ? el(
            'span',
            { class: 'winner-badge' },
            icon('crown', 'winner-crown'),
            el('span', { text: t(lang, 'matrix.winner') }),
          )
        : null,
    ),
  );
  return el(
    'tr',
    {
      class: entry.winner ? 'matrix-row winner-row' : 'matrix-row',
      dataset: { remedyKey: entry.key },
    },
    rankCell,
    el(
      'td',
      { class: 'matrix-remedy-cell' },
      el('span', { lang: 'en', text: remedyDisplayName(entry) }),
    ),
    ...(showNameColumn
      ? [el('td', { class: 'matrix-abbr-cell' }, el('span', { lang: 'en', text: entry.abbr }))]
      : []),
    el(
      'td',
      { class: 'matrix-coverage-cell' },
      el(
        'div',
        { class: 'coverage-wrap' },
        el('span', { class: 'coverage-text', text: `${entry.coverage}/${rubric.basketSize}` }),
        el(
          'div',
          {
            class: 'coverage-meter',
            role: 'progressbar',
            'aria-label': coverageLabel,
            'aria-valuemin': '0',
            'aria-valuemax': String(rubric.basketSize),
            'aria-valuenow': String(entry.coverage),
          },
          svgEl(
            'svg',
            { viewBox: '0 0 100 8', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' },
            svgEl('line', {
              class: 'coverage-track',
              x1: '0',
              y1: '4',
              x2: '100',
              y2: '4',
              pathLength: '100',
            }),
            svgEl('line', {
              class: 'coverage-fill',
              x1: '0',
              y1: '4',
              x2: '100',
              y2: '4',
              pathLength: '100',
              'stroke-dasharray': `${percent} 100`,
            }),
          ),
        ),
      ),
    ),
    el('td', { class: 'matrix-score-cell', text: String(entry.score) }),
    ...rubric.rubrics.map((_, index) => gradeCell(grades[index], lang)),
  );
}

/**
 * Render the scored matrix table. `visibleEntries` is already filtered/limited
 * by the view. Rows are appended in chunks of 100 via DocumentFragments.
 * @param {{ scoring: any, visibleEntries: any[], lang: string }} options
 * @returns {HTMLElement}
 */
export function createMatrixTable({ scoring, visibleEntries, lang }) {
  const rubrics = scoring.rubrics;
  const showNameColumn = hasRemedyNames(scoring.entries);
  const headRow = el(
    'tr',
    {},
    el('th', { scope: 'col', class: 'matrix-rank-cell', text: t(lang, 'matrix.colRank') }),
    el('th', { scope: 'col', class: 'matrix-remedy-cell', text: t(lang, 'matrix.colRemedy') }),
    ...(showNameColumn
      ? [el('th', { scope: 'col', class: 'matrix-abbr-cell', text: t(lang, 'matrix.colAbbr') })]
      : []),
    el('th', { scope: 'col', class: 'matrix-coverage-cell', text: t(lang, 'matrix.colCoverage') }),
    el('th', { scope: 'col', class: 'matrix-score-cell', text: t(lang, 'matrix.colScore') }),
    ...rubrics.map((rubric) =>
      el('th', {
        scope: 'col',
        class: 'matrix-rubric-head',
        'aria-label': t(lang, 'matrix.rubricColumnAria', {
          code: rubric.code,
          text: rubric.text || rubric.path?.[rubric.path.length - 1] || rubric.id,
        }),
        title: Array.isArray(rubric.path) ? rubric.path.join(' > ') : rubric.text || '',
        text: rubric.code,
      }),
    ),
  );
  const body = el('tbody');
  const chunkSize = 100;
  for (let start = 0; start < visibleEntries.length; start += chunkSize) {
    const fragment = document.createDocumentFragment();
    for (const entry of visibleEntries.slice(start, start + chunkSize)) {
      fragment.appendChild(matrixRow(entry, { rubrics, basketSize: scoring.basketSize }, lang, showNameColumn));
    }
    body.appendChild(fragment);
  }
  return el(
    'div',
    { class: 'matrix-table-wrap' },
    el(
      'table',
      { class: 'matrix-table' },
      el('caption', { class: 'sr-only', text: t(lang, 'matrix.tableCaption') }),
      el('thead', {}, headRow),
      body,
    ),
  );
}
