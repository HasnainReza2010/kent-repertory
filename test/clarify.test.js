// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_CHILDREN_LIMIT,
  MAX_CHILDREN_LIMIT,
  MAX_QUESTION_OPTIONS,
  buildClarifyQuestions,
  buildRubricDetail,
  createReverseGlossary,
  detectModalityCategory,
  lookupBanglaGloss,
  summarizeRemedies,
} from '../lib/clarify.js';
import { getChapter, getDictionary, getRubric } from '../store.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function loadConfig() {
  return JSON.parse(await readFile(path.join(ROOT, 'data/clarify/questions.json'), 'utf8'));
}

test('clarify question config covers every modality category in Bangla and English', async () => {
  const config = await loadConfig();
  assert.equal(config.version, 1);
  assert.ok(Array.isArray(config.categories) && config.categories.length >= 9);
  const ids = config.categories.map((category) => category.id);
  for (const expected of [
    'amelioration',
    'periodicity',
    'side',
    'time',
    'location',
    'sensation',
    'concomitant',
    'cause',
    'aggravation',
    'other',
  ]) {
    assert.ok(ids.includes(expected), `missing category ${expected}`);
  }
  assert.equal(new Set(ids).size, ids.length);

  for (const category of config.categories) {
    assert.equal(typeof category.label.bn, 'string');
    assert.equal(typeof category.label.en, 'string');
    assert.ok(category.label.bn.trim() && category.label.en.trim());
    assert.ok(Array.isArray(category.keywords));
    if (category.id === 'other') {
      assert.equal(category.question, null);
      assert.equal(category.keywords.length, 0);
      continue;
    }
    assert.ok(category.keywords.length > 0, `${category.id} needs keywords`);
    assert.ok(category.keywords.every((keyword) => typeof keyword === 'string' && keyword.trim()));
    assert.equal(typeof category.question.bn, 'string');
    assert.equal(typeof category.question.en, 'string');
    assert.match(category.question.bn, /\{options\}/);
    assert.match(category.question.en, /\{options\}/);
  }

  assert.ok(config.genericLabel.bn.trim());
  assert.ok(config.genericLabel.en.trim());
  assert.deepEqual(
    config.generic.map((item) => item.id),
    ['onset', 'duration', 'better-worse'],
  );
  for (const item of config.generic) {
    assert.ok(item.bn.trim() && item.en.trim(), `${item.id} needs both languages`);
  }
});

test('summarizeRemedies counts valid grade 1-3 remedies and ignores malformed entries', () => {
  assert.deepEqual(summarizeRemedies(undefined), { remedyCount: 0, grades: { 1: 0, 2: 0, 3: 0 } });
  assert.deepEqual(
    summarizeRemedies([
      { abbr: 'Acon.', grade: 3 },
      { abbr: 'Bell.', grade: 2 },
      { abbr: 'Puls.', grade: 1 },
      { abbr: 'Dup.', grade: 3 },
      { abbr: 'Bad.', grade: 4 },
      { abbr: 'Zero.', grade: 0 },
      { abbr: '', grade: 2 },
      { abbr: 42, grade: 1 },
      null,
      'text',
    ]),
    { remedyCount: 4, grades: { 1: 1, 2: 1, 3: 2 } },
  );
});

test('reverse glossary uses only real bn-en dictionary entries and never invents Bangla', async () => {
  const dictionary = await getDictionary();
  const glossary = createReverseGlossary(dictionary);
  assert.equal(lookupBanglaGloss('morning', glossary), 'সকাল');
  assert.equal(lookupBanglaGloss('right', glossary), 'ডান');
  assert.equal(lookupBanglaGloss('left', glossary), 'বাম');
  assert.equal(lookupBanglaGloss('burning', glossary), 'জ্বালা');
  assert.equal(lookupBanglaGloss('pressing (See Bursting, Drawing)', glossary), glossary.get('pressing'));
  assert.equal(lookupBanglaGloss('touch', glossary), 'স্পর্শ');
  assert.equal(lookupBanglaGloss('xyzzynotarealterm', glossary), null);
  assert.equal(lookupBanglaGloss('extending', glossary), null);
  assert.equal(lookupBanglaGloss('', glossary), null);
  assert.equal(lookupBanglaGloss('morning', /** @type {any} */ (null)), null);

  const custom = createReverseGlossary({
    entries: [
      { en: ['Cold'], bn: ['ঠান্ডা', 'শৈত্য'] },
      { en: ['cold'], bn: ['দ্বিতীয়'] },
      { en: ['cold'], bn: ['ইংরেজি'] },
      { en: 'not-array', bn: ['x'] },
      { en: ['bad'], bn: [] },
    ],
  });
  assert.equal(lookupBanglaGloss('  COLD ', custom), 'ঠান্ডা');
  assert.equal(custom.size, 1);
});

