// @ts-check
/** Kent Repertory browser entry: theme/language, router, tabs, views. */
import { createStore } from './store.js';
import { createStorage } from './storage.js';
import { createRouter } from './router.js';
import { t } from './i18n.js';
import { initTabs } from './components/tabs.js';
import { mountSearchView } from './views/search.js';
import { mountClarifyView } from './views/clarify.js';
import { mountMatrixView } from './views/matrix.js';
import { installErrorBanner } from './components/error-banner.js';

installErrorBanner();

const storage = createStorage();
const persisted = storage.load();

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
  basket: persisted.basket,
  language: persisted.language ?? 'bn',
  theme: persisted.theme,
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
  storage.save({ basket: state.basket, theme: state.theme, language: state.language });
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

/** @param {any} rubric */
function clarifyRubric(rubric) {
  store.set({ selectedRubric: rubric });
  router.navigate('clarify');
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

applyLanguage();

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
});
mountMatrixView({
  container: document.getElementById('panel-matrix'),
  store,
  navigate,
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

store.subscribe(() => {
  // updateBasketBadge is cheap and keeps the tab label in sync with language.
  updateBasketBadge();
});

router.start();
