// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { searchIndex, DEFAULT_LIMIT, MAX_LIMIT } from '../lib/search.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const DICTIONARY = {
  version: 1,
  entries: [
    { bn: ['মাথা ব্যথা'], en: ['headache'], chapter: 'head' },
    { bn: ['মাথা'], en: ['head'], chapter: 'head' },
    { bn: ['ব্যথা'], en: ['pain'], chapter: 'generalities' },
    { bn: ['রাত'], en: ['night'], chapter: 'generalities' },
    { bn: ['কাশি'], en: ['cough'], chapter: 'cough' },
  ],
};

/** Build a tiny index entry with the same shape as scripts/build-index.js. */
function entry(overrides) {
  const base = {
    id: 'head-1',
    chapterId: 'head',
    depth: 0,
    path: ['HEAD', 'PAIN, headache in general'],
    text: 'PAIN, headache in general',
    page: 132,
    sourceUrl: 'http://homeoint.org/books/kentrep/kent0131.htm#P132',
    parentId: null,
    remedies: ['Bell.', 3],
    searchText: 'pain headache in general',
    searchPath: 'head pain headache in general',
  };
  return { ...base, ...overrides };
}

const INDEX = {
  version: 1,
  entries: [
    entry({}),
    entry({
      id: 'head-2',
      depth: 1,
      path: ['HEAD', 'PAIN, headache in general', 'morning'],
      text: 'morning',
      parentId: 'head-1',
      remedies: ['Nat-m.', 2],
      searchText: 'morning',
      searchPath: 'head pain headache in general morning',
    }),
    entry({
      id: 'head-3',
      depth: 1,
      path: ['HEAD', 'PAIN, headache in general', 'night'],
      text: 'night',
      parentId: 'head-1',
      remedies: ['Sulph.', 2],
      searchText: 'night',
      searchPath: 'head pain headache in general night',
    }),
    entry({
      id: 'cough-1',
      chapterId: 'cough',
      path: ['COUGH', 'NIGHT'],
      text: 'NIGHT',
      page: 780,
      sourceUrl: 'http://homeoint.org/books/kentrep/kent0779.htm#P780',
      remedies: ['Puls.', 1],
      searchText: 'night',
      searchPath: 'cough night',
    }),
    entry({
      id: 'mind-1',
      chapterId: 'mind',
      path: ['MIND', 'headache, during'],
      text: 'headache, during',
      page: 19,
      sourceUrl: 'http://homeoint.org/books/kentrep/kentmind.htm#P19',
      remedies: [],
      searchText: 'headache during',
      searchPath: 'mind headache during',
    }),
  ],
};

test('English and Bangla queries return the expected rubric with match explanation', () => {
  const english = searchIndex(INDEX, { query: 'headache', dictionary: DICTIONARY });
  assert.equal(english.query, 'headache');
  assert.deepEqual(english.translated.englishTerms, ['headache']);
  assert.equal(english.results[0].id, 'head-1');
  assert.equal(english.results[0].matchPercent, 95);
  assert.equal(english.results[0].page, 132);
  assert.equal(english.results[0].depth, 0);
  assert.equal(english.results[0].sourceUrl, 'http://homeoint.org/books/kentrep/kent0131.htm#P132');
  assert.deepEqual(english.results[0].remedies, [{ abbr: 'Bell.', grade: 3 }]);

  const bangla = searchIndex(INDEX, { query: 'মাথা ব্যথা', dictionary: DICTIONARY });
  assert.deepEqual(bangla.translated.englishTerms, ['headache']);
  assert.deepEqual(bangla.translated.concepts, [
    { source: 'মাথা ব্যথা', terms: ['headache'], chapter: 'head' },
  ]);
  assert.equal(bangla.results[0].id, 'head-1');
  assert.equal(bangla.results[0].matchPercent, 100);
  assert.equal(bangla.results[0].match.chapterMatches, 1);
  assert.equal(bangla.results[0].match.conceptCount, 1);
});

test('multi-concept query ranks full matches ahead of partial matches', () => {
  const result = searchIndex(INDEX, { query: 'রাতে কাশি', dictionary: DICTIONARY });
  assert.deepEqual(result.translated.englishTerms, ['night', 'cough']);
  assert.equal(result.results[0].id, 'cough-1');
  assert.equal(result.results[0].matchPercent, 80);
  assert.equal(result.results[0].match.matchedConcepts, 2);
  const partial = result.results.find((item) => item.id === 'head-3');
  assert.equal(partial.matchPercent, 48);
  assert.equal(partial.match.matchedConcepts, 1);
});