test('modality keyword map is deterministic and documented order breaks ties', async () => {
  const config = await loadConfig();
  const cases = [
    ['morning', 'time'],
    ['night', 'time'],
    ['right', 'side'],
    ['left', 'side'],
    ['cold applications amel.', 'amelioration'],
    ['coughing agg.', 'aggravation'],
    ['burning', 'sensation'],
    ['stitching', 'sensation'],
    ['pressing (See Bursting, Drawing)', 'sensation'],
    ['perspiration, with', 'concomitant'],
    ['periodical attacks of, short lasting', 'periodicity'],
    ['injury, after', 'cause'],
    ['extending to ear', 'location'],
    ['every morning', 'periodicity'],
    ['Forehead, in', 'other'],
    ['', 'other'],
    ['not matched at all', 'other'],
  ];
  for (const [text, expected] of cases) {
    assert.equal(detectModalityCategory(text, config), expected, text);
  }
  assert.equal(detectModalityCategory('MORNING', config), 'time');
});

test('question builder uses real accompanying-subrubric options and marks absent categories', async () => {
  const config = await loadConfig();
  const found = await getRubric('cough-780-28');
  assert.ok(found);
  const chapter = await getChapter(found.chapter.id);
  const dictionary = await getDictionary();
  const glossary = createReverseGlossary(dictionary);
  const detail = buildRubricDetail({
    chapter: found.chapter,
    rubric: found.rubric,
    rubrics: chapter.rubrics,
    config,
    glossary,
  });
  assert.equal(detail.children.total, 5);
  assert.deepEqual(
    detail.children.items.map((item) => item.text),
    ['midnight', 'waking from the cough', 'perspiration, with', 'only', 'rising, after'],
  );
  const directTexts = new Set(
    chapter.rubrics.filter((item) => item.parentId === found.rubric.id).map((item) => item.text),
  );
  assert.ok(detail.questions.items.length >= 2);
  for (const question of detail.questions.items) {
    assert.ok(question.options.length > 0);
    assert.ok(question.options.length <= MAX_QUESTION_OPTIONS);
    assert.ok(question.matchedCount >= question.options.length);
    assert.ok(!/\{options\}/.test(question.text.bn));
    assert.ok(!/\{options\}/.test(question.text.en));
    for (const option of question.options) {
      assert.ok(directTexts.has(option.text), `${option.text} must be a real direct child`);
      assert.ok(question.text.en.includes(option.text));
      assert.ok(question.text.bn.includes(option.text));
    }
  }
  const ids = detail.questions.items.map((item) => item.id);
  assert.ok(ids.includes('time'));
  assert.ok(ids.includes('concomitant'));
  assert.ok(ids.includes('aggravation'));
  assert.ok(!ids.includes('side'));
  assert.deepEqual(detail.questions.generic.map((item) => item.id), ['onset', 'duration', 'better-worse']);
  assert.equal(detail.questions.genericLabel.en, 'General question');
});

test('real leaf rubric has no children and falls back to generic questions', async () => {
  const config = await loadConfig();
  const found = await getRubric('mind-1-01');
  assert.ok(found);
  const chapter = await getChapter('mind');
  const detail = buildRubricDetail({
    chapter: found.chapter,
    rubric: found.rubric,
    rubrics: chapter.rubrics,
    config,
    glossary: createReverseGlossary(await getDictionary()),
  });
  assert.equal(detail.children.total, 0);
  assert.deepEqual(detail.children.items, []);
  assert.equal(detail.children.hasMore, false);
  assert.equal(detail.questions.items.length, 0);
  assert.equal(detail.questions.generic.length, 3);
});

