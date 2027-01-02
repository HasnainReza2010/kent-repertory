// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './support/fake-dom.js';
import { createStore } from '../public/js/store.js';
import { mountClarifyView } from '../public/js/views/clarify.js';

function initialState(overrides = {}) {
  return {
    activeTab: 'clarify',
    query: '',
    chapter: 'all',
    limit: 20,
    results: [],
    total: 0,
    translated: null,
    searchStatus: 'idle',
    searchError: null,
    selectedRubric: null,
    selectedRubricId: null,
    basket: [],
    language: 'bn',
    theme: null,
    ...overrides,
  };
}

function makeChild(id, text, options = {}) {
  const remedyCount = options.remedyCount ?? 1;
  return {
    id,
    chapterId: 'head',
    depth: 1,
    path: ['HEAD', 'PAIN, headache in general', text],
    text,
    page: 132,
    sourceUrl: 'http://homeoint.org/books/kentrep/kent0132.htm#P132',
    parentId: 'head-132-32',
    remedyCount,
    grades: { 1: remedyCount, 2: 0, 3: 0 },
    childCount: options.childCount ?? 0,
    category: options.category ?? 'time',
    bn: options.bn ?? null,
  };
}

const CATEGORIES = [
  { id: 'time', label: { bn: 'সময়', en: 'Time of day' } },
  { id: 'aggravation', label: { bn: 'বৃদ্ধি', en: 'Aggravation' } },
  { id: 'other', label: { bn: 'অন্যান্য', en: 'Other modalities' } },
];

const CHILDREN = [
  makeChild('head-132-41', 'cold, from', { category: 'aggravation', remedyCount: 100 }),
  makeChild('head-132-42', 'motion, from', { category: 'aggravation', remedyCount: 90 }),
  makeChild('head-132-33', 'morning', { category: 'time', remedyCount: 80, bn: 'সকাল', childCount: 2 }),
  makeChild('head-132-34', 'night', { category: 'time', remedyCount: 70, bn: 'রাত' }),
  makeChild('head-132-35', 'evening', { category: 'time', remedyCount: 60, bn: 'সন্ধ্যা' }),
  makeChild('head-132-36', 'noon', { category: 'time', remedyCount: 50, bn: 'দুপুর' }),
  makeChild('head-132-37', 'forenoon', { category: 'time', remedyCount: 40, bn: 'পূর্বাহ্ন' }),
  makeChild('head-132-38', 'afternoon', { category: 'time', remedyCount: 30, bn: 'বিকেল' }),
  makeChild('head-132-39', 'daytime', { category: 'time', remedyCount: 20, bn: 'দিন' }),
  makeChild('head-132-40', 'waking', { category: 'time', remedyCount: 10, bn: 'জাগা' }),
];

function makeRubric(overrides = {}) {
  return {
    id: 'head-132-32',
    chapterId: 'head',
    depth: 0,
    path: ['HEAD', 'PAIN, headache in general'],
    text: 'PAIN, headache in general',
    page: 132,
    sourceUrl: 'http://homeoint.org/books/kentrep/kent0132.htm#P132',
    parentId: null,
    remedies: [
      { abbr: 'Puls.', grade: 1 },
      { abbr: 'Acon.', grade: 3 },
      { abbr: 'Bell.', grade: 2 },
    ],
    ...overrides,
  };
}

