// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UTF8_BOM, buildMatrixCsv, csvCell, csvRow } from '../public/js/csv.js';
import { scoreCase } from '../lib/scoring.js';
import { STRINGS } from '../public/js/i18n.js';

/**
 * Minimal RFC-style CSV parser used only to verify exported content.
 * Handles BOM, quoted commas/quotes/newlines and CRLF rows.
 * @param {string} text
 * @returns {string[][]}
 */
function parseCsv(text) {
  const input = text.startsWith(UTF8_BOM) ? text.slice(1) : text;
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && input[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** @param {string} id @param {Record<string, any>} [overrides] */
function makeRubric(id, overrides = {}) {
  const text = overrides.text ?? `RUBRIC ${id}`;
  return {
    id,
    chapterId: id.split('-')[0],
    depth: 0,
    path: overrides.path ?? ['HEAD', 'PAIN', text],
    text,
    page: overrides.page ?? 132,
    sourceUrl: overrides.sourceUrl ?? 'http://homeoint.org/books/kentrep/kent0132.htm#P132',
    remedies: overrides.remedies ?? [],
  };
}

test('csvCell escapes commas, quotes, lines, Bangla and leading/trailing spaces', () => {
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(undefined), '');
  assert.equal(csvCell(3), '3');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('line1\nline2'), '"line1\nline2"');
  assert.equal(csvCell(' plain '), '" plain "');
  assert.equal(csvCell('বাংলা, "উদ্ধৃতি"'), '"বাংলা, ""উদ্ধৃতি"""');
  assert.equal(csvRow(['R1', 'Acon.', '2/2']), 'R1,Acon.,2/2');
});

test('csvCell neutralises spreadsheet formulas starting with = + - @ tab or CR', () => {
  assert.equal(csvCell('=1+1'), "'=1+1");
  assert.equal(csvCell('+SUM(A1)'), "'+SUM(A1)");
  assert.equal(csvCell('-2'), "'-2");
  assert.equal(csvCell('@cmd'), "'@cmd");
  assert.equal(csvCell('\tcmd'), "'\tcmd");
  assert.equal(csvCell('\rcmd'), `"'\rcmd"`);
  assert.equal(csvCell('=SUM(A1,A2)'), `"'=SUM(A1,A2)"`);
  assert.equal(csvCell('=HYPERLINK("http://x","click")'), `"'=HYPERLINK(""http://x"",""click"")"`);
  // Normal values are not prefixed.
  assert.equal(csvCell('Acon.'), 'Acon.');
  assert.equal(csvCell('বাংলা নোট'), 'বাংলা নোট');
});

