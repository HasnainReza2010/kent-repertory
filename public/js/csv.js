// @ts-check
/**
 * Deterministic UTF-8 CSV export for a scored Case Matrix.
 * Pure string builder: no DOM, no network and no hidden state.
 */
import { STRINGS } from './i18n.js';
import { hasRemedyNames, remedyDisplayName } from './remedy-display.js';

export const UTF8_BOM = '\uFEFF';

/**
 * Escape one CSV cell and neutralise spreadsheet formula injection.
 * Cells beginning with =, +, -, @, tab or carriage return get a leading apostrophe.
 * @param {unknown} value
 * @returns {string}
 */
export function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text) || /^\s|\s$/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * @param {unknown[]} cells
 * @returns {string}
 */
export function csvRow(cells) {
  return cells.map(csvCell).join(',');
}

/**
 * Build the full Case Matrix CSV, including UTF-8 BOM, both verbatim
 * disclaimers, the R-code legend and the ranked remedy table.
 * @param {{
 *   scoring: any,
 *   notes?: string,
 * }} options
 * @returns {string}
 */
export function buildMatrixCsv({ scoring, notes = '' }) {
  if (!scoring || !Array.isArray(scoring.entries) || !Array.isArray(scoring.rubrics)) {
    throw new TypeError('scoring result is required to build CSV');
  }
  const rubrics = scoring.rubrics;
  const lines = [];
  lines.push(csvRow(['Kent Repertory — Case Matrix']));
  lines.push(csvRow(['Clinical disclaimer (English)', STRINGS.en['disclaimer.text']]));
  lines.push(csvRow(['ক্লিনিক্যাল ডিসক্লেইমার (বাংলা)', STRINGS.bn['disclaimer.text']]));
  lines.push('');
  lines.push(csvRow(['Case notes', typeof notes === 'string' ? notes : '']));
  lines.push('');
  lines.push(csvRow(['R-code legend']));
  lines.push(csvRow(['Code', 'Full rubric path', 'Chapter', 'Page']));
  for (const rubric of rubrics) {
    const path = Array.isArray(rubric.path) ? rubric.path : [];
    const chapter = path[0] ?? rubric.chapterId ?? '';
    lines.push(csvRow([rubric.code, path.join(' > '), chapter, rubric.page ?? '']));
  }
  lines.push('');
  const showNameColumn = hasRemedyNames(scoring.entries);
  const header = [
    'Rank',
    'Remedy',
    ...(showNameColumn ? ['Abbr'] : []),
    'Coverage',
    'Score',
    ...rubrics.map((rubric) => rubric.code),
  ];
  lines.push(csvRow(header));
  for (const entry of scoring.entries) {
    const grades = Array.isArray(entry.grades) ? entry.grades : [];
    const row = [
      entry.rank,
      remedyDisplayName(entry),
      ...(showNameColumn ? [entry.abbr] : []),
      `${entry.coverage}/${scoring.basketSize}`,
      entry.score,
      ...rubrics.map((_, index) => (grades[index] === null || grades[index] === undefined ? '' : grades[index])),
    ];
    lines.push(csvRow(row));
  }
  lines.push('');
  return `${UTF8_BOM}${lines.join('\r\n')}`;
}
