// @ts-check
/** Case Matrix tab: basket tags, notes, filter, ranked matrix and CSV export. */
import { el, replaceChildren } from '../dom.js';
import { t } from '../i18n.js';
import { formatCount } from '../format.js';
import { fetchRubrics } from '../api.js';
import { buildMatrixCsv } from '../csv.js';
import { createStateCard } from '../components/state-card.js';
import { createMatrixTable } from '../components/matrix-table.js';
import { icon } from '../components/icons.js';

const TOP_LIMIT = 30;

/**
 * @param {{ container: HTMLElement, store: any, navigate: (tab: string) => void,
 *   removeFromBasket?: (id: string) => void, clearBasket?: () => void,
 *   updateCaseNotes?: (notes: string) => void, announce?: (message: string) => void,
 *   clarifyRubric?: (rubric: any) => void }} options
 */
export function mountMatrixView({
  container,
  store,
  navigate,
  removeFromBasket,
  clearBasket,
  updateCaseNotes,
  announce,
  clarifyRubric,
}) {
  let status = /** @type {'idle'|'loading'|'success'|'error'} */ ('idle');
  let data = /** @type {{ rubrics: any[], scoring: any } | null} */ (null);
  let errorCode = '';
  let requestToken = 0;
  let controller = /** @type {AbortController | null} */ (null);
  let filterQuery = '';
  let showAll = false;
  let confirmClear = false;
  let destroyed = false;
  const expandedPaths = new Set();
  let lastBasket = null;
  let lastLanguage = null;
  let basketHost = /** @type {HTMLElement | null} */ (null);
  let resultsHost = /** @type {HTMLElement | null} */ (null);

  function currentBasket() {
    const basket = store.get().basket;
    return Array.isArray(basket) ? basket : [];
  }

  function noteAnnounce(message) {
    if (typeof announce === 'function') announce(message);
  }

  function removeItem(id) {
    if (typeof removeFromBasket === 'function') {
      removeFromBasket(id);
      return;
    }
    const basket = currentBasket().filter((item) => item !== id);
    store.set({ basket });
  }

  function clearItems() {
    if (typeof clearBasket === 'function') {
      clearBasket();
      return;
    }
    store.set({ basket: [] });
  }

  function saveNotes(value) {
    if (typeof updateCaseNotes === 'function') {
      updateCaseNotes(value);
      return;
    }
    store.set({ caseNotes: value });
  }

  function rubricFor(id) {
    if (!data || !Array.isArray(data.rubrics)) return null;
    return data.rubrics.find((rubric) => rubric.id === id) ?? null;
  }

  function labelFor(rubric, id) {
    if (rubric && typeof rubric.text === 'string' && rubric.text) return rubric.text;
    return id;
  }

  function buildBasketCard(lang, basket) {
    const rubricMap = new Map((data?.rubrics ?? []).map((rubric) => [rubric.id, rubric]));
    const tagButtons = basket.map((id, index) => {
      const code = `R${index + 1}`;
      const rubric = rubricMap.get(id);
      const isExpanded = expandedPaths.has(id);
      const pathId = `rubric-path-${id}`;
      const text = labelFor(rubric, id);
      return el(
        'div',
        { class: 'basket-tag', role: 'listitem' },
        el('button', {
          type: 'button',
          class: 'tag-code-btn',
          'aria-expanded': isExpanded ? 'true' : 'false',
          'aria-controls': pathId,
          'aria-label': t(lang, 'matrix.togglePathAria', { code }),
          onClick: () => {
            if (expandedPaths.has(id)) expandedPaths.delete(id);
            else expandedPaths.add(id);
            renderBasketSection();
          },
          text: code,
        }),
        el('button', {
          type: 'button',
          class: 'tag-remove-btn',
          'aria-label': t(lang, 'matrix.removeAria', { code, text }),
          onClick: () => removeItem(id),
        }, icon('close')),
      );
    });

    const pathItems = basket.map((id, index) => {
      const code = `R${index + 1}`;
      const rubric = rubricMap.get(id);
      const path = Array.isArray(rubric?.path) ? rubric.path : [];
      const text = rubric?.text ?? '';
      return el(
        'li',
        {
          class: 'rubric-path-item',
          id: `rubric-path-${id}`,
          hidden: !expandedPaths.has(id),
        },
        el(
          'div',
          { class: 'rubric-path-head' },
          el('span', { class: 'path-code', text: code }),
          el('span', { class: 'rubric-path-label', text: t(lang, 'matrix.pathLabel') }),
          rubric?.page !== null && rubric?.page !== undefined
            ? el('span', { class: 'path-page', text: t(lang, 'matrix.page', { page: rubric.page }) })
            : null,
        ),
        rubric
          ? el(
              'div',
              { class: 'rubric-path-body' },
              path.length > 1
                ? el('p', {
                    class: 'rubric-path-breadcrumb',
                    lang: 'en',
                    text: path.slice(0, -1).join(' › '),
                  })
                : null,
              typeof clarifyRubric === 'function'
                ? el(
                    'button',
                    {
                      type: 'button',
                      class: 'rubric-path-text rubric-path-open',
                      lang: 'en',
                      'aria-label': t(lang, 'matrix.openClarifyAria', { code, text }),
                      onClick: () => clarifyRubric(rubric),
                    },
                    icon('sparkle'),
                    el('span', { text }),
                  )
                : el('p', { class: 'rubric-path-text', lang: 'en', text }),
            )
          : el('p', { class: 'rubric-path-missing', text: t(lang, 'matrix.pathUnavailable') }),
      );
    });

    const clearButton = confirmClear
      ? null
      : el('button', {
          type: 'button',
          class: 'btn btn-danger-outline',
          onClick: () => {
            confirmClear = true;
            renderBasketSection();
          },
          text: t(lang, 'matrix.clearAll'),
        });
    const clearConfirm = confirmClear
      ? el(
          'div',
          { class: 'clear-confirm', role: 'group', 'aria-label': t(lang, 'matrix.clearConfirmText') },
          el('span', { text: t(lang, 'matrix.clearConfirmText') }),
          el(
            'div',
            { class: 'clear-confirm-actions' },
            el('button', {
              type: 'button',
              class: 'btn btn-danger',
              onClick: () => {
                confirmClear = false;
                clearItems();
              },
              text: t(lang, 'matrix.clearConfirm'),
            }),
            el('button', {
              type: 'button',
              class: 'btn btn-secondary',
              onClick: () => {
                confirmClear = false;
                renderBasketSection();
              },
              text: t(lang, 'matrix.cancel'),
            }),
          ),
        )
      : null;

    return el(
      'section',
      { class: 'matrix-card basket-card', 'aria-labelledby': 'matrix-basket-heading' },
      el(
        'div',
        { class: 'matrix-card-head' },
        el('h3', { id: 'matrix-basket-heading', text: t(lang, 'matrix.basketHeading') }),
        clearButton,
      ),
      clearConfirm,
      el('div', { class: 'basket-tags', role: 'list' }, tagButtons),
      pathItems.length ? el('ul', { class: 'rubric-path-list' }, pathItems) : null,
    );
  }

  function renderBasketSection() {
    if (!basketHost) return;
    const basket = currentBasket();
    if (basket.length === 0) {
      replaceChildren(basketHost);
      return;
    }
    replaceChildren(basketHost, buildBasketCard(store.get().language, basket));
  }

  function renderResults() {
    if (!resultsHost) return;
    const lang = store.get().language;
    const basket = currentBasket();

    if (status === 'loading') {
      replaceChildren(
        resultsHost,
        createStateCard({
          iconName: 'table',
          title: t(lang, 'matrix.loadingTitle'),
          text: t(lang, 'matrix.loadingText'),
          compact: true,
        }),
      );
      return;
    }

    if (status === 'error' || (status === 'success' && !data?.scoring)) {
      const retry = el('button', {
        type: 'button',
        class: 'btn btn-primary',
        onClick: () => load(basket),
      }, icon('retry'), t(lang, 'matrix.retry'));
      replaceChildren(
        resultsHost,
        createStateCard({
          iconName: 'alertCircle',
          title: t(lang, 'matrix.errorTitle'),
          text: t(lang, 'matrix.errorText'),
          actions: [retry],
        }),
      );
      return;
    }

    if (status !== 'success' || !data?.scoring) {
      replaceChildren(resultsHost);
      return;
    }

    const scoring = data.scoring;
    const allEntries = Array.isArray(scoring.entries) ? scoring.entries : [];
    const query = filterQuery.trim().toLowerCase();
    const filtered = query
      ? allEntries.filter((entry) => {
          const haystack = `${entry.name ?? ''} ${entry.abbr ?? ''} ${entry.key ?? ''}`.toLowerCase();
          return haystack.includes(query);
        })
      : allEntries;
    const limit = showAll ? filtered.length : TOP_LIMIT;
    const visible = filtered.slice(0, limit);
    const toolbar = el(
      'div',
      { class: 'matrix-results-head' },
      el('p', {
        class: 'matrix-showing',
        'aria-live': 'polite',
        text: t(lang, 'matrix.showing', {
          shown: formatCount(visible.length),
          total: formatCount(allEntries.length),
        }),
      }),
      el(
        'div',
        { class: 'matrix-result-actions' },
        filtered.length > TOP_LIMIT && !showAll
          ? el('button', {
              type: 'button',
              class: 'btn btn-secondary',
              onClick: () => {
                showAll = true;
                renderResults();
              },
              text: t(lang, 'matrix.showAll'),
            })
          : null,
        el(
          'button',
          {
            type: 'button',
            class: 'btn btn-secondary',
            disabled: allEntries.length === 0,
            onClick: () => exportCsv(),
          },
          icon('download'),
          t(lang, 'matrix.exportCsv'),
        ),
      ),
    );

    if (visible.length === 0) {
      replaceChildren(
        resultsHost,
        toolbar,
        createStateCard({
          iconName: 'filter',
          title: t(lang, 'matrix.noMatchesTitle'),
          text: t(lang, 'matrix.noMatchesText'),
          compact: true,
        }),
      );
      return;
    }

    replaceChildren(
      resultsHost,
      toolbar,
      el('p', { class: 'matrix-scroll-hint', text: t(lang, 'matrix.tableScrollHint') }),
      createMatrixTable({ scoring, visibleEntries: visible, lang }),
    );
  }

  function exportCsv() {
    if (!data?.scoring) return;
    const lang = store.get().language;
    try {
      const csv = buildMatrixCsv({ scoring: data.scoring, notes: store.get().caseNotes ?? '' });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = el('a', {
        href: url,
        download: 'kent-repertory-case-matrix.csv',
        hidden: true,
      });
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      noteAnnounce(t(lang, 'matrix.exportDone'));
    } catch {
      noteAnnounce(t(lang, 'matrix.exportFailed'));
    }
  }

  function render() {
    if (destroyed) return;
    const state = store.get();
    const lang = state.language;
    const basket = Array.isArray(state.basket) ? state.basket : [];
    const goSearch = el(
      'button',
      {
        type: 'button',
        class: 'btn btn-primary',
        onClick: () => navigate('search'),
      },
      icon('search'),
      t(lang, 'matrix.goSearch'),
    );
    const header = el(
      'div',
      { class: 'search-intro' },
      el('h2', { text: t(lang, 'matrix.heading') }),
      el('p', { text: t(lang, 'matrix.intro') }),
    );

    if (basket.length === 0) {
      basketHost = null;
      resultsHost = null;
      replaceChildren(
        container,
        el(
          'div',
          { class: 'matrix-view' },
          header,
          createStateCard({
            iconName: 'table',
            title: t(lang, 'matrix.emptyText'),
            text: t(lang, 'matrix.intro'),
            actions: [goSearch],
          }),
        ),
      );
      return;
    }

    basketHost = el('div', { class: 'matrix-basket-host' });
    resultsHost = el('div', {
      class: 'matrix-results',
      role: 'region',
      'aria-label': t(lang, 'matrix.resultsRegionLabel'),
    });
    const notes = el(
      'section',
      { class: 'matrix-card matrix-notes-card' },
      el('label', { class: 'matrix-notes-label', for: 'case-notes', text: t(lang, 'matrix.notesLabel') }),
      el('textarea', {
        id: 'case-notes',
        class: 'matrix-notes-input',
        rows: '3',
        maxlength: '5000',
        placeholder: t(lang, 'matrix.notesPlaceholder'),
        value: typeof state.caseNotes === 'string' ? state.caseNotes : '',
        onInput: (event) => saveNotes(event.target.value),
      }),
      el('p', { class: 'field-status', text: t(lang, 'matrix.notesHint') }),
    );
    const filter = el(
      'div',
      { class: 'matrix-filter matrix-card' },
      el('label', { for: 'matrix-remedy-filter', text: t(lang, 'matrix.filterLabel') }),
      el('input', {
        id: 'matrix-remedy-filter',
        class: 'matrix-filter-input',
        type: 'search',
        value: filterQuery,
        placeholder: t(lang, 'matrix.filterPlaceholder'),
        autocomplete: 'off',
        onInput: (event) => {
          filterQuery = event.target.value;
          showAll = false;
          renderResults();
        },
      }),
    );
    replaceChildren(
      container,
      el('div', { class: 'matrix-view' }, header, basketHost, notes, filter, resultsHost),
    );
    renderBasketSection();
    renderResults();
  }

  async function load(ids) {
    const token = ++requestToken;
    if (controller) controller.abort();
    controller = new AbortController();
    status = 'loading';
    data = null;
    errorCode = '';
    render();
    try {
      const body = await fetchRubrics(ids, { score: true, signal: controller.signal });
      if (destroyed || token !== requestToken) return;
      if (
        !body ||
        !Array.isArray(body.rubrics) ||
        !body.scoring ||
        !Array.isArray(body.scoring.entries) ||
        (Array.isArray(body.missing) && body.missing.length > 0)
      ) {
        errorCode = 'invalid_response';
        status = 'error';
        data = null;
        render();
        return;
      }
      data = { rubrics: body.rubrics, scoring: body.scoring };
      status = 'success';
      render();
    } catch (err) {
      if (destroyed || token !== requestToken) return;
      if (err && typeof err === 'object' && /** @type {any} */ (err).name === 'AbortError') return;
      errorCode = err && typeof err === 'object' && 'code' in err ? String(/** @type {any} */ (err).code) : 'error';
      status = 'error';
      data = null;
      render();
    }
  }

  function startForBasket(ids) {
    for (const id of [...expandedPaths]) {
      if (!ids.includes(id)) expandedPaths.delete(id);
    }
    if (ids.length === 0) {
      requestToken += 1;
      if (controller) controller.abort();
      status = 'idle';
      data = null;
      errorCode = '';
      filterQuery = '';
      showAll = false;
      confirmClear = false;
      render();
      return;
    }
    void load(ids);
  }

  lastBasket = store.get().basket;
  lastLanguage = store.get().language;
  startForBasket(currentBasket());

  const unsubscribe = store.subscribe((state) => {
    if (destroyed) return;
    const basketChanged = state.basket !== lastBasket;
    const languageChanged = state.language !== lastLanguage;
    if (!basketChanged && !languageChanged) return;
    const ids = Array.isArray(state.basket) ? state.basket : [];
    if (basketChanged) {
      lastBasket = state.basket;
      confirmClear = false;
      lastLanguage = state.language;
      startForBasket(ids);
      return;
    }
    lastLanguage = state.language;
    render();
  });

  return {
    destroy() {
      destroyed = true;
      unsubscribe();
      requestToken += 1;
      if (controller) controller.abort();
    },
  };
}
