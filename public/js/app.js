// @ts-check
/** Kent Repertory browser entry: theme/language, router, tabs, views. */
import { createStore } from './store.js';
import { createStorage } from './storage.js';
import { createRouter } from './router.js';
import { t } from './i18n.js';
import { initTabs } from './components/tabs.js';
import { createDisclaimer } from './components/disclaimer.js';
import { mountSearchView } from './views/search.js';
import { mountClarifyView } from './views/clarify.js';
import { mountMatrixView } from './views/matrix.js';
import { initOverflowDebug } from './debug-overflow.js';

const storage = createStorage();
const persisted = storage.load();
const RUBRIC_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const firstDisclaimerVisit = persisted.disclaimerCollapsed === null;
let disclaimerCollapsedDefault = firstDisclaimerVisit ? true : persisted.disclaimerCollapsed;

const darkQuery =
  typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;

const store = createStore({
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
  selectedRubricId: persisted.selectedRubricId ?? null,
  basket: persisted.basket,
  caseNotes: persisted.caseNotes,
  language: persisted.language ?? 'bn',
  theme: persisted.theme,
  filtersOpen: persisted.filtersOpen === true,
});

const liveRegion = document.getElementById('live-region');
let announceTimer = 0;

/** @param {string} message */
function announce(message) {
  if (!liveRegion) return;
  window.clearTimeout(announceTimer);
  liveRegion.textContent = '';
  announceTimer = window.setTimeout(() => {
    liveRegion.textContent = message;
  }, 40);
}

function persist() {
  const state = store.get();
  storage.save({
    basket: state.basket,
    theme: state.theme,
    language: state.language,
    filtersOpen: state.filtersOpen === true,
    disclaimerCollapsed: disclaimerCollapsedDefault,
    caseNotes: state.caseNotes,
    selectedRubricId: state.selectedRubricId ?? null,
  });
}

function resolvedTheme() {
  const explicit = store.get().theme;
  if (explicit === 'light' || explicit === 'dark') return explicit;
  return darkQuery && darkQuery.matches ? 'dark' : 'light';
}

function applyTheme() {
  const explicit = store.get().theme;
  const root = document.documentElement;
  if (explicit === 'light' || explicit === 'dark') root.dataset.theme = explicit;
  else delete root.dataset.theme;

  const themeButton = document.getElementById('theme-toggle');
  if (themeButton) {
    const dark = resolvedTheme() === 'dark';
    const label = t(store.get().language, dark ? 'header.themeToLight' : 'header.themeToDark');
    themeButton.setAttribute('aria-label', label);
    themeButton.setAttribute('title', label);
  }
}

function updateBasketBadge() {
  const state = store.get();
  const count = Array.isArray(state.basket) ? state.basket.length : 0;
  const badge = document.getElementById('basket-badge');
  if (badge) badge.textContent = String(count);
  const matrixTab = document.getElementById('tab-matrix');
  if (matrixTab) {
    matrixTab.setAttribute('aria-label', t(state.language, 'nav.matrixWithCount', { count }));
  }
}

function applyLanguage() {
  const state = store.get();
  const lang = state.language;
  document.documentElement.lang = lang;
  document.title = t(lang, 'app.title');

  for (const node of document.querySelectorAll('[data-i18n]')) {
    const key = node.getAttribute('data-i18n');
    if (key) node.textContent = t(lang, key);
  }
  for (const node of document.querySelectorAll('[data-i18n-aria]')) {
    const key = node.getAttribute('data-i18n-aria');
    if (key) node.setAttribute('aria-label', t(lang, key));
  }

  for (const button of document.querySelectorAll('[data-lang]')) {
    button.setAttribute('aria-pressed', button.getAttribute('data-lang') === lang ? 'true' : 'false');
  }
  const langToggle = document.getElementById('lang-toggle');
  if (langToggle) langToggle.setAttribute('aria-label', t(lang, 'header.languageLabel'));

  updateBasketBadge();
  applyTheme();
  if (disclaimerController) disclaimerController.setLanguage(lang);
}

/** @param {any} rubric */
function addToBasket(rubric) {
  const state = store.get();
  const id = String(rubric.id ?? '');
  if (!id || state.basket.includes(id)) return;
  const basket = [...state.basket, id];
  store.set({ basket });
  persist();
  announce(t(state.language, 'announce.added', { text: rubric.text ?? id, count: basket.length }));
}