test('buildMatrixCsv includes BOM, verbatim bilingual disclaimers, R-code legend and matrix columns', () => {
  const r1 = makeRubric('head-101-1', {
    path: ['HEAD', 'PAIN', 'PAIN, headache in general'],
    text: 'PAIN, headache in general',
    page: 101,
    remedies: [
      { abbr: 'Acon.', grade: 3 },
      { abbr: 'Bell.', grade: 2 },
    ],
  });
  const r2 = makeRubric('cough-102-2', {
    path: ['COUGH', 'COUGH, dry'],
    text: 'COUGH, dry',
    page: 102,
    remedies: [
      { abbr: 'Acon.', grade: 2 },
      { abbr: 'Calc.', grade: 1 },
    ],
  });
  const scoring = scoreCase([r1, r2]);
  const csv = buildMatrixCsv({ scoring, notes: 'রাতে কাশি বেশি।' });

  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.equal(csv.startsWith(UTF8_BOM), true);
  const rows = parseCsv(csv);
  assert.deepEqual(rows[0], ['Kent Repertory — Case Matrix']);
  assert.deepEqual(rows[1], ['Clinical disclaimer (English)', STRINGS.en['disclaimer.text']]);
  assert.deepEqual(rows[2], ['ক্লিনিক্যাল ডিসক্লেইমার (বাংলা)', STRINGS.bn['disclaimer.text']]);
  assert.deepEqual(rows[4], ['Case notes', 'রাতে কাশি বেশি।']);

  const legendTitleIndex = rows.findIndex((row) => row.length === 1 && row[0] === 'R-code legend');
  assert.ok(legendTitleIndex > 0);
  assert.deepEqual(rows[legendTitleIndex + 1], ['Code', 'Full rubric path', 'Chapter', 'Page']);
  assert.deepEqual(rows[legendTitleIndex + 2], [
    'R1',
    'HEAD > PAIN > PAIN, headache in general',
    'HEAD',
    '101',
  ]);
  assert.deepEqual(rows[legendTitleIndex + 3], ['R2', 'COUGH > COUGH, dry', 'COUGH', '102']);

  const headerIndex = rows.findIndex((row) => row[0] === 'Rank');
  assert.ok(headerIndex > legendTitleIndex);
  // No glossary names: one Remedy column carrying the source abbreviation.
  assert.deepEqual(rows[headerIndex], ['Rank', 'Remedy', 'Coverage', 'Score', 'R1', 'R2']);
  // Hand arithmetic: Acon. 3+2=5 coverage 2/2; Bell. 2 coverage 1/2; Calc. 1 coverage 1/2.
  assert.deepEqual(rows[headerIndex + 1], ['1', 'Acon.', '2/2', '5', '3', '2']);
  assert.deepEqual(rows[headerIndex + 2], ['2', 'Bell.', '1/2', '2', '2', '']);
  assert.deepEqual(rows[headerIndex + 3], ['3', 'Calc.', '1/2', '1', '', '1']);

  // Deterministic: building twice gives byte-identical output.
  assert.equal(buildMatrixCsv({ scoring, notes: 'রাতে কাশি বেশি।' }), csv);
});

test('buildMatrixCsv protects formula-like names and notes while keeping Bangla, commas and quotes intact', () => {
  const rubric = makeRubric('head-101-1', {
    remedies: [
      { abbr: 'Hypr.', grade: 3 },
      { abbr: 'Acon.', grade: 2 },
    ],
  });
  const scoring = scoreCase([rubric], {
    remedies: [
      { key: 'hypr', abbr: 'Hypr.', name: '=HYPERLINK("http://evil","click")' },
      { key: 'acon', abbr: 'Acon.', name: 'Aconitum, "নীল" ফুল' },
    ],
  });
  const notes = '@SUM(1,1)\nদ্বিতীয় লাইন, "উদ্ধৃতি" সহ';
  const csv = buildMatrixCsv({ scoring, notes });
  const rows = parseCsv(csv);
  const notesRow = rows.find((row) => row[0] === 'Case notes');
  assert.equal(notesRow[1], `'${notes}`);

  const headerIndex = rows.findIndex((row) => row[0] === 'Rank');
  // Glossary names exist, so the separate Abbr column is present.
  assert.equal(rows[headerIndex][2], 'Abbr');
  const first = rows[headerIndex + 1];
  const second = rows[headerIndex + 2];
  assert.equal(first[1], `'=HYPERLINK("http://evil","click")`);
  assert.equal(first[2], 'Hypr.');
  assert.equal(second[1], 'Aconitum, "নীল" ফুল');
  assert.equal(second[2], 'Acon.');
  // Raw CSV text still contains the escaped double quotes and apostrophe guard.
  assert.match(csv, /"'=HYPERLINK\(""http:\/\/evil"",""click""\)"/);
});

test('buildMatrixCsv rejects a missing or malformed scoring object', () => {
  assert.throws(() => buildMatrixCsv({}), /scoring result is required/);
  assert.throws(() => buildMatrixCsv({ scoring: { entries: [] } }), /scoring result is required/);
  const empty = buildMatrixCsv({ scoring: { entries: [], rubrics: [], basketSize: 0 }, notes: null });
  assert.ok(parseCsv(empty).some((row) => row[0] === 'Case notes' && row[1] === ''));
});
