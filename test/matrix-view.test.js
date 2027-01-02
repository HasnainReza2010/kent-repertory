// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './support/fake-dom.js';
import { createStore } from '../public/js/store.js';
import { mountMatrixView } from '../public/js/views/matrix.js';
import { scoreCase } from '../lib/scoring.js';

function initialState(overrides = {}) {
  return {
    activeTab: 'matrix',
    query: '',
    chapter: 'all',
    limit: 20,
    results: [],
    total: 0,
    translated: null,
    searchStatus: 'idle',
    searchError: null,
    selectedRubric: null,
    basket: [],
    caseNotes: '',
    language: 'bn',
    theme: null,
    ...overrides,
  };
}

function makeRubric(id, overrides = {}) {
  const chapterId = id.split('-')[0];
  const text = overrides.text ?? `RUBRIC ${id}`;
  return {
    id,
    chapterId,
    depth: 0,
    path: overrides.path ?? [chapterId.toUpperCase(), text],
    text,
    page: overrides.page ?? 100,
    sourceUrl: overrides.sourceUrl ?? `http://homeoint.org/books/kentrep/kent0100.htm#P100`,
    remedies: overrides.remedies ?? [{ abbr: 'Acon.', grade: 1 }],
  };
}

const RUBRICS = [
  makeRubric('head-101-1', {
    path: ['HEAD', 'PAIN', 'PAIN, headache in general'],
    text: 'PAIN, headache in general',
    page: 101,
    remedies: [
      { abbr: 'Acon.', grade: 3 },
      { abbr: 'Bell.', grade: 2 },
      { abbr: 'Calc.', grade: 1 },
      ...Array.from({ length: 10 }, (_, index) => ({ abbr: `Rem${index + 1}.`, grade: 1 })),
    ],
  }),
  makeRubric('cough-102-2', {
    path: ['COUGH', 'COUGH, dry'],
    text: 'COUGH, dry',
    page: 102,
    remedies: [
      { abbr: 'Acon.', grade: 2 },
      { abbr: 'Bell.', grade: 3 },
      ...Array.from({ length: 10 }, (_, index) => ({ abbr: `Rem${index + 11}.`, grade: 2 })),
    ],
  }),
  makeRubric('sleep-103-3', {
    path: ['SLEEP', 'SLEEP, sleeplessness'],
    text: 'SLEEP, sleeplessness',
    page: 103,
    remedies: [
      { abbr: 'Calc.', grade: 2 },
      ...Array.from({ length: 12 }, (_, index) => ({ abbr: `Rem${index + 21}.`, grade: 1 })),
    ],
  }),
];

const BY_ID = new Map(RUBRICS.map((rubric) => [rubric.id, rubric]));

function okJson(data) {
  return { ok: true, status: 200, json: async () => data };
}

/**
 * @param {(url: string, count: number) => any} handler
 * @param {() => Promise<void>} run
 */
async function withMockFetch(handler, run) {
  const original = globalThis.fetch;
  let calls = 0;
  const urls = [];
  globalThis.fetch = async (url) => {
    calls += 1;
    urls.push(String(url));
    return handler(String(url), calls);
  };
  try {
    await run(urls);
  } finally {
    globalThis.fetch = original;
  }
}

function mockRubricsResponse(url) {
  const parsed = new URL(url, 'http://localhost');
  const ids = (parsed.searchParams.get('ids') ?? '').split(',').filter(Boolean);
  const rubrics = ids.map((id) => BY_ID.get(id)).filter(Boolean);
  const missing = ids.filter((id) => !BY_ID.has(id));
  assert.equal(parsed.searchParams.get('score'), '1');
  return okJson({ rubrics, missing, scoring: scoreCase(rubrics) });
}

