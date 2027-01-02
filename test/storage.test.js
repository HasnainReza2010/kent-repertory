// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_KEY,
  STORAGE_VERSION,
  createStorage,
  defaultPersistedState,
  normalizePersistedState,
} from '../public/js/storage.js';

/** @param {unknown} initial */
function memoryBackend(initial = null) {
  let value = /** @type {string | null} */ (initial);
  return {
    getItem(key) {
      assert.equal(key, STORAGE_KEY);
      return value;
    },
    setItem(key, next) {
      assert.equal(key, STORAGE_KEY);
      value = String(next);
    },
    removeItem(key) {
      assert.equal(key, STORAGE_KEY);
      value = null;
    },
    peek: () => value,
  };
}

test('persisted state discards unknown versions and bounds/dedupes basket ids', () => {
  assert.deepEqual(normalizePersistedState(null), defaultPersistedState());
  assert.deepEqual(normalizePersistedState({ v: 99, basket: ['head-1'] }), defaultPersistedState());

  const state = normalizePersistedState({
    v: STORAGE_VERSION,
    basket: ['head-1', 'head-1', 'bad id', '../x', 42, 'cough-780-28', 'x'.repeat(81)],
    theme: 'neon',
    language: 'fr',
    filtersOpen: 'yes',
    disclaimerCollapsed: 'no',
    caseNotes: 42,
    selectedRubricId: '../x',
  });
  assert.deepEqual(state, {
    v: 1,
    basket: ['head-1', 'cough-780-28'],
    theme: null,
    language: null,
    filtersOpen: false,
    disclaimerCollapsed: null,
    caseNotes: '',
    selectedRubricId: null,
  });

  const prefs = normalizePersistedState({
    v: STORAGE_VERSION,
    basket: [],
    filtersOpen: true,
    disclaimerCollapsed: false,
    selectedRubricId: 'cough-780-28',
  });
  assert.equal(prefs.filtersOpen, true);
  assert.equal(prefs.disclaimerCollapsed, false);
  assert.equal(prefs.selectedRubricId, 'cough-780-28');
  assert.equal(
    normalizePersistedState({ v: STORAGE_VERSION, selectedRubricId: 'HEAD-1' }).selectedRubricId,
    null,
  );
  assert.equal(
    normalizePersistedState({ v: STORAGE_VERSION, selectedRubricId: 'x'.repeat(81) }).selectedRubricId,
    null,
  );

  const many = normalizePersistedState({
    v: STORAGE_VERSION,
    basket: Array.from({ length: 510 }, (_, index) => `head-${index}`),
    caseNotes: 'নোট'.repeat(3000),
  });
  assert.equal(many.basket.length, 500);
  assert.equal(many.caseNotes.length, 5000);
});

test('storage saves and loads basket, theme, language and UI preferences through the backend', () => {
  const backend = memoryBackend();
  const storage = createStorage(backend);
  assert.deepEqual(storage.load(), defaultPersistedState());
  assert.equal(
    storage.save({
      basket: ['head-132-32'],
      theme: 'dark',
      language: 'en',
      filtersOpen: true,
      disclaimerCollapsed: true,
      caseNotes: 'রাতে কাশি বেশি।\nThirst low.',
      selectedRubricId: 'head-132-32',
    }),
    true,
  );
  assert.deepEqual(storage.load(), {
    v: 1,
    basket: ['head-132-32'],
    theme: 'dark',
    language: 'en',
    filtersOpen: true,
    disclaimerCollapsed: true,
    caseNotes: 'রাতে কাশি বেশি।\nThirst low.',
    selectedRubricId: 'head-132-32',
  });
  assert.match(backend.peek() ?? '', /head-132-32/);
  storage.clear();
  assert.equal(backend.peek(), null);
  assert.deepEqual(storage.load(), defaultPersistedState());
});

test('storage recovers from corrupt JSON and falls back to memory when storage throws', () => {
  const corrupt = createStorage(memoryBackend('{not json'));
  assert.deepEqual(corrupt.load(), defaultPersistedState());

  const throwing = createStorage({
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('quota');
    },
  });
  assert.deepEqual(throwing.load(), defaultPersistedState());
  assert.equal(throwing.save({ basket: ['sleep-1251-34'], theme: 'light', language: 'bn' }), false);
  assert.deepEqual(throwing.load(), {
    v: 1,
    basket: ['sleep-1251-34'],
    theme: 'light',
    language: 'bn',
    filtersOpen: false,
    disclaimerCollapsed: null,
    caseNotes: '',
    selectedRubricId: null,
  });
});

test('storage tolerates a throwing localStorage getter', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('SecurityError');
    },
  });
  try {
    const storage = createStorage();
    assert.deepEqual(storage.load(), defaultPersistedState());
    assert.equal(storage.save({ basket: ['head-1'], theme: null, language: 'bn' }), false);
    assert.deepEqual(storage.load().basket, ['head-1']);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  }
});