function makeDetail(overrides = {}) {
  return {
    chapter: { id: 'head', name: 'Head' },
    rubric: makeRubric(),
    parent: null,
    children: {
      items: CHILDREN,
      total: 12,
      limit: 24,
      offset: 0,
      hasMore: true,
    },
    questions: {
      items: [
        {
          id: 'time',
          label: { bn: 'সময়', en: 'Time of day' },
          text: { bn: 'কখন বেশি হয় — সকাল (morning)?', en: 'When does it worsen — morning?' },
          options: [{ text: 'morning', bn: 'সকাল' }],
          matchedCount: 1,
        },
        {
          id: 'aggravation',
          label: { bn: 'বৃদ্ধি', en: 'Aggravation' },
          text: { bn: 'কী করলে বাড়ে — cold, from?', en: 'What makes it worse — cold, from?' },
          options: [{ text: 'cold, from', bn: null }],
          matchedCount: 1,
        },
      ],
      generic: [
        { id: 'onset', text: { bn: 'লক্ষণ প্রথম কখন শুরু হয়েছিল?', en: 'When did the symptom first start?' } },
        { id: 'duration', text: { bn: 'প্রতিবার কতক্ষণ থাকে?', en: 'How long does each episode last?' } },
      ],
      genericLabel: { bn: 'সাধারণ প্রশ্ন', en: 'General question' },
    },
    categories: CATEGORIES,
    ...overrides,
  };
}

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
  globalThis.fetch = async (url, init) => {
    calls += 1;
    urls.push(String(url));
    if (init && init.signal && init.signal.aborted) {
      const error = new Error('aborted');
      error.name = 'AbortError';
      throw error;
    }
    return handler(String(url), calls);
  };
  try {
    await run(urls);
  } finally {
    globalThis.fetch = original;
  }
}

function wait(ms = 20) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('Clarify view loads state, header, grouped sorted chips, show-more and questions', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const sample = makeRubric();
  const store = createStore(initialState({ selectedRubric: sample, selectedRubricId: sample.id }));
  const detail = makeDetail();

  await withMockFetch(
    (url) => {
      assert.match(url, /^\/api\/rubric\/head-132-32\?childrenLimit=24$/);
      return okJson(detail);
    },
    async () => {
      const view = mountClarifyView({ container, store, navigate: () => {} });
      assert.equal(container.querySelector('.state-title').textContent, 'রুব্রিক ও মোডালিটি লোড হচ্ছে…');
      assert.equal(container.querySelector('.selected-rubric').querySelector('.rubric-text').textContent, sample.text);
      await wait();

      const active = container.querySelector('.selected-rubric');
      assert.match(active.textContent, /HEAD/);
      assert.match(active.textContent, /PAIN, headache in general/);
      assert.match(active.textContent, /মাথা — Head/);
      assert.match(active.textContent, /পৃষ্ঠা 132/);
      const source = active.querySelector('.source-link');
      assert.equal(source.getAttribute('href'), sample.sourceUrl);
      assert.equal(source.getAttribute('rel'), 'noopener noreferrer');
      assert.equal(source.getAttribute('target'), '_blank');
      assert.equal(container.querySelector('.clarify-clear-btn').getAttribute('aria-label'), 'নির্বাচিত রুব্রিক মুছুন');

      assert.equal(container.querySelector('.clarify-modalities-count').textContent, 'দেখানো হচ্ছে 10 / 12টি উপ-রুব্রিক');
      const groups = container.querySelectorAll('.modality-group');
      assert.equal(groups.length, 2);
      const titles = groups.map((group) => group.querySelector('.modality-group-title').textContent);
      assert.deepEqual(titles, ['সময়', 'বৃদ্ধি']);
      const firstToggle = groups[0].querySelector('.modality-group-toggle');
      assert.equal(firstToggle.getAttribute('aria-expanded'), 'true');
      assert.equal(firstToggle.getAttribute('aria-controls'), 'clarify-group-time');
      const firstBody = groups[0].querySelector('.modality-group-body');
      assert.equal(firstBody.hidden, false);

      // Time group has 8 children but previews 6, with a local show-more button.
      let timeChips = groups[0].querySelectorAll('.modality-chip');
      assert.equal(timeChips.length, 6);
      assert.equal(timeChips[0].querySelector('.modality-chip-label').textContent, 'সকাল');
      assert.equal(timeChips[0].querySelector('.modality-chip-en').textContent, 'morning');
      assert.equal(timeChips[0].querySelector('.modality-chip-count').textContent, '80');
      assert.equal(timeChips[0].getAttribute('aria-pressed'), 'false');
      assert.match(timeChips[0].getAttribute('aria-label'), /morning — 80টি রেমিডি/);
      const groupMore = groups[0].querySelector('.group-more');
      assert.equal(groupMore.textContent, 'আরও 2টি দেখান');
      groupMore.dispatch('click');
      timeChips = container.querySelectorAll('.modality-group')[0].querySelectorAll('.modality-chip');
      assert.equal(timeChips.length, 8);

      // Collapse and re-expand the first group.
      container.querySelectorAll('.modality-group')[0].querySelector('.modality-group-toggle').dispatch('click');
      let firstBodyAfter = container.querySelectorAll('.modality-group')[0].querySelector('.modality-group-body');
      assert.equal(firstBodyAfter.hidden, true);
      assert.equal(
        container.querySelectorAll('.modality-group')[0].querySelector('.modality-group-toggle').getAttribute('aria-expanded'),
        'false',
      );
      container.querySelectorAll('.modality-group')[0].querySelector('.modality-group-toggle').dispatch('click');
      firstBodyAfter = container.querySelectorAll('.modality-group')[0].querySelector('.modality-group-body');
      assert.equal(firstBodyAfter.hidden, false);

      const questionCards = container.querySelectorAll('.question-card');
      assert.equal(questionCards.length, 2);
      assert.equal(questionCards[0].querySelector('.question-category').textContent, 'সময়');
      assert.equal(questionCards[0].querySelector('.question-text').textContent, 'কখন বেশি হয় — সকাল (morning)?');
      assert.match(container.querySelector('.clarify-questions').textContent, /রোগ নির্ণয় বা চিকিৎসা পরামর্শ নয়/);
      const generic = container.querySelectorAll('.generic-question');
      assert.equal(generic.length, 2);
      assert.equal(generic[0].textContent, 'লক্ষণ প্রথম কখন শুরু হয়েছিল?');

      // Language switch rerenders questions in English without refetching.
      store.set({ language: 'en' });
      assert.equal(container.querySelector('h2').textContent, 'Clarify a rubric');
      assert.equal(container.querySelector('.question-text').textContent, 'When does it worsen — morning?');
      assert.equal(container.querySelector('.generic-question').textContent, 'When did the symptom first start?');
      assert.equal(container.querySelector('.modality-chip-label').textContent, 'morning');
      assert.equal(container.querySelector('.modality-chip-en'), null);
      view.destroy();
    },
  );
});