function wait(ms = 20) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('Case Matrix renders loading, tags, paths, ranked table with Winner, grades and coverage, then Show All', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const store = createStore(initialState({ basket: ['head-101-1', 'cough-102-2', 'sleep-103-3'] }));
  const notesUpdates = [];

  await withMockFetch(
    (url) => mockRubricsResponse(url),
    async (urls) => {
      const view = mountMatrixView({
        container,
        store,
        navigate: () => {},
        removeFromBasket: (id) => store.set({ basket: store.get().basket.filter((item) => item !== id) }),
        clearBasket: () => store.set({ basket: [] }),
        updateCaseNotes: (value) => {
          notesUpdates.push(value);
          store.set({ caseNotes: value });
        },
      });

      // Loading state is immediate while the batch request is in flight.
      assert.equal(container.querySelector('.state-title').textContent, 'কেস ম্যাট্রিক্স তৈরি হচ্ছে…');
      assert.match(urls[0], /\/api\/rubrics\?ids=head-101-1%2Ccough-102-2%2Csleep-103-3&score=1/);

      await wait();
      assert.equal(container.querySelector('h2').textContent, 'কেস ম্যাট্রিক্স');
      assert.equal(container.querySelectorAll('.basket-tag').length, 3);
      assert.deepEqual(
        container.querySelectorAll('.tag-code-btn').map((button) => button.textContent),
        ['R1', 'R2', 'R3'],
      );
      assert.match(
        container.querySelector('.tag-remove-btn').getAttribute('aria-label'),
        /R1.*PAIN, headache in general/,
      );

      // Expandable rubric path for R1.
      const firstPath = container.querySelectorAll('.rubric-path-item')[0];
      assert.equal(firstPath.hidden, true);
      const firstToggle = container.querySelector('.tag-code-btn');
      assert.equal(firstToggle.getAttribute('aria-expanded'), 'false');
      firstToggle.dispatch('click');
      assert.equal(container.querySelector('.tag-code-btn').getAttribute('aria-expanded'), 'true');
      const pathAfter = container.querySelectorAll('.rubric-path-item')[0];
      assert.equal(pathAfter.hidden, false);
      assert.match(pathAfter.textContent, /HEAD › PAIN/);
      assert.match(pathAfter.textContent, /PAIN, headache in general/);
      assert.match(pathAfter.textContent, /পৃষ্ঠা 101/);

      // Table structure without glossary names: Rank, Remedy (abbr), Coverage, Score and one column per R.
      const headers = container.querySelector('.matrix-table').querySelector('thead').querySelectorAll('th').map((th) => th.textContent);
      assert.deepEqual(headers, ['র‍্যাংক', 'রেমিডি', 'কভারেজ', 'স্কোর', 'R1', 'R2', 'R3']);
      assert.equal(container.querySelector('.matrix-showing').textContent, 'দেখানো হচ্ছে 30 / 35টি রেমিডি');
      let rows = container.querySelectorAll('.matrix-row');
      assert.equal(rows.length, 30);
      assert.equal(rows[0].matches('.winner-row'), true);
      assert.equal(rows[1].matches('.winner-row'), true);
      assert.equal(rows[2].matches('.winner-row'), false);
      assert.equal(rows[0].querySelector('.rank-number').textContent, '1');
      assert.equal(rows[0].querySelector('.winner-badge').textContent, 'বিজয়ী');
      assert.ok(rows[0].querySelector('.winner-badge').querySelector('svg'));
      assert.equal(rows[0].querySelector('.matrix-remedy-cell').textContent, 'Acon.');
      assert.equal(rows[0].querySelector('.matrix-abbr-cell'), null);
      assert.equal(rows[0].querySelector('.matrix-score-cell').textContent, '5');
      assert.equal(rows[0].querySelector('.coverage-text').textContent, '2/3');
      const progress = rows[0].querySelector('.coverage-meter');
      assert.equal(progress.getAttribute('role'), 'progressbar');
      assert.equal(progress.getAttribute('aria-valuenow'), '2');
      assert.equal(progress.getAttribute('aria-valuemax'), '3');
      assert.equal(progress.querySelector('.coverage-fill').getAttribute('stroke-dasharray'), '67 100');
      const firstRowGradeCells = rows[0].querySelectorAll('.matrix-grade-cell');
      assert.equal(firstRowGradeCells[0].querySelector('.matrix-grade').textContent, '3');
      assert.ok(firstRowGradeCells[0].querySelector('.matrix-grade').matches('.grade-3'));
      assert.equal(firstRowGradeCells[1].querySelector('.matrix-grade').textContent, '2');
      assert.ok(firstRowGradeCells[1].querySelector('.matrix-grade').matches('.grade-2'));
      assert.equal(firstRowGradeCells[2].querySelector('.matrix-none').textContent, '-');
      assert.equal(rows[1].querySelector('.matrix-remedy-cell').textContent, 'Bell.');
      assert.equal(rows[1].querySelector('.matrix-score-cell').textContent, '5');

      // Show All reveals the remaining 5 remedies.
      const showAll = container.querySelector('.matrix-result-actions').querySelectorAll('button')[0];
      assert.equal(showAll.textContent, 'সব দেখান');
      showAll.dispatch('click');
      rows = container.querySelectorAll('.matrix-row');
      assert.equal(rows.length, 35);
      assert.equal(container.querySelector('.matrix-showing').textContent, 'দেখানো হচ্ছে 35 / 35টি রেমিডি');
      assert.equal(container.querySelector('.matrix-result-actions').querySelectorAll('button').length, 1);

      // Filter narrows rows without replacing the filter input.
      const filter = container.querySelector('#matrix-remedy-filter');
      filter.value = 'acon';
      filter.dispatch('input');
      assert.equal(container.querySelector('#matrix-remedy-filter'), filter);
      assert.equal(container.querySelectorAll('.matrix-row').length, 1);
      assert.equal(container.querySelector('.matrix-row').querySelector('.matrix-remedy-cell').textContent, 'Acon.');
      assert.equal(container.querySelector('.matrix-showing').textContent, 'দেখানো হচ্ছে 1 / 35টি রেমিডি');
      filter.value = '';
      filter.dispatch('input');
      assert.equal(container.querySelectorAll('.matrix-row').length, 30);

      // Case notes persist through the callback/store.
      const notes = container.querySelector('#case-notes');
      assert.equal(notes.value, '');
      notes.value = 'রাতে কাশি বেশি।\nThirst low.';
      notes.dispatch('input');
      assert.deepEqual(notesUpdates, ['রাতে কাশি বেশি।\nThirst low.']);
      assert.equal(store.get().caseNotes, 'রাতে কাশি বেশি।\nThirst low.');

      // Removing R1 renumbers tags and table columns and refetches.
      container.querySelectorAll('.tag-remove-btn')[0].dispatch('click');
      await wait();
      assert.deepEqual(store.get().basket, ['cough-102-2', 'sleep-103-3']);
      assert.deepEqual(
        container.querySelectorAll('.tag-code-btn').map((button) => button.textContent),
        ['R1', 'R2'],
      );
      assert.deepEqual(
        container.querySelector('.matrix-table').querySelector('thead').querySelectorAll('th').slice(-2).map((th) => th.textContent),
        ['R1', 'R2'],
      );
      assert.equal(container.querySelectorAll('.matrix-row').length, 25);
      assert.match(urls.at(-1), /ids=cough-102-2%2Csleep-103-3&score=1/);

      // Clear All uses an in-page confirmation, supports cancel, then empties the case.
      container.querySelector('.btn-danger-outline').dispatch('click');
      assert.ok(container.querySelector('.clear-confirm'));
      assert.match(container.querySelector('.clear-confirm').textContent, /সব রুব্রিক মুছে ফেলবেন/);
      container.querySelector('.clear-confirm-actions').querySelectorAll('button')[1].dispatch('click');
      assert.equal(container.querySelector('.clear-confirm'), null);
      container.querySelector('.btn-danger-outline').dispatch('click');
      container.querySelector('.clear-confirm-actions').querySelectorAll('button')[0].dispatch('click');
      assert.deepEqual(store.get().basket, []);
      assert.equal(
        container.querySelector('.state-title').textContent,
        'কেসে এখনো কোনো রুব্রিক নেই। Search ট্যাব থেকে রুব্রিক যোগ করুন।',
      );
      view.destroy();
    },
  );
});

