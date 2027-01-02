// @ts-check
/**
 * Pure Clarify helpers: child summaries, modality categories, real-option
 * clinician questions and reverse dictionary glosses. No DOM, no I/O.
 */

export const DEFAULT_CHILDREN_LIMIT = 24;
export const MAX_CHILDREN_LIMIT = 100;
export const MAX_QUESTION_OPTIONS = 6;

/** @param {string} value */
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Count remedies by Kent grade without mutating or trusting malformed entries.
 * @param {unknown} remedies
 * @returns {{ remedyCount: number, grades: { 1: number, 2: number, 3: number } }}
 */
export function summarizeRemedies(remedies) {
  /** @type {{ 1: number, 2: number, 3: number }} */
  const grades = { 1: 0, 2: 0, 3: 0 };
  let remedyCount = 0;
  if (Array.isArray(remedies)) {
    for (const remedy of remedies) {
      if (!remedy || typeof remedy !== 'object') continue;
      const grade = /** @type {any} */ (remedy).grade;
      const abbr = /** @type {any} */ (remedy).abbr;
      if (typeof abbr !== 'string' || !abbr.trim()) continue;
      if (grade !== 1 && grade !== 2 && grade !== 3) continue;
      grades[grade] += 1;
      remedyCount += 1;
    }
  }
  return { remedyCount, grades };
}

/**
 * Build a conservative English -> first Bangla gloss map from bn-en.json.
 * @param {any} dictionary
 * @returns {Map<string, string>}
 */
export function createReverseGlossary(dictionary) {
  const map = new Map();
  const entries = Array.isArray(dictionary?.entries) ? dictionary.entries : [];
  for (const entry of entries) {
    if (!entry || !Array.isArray(entry.en) || !Array.isArray(entry.bn)) continue;
    const bn = entry.bn.find((item) => typeof item === 'string' && item.trim());
    if (!bn) continue;
    for (const en of entry.en) {
      if (typeof en !== 'string') continue;
      const key = en.trim().toLowerCase().replace(/\s+/g, ' ');
      if (key && !map.has(key)) map.set(key, bn.trim());
    }
  }
  return map;
}

/**
 * Look up a short Bangla gloss using exact dictionary phrases only.
 * Never machine-translates and never invents a medical term.
 * @param {unknown} text
 * @param {Map<string, string>} glossary
 * @returns {string | null}
 */
export function lookupBanglaGloss(text, glossary) {
  if (!(glossary instanceof Map)) return null;
  const raw = String(text ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!raw) return null;
  const withoutParenthetical = raw.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const firstClause = raw.split(',')[0].trim();
  const candidates = [raw, raw.replace(/[.,;:]+$/g, ''), firstClause, withoutParenthetical];
  for (const candidate of candidates) {
    if (candidate && glossary.has(candidate)) return glossary.get(candidate) ?? null;
  }
  return null;
}

/**
 * Detect one modality category using the documented keyword config order.
 * Earlier categories win when a sub-rubric label matches several keywords.
 * @param {unknown} text
 * @param {any} config
 * @returns {string}
 */
export function detectModalityCategory(text, config) {
  const lower = String(text ?? '').toLowerCase();
  const categories = Array.isArray(config?.categories) ? config.categories : [];
  for (const category of categories) {
    if (!category || typeof category.id !== 'string' || category.id === 'other') continue;
    if (!Array.isArray(category.keywords)) continue;
    for (const keyword of category.keywords) {
      if (typeof keyword !== 'string') continue;
      const needle = keyword.trim().toLowerCase();
      if (!needle) continue;
      const pattern = `(^|[^a-z0-9])${escapeRegExp(needle)}($|[^a-z0-9])`;
      if (new RegExp(pattern).test(lower)) return category.id;
    }
  }
  return 'other';
}

/**
 * @param {any} rubric
 * @returns {{ id: string, chapterId: string | null, text: string, depth: number, path: string[], page: number | null, sourceUrl: string | null, parentId: string | null }}
 */
function parentSummary(rubric) {
  if (!rubric || typeof rubric !== 'object') {
    return { id: '', chapterId: null, text: '', depth: 0, path: [], page: null, sourceUrl: null, parentId: null };
  }
  return {
    id: String(rubric.id ?? ''),
    chapterId: typeof rubric.chapterId === 'string' ? rubric.chapterId : null,
    text: typeof rubric.text === 'string' ? rubric.text : '',
    depth: Number.isFinite(rubric.depth) ? rubric.depth : 0,
    path: Array.isArray(rubric.path)
      ? rubric.path.filter((part) => typeof part === 'string')
      : [],
    page: Number.isFinite(rubric.page) ? rubric.page : null,
    sourceUrl: typeof rubric.sourceUrl === 'string' ? rubric.sourceUrl : null,
    parentId: typeof rubric.parentId === 'string' ? rubric.parentId : null,
  };
}

/**
 * Build one direct-child summary for the Clarify UI.
 * @param {any} rubric
 * @param {{ config: any, glossary: Map<string, string>, childCount: number }} options
 */
function summarizeChild(rubric, { config, glossary, childCount }) {
  const counts = summarizeRemedies(rubric.remedies);
  const text = typeof rubric.text === 'string' ? rubric.text : '';
  return {
    ...parentSummary(rubric),
    remedyCount: counts.remedyCount,
    grades: counts.grades,
    childCount,
    category: detectModalityCategory(text, config),
    bn: lookupBanglaGloss(text, glossary),
  };
}

