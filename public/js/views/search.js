// @ts-check
/** Search tab: bilingual query, filters, translated terms, result cards. */
import { el, replaceChildren } from '../dom.js';
import { chapterLabel, quickQueries, t } from '../i18n.js';
import { searchRubrics, fetchChapters } from '../api.js';
import { createRubricCard } from '../components/rubric-card.js';
import { createRemedyBadge } from '../components/remedy-badge.js';
import { createStateCard } from '../components/state-card.js';
import { icon } from '../components/icons.js';

const LIMIT_OPTIONS = [10, 20, 50, 100];
const MAX_LIMIT = 100;
const DEBOUNCE_MS = 250;
const SKELETON_COUNT = 3;

/**
 * @param {{
 *   container: HTMLElement,
 *   store: any,
 *   addToBasket: (rubric: any) => void,
 *   clarifyRubric: (rubric: any) => void,
 * }} options
 */
export function mountSearchView({ container, store, addToBasket, clarifyRubric }) {
  let chapters = [];
  let chaptersStatus = 'idle';
  let updatingChapters = false;

  let activeController = null;
  let debounceTimer = null;
  let composing = false;
  let pendingInputValue = String(store.get().query ?? '');

  /** @type {Map<string, { syncAdded: (added: boolean) => void }>} */
  const cards = new Map();

  /** @type {any} */
  let shell = null;

  function buildShell() {
    const lang = store.get().language;
    const currentChapter = store.get().chapter ?? 'all';
    const currentLimit = store.get().limit ?? 20;
    pendingInputValue = shell?.input ? shell.input.value : pendingInputValue;

    const searchInput = el('input', {
      type: 'search',
      id: 'search-query',
      name: 'q',
      class: 'search-input',
      value: pendingInputValue,
      placeholder: t(lang, 'search.placeholder'),
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      enterkeyhint: 'search',
      maxlength: '200',
    });

    const submitButton = el(
      'button',
      { type: 'submit', class: 'btn btn-primary search-submit' },
      icon('search'),
      t(lang, 'search.submit'),
    );

    const form = el(
      'form',
      { class: 'search-form', role: 'search', novalidate: true },
      el(
        'div',
        { class: 'search-field' },
        icon('search', 'search-field-icon'),
        el('label', { class: 'sr-only', for: 'search-query', text: t(lang, 'search.inputLabel') }),
        searchInput,
      ),
      submitButton,
    );

    const quickRow = el(
      'div',
      { class: 'quick-row' },
      el('span', { class: 'quick-label', text: t(lang, 'quick.label') }),
      ...quickQueries(lang).map((query) =>
        el('button', {
          type: 'button',
          class: 'chip-button',
          text: query,
          onClick: () => {
            searchInput.value = query;
            pendingInputValue = query;
            runSearch(query);
          },
        }),
      ),
    );

    const heroIntro = el(
      'section',
      { class: 'search-hero', 'aria-labelledby': 'search-heading' },
      el(
        'div',
        { class: 'search-intro' },
        el('h2', { id: 'search-heading', text: t(lang, 'search.heading') }),
        el('p', { text: t(lang, 'search.intro') }),
      ),
    );
    const formWrap = el('div', { class: 'search-form-wrap' }, form);

    const chapterSelect = el('select', { id: 'search-chapter', class: 'select', name: 'chapter' });
    const limitSelect = el('select', { id: 'search-limit', class: 'select', name: 'limit' });
    for (const option of LIMIT_OPTIONS) {
      limitSelect.append(
        el('option', {
          value: String(option),
          text: t(lang, 'filters.limitOption', { count: option }),
        }),
      );
    }
    limitSelect.value = String(currentLimit);

    const chapterStatus = el('div', { class: 'chapter-status', 'aria-live': 'polite' });

    const filtersCard = el(
      'section',
      { class: 'rail-card', 'aria-labelledby': 'search-filters-heading' },
      el(
        'h3',
        { id: 'search-filters-heading', class: 'rail-heading' },
        icon('filter'),
        t(lang, 'filters.heading'),
      ),
      el(
        'div',
        { class: 'field' },
        el('label', { for: 'search-chapter', text: t(lang, 'filters.chapter') }),
        el('div', { class: 'select-wrap' }, chapterSelect, icon('chevronDown')),
        chapterStatus,
      ),
      el(
        'div',
        { class: 'field' },
        el('label', { for: 'search-limit', text: t(lang, 'filters.limit') }),
        el('div', { class: 'select-wrap' }, limitSelect, icon('chevronDown')),
      ),
    );

    const translationBody = el('div', { class: 'translation-body' });
    const translationCard = el(
      'section',
      { class: 'rail-card', 'aria-labelledby': 'translation-heading' },
      el(
        'h3',
        { id: 'translation-heading', class: 'rail-heading' },
        icon('translate'),
        t(lang, 'translation.heading'),
      ),
      translationBody,
    );

    const legendRows = [1, 2, 3].map((grade) =>
      el(
        'div',
        { class: 'legend-row' },
        createRemedyBadge({ abbr: 'Acon.', grade }, lang),
        el('span', { class: 'legend-desc', text: t(lang, `legend.grade${grade}`) }),
      ),
    );
    const legendCard = el(
      'section',
      { class: 'rail-card', 'aria-labelledby': 'legend-heading' },
      el('h3', { id: 'legend-heading', class: 'rail-heading' }, t(lang, 'legend.heading')),
      el('div', { class: 'grade-legend' }, legendRows),
    );

    const rail = el(
      'aside',
      { class: 'search-rail' },
      el('div', { class: 'rail-stack' }, filtersCard, translationCard, legendCard),
    );

    const resultsCount = el('p', { class: 'results-count', role: 'status', 'aria-live': 'polite' });
    const resultsQuery = el('p', { class: 'results-query' });
    const resultsHeader = el('div', { class: 'results-header' }, resultsCount, resultsQuery);
    const resultsBody = el('div', { class: 'results-body' });
    const resultsRegion = el(
      'section',
      { class: 'results-region', 'aria-label': t(lang, 'results.regionLabel') },
      resultsHeader,
      resultsBody,
    );

    const root = el(
      'div',
      { class: 'search-view' },
      heroIntro,
      formWrap,
      quickRow,
      el('div', { class: 'search-layout' }, rail, resultsRegion),
    );
    replaceChildren(container, root);

    shell = {
      lang,
      input: searchInput,
      chapterSelect,
      chapterStatus,
      limitSelect,
      translationBody,
      resultsCount,
      resultsQuery,
      resultsHeader,
      resultsBody,
    };

    searchInput.addEventListener('compositionstart', () => {
      composing = true;
    });
    searchInput.addEventListener('compositionend', () => {
      composing = false;
      scheduleSearch();
    });
    searchInput.addEventListener('input', () => {
      pendingInputValue = searchInput.value;
      if (composing) return;
      if (!searchInput.value.trim()) {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = null;
        runSearch('');
        return;
      }
      scheduleSearch();
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = null;
      const query = searchInput.value;
      pendingInputValue = query;
      if (!query.trim()) {
        searchInput.focus();
        return;
      }
      runSearch(query);
    });
    chapterSelect.addEventListener('change', () => {
      const chapter = chapterSelect.value || 'all';
      const live = searchInput.value.trim() ? searchInput.value : store.get().query ?? '';
      if (live.trim()) runSearch(live, { chapter });
      else store.set({ chapter });
    });
    limitSelect.addEventListener('change', () => {
      const limit = Number(limitSelect.value) || 20;
      const live = searchInput.value.trim() ? searchInput.value : store.get().query ?? '';
      if (live.trim()) runSearch(live, { limit });
      else store.set({ limit });
    });

    renderChapterOptions();
    renderTranslation();
    renderResults();
    syncBasket();
  }

  function currentValues() {
    return { lang: store.get().language, chapter: store.get().chapter ?? 'all' };
  }

  function renderChapterOptions() {
    if (!shell) return;
    const { lang, chapter } = currentValues();
    const select = shell.chapterSelect;
    if (chaptersStatus === 'success') {
      const options = [
        el('option', { value: 'all', text: t(lang, 'filters.allChapters') }),
        ...chapters.map((item) =>
          el('option', {
            value: item.id,
            text: chapterLabel(lang, item.id, item.name ?? item.id),
          }),
        ),
      ];
      replaceChildren(select, options);
      select.disabled = false;
      const valid = chapter === 'all' || chapters.some((item) => item.id === chapter);
      select.value = valid ? chapter : 'all';
    } else {
      select.disabled = true;
      replaceChildren(select, el('option', { value: chapter, text: t(lang, 'filters.allChapters') }));
    }

    if (chaptersStatus === 'loading' || chaptersStatus === 'idle') {
      replaceChildren(
        shell.chapterStatus,
        el('p', { class: 'field-status', text: t(lang, 'filters.chaptersLoading') }),
      );
    } else if (chaptersStatus === 'error') {
      replaceChildren(
        shell.chapterStatus,
        el('p', { class: 'field-status error', text: t(lang, 'filters.chaptersError') }),
        el('button', {
          type: 'button',
          class: 'btn-link chapter-retry',
          text: t(lang, 'filters.retry'),
          onClick: loadChapters,
        }),
      );
    } else {
      replaceChildren(shell.chapterStatus);
    }
  }

  async function loadChapters() {
    if (updatingChapters) return;
    updatingChapters = true;
    chaptersStatus = 'loading';
    renderChapterOptions();
    try {
      const data = await fetchChapters();
      chapters = Array.isArray(data.chapters) ? data.chapters : [];
      chaptersStatus = 'success';
    } catch {
      chapters = [];
      chaptersStatus = 'error';
    } finally {
      updatingChapters = false;
    }
    renderChapterOptions();
  }

  function renderTranslation() {
    if (!shell) return;
    const { lang } = currentValues();
    const translated = store.get().translated;
    const body = shell.translationBody;
    if (!translated) {
      replaceChildren(
        body,
        el('p', { class: 'term-summary-empty', text: t(lang, 'translation.empty') }),
      );
      return;
    }
    const terms = Array.isArray(translated.englishTerms)
      ? translated.englishTerms.filter((term) => typeof term === 'string')
      : [];
    const unmatched = Array.isArray(translated.unmatched)
      ? translated.unmatched.filter((term) => typeof term === 'string')
      : [];
    replaceChildren(body);
    if (terms.length) {
      body.append(
        el(
          'div',
          { class: 'term-chips' },
          terms.map((term) => el('span', { class: 'term-chip', lang: 'en', text: term })),
        ),
      );
    } else if (!unmatched.length) {
      body.append(el('p', { class: 'term-summary-empty', text: t(lang, 'translation.empty') }));
    }
    if (unmatched.length) {
      body.append(
        el(
          'div',
          { class: 'warning-box' },
          el('p', { text: t(lang, 'translation.unmatched') }),
          el(
            'div',
            { class: 'term-chips' },
            unmatched.map((term) => el('span', { class: 'term-chip', text: term })),
          ),
        ),
      );
    }
  }

  function createSkeletonCard() {
    return el(
      'div',
      { class: 'skeleton-card', 'aria-hidden': 'true' },
      el(
        'div',
        { class: 'skeleton-top' },
        el(
          'div',
          { class: 'skeleton-lines' },
          el('div', { class: 'skeleton-shimmer skeleton-line-sm' }),
          el('div', { class: 'skeleton-shimmer skeleton-line-lg' }),
        ),
        el('div', { class: 'skeleton-shimmer skeleton-ring' }),
      ),
      el(
        'div',
        { class: 'skeleton-chips' },
        Array.from({ length: 5 }, () => el('div', { class: 'skeleton-shimmer skeleton-chip' })),
      ),
      el(
        'div',
        { class: 'skeleton-actions' },
        el('div', { class: 'skeleton-shimmer skeleton-button' }),
        el('div', { class: 'skeleton-shimmer skeleton-button' }),
      ),
    );
  }

  function renderResults() {
    if (!shell) return;
    const state = store.get();
    const { lang } = currentValues();
    const status = state.searchStatus ?? 'idle';
    const results = Array.isArray(state.results) ? state.results : [];
    const total = Number.isFinite(state.total) ? state.total : 0;
    const query = String(state.query ?? '');
    const limitValue = String(state.limit ?? 20);
    if (LIMIT_OPTIONS.includes(Number(limitValue)) && shell.limitSelect.value !== limitValue) {
      shell.limitSelect.value = limitValue;
    }
    cards.clear();

    if (status === 'idle' || (!query && status !== 'error')) {
      shell.resultsHeader.hidden = true;
      shell.resultsBody.setAttribute('aria-busy', 'false');
      replaceChildren(
        shell.resultsBody,
        createStateCard({
          iconName: 'bookOpen',
          title: t(lang, 'results.initialTitle'),
          text: t(lang, 'results.initialText'),
        }),
      );
      return;
    }

    if (status === 'error') {
      shell.resultsHeader.hidden = true;
      shell.resultsBody.setAttribute('aria-busy', 'false');
      replaceChildren(
        shell.resultsBody,
        createStateCard({
          iconName: 'alertCircle',
          title: t(lang, 'results.errorTitle'),
          text: t(lang, 'results.errorText'),
          actions: [
            el(
              'button',
              {
                type: 'button',
                class: 'btn btn-primary',
                onClick: () => runSearch(store.get().query || pendingInputValue),
              },
              icon('retry'),
              t(lang, 'results.retry'),
            ),
          ],
        }),
      );
      return;
    }

    if (status === 'loading' && results.length === 0) {
      shell.resultsHeader.hidden = false;
      shell.resultsCount.textContent = t(lang, 'search.searching');
      shell.resultsQuery.textContent = query ? t(lang, 'results.query', { query }) : '';
      shell.resultsBody.setAttribute('aria-busy', 'true');
      replaceChildren(
        shell.resultsBody,
        Array.from({ length: SKELETON_COUNT }, () => createSkeletonCard()),
      );
      return;
    }

    shell.resultsHeader.hidden = false;
    shell.resultsCount.textContent =
      status === 'loading' ? t(lang, 'search.searching') : t(lang, 'results.count', { count: total });
    shell.resultsQuery.textContent = query ? t(lang, 'results.query', { query }) : '';
    shell.resultsBody.setAttribute('aria-busy', status === 'loading' ? 'true' : 'false');

    if (status === 'success' && results.length === 0) {
      replaceChildren(
        shell.resultsBody,
        createStateCard({
          iconName: 'inbox',
          title: t(lang, 'results.emptyTitle'),
          text: t(lang, 'results.emptyText'),
        }),
      );
      return;
    }

    const list = el('ul', { class: 'result-list' });
    for (const rubric of results) {
      const card = createRubricCard({
        rubric,
        lang,
        added: Array.isArray(state.basket) && state.basket.includes(rubric.id),
        onAdd: addToBasket,
        onClarify: clarifyRubric,
      });
      cards.set(String(rubric.id), card);
      list.append(el('li', {}, card.element));
    }
    replaceChildren(shell.resultsBody, list);

    if (status === 'loading') {
      shell.resultsBody.append(
        el(
          'div',
          { class: 'load-more-row' },
          el('button', { type: 'button', class: 'btn btn-secondary', disabled: true, text: t(lang, 'search.searching') }),
        ),
      );
      return;
    }

    if (results.length < total) {
      if (Number(state.limit) < MAX_LIMIT) {
        const nextLimit = LIMIT_OPTIONS.find((value) => value > Number(state.limit)) ?? MAX_LIMIT;
        const moreCount = Math.max(0, Math.min(nextLimit, total) - results.length);
        if (moreCount > 0) {
          shell.resultsBody.append(
            el(
              'div',
              { class: 'load-more-row' },
              el('button', {
                type: 'button',
                class: 'btn btn-secondary',
                text: t(lang, 'results.loadMoreCount', { count: moreCount }),
                onClick: () => runSearch(store.get().query, { limit: nextLimit, keepResults: true }),
              }),
            ),
          );
        }
      } else {
        shell.resultsBody.append(
          el('div', { class: 'load-more-row' }, el('p', { class: 'load-more-note', text: t(lang, 'results.maxReached') })),
        );
      }
    }
  }

  function syncBasket() {
    if (!shell) return;
    const basket = store.get().basket;
    const set = new Set(Array.isArray(basket) ? basket : []);
    for (const [id, card] of cards) card.syncAdded(set.has(id));
  }

  function scheduleSearch() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      const query = shell?.input ? shell.input.value : pendingInputValue;
      pendingInputValue = query;
      runSearch(query);
    }, DEBOUNCE_MS);
  }

  /**
   * @param {string} rawQuery
   * @param {{ keepResults?: boolean, chapter?: string, limit?: number }} [options]
   */
  async function runSearch(rawQuery, options = {}) {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (activeController) activeController.abort();
    const current = store.get();
    const query = String(rawQuery ?? '').trim();
    const chapter = options.chapter ?? current.chapter ?? 'all';
    const limit = options.limit ?? current.limit ?? 20;

    if (!query) {
      activeController = null;
      store.set({
        query: '',
        chapter,
        limit,
        searchStatus: 'idle',
        searchError: null,
        results: [],
        total: 0,
        translated: null,
      });
      return;
    }

    const controller = new AbortController();
    activeController = controller;
    store.set({
      query,
      chapter,
      limit,
      searchStatus: 'loading',
      searchError: null,
      ...(options.keepResults ? {} : { results: [], total: 0, translated: null }),
    });

    try {
      const data = await searchRubrics({ query, chapter, limit, signal: controller.signal });
      if (activeController !== controller) return;
      store.set({
        results: Array.isArray(data.results) ? data.results : [],
        total: Number.isFinite(data.total) ? data.total : 0,
        translated: data.translated ?? null,
        searchStatus: 'success',
        searchError: null,
      });
    } catch (err) {
      if (err && typeof err === 'object' && /** @type {any} */ (err).name === 'AbortError') return;
      if (activeController !== controller) return;
      store.set({
        results: [],
        total: 0,
        searchStatus: 'error',
        searchError: err && typeof err === 'object' && /** @type {any} */ (err).code ? /** @type {any} */ (err).code : 'error',
      });
    } finally {
      if (activeController === controller) activeController = null;
    }
  }

  let lastLanguage = store.get().language;
  let lastBasket = store.get().basket;
  let lastResults = store.get().results;
  let lastTotal = store.get().total;
  let lastTranslated = store.get().translated;
  let lastStatus = store.get().searchStatus;
  let lastLimit = store.get().limit;
  let lastQuery = store.get().query;

  buildShell();

  const unsubscribe = store.subscribe((state) => {
    if (state.language !== lastLanguage) {
      lastLanguage = state.language;
      buildShell();
      lastBasket = state.basket;
      lastResults = state.results;
      lastTotal = state.total;
      lastTranslated = state.translated;
      lastStatus = state.searchStatus;
      lastLimit = state.limit;
      lastQuery = state.query;
      return;
    }
    if (state.basket !== lastBasket) {
      lastBasket = state.basket;
      syncBasket();
    }
    if (
      state.translated !== lastTranslated ||
      state.searchStatus !== lastStatus ||
      state.query !== lastQuery
    ) {
      lastTranslated = state.translated;
      renderTranslation();
    }
    if (
      state.results !== lastResults ||
      state.total !== lastTotal ||
      state.searchStatus !== lastStatus ||
      state.limit !== lastLimit ||
      state.query !== lastQuery
    ) {
      lastResults = state.results;
      lastTotal = state.total;
      lastStatus = state.searchStatus;
      lastLimit = state.limit;
      lastQuery = state.query;
      renderResults();
    } else {
      lastStatus = state.searchStatus;
      lastQuery = state.query;
    }
  });

  loadChapters();

  return {
    destroy() {
      unsubscribe();
      if (activeController) activeController.abort();
      if (debounceTimer) clearTimeout(debounceTimer);
    },
  };
}
