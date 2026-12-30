import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalKey, compareCodePoints } from '../lib/remedies.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('canonicalKey trims, lowercases and strips only trailing periods', () => {
  assert.equal(canonicalKey('Acon.'), 'acon');
  assert.equal(canonicalKey('  ACON... '), 'acon');
  assert.equal(canonicalKey('Nux-v.'), 'nux-v');
  assert.equal(canonicalKey('iridium'), 'iridium');
  assert.equal(canonicalKey('Merc-c.'), 'merc-c');
});

test('compareCodePoints is deterministic and locale-independent', () => {
  assert.ok(compareCodePoints('a', 'b') < 0);
  assert.ok(compareCodePoints('B', 'a') < 0);
  assert.equal(compareCodePoints('x', 'x'), 0);
});

test('remedies fallback file is sorted, unique, canonical and has no invented names', () => {
  const entries = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/processed/remedies.json'), 'utf8'));
  assert.ok(Array.isArray(entries));
  assert.ok(entries.length > 600);
  const keys = new Set();
  let previous = null;
  for (const entry of entries) {
    assert.deepEqual(Object.keys(entry).sort(), ['abbr', 'key', 'name']);
    assert.equal(entry.key, canonicalKey(entry.abbr));
    assert.equal(entry.name, null);
    assert.ok(!keys.has(entry.key), `duplicate key ${entry.key}`);
    keys.add(entry.key);
    if (previous !== null) assert.ok(compareCodePoints(previous, entry.key) < 0);
    previous = entry.key;
  }
  assert.equal(keys.has('acon'), true);
  assert.equal(keys.has('nux-v'), true);
});
