// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTranslator, STOPWORDS } from '../lib/translate.js';
import { normalizeSearchText } from '../lib/normalize.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const FIXTURE = {
  version: 1,
  entries: [
    { bn: ['মাথা ব্যথা', 'মাথাব্যথা'], en: ['headache'], chapter: 'head' },
    { bn: ['মাথা'], en: ['head'], chapter: 'head' },
    { bn: ['ব্যথা'], en: ['pain'], chapter: 'generalities' },
    { bn: ['রাত'], en: ['night'], chapter: 'generalities' },
    { bn: ['কাশি'], en: ['cough'], chapter: 'cough' },
    { bn: ['জ্বর'], en: ['fever'], chapter: 'fever' },
  ],
};

test('longest Bangla phrase wins over shorter component words', () => {
  const translator = createTranslator(FIXTURE);
  const translated = translator.translateQuery('মাথা ব্যথা');
  assert.deepEqual(translated.concepts, [
    { source: 'মাথা ব্যথা', terms: ['headache'], chapter: 'head' },
  ]);
  assert.deepEqual(translated.englishTerms, ['headache']);
  assert.deepEqual(translated.unmatched, []);
});

test('Bangla inflection suffixes resolve when the exact form is missing', () => {
  const translator = createTranslator(FIXTURE);
  const translated = translator.translateQuery('মাথার ব্যথায়');
  assert.equal(translated.concepts.length, 2);
  assert.equal(translated.concepts[0].source, 'মাথার');
  assert.deepEqual(
    translated.concepts.map((concept) => concept.terms),
    [['head'], ['pain']],
  );
  assert.deepEqual(translated.englishTerms, ['head', 'pain']);
  assert.deepEqual(translated.unmatched, []);
});

test('mixed Bangla + English and stopwords are handled deterministically', () => {
  const translator = createTranslator(FIXTURE);
  const translated = translator.translateQuery('রাতে Cough ও জ্বর');
  assert.deepEqual(translated.englishTerms, ['night', 'cough', 'fever']);
  assert.deepEqual(
    translated.concepts.map((concept) => concept.terms),
    [['night'], ['cough'], ['fever']],
  );
  assert.deepEqual(translated.unmatched, []);
  assert.ok(STOPWORDS.has('ও'));
});

test('unknown Bangla tokens are reported in unmatched and produce no concept', () => {
  const translator = createTranslator(FIXTURE);
  const translated = translator.translateQuery('অজানা শব্দ');
  assert.deepEqual(translated.concepts, []);
  assert.deepEqual(translated.unmatched, ['অজানা', 'শব্দ']);
  assert.deepEqual(translated.englishTerms, []);
});

test('empty query returns empty translation', () => {
  const translator = createTranslator(FIXTURE);
  const translated = translator.translateQuery('   ');
  assert.equal(translated.original, '');
  assert.deepEqual(translated.tokens, []);
  assert.deepEqual(translated.concepts, []);
  assert.deepEqual(translated.unmatched, []);
});

test('real dictionary has 200-300 entries, unique Bangla keys and corpus-compatible English terms', async () => {
  const dictionary = JSON.parse(await readFile(path.join(ROOT, 'data/dictionary/bn-en.json'), 'utf8'));
  assert.equal(dictionary.version, 1);
  assert.ok(Array.isArray(dictionary.entries));
  assert.ok(dictionary.entries.length >= 200 && dictionary.entries.length <= 300);

  const seenBangla = new Set();
  for (const entry of dictionary.entries) {
    assert.ok(Array.isArray(entry.bn) && entry.bn.length > 0);
    assert.ok(Array.isArray(entry.en) && entry.en.length > 0);
    for (const bn of entry.bn) {
      const key = normalizeSearchText(bn);
      assert.ok(key.length > 0);
      assert.equal(seenBangla.has(key), false, `duplicate Bangla key: ${bn}`);
      seenBangla.add(key);
    }
    for (const en of entry.en) {
      assert.equal(en, normalizeSearchText(en), `English term should be normalized: ${en}`);
    }
    if (entry.chapter !== undefined) {
      assert.match(entry.chapter, /^[a-z0-9-]+$/);
    }
  }

  const translator = createTranslator(dictionary);
  assert.deepEqual(translator.translateQuery('মাথা ব্যথা').englishTerms, ['headache']);
  assert.deepEqual(translator.translateQuery('মন খারাপ').englishTerms, ['sadness', 'sad']);
  assert.deepEqual(translator.translateQuery('রাতে কাশি').englishTerms, ['night', 'cough']);
  assert.deepEqual(translator.translateQuery('গলা ব্যথা').englishTerms, ['throat pain']);
  assert.deepEqual(translator.translateQuery('টাইফয়েড').englishTerms, ['typhoid']);
});
