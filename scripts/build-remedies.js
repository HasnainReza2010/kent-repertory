#!/usr/bin/env node
// @ts-check
/**
 * Build data/processed/remedies.json from the processed rubric corpus.
 *
 * Usage:
 *   node scripts/build-remedies.js [--processed data/processed]
 *
 * Output schema: array of { key, abbr, name } sorted by key (code point).
 * Key is `abbr.trim().toLowerCase().replace(/\\.+$/, '')`.
 *
 * If the glossary raw HTML (data/raw/books/kentrep/kentreme.htm) is absent,
 * this script writes abbreviation-only entries with `name: null` (never
 * invented). It refuses to silently ignore a cached glossary until its HTML
 * has been inspected and a real parser is added.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalKey, compareCodePoints } from '../lib/remedies.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GLOSSARY_RAW = path.join(ROOT, 'data', 'raw', 'books', 'kentrep', 'kentreme.htm');

function parseArgs(argv) {
  let processedDir = path.join(ROOT, 'data', 'processed');
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/build-remedies.js [--processed data/processed]');
      process.exit(0);
    } else if (arg === '--processed') {
      processedDir = path.resolve(argv[++i]);
    } else if (arg.startsWith('--processed=')) {
      processedDir = path.resolve(arg.slice('--processed='.length));
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { processedDir };
}

function main() {
  const { processedDir } = parseArgs(process.argv.slice(2));
  if (fs.existsSync(GLOSSARY_RAW)) {
    throw new Error(
      'kentreme.htm is cached, but no glossary parser has been verified against its HTML yet. '
      + 'Inspect the page structure and implement the parser instead of guessing names.',
    );
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(processedDir, 'manifest.json'), 'utf8'));
  /** @type {Map<string, Map<string, number>>} */
  const variantsByKey = new Map();
  let occurrences = 0;
  for (const chapter of manifest.chapters) {
    const data = JSON.parse(fs.readFileSync(path.join(processedDir, `${chapter.id}.json`), 'utf8'));
    for (const rubric of data.rubrics) {
      for (const remedy of rubric.remedies) {
        const key = canonicalKey(remedy.abbr);
        if (!variantsByKey.has(key)) variantsByKey.set(key, new Map());
        const variants = variantsByKey.get(key);
        variants.set(remedy.abbr, (variants.get(remedy.abbr) || 0) + 1);
        occurrences += 1;
      }
    }
  }
  const entries = [...variantsByKey.entries()]
    .sort((a, b) => compareCodePoints(a[0], b[0]))
    .map(([key, variants]) => {
      const [abbr] = [...variants.entries()]
        .sort((a, b) => b[1] - a[1] || compareCodePoints(a[0], b[0]))[0];
      return { key, abbr, name: null };
    });
  const outFile = path.join(processedDir, 'remedies.json');
  fs.writeFileSync(outFile, `${JSON.stringify(entries, null, 2)}\n`, 'utf8');
  console.log(`Wrote ${path.relative(ROOT, outFile)}`);
  console.log(`  glossary: unavailable (abbreviation-only fallback, name: null)`);
  console.log(`  distinct canonical keys: ${entries.length}; source occurrences: ${occurrences}`);
}

try {
  main();
} catch (err) {
  console.error(`build-remedies failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
