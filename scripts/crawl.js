#!/usr/bin/env node
// @ts-check
/**
 * Manual crawler CLI: index -> chapter TOC pages -> page content files.
 *
 * Usage:
 *   node scripts/crawl.js --chapters hearing,vertigo
 *   node scripts/crawl.js --all                 # full crawl (only after approval)
 *
 * Cached HTML is stored under data/raw/ mirroring the source URL path.
 * Re-running reuses the cache, so the crawl is resumable and idempotent.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crawlSite, DEFAULT_DELAY_MS } from '../lib/crawl.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @param {string[]} argv
 */
function parseArgs(argv) {
  /** @type {{ chapters: string[] | null, all: boolean, delayMs: number, cacheRoot: string, help: boolean }} */
  const options = {
    chapters: null,
    all: false,
    delayMs: DEFAULT_DELAY_MS,
    cacheRoot: path.join(ROOT, 'data', 'raw'),
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--all') {
      options.all = true;
    } else if (arg === '--chapters') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error('--chapters needs a comma-separated value');
      options.chapters = value.split(',').map((s) => s.trim()).filter(Boolean);
      i += 1;
    } else if (arg.startsWith('--chapters=')) {
      options.chapters = arg.slice('--chapters='.length).split(',').map((s) => s.trim()).filter(Boolean);
    } else if (arg === '--delay') {
      const value = Number(argv[i + 1]);
      if (!Number.isFinite(value) || value < 0) throw new Error('--delay needs a non-negative number of milliseconds');
      options.delayMs = value;
      i += 1;
    } else if (arg.startsWith('--delay=')) {
      const value = Number(arg.slice('--delay='.length));
      if (!Number.isFinite(value) || value < 0) throw new Error('--delay needs a non-negative number of milliseconds');
      options.delayMs = value;
    } else if (arg === '--cache') {
      const value = argv[i + 1];
      if (!value) throw new Error('--cache needs a directory');
      options.cacheRoot = path.resolve(value);
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

const HELP = `Usage:
  node scripts/crawl.js --chapters <id[,id...]> [--delay <ms>] [--cache <dir>]
  node scripts/crawl.js --all [--delay <ms>] [--cache <dir>]

Chapters are index ids/slugs/names (see data/raw/books/kentrep/index.htm or
docs/GRADE_ENCODING.md). --all runs the full crawl and is intentionally
explicit; a full crawl is only allowed after the Phase 1 pilot is approved.
Delay defaults to ${DEFAULT_DELAY_MS} ms between requests.`;

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(2);
  }
  if (options.help) {
    console.log(HELP);
    return;
  }
  if (!options.all && (!options.chapters || options.chapters.length === 0)) {
    console.error('error: specify --chapters <ids> for a pilot crawl or --all for the full crawl');
    console.error("Run with --help for usage.");
    process.exit(2);
  }
  if (options.all && options.chapters) {
    console.error('error: use either --chapters or --all, not both');
    process.exit(2);
  }
  if (options.delayMs < 1000 && !process.env.KENT_ALLOW_FAST_CRAWL) {
    console.error('error: delay must be at least 1000 ms (polite crawl); set KENT_ALLOW_FAST_CRAWL=1 only for local tests');
    process.exit(2);
  }

  const started = Date.now();
  try {
    const summary = await crawlSite({
      cacheRoot: options.cacheRoot,
      chapters: options.all ? null : options.chapters,
      delayMs: options.delayMs,
      log: (line) => console.log(line),
    });
    console.log('');
    console.log('Crawl summary');
    console.log(`  index chapters: ${summary.indexChapterCount}`);
    console.log(`  target chapters: ${summary.targetChapterCount}`);
    for (const chapter of summary.chapters) {
      console.log(
        `  - ${chapter.id}: pages ${chapter.firstPage}-${chapter.lastPage}, TOC entries ${chapter.tocEntries}, page files ${chapter.pageFiles}`,
      );
    }
    console.log(
      `  requests: ${summary.requests.fetched} fetched (${summary.requests.bytesFetched} bytes), ` +
        `${summary.requests.cached} cached (${summary.requests.bytesCached} bytes)`,
    );
    console.log(`  elapsed: ${((Date.now() - started) / 1000).toFixed(1)}s`);
  } catch (err) {
    console.error(`crawl failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}

main();
