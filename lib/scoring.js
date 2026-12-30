// @ts-check
/**
 * Deterministic Case Matrix scoring.
 *
 * Pure functions only: no DOM, no network, no randomness, no I/O.
 *
 * Rules:
 * - Canonical remedy key = abbr.trim().toLowerCase().replace(/\.+$/, '').
 * - A remedy appearing more than once in one rubric keeps its highest grade
 *   (duplicates are logged in `duplicateRemedies`).
 * - A rubric added twice to the basket (same non-empty id) is ignored after
 *   the first occurrence (logged in `ignoredDuplicateRubrics`).
 * - Score = sum of grades over the basket's unique rubrics.
 * - Coverage = number of rubric columns containing the remedy (`coverage`),
 *   with `coverageRatio = coverage / basketSize`.
 * - Default ranking: score desc, coverage desc, key asc (code points).
 * - Every entry tied with the top score AND top coverage has `winner: true`.
 */
import { canonicalKey, compareCodePoints } from './remedies.js';

export { canonicalKey };

/** @typedef {{ strategy?: string | ((a: RankedRemedy, b: RankedRemedy) => number), remedies?: any, glossary?: any }} ScoreOptions */

/**
 * @typedef {{
 *   code: string, id: string, chapterId: string | null, path: string[], text: string,
 *   page: number | null, sourceUrl: string | null, depth: number | null,
 * }} BasketRubric
 */

/**
 * @typedef {{
 *   rank: number, key: string, abbr: string, name: string | null,
 *   score: number, coverage: number, coverageRatio: number,
 *   grades: (number | null)[], winner: boolean,
 * }} RankedRemedy
 */

/**
 * @typedef {{
 *   strategy: string, basketSize: number,
 *   rubrics: BasketRubric[], entries: RankedRemedy[],
 *   winners: string[],
 *   ignoredDuplicateRubrics: string[],
 *   duplicateRemedies: { rubricId: string, key: string, keptGrade: number, droppedGrades: number[] }[],
 * }} ScoreResult
 */

/**
 * Default comparator: score desc, coverage desc, key asc.
 * @param {RankedRemedy} a
 * @param {RankedRemedy} b
 * @returns {number}
 */
function compareDefault(a, b) {
  if (b.score !== a.score) return b.score - a.score;
  if (b.coverage !== a.coverage) return b.coverage - a.coverage;
  return compareCodePoints(a.key, b.key);
}

export const DEFAULT_STRATEGY = 'default';

/** @type {Record<string, (a: RankedRemedy, b: RankedRemedy) => number>} */
export const RANKING_STRATEGIES = Object.freeze({
  default: compareDefault,
  'score-desc-coverage-desc-key-asc': compareDefault,
});

/**
 * @param {string | ((a: RankedRemedy, b: RankedRemedy) => number)} strategy
 * @returns {(a: RankedRemedy, b: RankedRemedy) => number}
 */
function resolveStrategy(strategy) {
  if (typeof strategy === 'function') return strategy;
  if (typeof strategy === 'string' && Object.prototype.hasOwnProperty.call(RANKING_STRATEGIES, strategy)) {
    return RANKING_STRATEGIES[strategy];
  }
  throw new RangeError(`Unknown scoring strategy: ${String(strategy)}`);
}

/**
 * Build a key -> { abbr, name } lookup from an array, Map or plain object.
 * @param {any} remedies
 * @returns {Map<string, { abbr: string | null, name: string | null }>}
 */
function buildGlossary(remedies) {
  const map = new Map();
  if (!remedies) return map;
  const add = (key, value) => {
    if (!key || !value || typeof value !== 'object') return;
    const canonical = canonicalKey(String(key));
    if (!canonical) return;
    const abbr = typeof value.abbr === 'string' && value.abbr.trim() ? value.abbr : null;
    const name = typeof value.name === 'string' && value.name.trim() ? value.name : null;
    map.set(canonical, { abbr, name });
  };
  if (Array.isArray(remedies)) {
    for (const entry of remedies) add(entry?.key ?? entry?.abbr, entry);
  } else if (remedies instanceof Map) {
    for (const [key, value] of remedies) add(key, value);
  } else if (typeof remedies === 'object') {
    for (const [key, value] of Object.entries(remedies)) {
      if (typeof value === 'string') add(key, { name: value, abbr: null });
      else add(key, value);
    }
  }
  return map;
}

/**
 * Score a case basket deterministically.
 * @param {any[]} inputRubrics selected rubric objects in basket order (R1..Rn)
 * @param {ScoreOptions | string} [options]
 * @returns {ScoreResult}
 */
