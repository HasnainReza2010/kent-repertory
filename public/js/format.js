// @ts-check
/** Deterministic display formatting helpers (no locale-dependent output). */

/**
 * Format a non-negative integer with ASCII thousands separators.
 * @param {unknown} value
 * @returns {string}
 */
export function formatCount(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '0';
  const safe = Math.max(0, Math.trunc(number));
  return String(safe).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
