// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './support/fake-dom.js';
import { createStore } from '../public/js/store.js';
import { mountSearchView } from '../public/js/views/search.js';
import { mountClarifyView } from '../public/js/views/clarify.js';
import { mountMatrixView } from '../public/js/views/matrix.js';

const CHAPTERS = [
  { id: 'head', name: 'Head' },
  { id: 'cough', name: 'Cough' },
];

/** @param {number} [index] @param {Record<string, any>} [overrides] */
function makeResult(index = 0, overrides = {}) {
  const text = index === 0 ? 'PAIN, headache in general' : `RUBRIC ${index}`;
  return {
    id: `head-${132 + index}-${index}`,
    chapterId: 'head',
    depth: index % 2,
    path: ['HEAD', text],
    text,
    page: 132 + index,
    sourceUrl: `http://homeoint.org/books/kentrep/kent0${130 + index}.htm#P${132 + index}`,
    parentId: null,
    remedies: [
      { abbr: 'Acon.', grade: 3 },
      { abbr: 'Bell.', grade: 2 },
      { abbr: 'Puls.', grade: 1 },
    ],
    matchPercent: 92,
    ...overrides,
  };
}

/** @param {string} query @param {number} total @param {any[]} results */
function searchPayload(query, total, results) {
  return {
    query,
    chapter: null,
    limit: 20,
    translated: {
      original: query,
      tokens: ['মাথা', 'ব্যথা'],
      englishTerms: ['headache'],
      concepts: [],
      unmatched: [],
    },
    total,
    results,
  };
}

/** @param {(url: string) => any} handler @param {() => Promise<void>} run */
async function withMockFetch(handler, run) {
  const original = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    return handler(String(url));
  };
  try {
    await run();
  } finally {
    globalThis.fetch = original;
  }
}

function okJson(data) {
  return { ok: true, status: 200, json: async () => data };
}

function initialState(overrides = {}) {
  return {
    activeTab: 'search',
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
    language: 'bn',
    theme: null,
    ...overrides,
  };
}

function wait(ms = 10) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('Search tab mounts shell, loads chapters and shows initial empty state', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const store = createStore(initialState());
  await withMockFetch(
    (url) => {
      if (url === '/api/chapters') return okJson({ chapters: CHAPTERS, totals: {}, parserVersion: '0.1.0' });
      throw new Error(`unexpected ${url}`);
    },
    async () => {
      const view = mountSearchView({
        container,
        store,
        addToBasket: () => {},
        clarifyRubric: () => {},
      });
      await wait();
      assert.equal(container.querySelector('h2').textContent, 'লক্ষণ খুঁজুন');
      const select = container.querySelector('#search-chapter');
      assert.equal(select.disabled, false);
      assert.equal(select.children.length, 3);
      assert.equal(select.children[1].textContent, 'মাথা — Head');
      assert.equal(select.children[0].textContent, 'সব চ্যাপ্টার');
      const limitSelect = container.querySelector('#search-limit');
      assert.deepEqual(limitSelect.children.map((option) => option.value), ['10', '20', '50', '100']);
      assert.equal(container.querySelector('.state-title').textContent, 'লক্ষণ লিখে খুঁজুন');
      assert.equal(container.querySelector('#search-query').value, '');
      view.destroy();
    },
  );
});