test('Clarify chip loads sub-rubric remedies, adds to case and drills into children', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const sample = makeRubric();
  const store = createStore(initialState({ selectedRubric: sample, selectedRubricId: sample.id }));
  const detail = makeDetail();
  const childRubric = makeRubric({
    id: 'head-132-33',
    depth: 1,
    parentId: 'head-132-32',
    path: ['HEAD', 'PAIN, headache in general', 'morning'],
    text: 'morning',
    page: 132,
    remedies: [
      { abbr: 'Bell.', grade: 2 },
      { abbr: 'Acon.', grade: 3 },
      { abbr: 'Puls.', grade: 1 },
    ],
  });
  const childDetail = makeDetail({
    rubric: childRubric,
    parent: { ...sample },
    children: {
      items: [
        makeChild('head-132-43', 'forenoon', { remedyCount: 2, category: 'time' }),
      ],
      total: 2,
      limit: 1,
      offset: 0,
      hasMore: true,
    },
  });
  const childActiveDetail = makeDetail({
    rubric: childRubric,
    parent: { ...sample },
    children: { items: [], total: 2, limit: 24, offset: 0, hasMore: false },
    questions: { items: [], generic: [], genericLabel: { bn: 'সাধারণ প্রশ্ন', en: 'General question' } },
  });
  const selections = [];
  const added = [];

  await withMockFetch(
    (url) => {
      if (url === '/api/rubric/head-132-32?childrenLimit=24') return okJson(detail);
      if (url === '/api/rubric/head-132-33?childrenLimit=1') return okJson(childDetail);
      if (url === '/api/rubric/head-132-33?childrenLimit=24') return okJson(childActiveDetail);
      throw new Error(`unexpected ${url}`);
    },
    async (urls) => {
      const view = mountClarifyView({
        container,
        store,
        navigate: () => {},
        addToBasket: (rubric) => {
          added.push(rubric.id);
          store.set({ basket: [...store.get().basket, rubric.id] });
        },
        selectRubric: (rubric) => {
          selections.push(rubric?.id ?? null);
          store.set({
            selectedRubric: rubric,
            selectedRubricId: rubric?.id ?? null,
          });
        },
      });
      await wait();
      const chip = container.querySelectorAll('.modality-chip').find((node) => node.textContent.includes('morning'));
      assert.ok(chip);
      chip.dispatch('click');
      assert.equal(container.querySelector('.field-status').textContent, 'উপ-রুব্রিকের রেমিডি লোড হচ্ছে…');
      await wait();

      assert.equal(container.querySelector('.child-detail').querySelector('.child-detail-title').textContent, 'morning');
      assert.equal(container.querySelector('.child-detail').querySelector('.child-detail-gloss').textContent, 'সকাল');
      const badges = container.querySelector('.child-detail').querySelectorAll('.remedy-badge');
      assert.deepEqual(
        badges.map((badge) => badge.querySelector('.remedy-abbr').textContent),
        ['Acon.', 'Bell.', 'Puls.'],
      );
      assert.equal(container.querySelector('.child-detail').querySelector('.remedy-count').textContent, '3টি');
      assert.match(container.querySelector('.child-detail').textContent, /পৃষ্ঠা 132/);
      const addButton = container.querySelector('.child-detail').querySelector('.add-btn');
      assert.equal(addButton.textContent, '+ কেসে যোগ করুন');
      addButton.dispatch('click');
      assert.deepEqual(added, ['head-132-33']);
      assert.deepEqual(store.get().basket, ['head-132-33']);
      const addButtonAfter = container.querySelector('.child-detail').querySelector('.add-btn');
      assert.equal(addButtonAfter.disabled, true);
      assert.equal(addButtonAfter.textContent, 'কেসে যোগ হয়েছে');
      assert.equal(
        container.querySelectorAll('.modality-chip').find((node) => node.textContent.includes('morning')).getAttribute('aria-pressed'),
        'true',
      );

      // Selecting the active chip again closes the sub-rubric detail.
      const selectedChip = container
        .querySelectorAll('.modality-chip')
        .find((node) => node.textContent.includes('morning'));
      selectedChip.dispatch('click');
      assert.equal(container.querySelector('.child-detail'), null);
      assert.equal(
        container.querySelectorAll('.modality-chip').find((node) => node.textContent.includes('morning')).getAttribute('aria-pressed'),
        'false',
      );
      // Reopening uses the cached detail, then its close button works too.
      container
        .querySelectorAll('.modality-chip')
        .find((node) => node.textContent.includes('morning'))
        .dispatch('click');
      assert.ok(container.querySelector('.child-detail'));
      container.querySelector('.clarify-detail-close').dispatch('click');
      assert.equal(container.querySelector('.child-detail'), null);

      // Reopen and drill down to the sub-rubric's own children as the active rubric.
      container
        .querySelectorAll('.modality-chip')
        .find((node) => node.textContent.includes('morning'))
        .dispatch('click');
      const openChildren = container
        .querySelector('.child-detail')
        .querySelector('.clarify-detail-actions').querySelectorAll('button')
        .find((button) => /উপ-বিভাগ খুলুন/.test(button.textContent));
      assert.ok(openChildren);
      openChildren.dispatch('click');
      await wait();
      assert.deepEqual(selections, ['head-132-33']);
      assert.equal(store.get().selectedRubricId, 'head-132-33');
      assert.ok(urls.includes('/api/rubric/head-132-33?childrenLimit=24'));
      assert.equal(container.querySelector('.selected-rubric').querySelector('.rubric-text').textContent, 'morning');
      assert.match(container.querySelector('.selected-rubric').textContent, /উপরের রুব্রিক: PAIN, headache in general/);
      assert.equal(container.querySelector('.child-detail'), null);

      // The parent link selects the parent rubric again.
      const parentButton = container.querySelector('.clarify-parent-btn');
      assert.equal(parentButton.textContent, 'উপরের রুব্রিক: PAIN, headache in general');
      parentButton.dispatch('click');
      await wait();
      assert.deepEqual(selections, ['head-132-33', 'head-132-32']);
      assert.equal(store.get().selectedRubricId, 'head-132-32');
      assert.equal(container.querySelector('.selected-rubric').querySelector('.rubric-text').textContent, 'PAIN, headache in general');
      view.destroy();
    },
  );
});

