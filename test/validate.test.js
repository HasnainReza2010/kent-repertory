// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateProcessedData } from '../lib/validate.js';

const SOURCE_URL = 'http://homeoint.org/books/kentrep/kenttest.htm';

function makeRubric(overrides = {}) {
  return {
    id: 'test-1-01',
    chapterId: 'test',
    depth: 0,
    path: ['TEST', 'HEADACHE'],
    text: 'HEADACHE',
    page: 1,
    sourceUrl: 'http://homeoint.org/books/kentrep/kent0001.htm#P1',
    parentId: null,
    remedies: [
      { abbr: 'Acon.', grade: 1 },
      { abbr: 'Bell.', grade: 2 },
      { abbr: 'Calc.', grade: 3 },
    ],
    ...overrides,
  };
}

function makeDataset(overrides = {}) {
  const rubrics = overrides.rubrics ?? [makeRubric()];
  const chapter = {
    id: 'test',
    name: 'Test',
    slug: 'test',
    sourceUrl: SOURCE_URL,
    rubricCount: rubrics.length,
    ...(overrides.chapter ?? {}),
  };
  const items = overrides.items ?? [];
  const manifest = {
    parserVersion: '0.1.0',
    indexUrl: 'http://homeoint.org/books/kentrep/index.htm',
    indexChapterCount: 1,
    scope: 'full',
    chapters: [
      {
        id: chapter.id,
        name: chapter.name,
        slug: chapter.slug,
        sourceUrl: chapter.sourceUrl,
        rubricCount: chapter.rubricCount,
      },
    ],
    totals: {
      chapters: 1,
      rubrics: rubrics.length,
      remedies: rubrics.reduce((sum, r) => sum + (Array.isArray(r.remedies) ? r.remedies.length : 0), 0),
      gradeHistogram: {
        '1': 1,
        '2': 1,
        '3': 1,
      },
    },
    parseReport: { file: 'parse-report.json', itemCount: items.length },
    ...(overrides.manifest ?? {}),
  };
  return {
    chapterFiles: [{ file: 'test.json', chapter, rubrics }],
    manifest,
    parseReport: { parserVersion: '0.1.0', itemCount: items.length, items },
    expectedRubricCount: 1,
    ...(overrides.input ?? {}),
  };
}

test('valid processed data passes with zero failures or warnings', () => {
  const result = validateProcessedData(makeDataset());
  assert.equal(result.ok, true);
  assert.deepEqual(result.failures, []);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.summary.rubrics, 1);
  assert.equal(result.summary.remedies, 3);
  assert.deepEqual(result.summary.gradeHistogram, { 1: 1, 2: 1, 3: 1 });
});

test('partial scope needs --allow-partial and warns instead of failing full checks', () => {
  const dataset = makeDataset({
    manifest: { scope: 'partial', indexChapterCount: 38 },
  });
  const strict = validateProcessedData(dataset);
  assert.equal(strict.ok, false);
  assert.ok(strict.failures.some((f) => /chapter count 1 does not match/.test(f)));

  const partial = validateProcessedData({ ...dataset, allowPartial: true });
  assert.equal(partial.ok, true);
  assert.ok(partial.warnings.some((w) => /partial validation/.test(w)));
});

test('full validation reports large rubric-count deviation from PRD estimate as a warning', () => {
  const dataset = makeDataset();
  const result = validateProcessedData({ ...dataset, expectedRubricCount: 91999 });
  assert.equal(result.ok, true);
  assert.ok(result.warnings.some((w) => /deviates strongly/.test(w)));
});

test('rubric structure, hierarchy, source link and text checks fail clearly', () => {
  const rubrics = [
    makeRubric({ text: '<b>BAD</b>', path: ['TEST', '<b>BAD</b>'] }),
    makeRubric({
      id: 'test-1-02',
      text: 'child',
      depth: 2,
      parentId: 'test-1-01',
      path: ['TEST', 'BAD', 'child'],
    }),
  ];
  const dataset = makeDataset({
    rubrics,
    chapter: { rubricCount: 99 },
    manifest: {
      totals: { chapters: 1, rubrics: 1, remedies: 3, gradeHistogram: { '1': 1, '2': 1, '3': 1 } },
    },
  });
  const result = validateProcessedData(dataset);
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((f) => /leftover tags/.test(f)));
  assert.ok(result.failures.some((f) => /depth jump > 1/.test(f)));
  assert.ok(result.failures.some((f) => /rubricCount \(99\)/.test(f)));
  assert.ok(result.failures.some((f) => /parent.*has depth 0, expected 1/.test(f)));
  assert.ok(result.failures.some((f) => /path does not extend its parent/.test(f)));
});

test('invalid grades, duplicate remedies and empty remedies are rejected', () => {
  const rubrics = [
    makeRubric({
      remedies: [
        { abbr: 'Acon.', grade: 1 },
        { abbr: 'acon.', grade: 2 },
        { abbr: 'Bell.', grade: 4 },
        { abbr: '', grade: 3 },
      ],
    }),
  ];
  const result = validateProcessedData(
    makeDataset({
      rubrics,
      manifest: {
        totals: { chapters: 1, rubrics: 1, remedies: 4, gradeHistogram: { '1': 1, '2': 1, '3': 1 } },
      },
    }),
  );
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((f) => /duplicate remedy abbreviation/.test(f)));
  assert.ok(result.failures.some((f) => /invalid grade 4/.test(f)));
  assert.ok(result.failures.some((f) => /empty abbreviation/.test(f)));
});

test('implausible grade distribution (no grade 3) and manifest mismatches fail', () => {
  const rubrics = [makeRubric({ remedies: [{ abbr: 'Acon.', grade: 1 }] })];
  const result = validateProcessedData(
    makeDataset({
      rubrics,
      manifest: {
        totals: { chapters: 1, rubrics: 1, remedies: 1, gradeHistogram: { '1': 1, '2': 0, '3': 0 } },
        parseReport: { file: 'parse-report.json', itemCount: 0 },
      },
    }),
  );
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((f) => /0 grade-3/.test(f)));
  assert.ok(result.warnings.some((w) => /0 grade-2/.test(w)));
});

test('parse-report items are validated and surfaced in warnings', () => {
  const items = [
    {
      chapter: 'test',
      file: 'http://homeoint.org/books/kentrep/kent0001.htm',
      page: 1,
      position: 1,
      kind: 'depth_clamped',
      snippet: 'aloud',
      detail: 'clamped',
    },
    { chapter: '', kind: '', snippet: 7 },
  ];
  const result = validateProcessedData(makeDataset({ items }));
  assert.equal(result.ok, false);
  assert.ok(result.failures.some((f) => /parse-report item 2 is missing chapter/.test(f)));
  assert.ok(result.failures.some((f) => /parse-report item 2 is missing kind/.test(f)));
  assert.ok(result.failures.some((f) => /parse-report item 2 is missing snippet/.test(f)));
  assert.ok(result.warnings.some((w) => /parse-report contains 2 item/.test(w)));
});