test('match percentage rewards own phrases and shallow path matches over deep path matches', () => {
  const fixture = {
    version: 1,
    entries: [
      entry({
        id: 'own',
        text: 'headache',
        path: ['HEAD', 'headache'],
        searchText: 'headache',
        searchPath: 'head headache',
      }),
      entry({
        id: 'shallow',
        depth: 1,
        text: 'morning',
        path: ['HEAD', 'headache', 'morning'],
        searchText: 'morning',
        searchPath: 'head headache morning',
      }),
      entry({
        id: 'deep',
        depth: 4,
        text: 'burning',
        path: ['HEAD', 'headache', 'morning', 'burning', 'left', 'burning'],
        searchText: 'burning',
        searchPath: 'head headache morning burning left burning',
      }),
    ],
  };
  const result = searchIndex(fixture, { query: 'headache', dictionary: DICTIONARY });
  const byId = new Map(result.results.map((item) => [item.id, item]));
  assert.equal(byId.get('own').matchPercent, 95);
  assert.equal(byId.get('shallow').matchPercent, 48);
  assert.equal(byId.get('deep').matchPercent, 34);
  assert.deepEqual(result.results.map((item) => item.id), ['own', 'shallow', 'deep']);
});

test('multi-word phrase matches reward full own-text phrase over partial own text and deep paths', () => {
  const dictionary = {
    version: 1,
    entries: [{ bn: ['গলা ব্যথা'], en: ['throat pain'], chapter: 'throat' }],
  };
  const fixture = {
    version: 1,
    entries: [
      entry({
        id: 'throat-own',
        chapterId: 'throat',
        depth: 0,
        text: 'THROAT PAIN',
        path: ['THROAT', 'THROAT PAIN'],
        searchText: 'throat pain',
        searchPath: 'throat throat pain',
      }),
      entry({
        id: 'throat-main',
        chapterId: 'throat',
        depth: 0,
        text: 'PAIN',
        path: ['THROAT', 'PAIN'],
        searchText: 'pain',
        searchPath: 'throat pain',
      }),
      entry({
        id: 'throat-deep',
        chapterId: 'throat',
        depth: 3,
        text: 'burning',
        path: ['THROAT', 'PAIN', 'right', 'burning', 'morning', 'burning'],
        searchText: 'burning',
        searchPath: 'throat pain right burning morning burning',
      }),
    ],
  };
  const result = searchIndex(fixture, { query: 'গলা ব্যথা', dictionary });
  const byId = new Map(result.results.map((item) => [item.id, item]));
  assert.equal(byId.get('throat-own').matchPercent, 100);
  assert.equal(byId.get('throat-main').matchPercent, 78);
  assert.equal(byId.get('throat-deep').matchPercent, 48);
  assert.deepEqual(result.results.map((item) => item.id), ['throat-own', 'throat-main', 'throat-deep']);
});

test('equal scores sort by depth ascending and then original source order', () => {
  const fixture = {
    version: 1,
    entries: [
      entry({
        id: 'a-deep',
        depth: 2,
        text: 'headache',
        path: ['HEAD', 'old', 'headache'],
        searchText: 'headache',
        searchPath: 'head old headache',
      }),
      entry({
        id: 'z-first-source',
        depth: 0,
        text: 'headache',
        path: ['HEAD', 'headache'],
        searchText: 'headache',
        searchPath: 'head headache',
      }),
      entry({
        id: 'b-second-source',
        depth: 0,
        text: 'headache',
        path: ['HEAD', 'headache'],
        searchText: 'headache',
        searchPath: 'head headache',
      }),
    ],
  };
  const result = searchIndex(fixture, { query: 'headache', dictionary: DICTIONARY });
  assert.deepEqual(result.results.map((item) => item.id), [
    'z-first-source',
    'b-second-source',
    'a-deep',
  ]);
});

test('plural folding matches singular rubric tokens', () => {
  const result = searchIndex(INDEX, { query: 'headaches', dictionary: DICTIONARY });
  assert.ok(result.results.some((item) => item.id === 'head-1'));
});

