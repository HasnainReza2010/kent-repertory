// @ts-check
/**
 * Pure remedy identity helpers shared by ingestion scripts, scoring and tests.
 */

/**
 * Canonical remedy key: trim, lowercase and strip trailing periods only.
 * Keeps internal punctuation and hyphens intact so different spellings never merge.
 * @param {string} abbr
 * @returns {string}
 */
export function canonicalKey(abbr) {
  return String(abbr).trim().toLowerCase().replace(/\.+$/, '');
}

/**
 * Deterministic code-point comparison (locale-independent).
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function compareCodePoints(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}
