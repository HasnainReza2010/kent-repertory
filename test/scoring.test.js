import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_STRATEGY, RANKING_STRATEGIES, rankRemedies, scoreCase } from '../lib/scoring.js';
import { compareCodePoints } from '../lib/remedies.js';

function rubric(id, remedies, extra = {}) {
  return {
    id,
    chapterId: extra.chapterId ?? 'mind',
    path: extra.path ?? ['MIND', `Rubric ${id}`],
    text: extra.text ?? `Rubric ${id}`,
    page: extra.page ?? 10,
    sourceUrl: extra.sourceUrl ?? `http://homeoint.org/books/kentrep/kent0010.htm#P10`,
    depth: extra.depth ?? 0,
    remedies: remedies.map(([abbr, grade]) => ({ abbr, grade })),
  };
}

function gradesByKey(result) {
  return Object.fromEntries(result.entries.map((entry) => [entry.key, entry.grades]));
}

test('1 rubric: score is the grade, coverage is 1/1, ranking follows score desc then key', () => {
  // Hand calculation for R1 = { Acon. 3, Bell. 2, Calc. 1 }:
  //   Acon.: score 3, coverage 1/1 (ratio 1), grades [3] -> rank 1 Winner
  //   Bell.: score 2, coverage 1/1 (ratio 1), grades [2] -> rank 2
  //   Calc.: score 1, coverage 1/1 (ratio 1), grades [1] -> rank 3
  const result = scoreCase([rubric('r1', [['Acon.', 3], ['Bell.', 2], ['Calc.', 1]])]);
  assert.equal(result.basketSize, 1);
  assert.equal(result.rubrics.length, 1);
  assert.equal(result.rubrics[0].code, 'R1');
  assert.deepEqual(
    result.entries.map((e) => [e.rank, e.key, e.score, e.coverage, e.coverageRatio, e.grades, e.winner]),
    [
      [1, 'acon', 3, 1, 1, [3], true],
      [2, 'bell', 2, 1, 1, [2], false],
      [3, 'calc', 1, 1, 1, [1], false],
    ],
  );
  assert.deepEqual(result.winners, ['acon']);
});

test('3 rubrics: sums, coverage n/m, grades per column and shared Winner highlight match arithmetic', () => {
  // Hand calculation:
  //   R1 = { Acon. 3, Bell. 2, Calc. 1, Nux-v. 1 }
  //   R2 = { Acon. 2, Bell. 3, Calc. 3 }
  //   R3 = { Acon. 1, Bell. 1, Calc. 2, Sulph. 2 }
  // Acon. : 3+2+1 = 6, coverage 3/3, grades [3,2,1], ratio 1
  // Bell. : 2+3+1 = 6, coverage 3/3, grades [2,3,1], ratio 1
  // Calc. : 1+3+2 = 6, coverage 3/3, grades [1,3,2], ratio 1
  // Sulph.: 2, coverage 1/3, grades [-, -, 2], ratio 1/3 -> rank 4 (score 2)
  // Nux-v.: 1, coverage 1/3, grades [1, -, -], ratio 1/3 -> rank 5 (score 1)
  // Tied top score 6 AND coverage 3: Acon., Bell., Calc. all Winner; order is key asc.
  const result = scoreCase([
    rubric('r1', [['Acon.', 3], ['Bell.', 2], ['Calc.', 1], ['Nux-v.', 1]]),
    rubric('r2', [['Acon.', 2], ['Bell.', 3], ['Calc.', 3]]),
    rubric('r3', [['Acon.', 1], ['Bell.', 1], ['Calc.', 2], ['Sulph.', 2]]),
  ]);
  assert.equal(result.basketSize, 3);
  assert.deepEqual(result.rubrics.map((r) => r.code), ['R1', 'R2', 'R3']);
  assert.deepEqual(
    result.entries.map((e) => [e.rank, e.key, e.score, e.coverage, e.coverageRatio, e.winner]),
    [
      [1, 'acon', 6, 3, 1, true],
      [2, 'bell', 6, 3, 1, true],
      [3, 'calc', 6, 3, 1, true],
      [4, 'sulph', 2, 1, 1 / 3, false],
      [5, 'nux-v', 1, 1, 1 / 3, false],
    ],
  );
  assert.deepEqual(gradesByKey(result), {
    acon: [3, 2, 1],
    bell: [2, 3, 1],
    calc: [1, 3, 2],
    sulph: [null, null, 2],
    'nux-v': [1, null, null],
  });
  assert.deepEqual(result.winners, ['acon', 'bell', 'calc']);
});