/**
 * @param {{ text: string, bn: string | null }[]} options
 * @param {string} lang
 */
function formatOptions(options, lang) {
  return options
    .map((option) => (lang === 'bn' && option.bn ? `${option.bn} (${option.text})` : option.text))
    .join(', ');
}

/**
 * Build rule-based clinician prompts from real direct-child options.
 * @param {any[]} childSummaries
 * @param {any} config
 */
export function buildClarifyQuestions(childSummaries, config) {
  const items = [];
  const categories = Array.isArray(config?.categories) ? config.categories : [];
  for (const category of categories) {
    if (!category || typeof category.id !== 'string' || category.id === 'other') continue;
    if (!category.question || typeof category.question !== 'object') continue;
    const matches = childSummaries.filter((child) => child.category === category.id);
    if (!matches.length) continue;

    /** @type {{ text: string, bn: string | null }[]} */
    const options = [];
    const seen = new Set();
    for (const child of matches) {
      const key = child.text.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      options.push({ text: child.text, bn: child.bn ?? null });
      if (options.length >= MAX_QUESTION_OPTIONS) break;
    }
    if (!options.length) continue;

    const label = {
      bn: typeof category.label?.bn === 'string' ? category.label.bn : category.id,
      en: typeof category.label?.en === 'string' ? category.label.en : category.id,
    };
    const template = category.question;
    const makeText = (/** @type {'bn' | 'en'} */ lang) => {
      const raw =
        typeof template[lang] === 'string'
          ? template[lang]
          : typeof template.en === 'string'
            ? template.en
            : '';
      return raw.replace(/\{options\}/g, formatOptions(options, lang));
    };
    items.push({
      id: category.id,
      label,
      text: { bn: makeText('bn'), en: makeText('en') },
      options,
      matchedCount: matches.length,
    });
  }

  const generic = (Array.isArray(config?.generic) ? config.generic : [])
    .filter((item) => item && typeof item.id === 'string')
    .map((item) => ({
      id: item.id,
      text: {
        bn: typeof item.bn === 'string' ? item.bn : '',
        en: typeof item.en === 'string' ? item.en : '',
      },
    }));

  return {
    items,
    generic,
    genericLabel: {
      bn: typeof config?.genericLabel?.bn === 'string' ? config.genericLabel.bn : '',
      en: typeof config?.genericLabel?.en === 'string' ? config.genericLabel.en : '',
    },
  };
}

/**
 * Build the full GET /api/rubric/:id Clarify payload from a chapter's rubrics.
 * Handles roots/orphans (parentId null) and missing parents gracefully.
 * @param {{
 *   chapter: any,
 *   rubric: any,
 *   rubrics: any[],
 *   config: any,
 *   glossary: Map<string, string>,
 *   childLimit?: number,
 *   childOffset?: number,
 * }} input
 */
export function buildRubricDetail({
  chapter,
  rubric,
  rubrics,
  config,
  glossary,
  childLimit = DEFAULT_CHILDREN_LIMIT,
  childOffset = 0,
}) {
  const list = Array.isArray(rubrics) ? rubrics : [];
  const limit = Number.isInteger(childLimit) && childLimit > 0 ? Math.min(childLimit, MAX_CHILDREN_LIMIT) : DEFAULT_CHILDREN_LIMIT;
  const offset = Number.isInteger(childOffset) && childOffset > 0 ? childOffset : 0;

  const byId = new Map();
  /** @type {Map<string, number>} */
  const childCounts = new Map();
  for (const item of list) {
    if (!item || typeof item.id !== 'string') continue;
    byId.set(item.id, item);
    if (typeof item.parentId === 'string' && item.parentId) {
      childCounts.set(item.parentId, (childCounts.get(item.parentId) ?? 0) + 1);
    }
  }

  const direct = [];
  for (let index = 0; index < list.length; index += 1) {
    const item = list[index];
    if (!item || item.parentId !== rubric.id) continue;
    const summary = summarizeChild(item, {
      config,
      glossary,
      childCount: childCounts.get(item.id) ?? 0,
    });
    direct.push({ summary, index });
  }
  direct.sort(
    (a, b) =>
      b.summary.remedyCount - a.summary.remedyCount ||
      a.index - b.index ||
      (a.summary.id < b.summary.id ? -1 : a.summary.id > b.summary.id ? 1 : 0),
  );
  const ordered = direct.map((entry) => entry.summary);
  const pageItems = ordered.slice(offset, offset + limit);
  const children = {
    items: pageItems,
    total: ordered.length,
    limit,
    offset,
    hasMore: offset + pageItems.length < ordered.length,
  };

  const parentRubric =
    typeof rubric.parentId === 'string' && rubric.parentId && rubric.parentId !== rubric.id
      ? byId.get(rubric.parentId) ?? null
      : null;
  const parent = parentRubric ? parentSummary(parentRubric) : null;

  const categories = (Array.isArray(config?.categories) ? config.categories : [])
    .filter((item) => item && typeof item.id === 'string')
    .map((item) => ({
      id: item.id,
      label: {
        bn: typeof item.label?.bn === 'string' ? item.label.bn : item.id,
        en: typeof item.label?.en === 'string' ? item.label.en : item.id,
      },
    }));

  return {
    chapter,
    rubric,
    parent,
    children,
    questions: buildClarifyQuestions(ordered, config),
    categories,
  };
}
