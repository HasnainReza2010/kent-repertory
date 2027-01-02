// @ts-check
/**
 * Lazy, cached file loading for API handlers.
 *
 * This is the only module that touches data files for the app; lib/ stays pure.
 * Promises are cached at module scope so warm serverless invocations reuse the
 * parsed index, dictionary, manifest and chapter files.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PROCESSED_DIR = path.join(ROOT, 'data', 'processed');
const DICTIONARY_PATH = path.join(ROOT, 'data', 'dictionary', 'bn-en.json');
const INDEX_PATH = path.join(ROOT, 'data', 'index', 'search-index.json');
const CLARIFY_CONFIG_PATH = path.join(ROOT, 'data', 'clarify', 'questions.json');

/**
 * @template T
 * @param {string} filePath
 * @returns {Promise<T>}
 */
async function readJson(filePath) {
  const text = await readFile(filePath, 'utf8');
  return JSON.parse(text);
}

/** @type {Promise<any> | undefined} */
let dictionaryPromise;
/** @type {Promise<any> | undefined} */
let indexPromise;
/** @type {Promise<any> | undefined} */
let manifestPromise;
/** @type {Promise<any> | undefined} */
let clarifyConfigPromise;
/** @type {Map<string, Promise<any>>} */
const chapterPromises = new Map();

/** @returns {Promise<any>} */
export function getDictionary() {
  dictionaryPromise ??= readJson(DICTIONARY_PATH).catch((err) => {
    dictionaryPromise = undefined;
    throw err;
  });
  return dictionaryPromise;
}

/** @returns {Promise<any>} */
export function getIndex() {
  indexPromise ??= readJson(INDEX_PATH).catch((err) => {
    indexPromise = undefined;
    throw err;
  });
  return indexPromise;
}

/** @returns {Promise<any>} */
export function getManifest() {
  manifestPromise ??= readJson(path.join(PROCESSED_DIR, 'manifest.json')).catch((err) => {
    manifestPromise = undefined;
    throw err;
  });
  return manifestPromise;
}

/** @returns {Promise<any>} */
export function getClarifyConfig() {
  clarifyConfigPromise ??= readJson(CLARIFY_CONFIG_PATH).catch((err) => {
    clarifyConfigPromise = undefined;
    throw err;
  });
  return clarifyConfigPromise;
}

/**
 * Load one processed chapter file by its manifest id.
 * @param {string} chapterId
 * @returns {Promise<any>}
 */
export function getChapter(chapterId) {
  if (!/^[a-z0-9-]+$/.test(chapterId)) {
    return Promise.reject(new Error('invalid chapter id'));
  }
  let pending = chapterPromises.get(chapterId);
  if (!pending) {
    pending = readJson(path.join(PROCESSED_DIR, `${chapterId}.json`)).catch((err) => {
      chapterPromises.delete(chapterId);
      throw err;
    });
    chapterPromises.set(chapterId, pending);
  }
  return pending;
}

/**
 * Find a rubric and its chapter metadata by deterministic rubric id.
 * @param {string} rubricId
 * @returns {Promise<{ chapter: any, rubric: any } | null>}
 */
export async function getRubric(rubricId) {
  const manifest = await getManifest();
  if (!Array.isArray(manifest?.chapters)) return null;
  const candidates = manifest.chapters
    .filter((chapter) => typeof chapter?.id === 'string' && rubricId.startsWith(`${chapter.id}-`))
    .sort((a, b) => b.id.length - a.id.length || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const chapter of candidates) {
    const data = await getChapter(chapter.id);
    const rubric = Array.isArray(data?.rubrics)
      ? data.rubrics.find((item) => item?.id === rubricId)
      : null;
    if (rubric) return { chapter, rubric };
  }
  return null;
}

/**
 * Find several rubrics by deterministic ids, loading each needed chapter once.
 * Returns found rubrics in the order of the requested ids (unknown ids omitted).
 * @param {string[]} rubricIds
 * @returns {Promise<any[]>}
 */
export async function getRubrics(rubricIds) {
  const manifest = await getManifest();
  if (!Array.isArray(manifest?.chapters)) return [];
  const chapters = manifest.chapters
    .filter((chapter) => typeof chapter?.id === 'string')
    .slice()
    .sort((a, b) => b.id.length - a.id.length || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const wantedByChapter = new Map();
  for (const id of rubricIds) {
    if (typeof id !== 'string') continue;
    const chapter = chapters.find((candidate) => id.startsWith(`${candidate.id}-`));
    if (!chapter) continue;
    if (!wantedByChapter.has(chapter.id)) wantedByChapter.set(chapter.id, new Set());
    wantedByChapter.get(chapter.id).add(id);
  }
  const byId = new Map();
  for (const [chapterId, wanted] of wantedByChapter) {
    const data = await getChapter(chapterId);
    if (!Array.isArray(data?.rubrics)) continue;
    for (const rubric of data.rubrics) {
      if (wanted.has(rubric?.id)) byId.set(rubric.id, rubric);
    }
  }
  const result = [];
  const emitted = new Set();
  for (const id of rubricIds) {
    if (emitted.has(id)) continue;
    const rubric = byId.get(id);
    if (rubric) {
      result.push(rubric);
      emitted.add(id);
    }
  }
  return result;
}

/** Clear module-level caches (used by tests). */
export function resetStoreForTests() {
  dictionaryPromise = undefined;
  indexPromise = undefined;
  manifestPromise = undefined;
  clarifyConfigPromise = undefined;
  chapterPromises.clear();
}