test('chapter filter, limits and empty/unmatched queries are deterministic', () => {
  const limited = searchIndex(INDEX, { query: 'headache', limit: 1, dictionary: DICTIONARY });
  assert.equal(limited.results.length, 1);
  assert.equal(limited.total, 4);
  assert.equal(limited.limit, 1);

  const clampedLow = searchIndex(INDEX, { query: 'headache', limit: -5, dictionary: DICTIONARY });
  assert.equal(clampedLow.limit, 1);
  const clampedHigh = searchIndex(INDEX, { query: 'headache', limit: 999, dictionary: DICTIONARY });
  assert.equal(clampedHigh.limit, MAX_LIMIT);
  const defaulted = searchIndex(INDEX, { query: 'headache', dictionary: DICTIONARY });
  assert.equal(defaulted.limit, DEFAULT_LIMIT);

  const filtered = searchIndex(INDEX, { query: 'headache', chapter: 'mind', dictionary: DICTIONARY });
  assert.deepEqual(filtered.results.map((item) => item.id), ['mind-1']);
  assert.equal(filtered.chapter, 'mind');

  const empty = searchIndex(INDEX, { query: '   ', dictionary: DICTIONARY });
  assert.equal(empty.total, 0);
  assert.deepEqual(empty.results, []);

  const unmatched = searchIndex(INDEX, { query: 'अज्ञात', dictionary: DICTIONARY });
  assert.equal(unmatched.total, 0);
  assert.deepEqual(unmatched.translated.unmatched, ['अज्ञात']);

  const first = searchIndex(INDEX, { query: 'মাথা ব্যথা', dictionary: DICTIONARY });
  const second = searchIndex(INDEX, { query: 'মাথা ব্যথা', dictionary: DICTIONARY });
  assert.deepEqual(first, second);
});

test('index builder output is complete, deterministic metadata and works with real Bangla/English queries', async () => {
  const manifest = JSON.parse(await readFile(path.join(ROOT, 'data/processed/manifest.json'), 'utf8'));
  const dictionary = JSON.parse(await readFile(path.join(ROOT, 'data/dictionary/bn-en.json'), 'utf8'));
  const index = JSON.parse(await readFile(path.join(ROOT, 'data/index/search-index.json'), 'utf8'));

  assert.equal(index.version, 1);
  assert.equal(index.parserVersion, manifest.parserVersion);
  assert.equal(index.chapterCount, 38);
  assert.equal(index.rubricCount, 65607);
  assert.equal(index.entries.length, 65607);
  const ids = new Set(index.entries.map((item) => item.id));
  assert.equal(ids.size, index.entries.length);
  for (const item of index.entries.slice(0, 200)) {
    assert.ok(Array.isArray(item.path) && item.path.length === item.depth + 2);
    assert.ok(item.sourceUrl.startsWith('http://homeoint.org/books/kentrep/'));
    assert.ok(Array.isArray(item.remedies));
    assert.equal(item.remedies.length % 2, 0);
    assert.equal(typeof item.searchText, 'string');
    assert.equal(typeof item.searchPath, 'string');
  }

  const headache = searchIndex(index, { query: 'মাথা ব্যথা', limit: 5, dictionary });
  assert.equal(headache.results[0].id, 'head-132-32');
  assert.equal(headache.results[0].matchPercent, 100);

  const english = searchIndex(index, { query: 'headache', limit: 5, dictionary });
  assert.ok(english.results.length === 5);

  const nightCough = searchIndex(index, { query: 'রাতে কাশি', limit: 5, dictionary });
  assert.equal(nightCough.results[0].id, 'cough-783-49');
  assert.equal(nightCough.results[0].matchPercent, 98);

  const morningHeadache = searchIndex(index, { query: 'সকালে মাথা ব্যথা', limit: 5, dictionary });
  assert.equal(morningHeadache.results[0].id, 'head-133-01');

  const throatPain = searchIndex(index, { query: 'গলা ব্যথা', limit: 5, dictionary });
  assert.equal(throatPain.results[0].id, 'throat-458-07');

  const insomnia = searchIndex(index, { query: 'অনিদ্রা', limit: 5, dictionary });
  assert.equal(insomnia.results[0].id, 'sleep-1251-34');

  const filtered = searchIndex(index, { query: 'headache', chapter: 'mind', limit: 10, dictionary });
  assert.ok(filtered.results.length > 0);
  assert.ok(filtered.results.every((item) => item.chapterId === 'mind'));
});
