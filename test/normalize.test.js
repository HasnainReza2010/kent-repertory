// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeText, normalizeSearchText, tokenize, searchKey } from '../lib/normalize.js';

test('normalizeText applies NFC, strips ZWJ/ZWNJ and canonicalises Bangla nukta', () => {
  assert.equal(normalizeText('মাথা\u200cব্যথা\u200d'), 'মাথাব্যথা');
  assert.equal(normalizeText('ড\u09bc'), '\u09dc');
  assert.equal(normalizeText('ঢ\u09bc'), '\u09dd');
  assert.equal(normalizeText('য\u09bc'), '\u09df');
  assert.equal(normalizeText('  মাথা   ব্যথা  '), 'মাথা ব্যথা');
});

test('normalizeText lowercases Latin and expands Latin ligatures', () => {
  assert.equal(normalizeText('Diarrh\u0153a'), 'diarrhoea');
  assert.equal(normalizeText('AN\u00c6MIA'), 'anaemia');
  assert.equal(normalizeText('HEAT, In General'), 'heat, in general');
});

test('normalizeSearchText strips punctuation but keeps inner hyphens and apostrophes', () => {
  assert.equal(normalizeSearchText('PAIN, <head>!'), 'pain head');
  assert.equal(normalizeSearchText('whooping-cough'), 'whooping-cough');
  assert.equal(normalizeSearchText("  'quinsy'  "), 'quinsy');
  assert.equal(normalizeSearchText('small-pox.'), 'small-pox');
});

test('tokenize keeps Bangla matras attached to their words and splits on spaces', () => {
  assert.deepEqual(tokenize('মাথাব্যথা'), ['মাথাব্যথা']);
  assert.deepEqual(tokenize('মাথা ব্যথা, জ্বর!'), ['মাথা', 'ব্যথা', 'জ্বর']);
  assert.deepEqual(tokenize('   '), []);
});

test('searchKey equals joined tokenize output and is deterministic', () => {
  const input = '  Pain, IN head!  ';
  assert.equal(searchKey(input), 'pain in head');
  assert.equal(searchKey(input), tokenize(input).join(' '));
});