export function scoreCase(inputRubrics, options = {}) {
  if (!Array.isArray(inputRubrics)) throw new TypeError('rubrics must be an array');
  const opts = typeof options === 'string' ? { strategy: options } : (options ?? {});
  const strategyName = opts.strategy ?? DEFAULT_STRATEGY;
  const compare = resolveStrategy(strategyName);
  const glossary = buildGlossary(opts.remedies ?? opts.glossary);

  /** @type {string[]} */
  const ignoredDuplicateRubrics = [];
  /** @type {{ rubricId: string, key: string, keptGrade: number, droppedGrades: number[] }[]} */
  const duplicateRemedies = [];
  const seenIds = new Set();
  /** @type {{ meta: BasketRubric, remedies: Map<string, { grade: number, abbr: string }> }[]} */
  const normalized = [];

  for (const rubric of inputRubrics) {
    if (!rubric || typeof rubric !== 'object') throw new TypeError('each rubric must be an object');
    if (typeof rubric.id !== 'string' || rubric.id.length === 0) {
      throw new TypeError('each rubric must have a non-empty string id');
    }
    if (seenIds.has(rubric.id)) {
      ignoredDuplicateRubrics.push(rubric.id);
      continue;
    }
    seenIds.add(rubric.id);
    if (rubric.remedies !== undefined && !Array.isArray(rubric.remedies)) {
      throw new TypeError(`rubric ${rubric.id} remedies must be an array`);
    }
    /** @type {Map<string, { grade: number, abbr: string, droppedGrades: number[] }>} */
    const perRubric = new Map();
    for (const remedy of rubric.remedies ?? []) {
      if (!remedy || typeof remedy.abbr !== 'string' || !remedy.abbr.trim()) {
        throw new TypeError(`rubric ${rubric.id} has a remedy with an empty abbreviation`);
      }
      if (!Number.isInteger(remedy.grade) || remedy.grade < 1 || remedy.grade > 3) {
        throw new TypeError(`rubric ${rubric.id} remedy "${remedy.abbr}" has an invalid grade`);
      }
      const key = canonicalKey(remedy.abbr);
      const existing = perRubric.get(key);
      if (!existing) {
        perRubric.set(key, { grade: remedy.grade, abbr: remedy.abbr, droppedGrades: [] });
      } else if (remedy.grade > existing.grade) {
        existing.droppedGrades.push(existing.grade);
        existing.grade = remedy.grade;
        existing.abbr = remedy.abbr;
      } else {
        existing.droppedGrades.push(remedy.grade);
      }
    }
    for (const [key, data] of perRubric) {
      if (data.droppedGrades.length > 0) {
        duplicateRemedies.push({
          rubricId: rubric.id,
          key,
          keptGrade: data.grade,
          droppedGrades: data.droppedGrades,
        });
      }
    }
    const code = `R${normalized.length + 1}`;
    normalized.push({
      meta: {
        code,
        id: rubric.id,
        chapterId: rubric.chapterId ?? null,
        path: Array.isArray(rubric.path) ? [...rubric.path] : [],
        text: typeof rubric.text === 'string' ? rubric.text : '',
        page: rubric.page ?? null,
        sourceUrl: rubric.sourceUrl ?? null,
        depth: rubric.depth ?? null,
      },
      remedies: new Map([...perRubric].map(([key, data]) => [key, { grade: data.grade, abbr: data.abbr }])),
    });
  }

  const basketSize = normalized.length;
  /** @type {Map<string, { key: string, abbr: string, bestGrade: number, score: number, coverage: number, grades: (number | null)[] }>} */
  const entryByKey = new Map();
  for (let column = 0; column < normalized.length; column += 1) {
    for (const [key, data] of normalized[column].remedies) {
      let entry = entryByKey.get(key);
      if (!entry) {
        entry = {
          key,
          abbr: data.abbr,
          bestGrade: 0,
          score: 0,
          coverage: 0,
          grades: Array(basketSize).fill(null),
        };
        entryByKey.set(key, entry);
      }
      entry.score += data.grade;
      entry.coverage += 1;
      entry.grades[column] = data.grade;
      // Display abbreviation: raw abbr of the highest-grade occurrence, first wins ties.
      if (data.grade > entry.bestGrade) {
        entry.bestGrade = data.grade;
        entry.abbr = data.abbr;
      }
    }
  }

  /** @type {RankedRemedy[]} */
  const entries = [...entryByKey.values()].map((entry) => {
    const gloss = glossary.get(entry.key);
    return {
      rank: 0,
      key: entry.key,
      abbr: gloss?.abbr ?? entry.abbr,
      name: gloss?.name ?? null,
      score: entry.score,
      coverage: entry.coverage,
      coverageRatio: basketSize > 0 ? entry.coverage / basketSize : 0,
      grades: entry.grades,
      winner: false,
    };
  });
  entries.sort(compare);
  let topScore = -Infinity;
  let topCoverage = -Infinity;
  for (const entry of entries) {
    if (entry.score > topScore) topScore = entry.score;
    if (entry.coverage > topCoverage) topCoverage = entry.coverage;
  }
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    entry.rank = i + 1;
    entry.winner = entry.score === topScore && entry.coverage === topCoverage;
  }
  const winners = entries.filter((entry) => entry.winner).map((entry) => entry.key);
  const strategyLabel = typeof strategyName === 'function'
    ? (strategyName.name || 'custom')
    : (compare === compareDefault ? DEFAULT_STRATEGY : strategyName);

  return {
    strategy: strategyLabel,
    basketSize,
    rubrics: normalized.map((item) => item.meta),
    entries,
    winners,
    ignoredDuplicateRubrics,
    duplicateRemedies,
  };
}

/** Alias used by some callers/tests for the same pure scoring function. */
export const rankRemedies = scoreCase;
