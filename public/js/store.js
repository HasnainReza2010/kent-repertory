// @ts-check
/**
 * Tiny immutable pub/sub store for the browser app.
 * Views subscribe to slices they care about; no view imports another view.
 */

/**
 * @template T
 * @param {T} initial
 */
export function createStore(initial) {
  let state = initial;
  /** @type {Set<(state: T) => void>} */
  const subscribers = new Set();

  return {
    get() {
      return state;
    },
    /** @param {Partial<T> | ((state: T) => Partial<T>)} patch */
    set(patch) {
      const next = typeof patch === 'function' ? patch(state) : patch;
      state = { ...state, ...next };
      for (const subscriber of [...subscribers]) subscriber(state);
    },
    /** @param {(state: T) => void} subscriber */
    subscribe(subscriber) {
      subscribers.add(subscriber);
      return () => subscribers.delete(subscriber);
    },
  };
}
