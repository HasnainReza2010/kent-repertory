#!/usr/bin/env node
// @ts-check
/**
 * Build the deterministic search index from data/processed/ and the Bangla ->
 * English dictionary.
 *
 * Usage:
 *   node scripts/build-index.js
 *
 * Writes data/index/search-index.json (compact JSON, no timestamp so re-runs are
 * byte-identical). Refuses to write an index if a dictionary English term does
 * not occur in any rubric path/text.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeSearchText } from '../lib/normalize.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROCESSED_DIR = path.join(ROOT, 'data', 'processed');
const DICTIONARY_PATH = path.join(ROOT, 'data', 'dictionary', 'bn-en.json');
const INDEX_DIR = path.join(ROOT, 'data', 'index');
const INDEX_PATH = path.join(INDEX_DIR, 'search-index.json');

/**
 * @param {string} filePath
 */
function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

/**
 * @param {string} haystack
 * @param {string} needle
 */
function containsTerm(haystack, needle) {
  return ` ${haystack} `.includes(` ${needle} `);
}

function main() {
  const manifest = readJson(path.join(PROCESSED_DIR, 'manifest.json'));
  const dictionary = readJson(DICTIONARY_PATH);
  if (!Array.isArray(manifest.chapters)) throw new Error('processed manifest has no chapters array');
  if (!Array.isArray(dictionary.entries)) throw new Error('dictionary has no entries array');

  /** @type {any[]} */
  const entries = [];
  /** @type {Map<string, string>} */
  const chapterNames = new Map();
  for (const chapter of manifest.chapters) {
    const filePath = path.join(PROCESSED_DIR, `${chapter.id}.json`);
    if (!fs.existsSync(filePath)) throw new Error(`missing processed chapter file: ${chapter.id}.json`);
    const data = readJson(filePath);
    if (!Array.isArray(data.rubrics)) throw new Error(`${chapter.id}.json has no rubrics array`);
    chapterNames.set(chapter.id, chapter.name);
    for (const rubric of data.rubrics) {
      const pathText = Array.isArray(rubric.path) ? rubric.path.join(' ') : '';
      entries.push({
        id: rubric.id,
        chapterId: rubric.chapterId,
        depth: rubric.depth,
        path: rubric.path,
        text: rubric.text,
        page: rubric.page,
        sourceUrl: rubric.sourceUrl,
        parentId: rubric.parentId,
        // Flat [abbr, grade, ...] pairs keep the index small and fast to parse;
        // search.js expands the top results back to { abbr, grade } objects.
        remedies: rubric.remedies.flatMap((remedy) => [remedy.abbr, remedy.grade]),
        searchText: normalizeSearchText(rubric.text),
        searchPath: normalizeSearchText(pathText),
      });
    }
  }

  // Verify dictionary chapter hints and that every English term matches at
  // least one rubric path/text.
  const chapterIds = new Set(manifest.chapters.map((chapter) => chapter.id));
  const corpus = ` ${entries.map((entry) => entry.searchPath).join(' ')} `;
  const missing = [];
  for (const entry of dictionary.entries) {
    if (entry.chapter && !chapterIds.has(entry.chapter)) {
      missing.push(`${entry.bn[0]} -> unknown chapter ${entry.chapter}`);
    }
    for (const term of entry.en) {
      const key = normalizeSearchText(term);
      if (key && !containsTerm(corpus, key)) {
        missing.push(`${entry.bn[0]} -> ${term}`);
      }
    }
  }
  if (missing.length) {
    console.error(`Dictionary terms not found in the repertory corpus (${missing.length}):`);
    for (const line of missing) console.error(`  - ${line}`);
    process.exitCode = 1;
    return;
  }

  const index = {
    version: 1,
    parserVersion: manifest.parserVersion,
    chapterCount: manifest.chapters.length,
    rubricCount: entries.length,
    entries,
  };
  fs.mkdirSync(INDEX_DIR, { recursive: true });
  const payload = `${JSON.stringify(index)}\n`;
  fs.writeFileSync(INDEX_PATH, payload);

  const bytes = Buffer.byteLength(payload);
  console.log(`Indexed ${entries.length} rubrics across ${manifest.chapters.length} chapters`);
  console.log(`Dictionary entries: ${dictionary.entries.length}; all English terms matched the corpus`);
  console.log(`Wrote ${path.relative(ROOT, INDEX_PATH)} (${bytes} bytes, ${(bytes / 1024 / 1024).toFixed(2)} MB)`);
}

try {
  main();
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
}
