// @ts-check
/** Clarify tab: active rubric, grouped modality chips, sub-rubric remedies and questions. */
import { el, replaceChildren } from '../dom.js';
import { t } from '../i18n.js';
import { fetchRubric } from '../api.js';
import { createStateCard } from '../components/state-card.js';
import { createActiveRubric } from '../components/clarify-active.js';
import { createModalitiesSection } from '../components/clarify-modalities.js';
import { createQuestionsSection } from '../components/clarify-questions.js';
import { icon } from '../components/icons.js';

const CHILDREN_PAGE = 24;
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** @param {unknown} value */
function validId(value) {
  return typeof value === 'string' && value.length <= 80 && ID_PATTERN.test(value) ? value : null;
}

/** @param {any} body */
function isDetailPayload(body) {
  return Boolean(
    body &&
      typeof body === 'object' &&
      body.rubric &&
      typeof body.rubric.id === 'string' &&
      body.children &&
      Array.isArray(body.children.items) &&
      body.questions &&
      Array.isArray(body.questions.items),
  );
}

/**
 * @param {{
 *   container: HTMLElement,
 *   store: any,
 *   navigate: (tab: string) => void,
 *   addToBasket?: (rubric: any) => void,
 *   selectRubric?: (rubric: any | null) => void,
 * }} options
 */
