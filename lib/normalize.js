// @ts-check
/**
 * Text normalisation for Bangla + English search.
 * Pure functions only; matching normalisation is never applied to displayed text.
 */

/** Bangla nukta base pairs and their canonical precomposed forms. */
const NUKTA_VARIANTS = [
  [/\u09a1\u09bc/g, '\u09dc'], // ড + ় -> ড়
  [/\u09a2\u09bc/g, '\u09dd'], // ঢ + ় -> ঢ়
  [/\u09af\u09bc/g, '\u09df'], // য + ় -> য়
];

/**
 * Normalise text for lookup: NFC, remove ZWJ/ZWNJ, canonicalise Bangla nukta
 * variants, lowercase Latin and collapse whitespace.
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeText(value) {
  let text = String(value ?? '').normalize('NFC');
  text = text.replace(/[\u200c\u200d]/g, '');
  for (const [pattern, replacement] of NUKTA_VARIANTS) {
    text = text.replace(pattern, replacement);
  }
  return text
    .toLowerCase()
    .replace(/\u0153/g, 'oe') // œ
    .replace(/\u00e6/g, 'ae') // æ
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalise text for token matching: punctuation is stripped except hyphen and
 * apostrophe inside words; tokens are separated by whitespace.
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeSearchText(value) {
  let text = normalizeText(value);
  text = text.replace(/[^\p{L}\p{M}\p{N}\s'-]+/gu, ' ');
  text = text.replace(/(^|\s)['-]+/g, '$1').replace(/['-]+(?=\s|$)/g, '');
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Split text into normalised search tokens.
 * @param {unknown} value
 * @returns {string[]}
 */
export function tokenize(value) {
  const text = normalizeSearchText(value);
  return text ? text.split(' ') : [];
}

/**
 * Convert search text into a compact comparison key (tokens joined by spaces).
 * @param {unknown} value
 * @returns {string}
 */
export function searchKey(value) {
  return tokenize(value).join(' ');
}