test('Search tab renders rubric cards, grade badges, metadata and actions', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const store = createStore(initialState());
  let added = null;
  let clarified = null;
  const sample = makeResult(0);
  await withMockFetch(
    (url) => {
      if (url === '/api/chapters') return okJson({ chapters: CHAPTERS });
      if (url.startsWith('/api/search')) return okJson(searchPayload('মাথা ব্যথা', 1, [sample]));
      throw new Error(`unexpected ${url}`);
    },
    async () => {
      const view = mountSearchView({
        container,
        store,
        addToBasket: (rubric) => {
          added = rubric;
          store.set({ basket: [...store.get().basket, rubric.id] });
        },
        clarifyRubric: (rubric) => {
          clarified = rubric;
          store.set({ selectedRubric: rubric });
        },
      });
      await wait();
      const input = container.querySelector('#search-query');
      input.value = 'মাথা ব্যথা';
      const submit = container.querySelector('form').dispatch('submit');
      assert.equal(submit.defaultPrevented, true);
      await wait(20);

      assert.equal(store.get().searchStatus, 'success');
      assert.equal(container.querySelectorAll('.rubric-card').length, 1);
      assert.equal(container.querySelector('.rubric-text').textContent, 'PAIN, headache in general');
      assert.equal(container.querySelector('.rubric-path').textContent, 'HEAD');
      assert.equal(container.querySelector('.match-value').textContent, '92%');
      const valueCircle = container.querySelector('.match-ring-value');
      assert.equal(valueCircle.getAttribute('stroke-dasharray'), '92 100');
      assert.match(container.querySelector('.card-meta').textContent, /পৃষ্ঠা 132/);
      assert.match(container.querySelector('.card-meta').textContent, /গভীরতা 0/);
      const source = container.querySelector('.source-link');
      assert.equal(source.getAttribute('href'), sample.sourceUrl);
      assert.equal(source.getAttribute('rel'), 'noopener noreferrer');
      assert.equal(source.getAttribute('target'), '_blank');
      const card = container.querySelector('.rubric-card');
      const badges = card.querySelectorAll('.remedy-badge');
      assert.equal(badges.length, 3);
      assert.deepEqual(
        badges.map((badge) => badge.querySelector('.sr-only').textContent),
        [', গ্রেড 3', ', গ্রেড 2', ', গ্রেড 1'],
      );
      assert.deepEqual(
        badges.map((badge) => badge.querySelector('.remedy-grade').textContent),
        ['3', '2', '1'],
      );
      assert.ok(badges[0].matches('.grade-3'));
      assert.ok(badges[1].matches('.grade-2'));
      assert.ok(badges[2].matches('.grade-1'));
      assert.match(container.querySelector('.translation-body').textContent, /headache/);
      assert.equal(container.querySelector('.results-count').textContent, '1টি রুব্রিক মিলেছে');

      const addButton = container.querySelector('.add-btn');
      addButton.dispatch('click');
      assert.equal(added.id, sample.id);
      assert.deepEqual(store.get().basket, [sample.id]);
      assert.equal(addButton.disabled, true);
      assert.match(addButton.textContent, /কেসে যোগ হয়েছে/);

      container.querySelector('.clarify-btn').dispatch('click');
      assert.equal(clarified.id, sample.id);
      assert.equal(store.get().selectedRubric.id, sample.id);
      view.destroy();
    },
  );
});

test('Search tab expands long remedy lists and loads more results up to 100', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const store = createStore(initialState());
  const remedies = Array.from({ length: 20 }, (_, index) => ({
    abbr: `Rem${index + 1}.`,
    grade: (index % 3) + 1,
  }));
  const firstPage = Array.from({ length: 20 }, (_, index) =>
    makeResult(index, index === 0 ? { remedies } : {}),
  );
  const secondPage = Array.from({ length: 25 }, (_, index) => makeResult(index, index === 0 ? { remedies } : {}));
  await withMockFetch(
    (url) => {
      if (url === '/api/chapters') return okJson({ chapters: CHAPTERS });
      if (url.startsWith('/api/search')) {
        const parsed = new URL(url, 'http://localhost');
        const query = parsed.searchParams.get('q') ?? '';
        return okJson(searchPayload(query, 25, parsed.searchParams.get('limit') === '50' ? secondPage : firstPage));
      }
      throw new Error(`unexpected ${url}`);
    },
    async () => {
      const view = mountSearchView({
        container,
        store,
        addToBasket: () => {},
        clarifyRubric: () => {},
      });
      await wait();
      const input = container.querySelector('#search-query');
      input.value = 'headache';
      container.querySelector('form').dispatch('submit');
      await wait(20);

      const firstCard = container.querySelector('.rubric-card');
      assert.equal(firstCard.querySelectorAll('.remedy-badge').length, 18);
      const moreButton = firstCard.querySelector('.remedy-more');
      assert.ok(moreButton);
      assert.match(moreButton.textContent, /2/);
      moreButton.dispatch('click');
      assert.equal(firstCard.querySelectorAll('.remedy-badge').length, 20);
      assert.equal(firstCard.querySelector('.remedy-more'), null);

      const loadMore = container.querySelector('.load-more-row').querySelector('button');
      assert.ok(loadMore);
      assert.match(loadMore.textContent, /5/);
      loadMore.dispatch('click');
      await wait(20);
      assert.equal(store.get().limit, 50);
      assert.equal(container.querySelector('#search-limit').value, '50');
      assert.equal(store.get().results.length, 25);
      assert.equal(container.querySelectorAll('.rubric-card').length, 25);
      assert.equal(container.querySelector('.load-more-row'), null);
      view.destroy();
    },
  );
});