test('Clarify child detail handles loading errors with retry', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const sample = makeRubric();
  const store = createStore(initialState({ selectedRubric: sample, selectedRubricId: sample.id }));
  const detail = makeDetail();
  const childDetail = makeDetail({
    rubric: makeRubric({
      id: 'head-132-33',
      depth: 1,
      parentId: 'head-132-32',
      text: 'morning',
      remedies: [{ abbr: 'Acon.', grade: 3 }],
    }),
  });

  await withMockFetch(
    (url, count) => {
      if (url === '/api/rubric/head-132-32?childrenLimit=24') return okJson(detail);
      if (url === '/api/rubric/head-132-33?childrenLimit=1') {
        if (count === 2) throw new Error('offline');
        return okJson(childDetail);
      }
      throw new Error(`unexpected ${url}`);
    },
    async () => {
      const view = mountClarifyView({ container, store, navigate: () => {} });
      await wait();
      const chip = container.querySelectorAll('.modality-chip').find((node) => node.textContent.includes('morning'));
      chip.dispatch('click');
      await wait();
      assert.equal(container.querySelector('.state-title').textContent, 'উপ-রুব্রিক লোড হয়নি');
      const retry = container.querySelector('.child-detail').querySelector('.state-actions').querySelector('button');
      assert.match(retry.textContent, /আবার চেষ্টা করুন/);
      retry.dispatch('click');
      await wait();
      assert.equal(container.querySelector('.child-detail').querySelector('.child-detail-title').textContent, 'morning');
      view.destroy();
    },
  );
});