test('equal score is broken by higher coverage before key order', () => {
  // Hand calculation:
  //   R1 = { Acon. 3, Bell. 1 }
  //   R2 = { Bell. 2 }
  // Acon.: score 3, coverage 1/2 (0.5)
  // Bell.: score 1+2 = 3, coverage 2/2 (1)
  // Equal score 3; Bell. wins on coverage 2/2 > 1/2. Acon. is not Winner.
  const result = scoreCase([
    rubric('r1', [['Acon.', 3], ['Bell.', 1]]),
    rubric('r2', [['Bell.', 2]]),
  ]);
  assert.deepEqual(
    result.entries.map((e) => [e.rank, e.key, e.score, e.coverage, e.winner]),
    [
      [1, 'bell', 3, 2, true],
      [2, 'acon', 3, 1, false],
    ],
  );
  assert.deepEqual(result.winners, ['bell']);
});

test('case and trailing-dot variants merge under one canonical key and keep the highest grade', () => {
  // R1 contains "acon." grade 1, "Acon." grade 3 and "ACON" grade 2.
  // All canonicalise to "acon" -> one remedy, highest grade 3, score 3, coverage 1/1.
  // Raw display abbreviation comes from the highest-grade occurrence ("Acon.").
  const result = scoreCase([
    rubric('r1', [['acon.', 1], ['Acon.', 3], ['ACON', 2]]),
    rubric('r2', [['acon.', 2]]),
  ]);
  assert.deepEqual(result.entries.map((e) => e.key), ['acon']);
  const entry = result.entries[0];
  assert.equal(entry.score, 5);
  assert.equal(entry.coverage, 2);
  assert.equal(entry.abbr, 'Acon.');
  assert.deepEqual(entry.grades, [3, 2]);
  assert.equal(entry.name, null);
});

test('duplicate remedies inside one rubric keep the highest grade and are logged', () => {
  // R1 = { Acon. 1, acon. 3, Acon. 2 }: all canonical "acon".
  // Kept grade = max(1,3,2) = 3; dropped grades = [1,2]; score 3, coverage 1/1.
  const result = scoreCase([rubric('r1', [['Acon.', 1], ['acon.', 3], ['Acon.', 2]])]);
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].score, 3);
  assert.equal(result.entries[0].coverage, 1);
  assert.deepEqual(result.entries[0].grades, [3]);
  assert.deepEqual(result.duplicateRemedies, [
    { rubricId: 'r1', key: 'acon', keptGrade: 3, droppedGrades: [1, 2] },
  ]);
});

test('the same rubric added twice is ignored and logged', () => {
  // Second addition of id "r1" gets a different remedy set, but must be ignored.
  // Basket size stays 1; only the first R1 counts: Acon. 2 -> score 2.
  const first = rubric('r1', [['Acon.', 2]]);
  const second = rubric('r1', [['Acon.', 3], ['Bell.', 3]]);
  const result = scoreCase([first, second]);
  assert.equal(result.basketSize, 1);
  assert.deepEqual(result.rubrics.map((r) => [r.code, r.id]), [['R1', 'r1']]);
  assert.deepEqual(result.entries.map((e) => [e.key, e.score, e.grades]), [['acon', 2, [2]]]);
  assert.deepEqual(result.ignoredDuplicateRubrics, ['r1']);
});

test('empty basket returns an empty deterministic result', () => {
  const result = scoreCase([]);
  assert.equal(result.basketSize, 0);
  assert.deepEqual(result.rubrics, []);
  assert.deepEqual(result.entries, []);
  assert.deepEqual(result.winners, []);
  assert.deepEqual(result.ignoredDuplicateRubrics, []);
  assert.deepEqual(result.duplicateRemedies, []);
  assert.equal(result.strategy, DEFAULT_STRATEGY);
});

