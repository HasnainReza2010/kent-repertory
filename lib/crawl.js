// @ts-check
/**
 * Polite, resumable, cache-first crawler helpers for homeoint.org.
 * Used only by scripts/crawl.js (manual ingestion), never by the web app.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { decodeHtmlBytes } from './html-lite.js';
import { parseIndex, parseChapterToc, INDEX_URL } from './kent-parser.js';

export const SITE_ORIGIN = 'http://homeoint.org';
export const ROBOTS_URL = `${SITE_ORIGIN}/robots.txt`;
export const DEFAULT_DELAY_MS = 2000;
// Placeholder contact URL until O-002 (crawler contact) is answered; see docs/DECISIONS.md.
export const DEFAULT_USER_AGENT =
  'KentRepertoryBot/0.1 (+https://github.com/HasnainReza2010/kent-repertory; phase-1-pilot)';

/** @param {number} ms */
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Map a source URL on homeoint.org to a safe cache-relative path.
 * @param {string} url
 * @returns {string}
 */
export function urlToCacheRel(url) {
  const parsed = new URL(url);
  if (parsed.origin !== SITE_ORIGIN) {
    throw new Error(`Refusing to crawl off-site URL: ${url}`);
  }
  let pathname = parsed.pathname;
  if (pathname === '' || pathname.endsWith('/')) pathname += 'index.html';
  const segments = pathname.split('/').filter(Boolean);
  if (segments.some((s) => s === '.' || s === '..' || s.includes('\\') || s.includes('\0'))) {
    throw new Error(`Unsafe URL path: ${url}`);
  }
  return segments.join('/');
}

/**
 * @param {string} cacheRoot
 * @param {string} rel
 * @returns {string}
 */
export function cachePathFor(cacheRoot, rel) {
  const root = path.resolve(cacheRoot);
  const target = path.resolve(root, rel);
  if (target !== root && !target.startsWith(root + path.sep)) {
    throw new Error(`Cache path escapes cache root: ${rel}`);
  }
  return target;
}

/**
 * Parse robots.txt rules that apply to User-agent: *.
 * Supports prefix matching and simple * / $ globs.
 * @param {string} text
 * @returns {{ rules: { allow: boolean, pattern: string, regex: RegExp }[] }}
 */
export function parseRobots(text) {
  /** @type {{ agents: string[], rules: { allow: boolean, pattern: string, regex: RegExp }[] }[]} */
  const groups = [];
  let current = null;
  let inRules = false;

  const toRegex = (/** @type {string} */ pattern) => {
    let source = '';
    for (let i = 0; i < pattern.length; i += 1) {
      const ch = pattern[i];
      if (ch === '*') source += '.*';
      else if (ch === '$' && i === pattern.length - 1) source += '$';
      else source += ch.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    }
    return new RegExp(`^${source}`);
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) {
      current = null;
      inRules = false;
      continue;
    }
    const sep = line.indexOf(':');
    if (sep === -1) continue;
    const field = line.slice(0, sep).trim().toLowerCase();
    const value = line.slice(sep + 1).trim();
    if (field === 'user-agent') {
      if (!current || inRules) {
        current = { agents: [], rules: [] };
        groups.push(current);
        inRules = false;
      }
      current.agents.push(value.toLowerCase());
    } else if (field === 'allow' || field === 'disallow') {
      if (!current) continue;
      inRules = true;
      if (!value) continue;
      current.rules.push({ allow: field === 'allow', pattern: value, regex: toRegex(value) });
    }
  }

  const rules = [];
  for (const group of groups) {
    if (group.agents.includes('*')) rules.push(...group.rules);
  }
  return { rules };
}

/**
 * @param {{ rules: { allow: boolean, pattern: string, regex: RegExp }[] }} robots
 * @param {string} pathname
 * @returns {boolean}
 */