test('Clarify load-more children appends the next page and retries after an error', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const sample = makeRubric();
  const store = createStore(initialState({ selectedRubric: sample, selectedRubricId: sample.id }));
  const detail = makeDetail();
  const extra = [
    makeChild('head-132-43', 'cold air', { category: 'aggravation', remedyCount: 4 }),
    makeChild('head-132-44', 'riding', { category: 'other', remedyCount: 2 }),
  ];

  await withMockFetch(
    (url) => {
      if (url === '/api/rubric/head-132-32?childrenLimit=24') return okJson(detail);
      if (url === '/api/rubric/head-132-32?childrenLimit=24&childrenOffset=10') {
        return okJson(
          makeDetail({
            children: {
              items: extra,
              total: 12,
              limit: 24,
              offset: 10,
              hasMore: false,
            },
          }),
        );
      }
      throw new Error(`unexpected ${url}`);
    },
    async (urls) => {
      const view = mountClarifyView({ container, store, navigate: () => {} });
      await wait();
      const moreButton = container.querySelector('.clarify-load-more').querySelector('button');
      assert.match(moreButton.textContent, /আরও 2টি উপ-রুব্রিক লোড করুন/);
      assert.equal(container.querySelectorAll('.modality-chip').length, 8);
      moreButton.dispatch('click');
      await wait(40);
      assert.ok(urls.includes('/api/rubric/head-132-32?childrenLimit=24&childrenOffset=10'));
      assert.equal(container.querySelector('.clarify-load-more'), null);
      assert.equal(container.querySelector('.clarify-modalities-count').textContent, 'দেখানো হচ্ছে 12 / 12টি উপ-রুব্রিক');
      assert.equal(container.querySelectorAll('.modality-chip').length, 10);
      view.destroy();
    },
  );

  const retryContainer = document.createElement('section');
  const retryStore = createStore(initialState({ selectedRubric: sample, selectedRubricId: sample.id }));
  let attempts = 0;
  await withMockFetch(
    (url) => {
      if (url === '/api/rubric/head-132-32?childrenLimit=24') return okJson(detail);
      if (url === '/api/rubric/head-132-32?childrenLimit=24&childrenOffset=10') {
        attempts += 1;
        if (attempts === 1) throw new Error('offline');
        return okJson(
          makeDetail({
            children: { items: extra, total: 12, limit: 24, offset: 10, hasMore: false },
          }),
        );
      }
      throw new Error(`unexpected ${url}`);
    },
    async () => {
      const view = mountClarifyView({ container: retryContainer, store: retryStore, navigate: () => {} });
      await wait();
      retryContainer.querySelector('.clarify-load-more').querySelector('button').dispatch('click');
      await wait();
      assert.equal(
        retryContainer.querySelector('.clarify-load-more').querySelector('.field-status').textContent,
        'আরও উপ-রুব্রিক লোড হয়নি। আবার চেষ্টা করুন।',
      );
      retryContainer.querySelector('.clarify-load-more').querySelector('button').dispatch('click');
      await wait(40);
      assert.equal(retryContainer.querySelector('.clarify-load-more'), null);
      assert.equal(retryContainer.querySelector('.clarify-modalities-count').textContent, 'দেখানো হচ্ছে 12 / 12টি উপ-রুব্রিক');
      view.destroy();
    },
  );
});