test('Search tab shows error with retry, and language toggle rebuilds copy safely', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const store = createStore(initialState());
  let searchAttempts = 0;
  const sample = makeResult(0);
  await withMockFetch(
    (url) => {
      if (url === '/api/chapters') return okJson({ chapters: CHAPTERS });
      if (url.startsWith('/api/search')) {
        searchAttempts += 1;
        if (searchAttempts === 1) throw new Error('offline');
        return okJson(searchPayload('headache', 1, [sample]));
      }
      throw new Error(`unexpected ${url}`);
    },
    async () => {
      const view = mountSearchView({
        container,
        store,
        addToBasket: () => {},
        clarifyRubric: () => {},
      });
      await wait();
      const input = container.querySelector('#search-query');
      input.value = 'headache';
      container.querySelector('form').dispatch('submit');
      await wait(20);
      assert.equal(store.get().searchStatus, 'error');
      assert.equal(container.querySelector('.state-title').textContent, 'খোঁজা ব্যর্থ হয়েছে');

      const retry = container.querySelector('.state-actions').querySelector('button');
      retry.dispatch('click');
      await wait(20);
      assert.equal(searchAttempts, 2);
      assert.equal(store.get().searchStatus, 'success');
      assert.equal(container.querySelectorAll('.rubric-card').length, 1);

      store.set({ language: 'en' });
      assert.equal(container.querySelector('h2').textContent, 'Find a symptom');
      assert.equal(container.querySelector('#search-query').value, 'headache');
      assert.equal(container.querySelector('.rubric-text').textContent, 'PAIN, headache in general');
      assert.match(container.querySelector('.card-meta').textContent, /Page 132/);
      assert.match(container.querySelector('.add-btn').textContent, /Add to Case/);
      assert.equal(container.querySelector('.results-count').textContent, 'Rubrics matched: 1');
      assert.equal(container.querySelector('.filters-summary').textContent, 'All chapters · 20 results');
      assert.equal(container.querySelector('.disclaimer-toggle'), null);
      assert.equal(container.querySelector('#search-chapter').children[1].textContent, 'Head');
      assert.equal(container.querySelector('#search-chapter').disabled, false);
      input.value = 'headache';
      view.destroy();
    },
  );
});

test('Search tab uses compact filters, translated chips, a legend toggle and formatted result counts', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const store = createStore(initialState());
  const sample = makeResult(0);
  await withMockFetch(
    (url) => {
      if (url === '/api/chapters') return okJson({ chapters: CHAPTERS });
      if (url.startsWith('/api/search')) {
        return okJson({
          ...searchPayload('মাথা ব্যথা', 1234, [sample]),
          translated: {
            original: 'মাথা ব্যথা অজানা',
            tokens: ['মাথা', 'ব্যথা', 'অজানা'],
            englishTerms: ['headache'],
            concepts: [],
            unmatched: ['অজানা'],
          },
        });
      }
      throw new Error(`unexpected ${url}`);
    },
    async () => {
      const view = mountSearchView({
        container,
        store,
        addToBasket: () => {},
        clarifyRubric: () => {},
      });
      await wait();

      const filterToggle = container.querySelector('.filters-toggle');
      const filtersBody = container.querySelector('#search-filters-body');
      assert.equal(filterToggle.getAttribute('aria-expanded'), 'false');
      assert.equal(filtersBody.hidden, true);
      assert.match(container.querySelector('.filters-summary').textContent, /সব চ্যাপ্টার · 20টি ফলাফল/);
      assert.equal(container.querySelector('.translation-body').hidden, true);
      assert.equal(container.querySelector('.grade-legend-panel').hidden, true);

      filterToggle.dispatch('click');
      assert.equal(store.get().filtersOpen, true);
      assert.equal(filterToggle.getAttribute('aria-expanded'), 'true');
      assert.equal(filtersBody.hidden, false);

      const input = container.querySelector('#search-query');
      input.value = 'মাথা ব্যথা';
      container.querySelector('form').dispatch('submit');
      await wait(20);

      const translation = container.querySelector('.translation-body');
      assert.equal(translation.hidden, false);
      assert.equal(translation.querySelector('.translation-terms').querySelectorAll('.term-chip').length, 1);
      assert.equal(translation.querySelectorAll('.warning-chip').length, 1);
      assert.match(translation.textContent, /অনুবাদ হয়নি/);
      assert.match(translation.textContent, /অজানা/);
      assert.equal(container.querySelector('.results-count').textContent, '1,234টি রুব্রিক মিলেছে');

      const legendToggle = container.querySelector('.legend-toggle');
      const legendPanel = container.querySelector('.grade-legend-panel');
      assert.ok(legendToggle);
      assert.equal(legendToggle.getAttribute('aria-expanded'), 'false');
      legendToggle.dispatch('click');
      assert.equal(legendToggle.getAttribute('aria-expanded'), 'true');
      assert.equal(legendPanel.hidden, false);
      assert.match(legendPanel.textContent, /গ্রেড 3/);

      const chapterSelect = container.querySelector('#search-chapter');
      chapterSelect.value = 'head';
      chapterSelect.dispatch('change');
      await wait(20);
      const limitSelect = container.querySelector('#search-limit');
      limitSelect.value = '50';
      limitSelect.dispatch('change');
      await wait(20);
      assert.match(container.querySelector('.filters-summary').textContent, /মাথা — Head · 50টি ফলাফল/);
      view.destroy();
    },
  );
});