test('Case Matrix shows an error with retry, handles missing ids and keeps tags visible', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const store = createStore(initialState({ basket: ['head-101-1'] }));

  await withMockFetch(
    (url, count) => {
      if (count === 1) throw new Error('offline');
      return mockRubricsResponse(url);
    },
    async () => {
      const view = mountMatrixView({ container, store, navigate: () => {} });
      await wait();
      assert.equal(container.querySelector('.state-title').textContent, 'ম্যাট্রিক্স লোড হয়নি');
      assert.equal(container.querySelectorAll('.basket-tag').length, 1);
      const retry = container.querySelector('.state-actions').querySelector('button');
      assert.match(retry.textContent, /আবার চেষ্টা করুন/);
      retry.dispatch('click');
      assert.equal(container.querySelector('.state-title').textContent, 'কেস ম্যাট্রিক্স তৈরি হচ্ছে…');
      await wait();
      assert.equal(container.querySelectorAll('.matrix-row').length, 13);
      view.destroy();
    },
  );

  const missingStore = createStore(initialState({ basket: ['head-999-9'] }));
  await withMockFetch(
    () => okJson({ rubrics: [], missing: ['head-999-9'], scoring: scoreCase([]) }),
    async () => {
      const view = mountMatrixView({ container, store: missingStore, navigate: () => {} });
      await wait();
      assert.equal(container.querySelector('.state-title').textContent, 'ম্যাট্রিক্স লোড হয়নি');
      assert.equal(container.querySelectorAll('.basket-tag').length, 1);
      view.destroy();
    },
  );
});

