// @ts-check
/**
 * Deterministic bilingual rubric search over the compact search index.
 * Pure functions only: no I/O, no network, no randomness, no AI.
 *
 * Ranking (formula documented in docs/DECISIONS.md, D-016):
 * - Each translated query concept must have a full English phrase/variant in
 *   the rubric's own text or ancestor path to match.
 * - Own-text full-phrase match = 0.95, or 1.0 when the dictionary chapter hint
 *   matches the rubric's chapter.
 * - Path-only match = 0.55 / (1 + 0.15 * depth), plus up to 0.25 for own-text
 *   token coverage of a multi-word phrase, plus 0.1 for a matching dictionary
 *   chapter hint, capped at 0.85 (so it stays below a full own-text match).
 * - Match percentage = round(100 * sum(concept weights) / concept count).
 * - Sort order: weighted score desc, depth asc, source order asc. Source order
 *   is the original index order, so equal scores are deterministic and prefer
 *   main/shallow rubrics before deeper or later duplicates.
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

const OWN_PHRASE_WEIGHT = 0.95;
const PATH_BASE_WEIGHT = 0.55;
const PATH_DEPTH_DECAY = 0.15;
const CHAPTER_HINT_BONUS = 0.1;
const OWN_TOKEN_BONUS = 0.25;
const MAX_PATH_WEIGHT = 0.85;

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
 * Fraction of a multi-word phrase's tokens that appear in the rubric's own text.
 * @param {string} ownText Normalised own rubric text.
 * @param {string} phrase Normalised term.
 * @returns {number}
 */
function ownTokenCoverage(ownText, phrase) {
  const tokens = phrase.split(' ').filter(Boolean);
  if (tokens.length <= 1) return 0;
  const haystack = ` ${ownText} `;
  let hit = 0;
  for (const token of tokens) {
    if (haystack.includes(` ${token} `)) hit += 1;
  }
  return hit / tokens.length;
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
  const depth = Math.max(0, Number(entry.depth) || 0);
  const pathWeight = PATH_BASE_WEIGHT / (1 + PATH_DEPTH_DECAY * depth);
  for (const term of terms) {
    for (const variant of termVariants(term)) {
      if (!variant) continue;
      if (containsTerm(entry.searchText, variant)) {
        if (entry.searchText === variant) exactText = true;
        best = Math.max(best, OWN_PHRASE_WEIGHT);
        continue;
      }
      if (containsTerm(entry.searchPath, variant)) {
        const partialOwn = OWN_TOKEN_BONUS * ownTokenCoverage(entry.searchText, variant);
        best = Math.max(best, Math.min(MAX_PATH_WEIGHT, pathWeight + partialOwn));
      }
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

  /** @type {{ entry: any, order: number, score: number, matchedConcepts: number, exactTextMatches: number, chapterMatches: number }[]} */
  const matches = [];
  for (let order = 0; order < entries.length; order += 1) {
    const entry = entries[order];
    if (chapter && entry.chapterId !== chapter) continue;
    let score = 0;
    let matchedConcepts = 0;
    let exactTextMatches = 0;
    let chapterMatches = 0;
    for (const concept of translated.concepts) {
      const conceptScore = scoreConcept(entry, concept.terms);
      if (conceptScore.weight > 0) {
        const chapterHit = Boolean(concept.chapter && concept.chapter === entry.chapterId);
        let conceptWeight = conceptScore.weight;
        if (chapterHit) {
          const cap = conceptWeight >= OWN_PHRASE_WEIGHT ? 1 : MAX_PATH_WEIGHT;
          conceptWeight = Math.min(cap, conceptWeight + CHAPTER_HINT_BONUS);
          chapterMatches += 1;
        }
        score += conceptWeight;
        matchedConcepts += 1;
        if (conceptScore.exactText) exactTextMatches += 1;
      }
    }
    if (matchedConcepts === 0) continue;
    matches.push({ entry, order, score, matchedConcepts, exactTextMatches, chapterMatches });
  }

  matches.sort(
    (a, b) =>
      b.score - a.score ||
      (Number(a.entry.depth) || 0) - (Number(b.entry.depth) || 0) ||
      a.order - b.order,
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