test('Rubric card sorts remedy preview by grade, summarizes grades and toggles full list without mutating data', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const store = createStore(initialState());
  const remedies = Array.from({ length: 20 }, (_, index) => ({
    abbr: `S${index + 1}.`,
    grade: index < 10 ? 1 : index < 15 ? 2 : 3,
  }));
  const sourceOrder = remedies.map((remedy) => remedy.abbr);
  const sample = makeResult(0, { remedies });
  await withMockFetch(
    (url) => {
      if (url === '/api/chapters') return okJson({ chapters: CHAPTERS });
      if (url.startsWith('/api/search')) return okJson(searchPayload('headache', 1, [sample]));
      throw new Error(`unexpected ${url}`);
    },
    async () => {
      const view = mountSearchView({
        container,
        store,
        addToBasket: () => {},
        clarifyRubric: () => {},
      });
      await wait();
      const input = container.querySelector('#search-query');
      input.value = 'headache';
      container.querySelector('form').dispatch('submit');
      await wait(20);

      const card = container.querySelector('.rubric-card');
      const previewBadges = card.querySelectorAll('.remedy-badge');
      assert.equal(previewBadges.length, 18);
      assert.deepEqual(
        previewBadges.slice(0, 3).map((badge) => badge.querySelector('.remedy-abbr').textContent),
        ['S16.', 'S17.', 'S18.'],
      );
      assert.equal(card.querySelector('.grade-summary').textContent, 'G3: 5 · G2: 5 · G1: 10');
      assert.match(card.querySelector('.remedy-more').textContent, /2/);
      assert.deepEqual(sample.remedies.map((remedy) => remedy.abbr), sourceOrder);

      card.querySelector('.remedy-more').dispatch('click');
      assert.equal(card.querySelector('.remedy-more'), null);
      assert.equal(card.querySelectorAll('.remedy-badge').length, 20);
      const orderButtons = card.querySelectorAll('.remedy-order-btn');
      assert.equal(orderButtons.length, 2);
      assert.equal(orderButtons[0].getAttribute('aria-pressed'), 'true');
      assert.equal(orderButtons[1].getAttribute('aria-pressed'), 'false');
      assert.equal(
        card.querySelector('.remedy-badge').querySelector('.remedy-abbr').textContent,
        'S16.',
      );

      orderButtons[1].dispatch('click');
      assert.equal(orderButtons[0].getAttribute('aria-pressed'), 'false');
      assert.equal(orderButtons[1].getAttribute('aria-pressed'), 'true');
      assert.deepEqual(
        card
          .querySelectorAll('.remedy-badge')
          .map((badge) => badge.querySelector('.remedy-abbr').textContent),
        sourceOrder,
      );

      orderButtons[0].dispatch('click');
      assert.equal(
        card.querySelector('.remedy-badge').querySelector('.remedy-abbr').textContent,
        'S16.',
      );
      assert.deepEqual(sample.remedies.map((remedy) => remedy.abbr), sourceOrder);
      view.destroy();
    },
  );
});

