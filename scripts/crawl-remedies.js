#!/usr/bin/env node
// @ts-check
/**
 * Manual, polite, cache-first fetch of Kent's remedy abbreviation glossary.
 *
 * Usage:
 *   node scripts/crawl-remedies.js [--delay 2000] [--cache data/raw]
 *
 * Fetches only http://homeoint.org/books/kentrep/kentreme.htm into
 * data/raw/books/kentrep/kentreme.htm, honouring cached robots.txt, the
 * project User-Agent, a 1-2 s delay and cache-first semantics. Run manually
 * (never from the app).
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_DELAY_MS,
  DEFAULT_USER_AGENT,
  cachePathFor,
  createFetcher,
  isAllowedByRobots,
  parseRobots,
  urlToCacheRel,
} from '../lib/crawl.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const GLOSSARY_URL = 'http://homeoint.org/books/kentrep/kentreme.htm';
const ROBOTS_URL = 'http://homeoint.org/robots.txt';

function parseArgs(argv) {
  let delayMs = DEFAULT_DELAY_MS;
  let cacheRoot = path.join(ROOT, 'data', 'raw');
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/crawl-remedies.js [--delay 2000] [--cache data/raw]');
      process.exit(0);
    } else if (arg === '--delay') {
      delayMs = Number(argv[++i]);
    } else if (arg.startsWith('--delay=')) {
      delayMs = Number(arg.slice('--delay='.length));
    } else if (arg === '--cache') {
      cacheRoot = path.resolve(argv[++i]);
    } else if (arg.startsWith('--cache=')) {
      cacheRoot = path.resolve(arg.slice('--cache='.length));
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (!Number.isFinite(delayMs) || delayMs < 0) throw new Error('--delay needs a non-negative number');
  if (delayMs < 1000 && !process.env.KENT_ALLOW_FAST_CRAWL) {
    throw new Error('delay must be at least 1000 ms (polite crawl)');
  }
  return { delayMs, cacheRoot };
}

async function readIfExists(file) {
  try {
    return await readFile(file);
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw err;
  }
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(2);
  }
  const rel = urlToCacheRel(GLOSSARY_URL);
  const target = cachePathFor(options.cacheRoot, rel);
  const cached = await readIfExists(target);
  if (cached) {
    console.log(`cached  ${rel} (${cached.length} bytes); no request made`);
    return;
  }

  // Honour robots.txt from the existing raw cache first, never parallel.
  let robots = { rules: [] };
  const robotsCache = cachePathFor(options.cacheRoot, urlToCacheRel(ROBOTS_URL));
  const cachedRobots = await readIfExists(robotsCache);
  if (cachedRobots) {
    robots = parseRobots(new TextDecoder('latin1').decode(cachedRobots));
  } else {
    const robotsFetcher = createFetcher({ delayMs: options.delayMs, userAgent: DEFAULT_USER_AGENT });
    try {
      const { bytes } = await robotsFetcher.fetchBytes(ROBOTS_URL);
      await mkdir(path.dirname(robotsCache), { recursive: true });
      await writeFile(robotsCache, bytes);
      robots = parseRobots(new TextDecoder('latin1').decode(bytes));
      console.log(`fetched robots.txt (${bytes.length} bytes)`);
    } catch (err) {
      const status = /** @type {any} */ (err)?.status;
      if (status !== 404 && status !== 410) throw err;
      console.log('robots.txt not found (HTTP 404/410): crawling allowed');
    }
  }
  const pathname = new URL(GLOSSARY_URL).pathname;
  if (!isAllowedByRobots(robots, pathname)) {
    throw new Error(`Blocked by robots.txt: ${pathname}`);
  }

  const fetcher = createFetcher({ delayMs: options.delayMs, userAgent: DEFAULT_USER_AGENT });
  const { bytes } = await fetcher.fetchBytes(GLOSSARY_URL);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes);
  console.log(`fetched ${rel} (${bytes.length} bytes) with User-Agent: ${DEFAULT_USER_AGENT}`);
}

main().catch((err) => {
  console.error(`glossary crawl failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
