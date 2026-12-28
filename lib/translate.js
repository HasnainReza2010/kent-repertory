// @ts-check
/**
 * Rule-based Bangla -> English query translation.
 * Pure functions; the dictionary is passed in or compiled once by createTranslator.
 */
import { normalizeSearchText, normalizeText, tokenize } from './normalize.js';

/** Bangla inflection suffixes stripped only when the exact form is not in the dictionary. */
export const SUFFIXES = ['গুলো', 'গুলি', 'দের', 'ের', 'তে', 'টা', 'টি', 'র', '\u09df', 'ে'];

/** Filler words ignored in queries (never reported as unmatched). */
export const STOPWORDS = new Set([
  'ও', 'এবং', 'বা', 'আর', 'একটি', 'একটা',
  'the', 'a', 'an', 'of', 'in', 'on', 'at', 'to', 'and', 'or', 'is', 'are', 'it', 'this', 'that',
]);

/**
 * @typedef {{ bn: string[], en: string[], chapter?: string }} DictionaryEntry
 * @typedef {{ version: number, entries: DictionaryEntry[] }} Dictionary
 * @typedef {{ source: string, terms: string[], chapter?: string }} QueryConcept
 */

/**
 * @param {string} value
 * @returns {string}
 */
function uniqueSpaced(value) {
  const seen = new Set();
  /** @type {string[]} */
  const parts = [];
  for (const token of normalizeSearchText(value).split(' ')) {
    if (!token || seen.has(token)) continue;
    seen.add(token);
    parts.push(token);
  }
  return parts.join(' ');
}

/**
 * Compile dictionary entries into a longest-first phrase lookup.
 * @param {Dictionary} dictionary
 */
export function createTranslator(dictionary) {
  const entries = Array.isArray(dictionary?.entries) ? dictionary.entries : [];
  /** @type {{ phrase: string, tokens: string[], en: string[], chapter?: string }[]} */
  const phrases = [];
  const seen = new Set();
  for (const entry of entries) {
    if (!entry || !Array.isArray(entry.bn) || !Array.isArray(entry.en)) continue;
    const cleanEn = [...new Set(entry.en.map((term) => uniqueSpaced(term)).filter(Boolean))];
    if (!cleanEn.length) continue;
    for (const bn of entry.bn) {
      const phrase = uniqueSpaced(bn);
      if (!phrase || seen.has(phrase)) continue;
      seen.add(phrase);
      phrases.push({
        phrase,
        tokens: phrase.split(' '),
        en: cleanEn,
        ...(entry.chapter ? { chapter: entry.chapter } : {}),
      });
    }
  }
  phrases.sort(
    (a, b) =>
      b.tokens.length - a.tokens.length ||
      b.phrase.length - a.phrase.length ||
      (a.phrase < b.phrase ? -1 : a.phrase > b.phrase ? 1 : 0),
  );
  const maxPhraseTokens = phrases.reduce((max, item) => Math.max(max, item.tokens.length), 1);
  const byPhrase = new Map(phrases.map((item) => [item.phrase, item]));

  /**
   * Look up one Bangla phrase, optionally stripping a documented suffix once.
   * @param {string} phrase
   */
  const lookup = (phrase) => {
    const direct = byPhrase.get(phrase);
    if (direct) return direct;
    for (const suffix of SUFFIXES) {
      if (!phrase.endsWith(suffix) || phrase.length <= suffix.length + 1) continue;
      const stem = phrase.slice(0, -suffix.length).trim();
      const found = byPhrase.get(stem);
      if (found) return found;
    }
    return null;
  };

  /**
   * @param {unknown} input
   * @returns {{ original: string, normalized: string, tokens: string[],
   *   englishTerms: string[], concepts: QueryConcept[], unmatched: string[],
   *   matches: { source: string, bn: string[], en: string[], chapter?: string }[] }}
   */
  function translateQuery(input) {
    const original = String(input ?? '').trim();
    const normalized = normalizeSearchText(original);
    const tokens = tokenize(original);
    /** @type {QueryConcept[]} */
    const concepts = [];
    /** @type {string[]} */
    const unmatched = [];
    const englishTerms = [];
    const matchedSources = new Set();
    const seenTerms = new Set();

    let i = 0;
    while (i < tokens.length) {
      const token = tokens[i];
      if (STOPWORDS.has(token)) {
        i += 1;
        continue;
      }
      // Latin/digit tokens are kept as English terms as-is.
      if (/^[a-z0-9][a-z0-9'-]*$/.test(token)) {
        if (!seenTerms.has(token)) {
          seenTerms.add(token);
          englishTerms.push(token);
        }
        if (!matchedSources.has(token)) {
          matchedSources.add(token);
          concepts.push({ source: token, terms: [token] });
        }
        i += 1;
        continue;
      }

      let matched = null;
      let matchedLength = 0;
      for (let length = Math.min(maxPhraseTokens, tokens.length - i); length >= 1; length -= 1) {
        const candidate = tokens.slice(i, i + length).join(' ');
        const found = lookup(candidate);
        if (found) {
          matched = found;
          matchedLength = length;
          break;
        }
      }
      if (!matched) {
        if (!unmatched.includes(token)) unmatched.push(token);
        i += 1;
        continue;
      }
      const source = tokens.slice(i, i + matchedLength).join(' ');
      if (!matchedSources.has(source)) {
        matchedSources.add(source);
        concepts.push({
          source,
          terms: matched.en,
          ...(matched.chapter ? { chapter: matched.chapter } : {}),
        });
      }
      for (const term of matched.en) {
        if (!seenTerms.has(term)) {
          seenTerms.add(term);
          englishTerms.push(term);
        }
      }
      i += matchedLength;
    }

    return {
      original,
      normalized: normalizeText(original),
      tokens,
      englishTerms,
      concepts,
      unmatched,
      matches: concepts.map((concept) => ({
        source: concept.source,
        bn: [concept.source],
        en: concept.terms,
        ...(concept.chapter ? { chapter: concept.chapter } : {}),
      })),
    };
  }

  return { translateQuery };
}