export function isAllowedByRobots(robots, pathname) {
  let best = null;
  for (const rule of robots.rules) {
    if (!rule.regex.test(pathname)) continue;
    if (
      !best ||
      rule.pattern.length > best.pattern.length ||
      (rule.pattern.length === best.pattern.length && rule.allow)
    ) {
      best = rule;
    }
  }
  return best ? best.allow : true;
}

/**
 * Create a one-request-at-a-time fetcher with a fixed delay between requests,
 * User-Agent header and retry/backoff on network errors, 429 and 5xx.
 * @param {{ fetchImpl?: typeof fetch, sleep?: (ms: number) => Promise<void>, delayMs?: number,
 *   maxRetries?: number, userAgent?: string }} [options]
 */
export function createFetcher(options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const sleep = options.sleep ?? defaultSleep;
  const delayMs = options.delayMs ?? DEFAULT_DELAY_MS;
  const maxRetries = options.maxRetries ?? 3;
  const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
  let requestsMade = 0;

  /**
   * @param {string} url
   * @returns {Promise<{ bytes: Buffer, status: number, contentType: string }>}
   */
  async function fetchBytes(url) {
    let lastError = null;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      if (requestsMade > 0) await sleep(delayMs);
      requestsMade += 1;
      let response;
      try {
        response = await fetchImpl(url, {
          redirect: 'follow',
          headers: {
            'User-Agent': userAgent,
            Accept: 'text/html,text/plain;q=0.9,*/*;q=0.1',
          },
        });
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt === maxRetries) break;
        await sleep(delayMs * 2 ** (attempt + 1));
        continue;
      }

      if (response.status === 429 || response.status >= 500) {
        lastError = new Error(`HTTP ${response.status} for ${url}`);
        if (attempt === maxRetries) break;
        const retryAfter = Number(response.headers.get('retry-after'));
        const backoff =
          Number.isFinite(retryAfter) && retryAfter > 0
            ? retryAfter * 1000
            : delayMs * 2 ** (attempt + 1);
        await sleep(backoff);
        continue;
      }
      if (!response.ok) {
        const err = new Error(`HTTP ${response.status} for ${url}`);
        // @ts-ignore attach status for callers (e.g. robots.txt 404)
        err.status = response.status;
        throw err;
      }
      const bytes = Buffer.from(await response.arrayBuffer());
      return { bytes, status: response.status, contentType: response.headers.get('content-type') ?? '' };
    }
    throw lastError ?? new Error(`Failed to fetch ${url}`);
  }

  return { fetchBytes };
}

/**
 * Crawl the index, selected chapter TOC pages, and their linked page files into data/raw.
 * Existing cache files are reused, so re-runs are idempotent and resumable.
 * @param {{ cacheRoot: string, chapters?: string[] | null, fetchImpl?: typeof fetch,
 *   sleep?: (ms: number) => Promise<void>, delayMs?: number, maxRetries?: number,
 *   userAgent?: string, log?: (line: string) => void, indexUrl?: string }} options
 */