test('Clarify active load error shows retry and recovers; invalid payload also errors', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const sample = makeRubric();
  const store = createStore(initialState({ selectedRubric: sample, selectedRubricId: sample.id }));
  let count = 0;

  await withMockFetch(
    (url) => {
      assert.equal(url, '/api/rubric/head-132-32?childrenLimit=24');
      count += 1;
      if (count === 1) throw new Error('offline');
      return okJson(makeDetail());
    },
    async () => {
      const view = mountClarifyView({ container, store, navigate: () => {} });
      await wait();
      assert.equal(container.querySelector('.state-title').textContent, 'রুব্রিক লোড হয়নি');
      const retry = container.querySelector('.state-actions').querySelector('button');
      assert.match(retry.textContent, /আবার চেষ্টা করুন/);
      retry.dispatch('click');
      assert.equal(container.querySelector('.state-title').textContent, 'রুব্রিক ও মোডালিটি লোড হচ্ছে…');
      await wait();
      assert.equal(container.querySelectorAll('.modality-group').length, 2);
      view.destroy();
    },
  );

  const invalidContainer = document.createElement('section');
  const invalidStore = createStore(initialState({ selectedRubric: sample, selectedRubricId: sample.id }));
  await withMockFetch(
    () => okJson({ rubric: { id: 'head-132-32' } }),
    async () => {
      const view = mountClarifyView({ container: invalidContainer, store: invalidStore, navigate: () => {} });
      await wait();
      assert.equal(invalidContainer.querySelector('.state-title').textContent, 'রুব্রিক লোড হয়নি');
      view.destroy();
    },
  );
});

test('Clarify leaf rubric shows no modality state and generic questions in both languages', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const sample = makeRubric({ id: 'mind-1-01', chapterId: 'mind', text: 'MIND', path: ['MIND'], page: 1 });
  const store = createStore(initialState({ selectedRubric: sample, selectedRubricId: sample.id }));
  const leaf = makeDetail({
    rubric: sample,
    chapter: { id: 'mind', name: 'Mind' },
    children: { items: [], total: 0, limit: 24, offset: 0, hasMore: false },
    questions: {
      items: [],
      generic: [
        { id: 'onset', text: { bn: 'লক্ষণ প্রথম কখন শুরু হয়েছিল?', en: 'When did the symptom first start?' } },
        { id: 'duration', text: { bn: 'প্রতিবার কতক্ষণ থাকে?', en: 'How long does each episode last?' } },
        { id: 'better-worse', text: { bn: 'কী করলে বাড়ে বা কমে?', en: 'What makes it better or worse?' } },
      ],
      genericLabel: { bn: 'সাধারণ প্রশ্ন', en: 'General question' },
    },
  });

  await withMockFetch(
    (url) => {
      assert.match(url, /^\/api\/rubric\/mind-1-01\?childrenLimit=24$/);
      return okJson(leaf);
    },
    async (urls) => {
      const view = mountClarifyView({ container, store, navigate: () => {} });
      await wait();
      assert.equal(container.querySelector('.state-title').textContent, 'এই রুব্রিকে উপ-রুব্রিক নেই');
      assert.equal(container.querySelector('.clarify-questions').querySelector('.question-card'), null);
      assert.match(container.querySelector('.clarify-questions').textContent, /মোডালিটি-ভিত্তিক প্রশ্ন নেই/);
      assert.equal(container.querySelectorAll('.generic-question').length, 3);
      assert.equal(container.querySelector('.generic-questions-heading').textContent, 'সাধারণ প্রশ্ন');

      store.set({ language: 'en' });
      assert.equal(container.querySelector('.state-title').textContent, 'No sub-rubrics for this rubric');
      assert.equal(container.querySelectorAll('.generic-question')[0].textContent, 'When did the symptom first start?');
      assert.equal(container.querySelector('.generic-questions-heading').textContent, 'General questions');
      assert.equal(urls.length, 1, 'language change must not refetch');
      view.destroy();
    },
  );
});

