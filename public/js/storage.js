// @ts-check
/**
 * Safe, versioned localStorage wrapper.
 * Falls back to an in-memory copy when storage is unavailable or throws.
 */

export const STORAGE_KEY = 'kent-repertory';
export const STORAGE_VERSION = 1;

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_BASKET_ITEMS = 500;
const MAX_CASE_NOTES_LENGTH = 5000;

/**
 * @returns {{
 *   v: number,
 *   basket: string[],
 *   theme: ('light'|'dark'|null),
 *   language: ('bn'|'en'|null),
 *   filtersOpen: boolean,
 *   disclaimerCollapsed: (boolean|null),
 *   caseNotes: string,
 *   selectedRubricId: (string|null),
 * }} `disclaimerCollapsed: null` means the disclaimer has not been seen yet.
 */
export function defaultPersistedState() {
  return {
    v: STORAGE_VERSION,
    basket: [],
    theme: null,
    language: null,
    filtersOpen: false,
    disclaimerCollapsed: null,
    caseNotes: '',
    selectedRubricId: null,
  };
}

/**
 * Validate and normalise a parsed persisted payload.
 * Unknown versions or corrupt values are discarded, never guessed.
 * @param {unknown} raw
 */
export function normalizePersistedState(raw) {
  const fallback = defaultPersistedState();
  if (!raw || typeof raw !== 'object') return fallback;
  const value = /** @type {Record<string, unknown>} */ (raw);
  if (value.v !== STORAGE_VERSION) return fallback;

  /** @type {string[]} */
  const basket = [];
  if (Array.isArray(value.basket)) {
    const seen = new Set();
    for (const item of value.basket) {
      if (typeof item !== 'string' || item.length > 80 || !ID_PATTERN.test(item)) continue;
      if (seen.has(item)) continue;
      seen.add(item);
      basket.push(item);
      if (basket.length >= MAX_BASKET_ITEMS) break;
    }
  }

  const theme = value.theme === 'light' || value.theme === 'dark' ? value.theme : null;
  const language = value.language === 'bn' || value.language === 'en' ? value.language : null;
  const filtersOpen = value.filtersOpen === true;
  const disclaimerCollapsed =
    typeof value.disclaimerCollapsed === 'boolean' ? value.disclaimerCollapsed : null;
  const caseNotes =
    typeof value.caseNotes === 'string' ? value.caseNotes.slice(0, MAX_CASE_NOTES_LENGTH) : '';
  const selectedRubricId =
    typeof value.selectedRubricId === 'string' &&
    value.selectedRubricId.length <= 80 &&
    ID_PATTERN.test(value.selectedRubricId)
      ? value.selectedRubricId
      : null;
  return {
    v: STORAGE_VERSION,
    basket,
    theme,
    language,
    filtersOpen,
    disclaimerCollapsed,
    caseNotes,
    selectedRubricId,
  };
}

/**
 * Create a storage adapter. Pass a custom backend (e.g. a test mock) or omit to
 * use `globalThis.localStorage` when available.
 * @param {Pick<Storage, 'getItem' | 'setItem'> | null} [backend]
 */
export function createStorage(backend) {
  /** @type {string | null} */
  let memory = null;

  function resolveBackend() {
    if (backend !== undefined) return backend;
    try {
      return typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage;
    } catch {
      return null;
    }
  }

  return {
    /** @returns {ReturnType<typeof defaultPersistedState>} */
    load() {
      let raw = memory;
      try {
        const store = resolveBackend();
        if (store) raw = store.getItem(STORAGE_KEY);
      } catch {
        // Keep the in-memory fallback.
      }
      if (!raw) return defaultPersistedState();
      try {
        return normalizePersistedState(JSON.parse(raw));
      } catch {
        return defaultPersistedState();
      }
    },

    /**
     * @param {{
     *   basket?: string[],
     *   theme?: ('light'|'dark'|null),
     *   language?: ('bn'|'en'|null),
     *   filtersOpen?: boolean,
     *   disclaimerCollapsed?: (boolean|null),
     *   caseNotes?: string,
     *   selectedRubricId?: (string|null),
     * }} state
     * @returns {boolean} true when written to the real backend, false when only kept in memory.
     */
    save(state) {
      const payload = JSON.stringify(normalizePersistedState({ ...state, v: STORAGE_VERSION }));
      memory = payload;
      try {
        const store = resolveBackend();
        if (!store) return false;
        store.setItem(STORAGE_KEY, payload);
        return true;
      } catch {
        return false;
      }
    },

    /** Remove the persisted payload from both backend and memory. */
    clear() {
      memory = null;
      try {
        const store = resolveBackend();
        if (store && typeof store.removeItem === 'function') store.removeItem(STORAGE_KEY);
      } catch {
        // Nothing else to clean up.
      }
    },
  };
}