test('Search tab renders hostile rubric data as text, never as markup', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const store = createStore(initialState());
  const hostile = '<img src=x onerror=alert(1)>';
  const sample = makeResult(0, {
    text: hostile,
    path: ['HEAD', hostile],
    sourceUrl: 'javascript:alert(1)',
    remedies: [{ abbr: hostile, grade: 2 }],
  });
  await withMockFetch(
    (url) => {
      if (url === '/api/chapters') return okJson({ chapters: CHAPTERS });
      if (url.startsWith('/api/search')) {
        return okJson({
          ...searchPayload(hostile, 1, [sample]),
          translated: { original: hostile, tokens: [], englishTerms: [hostile], concepts: [], unmatched: [hostile] },
        });
      }
      throw new Error(`unexpected ${url}`);
    },
    async () => {
      const view = mountSearchView({
        container,
        store,
        addToBasket: () => {},
        clarifyRubric: () => {},
      });
      await wait();
      const input = container.querySelector('#search-query');
      input.value = hostile;
      container.querySelector('form').dispatch('submit');
      await wait(20);
      assert.equal(container.querySelector('.rubric-text').textContent, hostile);
      assert.equal(container.querySelector('.rubric-text').children.filter((child) => child.nodeType === 1).length, 0);
      assert.equal(container.querySelector('.source-link'), null);
      assert.equal(container.querySelector('.card-meta').querySelector('.muted').textContent, 'উৎস লিংক নেই');
      assert.equal(container.querySelector('.rubric-card').querySelector('.remedy-abbr').textContent, hostile);
      assert.equal(container.querySelectorAll('img').length, 0);
      assert.match(container.querySelector('.translation-body').textContent, /<img/);
      view.destroy();
    },
  );
});

test('Search tab sends chapter and limit filters to the API and clears on empty query', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const store = createStore(initialState());
  const requests = [];
  await withMockFetch(
    (url) => {
      if (url === '/api/chapters') return okJson({ chapters: CHAPTERS });
      if (url.startsWith('/api/search')) {
        requests.push(url);
        const parsed = new URL(url, 'http://localhost');
        return okJson(searchPayload(parsed.searchParams.get('q') ?? '', 0, []));
      }
      throw new Error(`unexpected ${url}`);
    },
    async () => {
      const view = mountSearchView({
        container,
        store,
        addToBasket: () => {},
        clarifyRubric: () => {},
      });
      await wait();
      const input = container.querySelector('#search-query');
      input.value = 'headache';
      container.querySelector('form').dispatch('submit');
      await wait(20);
      assert.equal(container.querySelector('.state-title').textContent, 'কোনো রুব্রিক মেলেনি');

      const chapterSelect = container.querySelector('#search-chapter');
      chapterSelect.value = 'head';
      chapterSelect.dispatch('change');
      await wait(20);
      assert.match(requests.at(-1), /chapter=head/);

      const limitSelect = container.querySelector('#search-limit');
      limitSelect.value = '50';
      limitSelect.dispatch('change');
      await wait(20);
      assert.match(requests.at(-1), /limit=50/);
      assert.match(requests.at(-1), /chapter=head/);

      input.value = '';
      input.dispatch('input');
      await wait(10);
      assert.equal(store.get().searchStatus, 'idle');
      assert.equal(store.get().results.length, 0);
      assert.equal(container.querySelector('.state-title').textContent, 'লক্ষণ লিখে খুঁজুন');
      view.destroy();
    },
  );
});

test('Clarify and Case Matrix shells render empty, selected and basket states in both languages', async () => {
  const document = installFakeDom();
  const clarifyContainer = document.createElement('section');
  const matrixContainer = document.createElement('section');
  const store = createStore(initialState());
  const navigated = [];
  const clarifyView = mountClarifyView({
    container: clarifyContainer,
    store,
    navigate: (tab) => navigated.push(tab),
  });
  const matrixView = mountMatrixView({
    container: matrixContainer,
    store,
    navigate: (tab) => navigated.push(tab),
  });

  assert.equal(clarifyContainer.querySelector('.state-title').textContent, 'কোনো রুব্রিক নির্বাচিত হয়নি');
  clarifyContainer.querySelector('.state-actions').querySelector('button').dispatch('click');
  assert.deepEqual(navigated, ['search']);

  assert.equal(matrixContainer.querySelector('.state-title').textContent, 'কেস ম্যাট্রিক্স পরবর্তী ফেজে যুক্ত হবে');
  assert.match(matrixContainer.querySelector('.state-text').textContent, /কোনো রুব্রিক নেই/);

  const sample = makeResult(0);
  store.set({ selectedRubric: sample, basket: [sample.id, 'cough-780-28'] });
  assert.equal(clarifyContainer.querySelector('.rubric-text').textContent, sample.text);
  assert.match(clarifyContainer.querySelector('.selected-rubric').textContent, /পৃষ্ঠা 132/);
  assert.match(matrixContainer.querySelector('.state-text').textContent, /2টি রুব্রিক/);

  store.set({ language: 'en' });
  assert.equal(clarifyContainer.querySelector('.state-title').textContent, 'Modalities and questions arrive soon');
  assert.match(clarifyContainer.querySelector('.selected-rubric').textContent, /Page 132/);
  assert.match(matrixContainer.querySelector('.state-text').textContent, /basket: 2/);
  clarifyView.destroy();
  matrixView.destroy();
});