test('Clarify clear button empties selection and back button navigates to Search', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const sample = makeRubric();
  const store = createStore(initialState({ selectedRubric: sample, selectedRubricId: sample.id }));
  const selections = [];
  const navigated = [];

  await withMockFetch(
    () => okJson(makeDetail()),
    async () => {
      const view = mountClarifyView({
        container,
        store,
        navigate: (tab) => navigated.push(tab),
        selectRubric: (rubric) => {
          selections.push(rubric?.id ?? null);
          store.set({ selectedRubric: rubric, selectedRubricId: rubric?.id ?? null });
        },
      });
      await wait();
      container.querySelector('.clarify-clear-btn').dispatch('click');
      assert.deepEqual(selections, [null]);
      assert.equal(store.get().selectedRubric, null);
      assert.equal(store.get().selectedRubricId, null);
      assert.equal(container.querySelector('.state-title').textContent, 'কোনো রুব্রিক নির্বাচিত হয়নি');
      container.querySelector('.state-actions').querySelector('button').dispatch('click');
      assert.deepEqual(navigated, ['search']);
      view.destroy();
    },
  );
});

test('Clarify renders hostile child/option text safely and rejects unsafe source links', async () => {
  const document = installFakeDom();
  const container = document.createElement('section');
  const hostile = '<img src=x onerror=alert(1)>';
  const sample = makeRubric({
    text: hostile,
    path: ['HEAD', hostile],
    sourceUrl: 'javascript:alert(1)',
  });
  const store = createStore(initialState({ selectedRubric: sample, selectedRubricId: sample.id }));
  const detail = makeDetail({
    rubric: sample,
    children: {
      items: [makeChild('head-132-33', hostile, { category: 'time', remedyCount: 9, bn: hostile })],
      total: 1,
      limit: 24,
      offset: 0,
      hasMore: false,
    },
    questions: {
      items: [
        {
          id: 'time',
          label: { bn: 'সময়', en: 'Time of day' },
          text: { bn: `কখন — ${hostile}?`, en: `When — ${hostile}?` },
          options: [{ text: hostile, bn: null }],
          matchedCount: 1,
        },
      ],
      generic: [{ id: 'onset', text: { bn: hostile, en: hostile } }],
      genericLabel: { bn: 'সাধারণ প্রশ্ন', en: 'General question' },
    },
  });

  await withMockFetch(
    () => okJson(detail),
    async () => {
      const view = mountClarifyView({ container, store, navigate: () => {} });
      await wait();
      assert.equal(container.querySelectorAll('img').length, 0);
      assert.equal(container.querySelector('.source-link'), null);
      assert.match(container.querySelector('.clarify-active').textContent, /উৎস লিংক নেই/);
      assert.equal(container.querySelector('.rubric-text').textContent, hostile);
      assert.equal(container.querySelector('.modality-chip-label').textContent, hostile);
      assert.equal(container.querySelector('.question-text').textContent, `কখন — ${hostile}?`);
      view.destroy();
    },
  );
});