export async function crawlSite(options) {
  const cacheRoot = path.resolve(options.cacheRoot);
  const log = options.log ?? (() => {});
  const indexUrl = options.indexUrl ?? INDEX_URL;
  const fetcher = createFetcher({
    fetchImpl: options.fetchImpl,
    sleep: options.sleep,
    delayMs: options.delayMs,
    maxRetries: options.maxRetries,
    userAgent: options.userAgent,
  });
  const stats = { fetched: 0, cached: 0, bytesFetched: 0, bytesCached: 0 };
  /** @type {{ rules: { allow: boolean, pattern: string, regex: RegExp }[] }} */
  let robots = { rules: [] };
  let robotsLoaded = false;

  const loadRobots = async () => {
    if (robotsLoaded) return;
    robotsLoaded = true;
    const rel = 'robots.txt';
    const cached = await readCached(cacheRoot, rel);
    if (cached) {
      stats.cached += 1;
      stats.bytesCached += cached.length;
      robots = parseRobots(new TextDecoder('latin1').decode(cached));
      return;
    }
    try {
      const { bytes } = await fetcher.fetchBytes(ROBOTS_URL);
      await writeCached(cacheRoot, rel, bytes);
      stats.fetched += 1;
      stats.bytesFetched += bytes.length;
      robots = parseRobots(new TextDecoder('latin1').decode(bytes));
      log(`fetched ${rel} (${bytes.length} bytes)`);
    } catch (err) {
      if (err && (err.status === 404 || err.status === 410)) {
        robots = { rules: [] };
        log('robots.txt not found (HTTP 404/410): crawling allowed');
        return;
      }
      throw err;
    }
  };

  /** @param {string} url */
  const getResource = async (url) => {
    const rel = urlToCacheRel(url);
    const cached = await readCached(cacheRoot, rel);
    if (cached) {
      stats.cached += 1;
      stats.bytesCached += cached.length;
      log(`cached  ${rel} (${cached.length} bytes)`);
      return cached;
    }
    await loadRobots();
    if (!isAllowedByRobots(robots, new URL(url).pathname)) {
      throw new Error(`Blocked by robots.txt: ${new URL(url).pathname}`);
    }
    const { bytes } = await fetcher.fetchBytes(url);
    await writeCached(cacheRoot, rel, bytes);
    stats.fetched += 1;
    stats.bytesFetched += bytes.length;
    log(`fetched ${rel} (${bytes.length} bytes)`);
    return bytes;
  };

  const indexBytes = await getResource(indexUrl);
  const { chapters: allChapters } = parseIndex(decodeHtmlBytes(indexBytes), indexUrl);

  let targets = allChapters;
  const requested = options.chapters;
  if (requested && requested.length > 0) {
    const wanted = new Set(requested.map((c) => c.trim().toLowerCase()).filter(Boolean));
    const matched = allChapters.filter(
      (c) => wanted.has(c.id) || wanted.has(c.slug) || wanted.has(c.name.toLowerCase()) || wanted.has(c.href.toLowerCase()),
    );
    /** @type {Set<string>} */
    const found = new Set();
    for (const c of matched) {
      found.add(c.id);
      found.add(c.name.toLowerCase());
      found.add(c.href.toLowerCase());
    }
    const missing = [...wanted].filter((w) => !found.has(w));
    if (missing.length) {
      throw new Error(
        `Unknown chapter(s): ${missing.join(', ')}. Valid ids: ${allChapters.map((c) => c.id).join(', ')}`,
      );
    }
    targets = matched;
  }

  const chapterSummaries = [];
  for (const chapter of targets) {
    const tocBytes = await getResource(chapter.tocUrl);
    const toc = parseChapterToc(decodeHtmlBytes(tocBytes), chapter.tocUrl);
    for (const pageFile of toc.pageFiles) {
      await getResource(pageFile);
    }
    chapterSummaries.push({
      id: chapter.id,
      name: chapter.name,
      firstPage: chapter.firstPage,
      lastPage: chapter.lastPage,
      tocUrl: chapter.tocUrl,
      tocEntries: toc.entries.length,
      pageFiles: toc.pageFiles.length,
    });
  }

  return {
    indexUrl,
    indexChapterCount: allChapters.length,
    targetChapterCount: targets.length,
    chapters: chapterSummaries,
    requests: {
      fetched: stats.fetched,
      cached: stats.cached,
      bytesFetched: stats.bytesFetched,
      bytesCached: stats.bytesCached,
    },
  };
}

/**
 * @param {string} cacheRoot
 * @param {string} rel
 * @returns {Promise<Buffer | null>}
 */
async function readCached(cacheRoot, rel) {
  try {
    return await readFile(cachePathFor(cacheRoot, rel));
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw err;
  }
}

/**
 * @param {string} cacheRoot
 * @param {string} rel
 * @param {Uint8Array} bytes
 */
async function writeCached(cacheRoot, rel, bytes) {
  const target = cachePathFor(cacheRoot, rel);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes);
}
