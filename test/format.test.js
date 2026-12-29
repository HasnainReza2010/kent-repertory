// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCount } from '../public/js/format.js';

test('formatCount adds thousands separators deterministically', () => {
  assert.equal(formatCount(0), '0');
  assert.equal(formatCount(999), '999');
  assert.equal(formatCount(1000), '1,000');
  assert.equal(formatCount(1234567), '1,234,567');
  assert.equal(formatCount(-50), '0');
  assert.equal(formatCount(Number.NaN), '0');
  assert.equal(formatCount('2500'), '2,500');
});