test('Case Matrix shows separate Remedy and Abbr columns only when a glossary name exists', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const store = createStore(initialState({ basket: ['head-101-1'] }));
  const rubric = makeRubric('head-101-1', {
    remedies: [
      { abbr: 'Acon.', grade: 3 },
      { abbr: 'Bell.', grade: 1 },
    ],
  });
  const scoring = scoreCase([rubric], {
    remedies: [{ key: 'acon', abbr: 'Acon.', name: 'Aconitum napellus' }],
  });

  await withMockFetch(
    () => okJson({ rubrics: [rubric], missing: [], scoring }),
    async () => {
      const view = mountMatrixView({ container, store, navigate: () => {} });
      await wait();
      assert.deepEqual(
        container.querySelector('.matrix-table').querySelector('thead').querySelectorAll('th').map((th) => th.textContent),
        ['র‍্যাংক', 'রেমিডি', 'সংক্ষেপ', 'কভারেজ', 'স্কোর', 'R1'],
      );
      const rows = container.querySelectorAll('.matrix-row');
      assert.equal(rows[0].querySelector('.matrix-remedy-cell').textContent, 'Aconitum napellus');
      assert.equal(rows[0].querySelector('.matrix-abbr-cell').textContent, 'Acon.');
      // Bell. has no glossary name: fall back to its abbreviation in the Remedy column.
      assert.equal(rows[1].querySelector('.matrix-remedy-cell').textContent, 'Bell.');
      assert.equal(rows[1].querySelector('.matrix-abbr-cell').textContent, 'Bell.');
      view.destroy();
    },
  );
});

test('Case Matrix renders hostile rubric text safely, switches language and exports CSV with disclaimer', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const store = createStore(initialState({ basket: ['head-101-1'] }));
  const hostile = '<img src=x onerror=alert(1)>';
  const hostileRubric = makeRubric('head-101-1', {
    path: ['HEAD', hostile],
    text: hostile,
    page: 101,
    remedies: [{ abbr: hostile, grade: 3 }],
  });
  const hostileMap = new Map([['head-101-1', hostileRubric]]);
  let exportedBlob = null;
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  URL.createObjectURL = (blob) => {
    exportedBlob = blob;
    return 'blob:matrix-test';
  };
  URL.revokeObjectURL = () => {};

  try {
    await withMockFetch(
      (url) => {
        const parsed = new URL(url, 'http://localhost');
        const ids = (parsed.searchParams.get('ids') ?? '').split(',');
        const rubrics = ids.map((id) => hostileMap.get(id)).filter(Boolean);
        return okJson({ rubrics, missing: [], scoring: scoreCase(rubrics) });
      },
      async () => {
        const view = mountMatrixView({ container, store, navigate: () => {} });
        await wait();
        assert.equal(container.querySelector('.rubric-text, .matrix-remedy-cell').querySelector('img'), null);
        const hostileRow = container.querySelector('.matrix-row');
        assert.equal(hostileRow.querySelector('.matrix-remedy-cell').textContent, hostile);
        assert.equal(hostileRow.querySelector('.matrix-abbr-cell'), null);
        assert.equal(container.querySelectorAll('img').length, 0);

        const exportButton = container.querySelector('.matrix-result-actions').querySelectorAll('button').at(-1);
        exportButton.dispatch('click');
        assert.ok(exportedBlob, 'export should create a Blob');
        const bytes = new Uint8Array(await exportedBlob.arrayBuffer());
        assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]);
        const csv = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
        assert.equal(csv.charCodeAt(0), 0xfeff);
        assert.match(csv, /Rankings and scores are computed only from the repertory's source grades/);
        assert.match(csv, /র‍্যাংকিং ও স্কোর শুধুমাত্র রেপার্টরির সোর্স গ্রেড/);

        store.set({ language: 'en' });
        assert.equal(container.querySelector('h2').textContent, 'Case Matrix');
        assert.equal(container.querySelector('.matrix-showing').textContent, 'Showing 1 of 1 remedies');
        assert.deepEqual(
          container.querySelector('.matrix-table').querySelector('thead').querySelectorAll('th').map((th) => th.textContent),
          ['Rank', 'Remedy', 'Coverage', 'Score', 'R1'],
        );
        assert.equal(container.querySelector('.winner-badge').textContent, 'Winner');
        assert.equal(container.querySelector('.btn-danger-outline').textContent, 'Clear All');
        store.set({ caseNotes: 'Follow-up note' });
        container.querySelector('.tag-code-btn').dispatch('click');
        assert.match(container.querySelector('.rubric-path-item').textContent, /Page 101/);
        view.destroy();
      },
    );
  } finally {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
  }
});
