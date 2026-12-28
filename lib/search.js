// @ts-check
/**
 * Deterministic bilingual rubric search over the compact search index.
 * Pure functions only: no I/O, no network, no randomness, no AI.
 *
 * Ranking (documented in docs/DECISIONS.md):
 * - Each translated query concept matches with weight 1.0 when an English
 *   alternative appears in the rubric's own text, or 0.6 when it appears only
 *   in an ancestor path/chapter segment. Concepts are combined as AND for
 *   coverage ranking, but rubrics matching at least one concept are returned.
 * - A dictionary chapter hint matching the rubric's chapter lifts a path-only
 *   match weight by 0.4 (capped at 1.0).
 * - Match percentage = round(100 * sum(concept weights) / concept count).
 * - Sort order: weighted score desc, matched concepts desc, chapter hints desc,
 *   exact own-text matches desc, depth asc, id asc (code-point order).
 */
import { createTranslator } from './translate.js';
import { normalizeSearchText, tokenize } from './normalize.js';

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

/**
 * Light English plural folding used in addition to exact token matching.
 * @param {string} term
 * @returns {string[]}
 */
function termVariants(term) {
  const variants = [term];
  const lastSpace = term.lastIndexOf(' ');
  const head = lastSpace === -1 ? '' : term.slice(0, lastSpace + 1);
  const word = lastSpace === -1 ? term : term.slice(lastSpace + 1);
  if (word.length > 4 && word.endsWith('ies')) variants.push(head + word.slice(0, -3) + 'y');
  if (word.length > 4 && word.endsWith('es')) variants.push(head + word.slice(0, -2));
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) variants.push(head + word.slice(0, -1));
  return [...new Set(variants)];
}

/**
 * Expand the compact flat [abbr, grade, ...] index format into result objects.
 * @param {unknown} value
 * @returns {{ abbr: string, grade: number }[]}
 */
function expandRemedies(value) {
  if (!Array.isArray(value)) return [];
  /** @type {{ abbr: string, grade: number }[]} */
  const remedies = [];
  for (let i = 0; i + 1 < value.length; i += 2) {
    const abbr = value[i];
    const grade = value[i + 1];
    if (typeof abbr === 'string' && (grade === 1 || grade === 2 || grade === 3)) {
      remedies.push({ abbr, grade });
    }
  }
  return remedies;
}

/**
 * Locale-independent string order so ranking is identical on every machine.
 * @param {unknown} a
 * @param {unknown} b
 * @returns {number}
 */
function compareIds(a, b) {
  const left = String(a);
  const right = String(b);
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * @param {string} haystack Normalised search text.
 * @param {string} needle Normalised term.
 * @returns {boolean}
 */
function containsTerm(haystack, needle) {
  if (!needle) return false;
  return ` ${haystack} `.includes(` ${needle} `);
}

/**
 * Match one translated concept against an entry.
 * @param {any} entry
 * @param {string[]} terms
 * @returns {{ weight: number, exactText: boolean }}
 */
function scoreConcept(entry, terms) {
  let best = 0;
  let exactText = false;
  for (const term of terms) {
    for (const variant of termVariants(term)) {
      if (!variant) continue;
      if (containsTerm(entry.searchText, variant)) {
        if (entry.searchText === variant) exactText = true;
        best = 1;
        continue;
      }
      if (containsTerm(entry.searchPath, variant)) best = Math.max(best, 0.6);
    }
  }
  return { weight: best, exactText };
}

/**
 * @param {any} translated Raw output of translateQuery.
 */
export function publicTranslation(translated) {
  return {
    original: translated.original,
    tokens: translated.tokens,
    englishTerms: translated.englishTerms,
    concepts: translated.concepts,
    unmatched: translated.unmatched,
  };
}

/**
 * Search an index built by scripts/build-index.js.
 * @param {any} index
 * @param {{ query: string, chapter?: string | null, limit?: number, dictionary: any }} options
 */
export function searchIndex(index, options) {
  const query = String(options?.query ?? '').slice(0, 200);
  const chapter = options?.chapter ? String(options.chapter).trim().toLowerCase() : null;
  const rawLimit = Number.isFinite(options?.limit) ? Number(options.limit) : DEFAULT_LIMIT;
  const limit = Math.min(Math.max(Math.trunc(rawLimit), 1), MAX_LIMIT);
  const translator = createTranslator(options.dictionary);
  const translated = translator.translateQuery(query);

  const entries = Array.isArray(index?.entries) ? index.entries : [];
  if (!translated.concepts.length) {
    return {
      query,
      chapter,
      limit,
      translated: publicTranslation(translated),
      total: 0,
      results: [],
    };
  }

  /** @type {{ entry: any, score: number, matchedConcepts: number, exactTextMatches: number, chapterMatches: number }[]} */
  const matches = [];
  for (const entry of entries) {
    if (chapter && entry.chapterId !== chapter) continue;
    let score = 0;
    let matchedConcepts = 0;
    let exactTextMatches = 0;
    let chapterMatches = 0;
    for (const concept of translated.concepts) {
      const conceptScore = scoreConcept(entry, concept.terms);
      if (conceptScore.weight > 0) {
        const chapterHit = Boolean(concept.chapter && concept.chapter === entry.chapterId);
        // A chapter hint lifts a path-only match in that chapter to full weight.
        score += Math.min(1, conceptScore.weight + (chapterHit ? 0.4 : 0));
        matchedConcepts += 1;
        if (conceptScore.exactText) exactTextMatches += 1;
        if (chapterHit) chapterMatches += 1;
      }
    }
    if (matchedConcepts === 0) continue;
    matches.push({ entry, score, matchedConcepts, exactTextMatches, chapterMatches });
  }

  matches.sort(
    (a, b) =>
      b.score - a.score ||
      b.matchedConcepts - a.matchedConcepts ||
      b.chapterMatches - a.chapterMatches ||
      b.exactTextMatches - a.exactTextMatches ||
      a.entry.depth - b.entry.depth ||
      compareIds(a.entry.id, b.entry.id),
  );

  const conceptCount = translated.concepts.length;
  const results = matches.slice(0, limit).map(({ entry, score, matchedConcepts, exactTextMatches, chapterMatches }) => ({
    id: entry.id,
    chapterId: entry.chapterId,
    depth: entry.depth,
    path: entry.path,
    text: entry.text,
    page: entry.page,
    sourceUrl: entry.sourceUrl,
    parentId: entry.parentId,
    remedies: expandRemedies(entry.remedies),
    matchPercent: Math.round((100 * score) / conceptCount),
    match: {
      matchedConcepts,
      conceptCount,
      exactTextMatches,
      chapterMatches,
      weightedScore: Number(score.toFixed(2)),
    },
  }));

  return {
    query,
    chapter,
    limit,
    translated: publicTranslation(translated),
    total: matches.length,
    results,
  };
}

/**
 * Normalise a user query for display/support code; exported for tests.
 * @param {string} text
 * @returns {string[]}
 */
export function queryTokens(text) {
  return tokenize(text).map((token) => normalizeSearchText(token));
}