test('rubric detail pages direct children, clamps limits and resolves parents', async () => {
  const config = await loadConfig();
  const found = await getRubric('head-132-32');
  assert.ok(found);
  const chapter = await getChapter('head');
  const glossary = createReverseGlossary(await getDictionary());
  const base = {
    chapter: found.chapter,
    rubric: found.rubric,
    rubrics: chapter.rubrics,
    config,
    glossary,
  };

  const first = buildRubricDetail({ ...base, childLimit: 10, childOffset: 0 });
  const second = buildRubricDetail({ ...base, childLimit: 10, childOffset: 10 });
  assert.equal(first.children.total, 314);
  assert.equal(first.children.items.length, 10);
  assert.equal(first.children.hasMore, true);
  assert.equal(second.children.offset, 10);
  assert.equal(second.children.items.length, 10);
  const firstIds = new Set(first.children.items.map((item) => item.id));
  assert.ok(second.children.items.every((item) => !firstIds.has(item.id)));
  for (const list of [first.children.items, second.children.items]) {
    for (let index = 1; index < list.length; index += 1) {
      assert.ok(list[index - 1].remedyCount >= list[index].remedyCount);
    }
  }
  for (const child of first.children.items) {
    assert.equal(child.grades[1] + child.grades[2] + child.grades[3], child.remedyCount);
    assert.equal(typeof child.category, 'string');
    assert.ok(detailCategoryIds(config).has(child.category));
    assert.ok(child.bn === null || typeof child.bn === 'string');
  }

  const capped = buildRubricDetail({ ...base, childLimit: 999 });
  assert.equal(capped.children.limit, MAX_CHILDREN_LIMIT);
  assert.equal(capped.children.items.length, MAX_CHILDREN_LIMIT);
  const fallback = buildRubricDetail({ ...base, childLimit: 0, childOffset: -5 });
  assert.equal(fallback.children.limit, DEFAULT_CHILDREN_LIMIT);
  assert.equal(fallback.children.offset, 0);

  const tail = buildRubricDetail({ ...base, childLimit: 100, childOffset: 300 });
  assert.equal(tail.children.items.length, 14);
  assert.equal(tail.children.hasMore, false);

  const foundChild = await getRubric('head-132-33');
  assert.ok(foundChild);
  const childDetail = buildRubricDetail({
    ...base,
    rubric: foundChild.rubric,
    childLimit: 1,
  });
  assert.equal(childDetail.parent.id, 'head-132-32');
  assert.equal(childDetail.parent.text, 'PAIN, headache in general');
  assert.equal(childDetail.parent.page, 132);
  assert.equal(childDetail.children.total, 0);
});

test('depth-clamped orphan and synthetic malformed rubrics are handled gracefully', async () => {
  const config = await loadConfig();
  const orphan = await getRubric('ear-286-01');
  assert.ok(orphan);
  const ear = await getChapter('ear');
  const detail = buildRubricDetail({
    chapter: orphan.chapter,
    rubric: orphan.rubric,
    rubrics: ear.rubrics,
    config,
    glossary: createReverseGlossary(await getDictionary()),
  });
  assert.equal(orphan.rubric.depth, 0);
  assert.equal(orphan.rubric.parentId, null);
  assert.equal(detail.parent, null);
  assert.equal(detail.children.total, 0);
  assert.equal(detail.children.hasMore, false);

  const synthetic = [
    {
      id: 'test-1-1',
      chapterId: 'test',
      depth: 0,
      parentId: null,
      path: ['TEST', 'root'],
      text: 'root',
      page: 1,
      sourceUrl: 'http://example.test/#P1',
      remedies: [{ abbr: 'Acon.', grade: 3 }],
    },
    {
      id: 'test-1-2',
      chapterId: 'test',
      depth: 1,
      parentId: 'test-1-1',
      path: ['TEST', 'root', 'child with'],
      text: 'child with',
      page: 1,
      sourceUrl: 'http://example.test/#P1',
      remedies: [{ abbr: 'Bell.', grade: 2 }, { abbr: 'Bad.', grade: 9 }],
    },
    {
      id: 'test-1-3',
      chapterId: 'test',
      depth: 0,
      parentId: 'missing-parent',
      path: ['TEST', 'orphan'],
      text: 'orphan',
      page: 1,
      sourceUrl: 'http://example.test/#P1',
      remedies: [],
    },
  ];
  const glossary = createReverseGlossary({ entries: [] });
  const built = buildRubricDetail({
    chapter: { id: 'test', name: 'Test' },
    rubric: synthetic[0],
    rubrics: synthetic,
    config,
    glossary,
  });
  assert.equal(built.children.total, 1);
  assert.equal(built.children.items[0].text, 'child with');
  assert.equal(built.children.items[0].category, 'concomitant');
  assert.equal(built.children.items[0].remedyCount, 1);
  assert.equal(built.children.items[0].grades[2], 1);
  assert.equal(built.parent, null);

  const orphanView = buildRubricDetail({
    chapter: { id: 'test', name: 'Test' },
    rubric: synthetic[2],
    rubrics: synthetic,
    config,
    glossary,
  });
  assert.equal(orphanView.parent, null);
  assert.equal(orphanView.children.total, 0);

  const empty = buildClarifyQuestions([], config);
  assert.equal(empty.items.length, 0);
  assert.equal(empty.generic.length, 3);
});

/** @param {any} config */
function detailCategoryIds(config) {
  return new Set(config.categories.map((category) => category.id));
}