/** @param {unknown} id */
function validRubricId(id) {
  return typeof id === 'string' && id.length <= 80 && RUBRIC_ID_PATTERN.test(id) ? id : null;
}

/** @param {any} rubric */
function selectClarifyRubric(rubric) {
  const id = rubric && typeof rubric === 'object' ? validRubricId(rubric.id) : null;
  store.set({
    selectedRubric: id ? rubric : null,
    selectedRubricId: id,
  });
  persist();
}

/** @param {any} rubric */
function clarifyRubric(rubric) {
  selectClarifyRubric(rubric);
  router.navigate('clarify');
}

/** @param {string} id */
function removeFromBasket(id) {
  const state = store.get();
  if (!Array.isArray(state.basket) || !state.basket.includes(id)) return;
  const basket = state.basket.filter((item) => item !== id);
  store.set({ basket });
  persist();
  announce(t(state.language, 'matrix.removed', { count: basket.length }));
}

function clearBasket() {
  const state = store.get();
  if (!Array.isArray(state.basket) || state.basket.length === 0) return;
  store.set({ basket: [] });
  persist();
  announce(t(state.language, 'matrix.cleared'));
}

/** @param {string} notes */
function updateCaseNotes(notes) {
  const value = typeof notes === 'string' ? notes : '';
  if (store.get().caseNotes === value) return;
  store.set({ caseNotes: value });
  persist();
}

const tablist = document.querySelector('[role="tablist"]');
const tabs = initTabs({
  tablist,
  onSelect: (tab) => router.navigate(tab),
});

const router = createRouter({
  onChange(tab) {
    store.set({ activeTab: tab });
    tabs.setActive(tab);
  },
});

const navigate = (tab) => router.navigate(tab);

let disclaimerController = null;

const disclaimer = document.getElementById('disclaimer');
disclaimerController = createDisclaimer({
  root: disclaimer,
  text: document.getElementById('disclaimer-text'),
  toggle: /** @type {any} */ (document.getElementById('disclaimer-toggle')),
  lang: store.get().language,
  open: firstDisclaimerVisit ? true : !persisted.disclaimerCollapsed,
  onToggle(open) {
    disclaimerCollapsedDefault = !open;
    persist();
  },
});

applyLanguage();
if (firstDisclaimerVisit) persist();

mountSearchView({
  container: document.getElementById('panel-search'),
  store,
  addToBasket,
  clarifyRubric,
});
mountClarifyView({
  container: document.getElementById('panel-clarify'),
  store,
  navigate,
  addToBasket,
  selectRubric: selectClarifyRubric,
});
mountMatrixView({
  container: document.getElementById('panel-matrix'),
  store,
  navigate,
  removeFromBasket,
  clearBasket,
  updateCaseNotes,
  announce,
  clarifyRubric,
});

const themeToggle = document.getElementById('theme-toggle');
if (themeToggle) {
  themeToggle.addEventListener('click', () => {
    store.set({ theme: resolvedTheme() === 'dark' ? 'light' : 'dark' });
    persist();
    applyTheme();
  });
}

for (const button of document.querySelectorAll('[data-lang]')) {
  button.addEventListener('click', () => {
    const next = button.getAttribute('data-lang');
    if (next !== 'bn' && next !== 'en') return;
    if (store.get().language === next) return;
    store.set({ language: next });
    persist();
    applyLanguage();
  });
}

if (darkQuery) {
  const onSchemeChange = () => applyTheme();
  if (typeof darkQuery.addEventListener === 'function') darkQuery.addEventListener('change', onSchemeChange);
  else if (typeof darkQuery.addListener === 'function') darkQuery.addListener(onSchemeChange);
}

let lastFiltersOpen = store.get().filtersOpen;
store.subscribe((state) => {
  // updateBasketBadge is cheap and keeps the tab label in sync with language.
  updateBasketBadge();
  if (state.filtersOpen !== lastFiltersOpen) {
    lastFiltersOpen = state.filtersOpen;
    persist();
  }
});

router.start();
initOverflowDebug();
window.__kentBooted = true;
