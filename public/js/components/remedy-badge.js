// @ts-check
/** Grade-styled remedy pill (colour + numeral + weight/style, never colour alone). */
import { el } from '../dom.js';
import { t } from '../i18n.js';

/**
 * @param {{ abbr: string, grade: number }} remedy
 * @param {string} lang
 * @returns {HTMLElement}
 */
export function createRemedyBadge(remedy, lang) {
  const grade = remedy.grade;
  const gradeClass = grade === 2 ? 'grade-2' : grade === 3 ? 'grade-3' : 'grade-1';
  return el(
    'span',
    { class: `remedy-badge ${gradeClass}` },
    el('span', { class: 'remedy-abbr', lang: 'en', text: remedy.abbr }),
    el('span', { class: 'remedy-grade', 'aria-hidden': 'true', text: grade }),
    el('span', { class: 'sr-only', text: `, ${t(lang, 'remedy.gradeSuffix', { grade })}` }),
  );
}