export function mountClarifyView({ container, store, navigate, addToBasket, selectRubric }) {
  let status = /** @type {'idle'|'loading'|'success'|'error'} */ ('idle');
  let detail = /** @type {any} */ (null);
  let errorCode = '';
  let activeId = /** @type {string | null} */ (null);
  let requestToken = 0;
  let controller = /** @type {AbortController | null} */ (null);

  let selectedChildId = /** @type {string | null} */ (null);
  let childState = /** @type {{ status: string, detail: any, errorCode: string }} */ ({
    status: 'idle',
    detail: null,
    errorCode: '',
  });
  let childToken = 0;
  let childController = /** @type {AbortController | null} */ (null);
  const childCache = new Map();

  const collapsedGroups = new Set();
  const visibleCounts = new Map();
  let loadMoreState = /** @type {{ status: string, errorCode: string }} */ ({ status: 'idle', errorCode: '' });
  let loadMoreToken = 0;
  let loadMoreController = /** @type {AbortController | null} */ (null);

  let destroyed = false;

  function activeIdFromState(state) {
    return validId(state.selectedRubricId) ?? validId(state.selectedRubric?.id);
  }

  function changeSelection(rubric) {
    if (typeof selectRubric === 'function') {
      selectRubric(rubric);
      return;
    }
    store.set({
      selectedRubric: rubric ?? null,
      selectedRubricId: rubric && validId(rubric.id) ? rubric.id : null,
    });
  }

  function addRubric(rubric) {
    if (!rubric || typeof rubric.id !== 'string') return;
    if (typeof addToBasket === 'function') {
      addToBasket(rubric);
      return;
    }
    const basket = Array.isArray(store.get().basket) ? store.get().basket : [];
    if (!basket.includes(rubric.id)) store.set({ basket: [...basket, rubric.id] });
  }

  function abortAll() {
    if (controller) controller.abort();
    if (childController) childController.abort();
    if (loadMoreController) loadMoreController.abort();
    controller = null;
    childController = null;
    loadMoreController = null;
  }

  function resetForActive(id) {
    requestToken += 1;
    childToken += 1;
    loadMoreToken += 1;
    abortAll();
    activeId = id;
    status = 'idle';
    detail = null;
    errorCode = '';
    selectedChildId = null;
    childState = { status: 'idle', detail: null, errorCode: '' };
    childCache.clear();
    collapsedGroups.clear();
    visibleCounts.clear();
    loadMoreState = { status: 'idle', errorCode: '' };
    if (id) void loadDetail(id);
    else render();
  }

  async function loadDetail(id) {
    const token = ++requestToken;
    if (controller) controller.abort();
    controller = new AbortController();
    status = 'loading';
    errorCode = '';
    render();
    try {
      const body = await fetchRubric(id, { childrenLimit: CHILDREN_PAGE, signal: controller.signal });
      if (destroyed || token !== requestToken || activeId !== id) return;
      if (!isDetailPayload(body)) {
        status = 'error';
        errorCode = 'invalid_response';
        detail = null;
        render();
        return;
      }
      detail = body;
      status = 'success';
      render();
    } catch (err) {
      if (destroyed || token !== requestToken || activeId !== id) return;
      if (err && typeof err === 'object' && /** @type {any} */ (err).name === 'AbortError') return;
      status = 'error';
      errorCode = err && typeof err === 'object' && 'code' in err ? String(/** @type {any} */ (err).code) : 'error';
      detail = null;
      render();
    } finally {
      if (token === requestToken) controller = null;
    }
  }

  async function loadMoreChildren() {
    if (!detail || !detail.children?.hasMore || loadMoreState.status === 'loading') return;
    const token = ++loadMoreToken;
    if (loadMoreController) loadMoreController.abort();
    loadMoreController = new AbortController();
    const id = activeId;
    const offset = detail.children.items.length;
    loadMoreState = { status: 'loading', errorCode: '' };
    render();
    try {
      const body = await fetchRubric(id, {
        childrenLimit: CHILDREN_PAGE,
        childrenOffset: offset,
        signal: loadMoreController.signal,
      });
      if (destroyed || token !== loadMoreToken || activeId !== id) return;
      if (!isDetailPayload(body)) {
        loadMoreState = { status: 'error', errorCode: 'invalid_response' };
        render();
        return;
      }
      if (!detail) return;
      const seen = new Set(detail.children.items.map((item) => item.id));
      const merged = [...detail.children.items];
      for (const item of body.children.items) {
        if (!item || typeof item.id !== 'string' || seen.has(item.id)) continue;
        seen.add(item.id);
        merged.push(item);
      }
      detail = {
        ...detail,
        children: {
          ...detail.children,
          items: merged,
          total: body.children.total,
          hasMore: body.children.hasMore,
        },
      };
      loadMoreState = { status: 'idle', errorCode: '' };
      render();
    } catch (err) {
      if (destroyed || token !== loadMoreToken || activeId !== id) return;
      if (err && typeof err === 'object' && /** @type {any} */ (err).name === 'AbortError') return;
      loadMoreState = { status: 'error', errorCode: 'load_more_failed' };
      render();
    } finally {
      if (token === loadMoreToken) loadMoreController = null;
    }
  }

  async function loadChild(childId) {
    if (childCache.has(childId)) {
      childState = { status: 'success', detail: childCache.get(childId), errorCode: '' };
      render();
      return;
    }
    const token = ++childToken;
    if (childController) childController.abort();
    childController = new AbortController();
    childState = { status: 'loading', detail: null, errorCode: '' };
    render();
    try {
      const body = await fetchRubric(childId, { childrenLimit: 1, signal: childController.signal });
      if (destroyed || token !== childToken || selectedChildId !== childId) return;
      if (!body || typeof body !== 'object' || !body.rubric || typeof body.rubric.id !== 'string') {
        childState = { status: 'error', detail: null, errorCode: 'invalid_response' };
        render();
        return;
      }
      childCache.set(childId, body);
      childState = { status: 'success', detail: body, errorCode: '' };
      render();
    } catch (err) {
      if (destroyed || token !== childToken || selectedChildId !== childId) return;
      if (err && typeof err === 'object' && /** @type {any} */ (err).name === 'AbortError') return;
      childState = {
        status: 'error',
        detail: null,
        errorCode: err && typeof err === 'object' && 'code' in err ? String(/** @type {any} */ (err).code) : 'error',
      };
      render();
    } finally {
      if (token === childToken) childController = null;
    }
  }

  function selectChild(childId) {
    if (selectedChildId === childId) {
      closeChild();
      return;
    }
    selectedChildId = childId;
    void loadChild(childId);
  }

  function closeChild() {
    childToken += 1;
    if (childController) childController.abort();
    childController = null;
    selectedChildId = null;
    childState = { status: 'idle', detail: null, errorCode: '' };
    render();
  }

  function retryChild() {
    if (!selectedChildId) return;
    childCache.delete(selectedChildId);
    void loadChild(selectedChildId);
  }

  function render() {
    if (destroyed) return;
    const state = store.get();
    const lang = state.language;
    const currentId = activeIdFromState(state);
    const header = el(
      'div',
      { class: 'search-intro' },
      el('h2', { text: t(lang, 'clarify.heading') }),
      el('p', { text: t(lang, 'clarify.intro') }),
    );
    const backButton = el(
      'button',
      {
        type: 'button',
        class: 'btn btn-primary',
        onClick: () => navigate('search'),
      },
      icon('search'),
      t(lang, 'clarify.back'),
    );

    if (!currentId) {
      replaceChildren(
        container,
        el(
          'div',
          { class: 'clarify-view' },
          header,
          createStateCard({
            iconName: 'sparkle',
            title: t(lang, 'clarify.emptyTitle'),
            text: t(lang, 'clarify.emptyText'),
            actions: [backButton],
          }),
        ),
      );
      return;
    }

    const selected =
      state.selectedRubric && state.selectedRubric.id === currentId ? state.selectedRubric : null;
    const rubricForHeader = detail?.rubric ?? selected;

    const content = [header];
    if (rubricForHeader) {
      content.push(
        createActiveRubric({
          rubric: rubricForHeader,
          chapter: detail?.chapter ?? null,
          parent: detail?.parent ?? null,
          lang,
          onClear: () => changeSelection(null),
          onOpenParent: (parent) => changeSelection(parent),
        }),
      );
    }

    if (status === 'loading' && !detail) {
      content.push(
        createStateCard({
          iconName: 'sparkle',
          title: t(lang, 'clarify.loadingTitle'),
          text: t(lang, 'clarify.loadingText'),
          compact: Boolean(rubricForHeader),
        }),
      );
    } else if (status === 'error' && !detail) {
      const actions = [
        el(
          'button',
          { type: 'button', class: 'btn btn-primary', onClick: () => void loadDetail(currentId) },
          icon('retry'),
          t(lang, 'clarify.retry'),
        ),
      ];
      actions.push(
        el(
          'button',
          { type: 'button', class: 'btn btn-secondary', onClick: () => changeSelection(null) },
          icon('close'),
          t(lang, 'clarify.clear'),
        ),
      );
      content.push(
        createStateCard({
          iconName: 'alertCircle',
          title: t(lang, 'clarify.errorTitle'),
          text: t(lang, 'clarify.errorText'),
          actions,
        }),
      );
    } else if (detail) {
      const basketIds = new Set(Array.isArray(state.basket) ? state.basket : []);
      content.push(
        createModalitiesSection({
          detail,
          lang,
          collapsedGroups,
          visibleCounts,
          selectedChildId,
          childState,
          basketIds,
          loadMoreState,
          onToggleGroup(category) {
            if (collapsedGroups.has(category)) collapsedGroups.delete(category);
            else collapsedGroups.add(category);
            render();
          },
          onShowMoreGroup(category, step) {
            const current = visibleCounts.get(category) ?? 6;
            visibleCounts.set(category, current + step);
            render();
          },
          onSelectChild: selectChild,
          onCloseChild: closeChild,
          onRetryChild: retryChild,
          onOpenChildAsActive: (summary) => changeSelection(summary),
          onAdd: addRubric,
          onLoadMore: () => void loadMoreChildren(),
        }),
        createQuestionsSection({ questions: detail.questions, lang }),
      );
    }

    replaceChildren(container, el('div', { class: 'clarify-view' }, content));
  }

  let lastLanguage = store.get().language;
  let lastActiveId = activeIdFromState(store.get());
  let lastBasket = store.get().basket;
  let lastSelectedObject = store.get().selectedRubric;

  const unsubscribe = store.subscribe((state) => {
    if (destroyed) return;
    const nextId = activeIdFromState(state);
    const languageChanged = state.language !== lastLanguage;
    const selectionChanged = nextId !== lastActiveId;
    const basketChanged = state.basket !== lastBasket;
    const selectedObjectChanged = state.selectedRubric !== lastSelectedObject;
    lastLanguage = state.language;
    lastActiveId = nextId;
    lastBasket = state.basket;
    lastSelectedObject = state.selectedRubric;
    if (selectionChanged) {
      resetForActive(nextId);
      return;
    }
    if (languageChanged || basketChanged || selectedObjectChanged) render();
  });

  resetForActive(activeIdFromState(store.get()));

  return {
    destroy() {
      destroyed = true;
      unsubscribe();
      requestToken += 1;
      childToken += 1;
      loadMoreToken += 1;
      abortAll();
    },
  };
}
