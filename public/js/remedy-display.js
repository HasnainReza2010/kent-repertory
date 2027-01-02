// @ts-check
/** Shared display rules for remedy columns in the matrix table and CSV. */

/**
 * True when at least one scored entry has a glossary name. When false, the
 * table and CSV show a single abbreviation column instead of separate
 * Remedy and Abbr columns.
 * @param {any[]} entries
 * @returns {boolean}
 */
export function hasRemedyNames(entries) {
  return Array.isArray(entries)
    && entries.some((entry) => typeof entry?.name === 'string' && entry.name.trim() !== '');
}

/**
 * Display name for an entry, falling back to its source abbreviation.
 * @param {any} entry
 * @returns {string}
 */
export function remedyDisplayName(entry) {
  if (entry && typeof entry.name === 'string' && entry.name.trim() !== '') return entry.name;
  return typeof entry?.abbr === 'string' ? entry.abbr : '';
}