test('removing a rubric recalculates scores and coverage without mutating the earlier result', () => {
  // Full basket:
  //   R1 = { Acon. 3, Bell. 2 }
  //   R2 = { Acon. 1, Bell. 3, Calc. 2 }
  //   R3 = { Acon. 2, Calc. 1 }
  // Full: Acon. 3+1+2 = 6 (3/3), Bell. 2+3 = 5 (2/3), Calc. 2+1 = 3 (2/3).
  const r1 = rubric('r1', [['Acon.', 3], ['Bell.', 2]]);
  const r2 = rubric('r2', [['Acon.', 1], ['Bell.', 3], ['Calc.', 2]]);
  const r3 = rubric('r3', [['Acon.', 2], ['Calc.', 1]]);
  const full = scoreCase([r1, r2, r3]);
  assert.deepEqual(
    full.entries.map((e) => [e.key, e.score, e.coverage, e.grades]),
    [
      ['acon', 6, 3, [3, 1, 2]],
      ['bell', 5, 2, [2, 3, null]],
      ['calc', 3, 2, [null, 2, 1]],
    ],
  );
  const fullSnapshot = JSON.stringify(full);

  // Remove R2 -> basket [R1, R3]:
  //   Acon. 3+2 = 5 (2/2), Bell. 2 (1/2), Calc. 1 (1/2)
  // Columns renumber: former R3 becomes R2.
  const reduced = scoreCase([r1, r3]);
  assert.equal(reduced.basketSize, 2);
  assert.deepEqual(reduced.rubrics.map((r) => [r.code, r.id]), [['R1', 'r1'], ['R2', 'r3']]);
  assert.deepEqual(
    reduced.entries.map((e) => [e.key, e.score, e.coverage, e.grades]),
    [
      ['acon', 5, 2, [3, 2]],
      ['bell', 2, 1, [2, null]],
      ['calc', 1, 1, [null, 1]],
    ],
  );
  assert.equal(JSON.stringify(full), fullSnapshot);
});

test('glossary supplies display name and abbreviation when available, otherwise raw abbr fallback', () => {
  const remedies = [
    { key: 'acon', abbr: 'Acon.', name: 'Aconitum napellus' },
    { key: 'bell', abbr: 'Bell.', name: null },
  ];
  const result = scoreCase([rubric('r1', [['acon.', 3], ['bell.', 2]])], { remedies });
  assert.deepEqual(
    result.entries.map((e) => [e.key, e.abbr, e.name]),
    [
      ['acon', 'Acon.', 'Aconitum napellus'],
      ['bell', 'Bell.', null],
    ],
  );
});

test('strategy parameter accepts the default and future custom strategies deterministically', () => {
  const basket = [
    rubric('r1', [['Acon.', 3], ['Bell.', 1]]),
    rubric('r2', [['Bell.', 2]]),
  ];
  const byDefault = scoreCase(basket);
  const explicit = scoreCase(basket, { strategy: DEFAULT_STRATEGY });
  const named = scoreCase(basket, { strategy: 'score-desc-coverage-desc-key-asc' });
  assert.deepEqual(explicit, byDefault);
  assert.deepEqual(named, byDefault);
  assert.ok(RANKING_STRATEGIES.default);

  // Custom pure comparator: alphabetical key order only.
  const alpha = scoreCase(basket, { strategy: (a, b) => compareCodePoints(a.key, b.key) });
  assert.deepEqual(alpha.entries.map((e) => e.key), ['acon', 'bell']);
  // Winner flag is still based on top score AND top coverage (Bell. has both).
  assert.deepEqual(alpha.winners, ['bell']);
  assert.equal(alpha.entries.find((e) => e.key === 'acon').winner, false);
  assert.throws(() => scoreCase(basket, { strategy: 'nope' }), /Unknown scoring strategy/);
});

test('determinism: running twice yields identical results and never mutates input', () => {
  const basket = [
    rubric('r1', [['Acon.', 3], ['Bell.', 2], ['acon.', 1]]),
    rubric('r2', [['Bell.', 3], ['Calc.', 1]]),
    rubric('r1', [['Calc.', 3]]),
  ];
  const before = JSON.stringify(basket);
  const first = scoreCase(basket);
  const second = scoreCase(basket);
  assert.equal(JSON.stringify(first), JSON.stringify(second));
  assert.deepEqual(first, second);
  assert.equal(JSON.stringify(basket), before);
  assert.equal(rankRemedies, scoreCase);
});
