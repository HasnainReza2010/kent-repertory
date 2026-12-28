// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_DELAY_MS,
  createFetcher,
  crawlSite,
  isAllowedByRobots,
  parseRobots,
  urlToCacheRel,
  cachePathFor,
} from '../lib/crawl.js';

const INDEX_URL = 'http://homeoint.org/books/kentrep/index.htm';

function htmlResponse(body, status = 200, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name) => headers[name.toLowerCase()] ?? null,
    },
    arrayBuffer: async () => {
      const buf = Buffer.from(body, 'utf8');
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    },
  };
}

const INDEX_HTML = `<html><body>
<p><a href="kenthear.htm">Hearing</a> (321-323)</p>
<p><a href="kentvert.htm">Vertigo</a> (96-106)</p>
</body></html>`;

const HEARING_TOC = `<html><body>
<p>Hearing (<a href="../kentrep1/kent0320.htm#P321">p. 321</a>)</p>
</body></html>`;

const VERTIGO_TOC = `<html><body>
<p>Vertigo (<a href="kent0095.htm#P96">p. 96</a>)<br>
Vertigo (<a href="kent0095.htm#P100">p. 100</a>)<br>
Vertigo (<a href="kent0100.htm#P101">p. 101</a>)</p>
</body></html>`;

const PAGE_HEARING = `<meta charset="windows-1252"><p>hearing page</p>`;
const PAGE_VERTIGO_1 = `<p>vertigo page 1</p>`;
const PAGE_VERTIGO_2 = `<p>vertigo page 2</p>`;

test('urlToCacheRel mirrors the source path and rejects off-site or unsafe URLs', () => {
  assert.equal(urlToCacheRel('http://homeoint.org/books/kentrep1/kent0320.htm'), 'books/kentrep1/kent0320.htm');
  assert.equal(urlToCacheRel('http://homeoint.org/'), 'index.html');
  assert.throws(() => urlToCacheRel('http://example.com/books/kentrep/index.htm'), /off-site/i);
  assert.throws(() => urlToCacheRel('https://homeoint.org/books/kentrep/index.htm'), /off-site/i);
  assert.throws(() => cachePathFor('/tmp/cache', '../escape.txt'), /escapes cache root/i);
});

test('parseRobots and isAllowedByRobots use longest-match rules', () => {
  const robots = parseRobots(
    [
      'User-agent: *',
      'Disallow: /cgi-bin/',
      'Disallow: /hompath/',
      'Allow: /books/',
      'Disallow: /books/private/',
      '',
      'User-agent: OtherBot',
      'Disallow: /',
    ].join('\n'),
  );
  assert.equal(isAllowedByRobots(robots, '/books/kentrep/index.htm'), true);
  assert.equal(isAllowedByRobots(robots, '/cgi-bin/query'), false);
  assert.equal(isAllowedByRobots(robots, '/hompath/buyonline2.htm'), false);
  assert.equal(isAllowedByRobots(robots, '/books/private/page.htm'), false);
});

test('crawlSite caches robots, index, TOC and page files sequentially with a delay', async () => {
  const cacheRoot = await mkdtemp(path.join(os.tmpdir(), 'kent-crawl-'));
  try {
    const requested = [];
    const sleeps = [];
    const responses = new Map([
      ['http://homeoint.org/robots.txt', htmlResponse('User-agent: *\nDisallow: /cgi-bin/\n')],
      [INDEX_URL, htmlResponse(INDEX_HTML)],
      ['http://homeoint.org/books/kentrep/kenthear.htm', htmlResponse(HEARING_TOC)],
      ['http://homeoint.org/books/kentrep1/kent0320.htm', htmlResponse(PAGE_HEARING)],
    ]);
    const fetchImpl = async (url, init) => {
      requested.push(url);
      assert.match(init.headers['User-Agent'], /^KentRepertoryBot\/0\.1/);
      const response = responses.get(url);
      if (!response) throw new Error(`unexpected fetch ${url}`);
      return response;
    };

    const summary = await crawlSite({
      cacheRoot,
      chapters: ['hearing'],
      delayMs: 2000,
      fetchImpl,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });

    assert.deepEqual(requested, [
      'http://homeoint.org/robots.txt',
      INDEX_URL,
      'http://homeoint.org/books/kentrep/kenthear.htm',
      'http://homeoint.org/books/kentrep1/kent0320.htm',
    ]);
    assert.deepEqual(sleeps, [2000, 2000, 2000]);
    assert.equal(summary.indexChapterCount, 2);
    assert.equal(summary.targetChapterCount, 1);
    assert.equal(summary.chapters[0].id, 'hearing');
    assert.equal(summary.chapters[0].pageFiles, 1);
    assert.equal(summary.requests.fetched, 4);
    assert.equal(summary.requests.cached, 0);

    // Second run must not touch the network; only robots.txt (4th) is cached here.
    const second = await crawlSite({
      cacheRoot,
      chapters: ['hearing'],
      delayMs: 2000,
      fetchImpl: async (url) => {
        throw new Error(`network must not be used for cached resource ${url}`);
      },
      sleep: async () => {
        throw new Error('no sleep needed when everything is cached');
      },
    });
    assert.equal(second.requests.fetched, 0);
    assert.equal(second.requests.cached, 3);
    assert.equal(second.indexChapterCount, 2);
  } finally {
    await rm(cacheRoot, { recursive: true, force: true });
  }
});

test('crawlSite follows Vertigo TOC links, resolves relative URLs and dedupes shared page files', async () => {
  const cacheRoot = await mkdtemp(path.join(os.tmpdir(), 'kent-crawl-'));
  try {
    const requested = [];
    const responses = new Map([
      ['http://homeoint.org/robots.txt', htmlResponse('User-agent: *\nAllow: /\n')],
      [INDEX_URL, htmlResponse(INDEX_HTML)],
      ['http://homeoint.org/books/kentrep/kentvert.htm', htmlResponse(VERTIGO_TOC)],
      ['http://homeoint.org/books/kentrep/kent0095.htm', htmlResponse(PAGE_VERTIGO_1)],
      ['http://homeoint.org/books/kentrep/kent0100.htm', htmlResponse(PAGE_VERTIGO_2)],
    ]);
    const summary = await crawlSite({
      cacheRoot,
      chapters: ['vertigo'],
      delayMs: 2000,
      fetchImpl: async (url) => {
        requested.push(url);
        const response = responses.get(url);
        if (!response) throw new Error(`unexpected fetch ${url}`);
        return response;
      },
      sleep: async () => {},
    });
    assert.deepEqual(requested.slice(2), [
      'http://homeoint.org/books/kentrep/kentvert.htm',
      'http://homeoint.org/books/kentrep/kent0095.htm',
      'http://homeoint.org/books/kentrep/kent0100.htm',
    ]);
    assert.equal(summary.chapters[0].tocEntries, 3);
    assert.equal(summary.chapters[0].pageFiles, 2);
    assert.equal(summary.requests.fetched, 5);
  } finally {
    await rm(cacheRoot, { recursive: true, force: true });
  }
});

test('crawlSite rejects unknown chapter names', async () => {
  const cacheRoot = await mkdtemp(path.join(os.tmpdir(), 'kent-crawl-'));
  try {
    const responses = new Map([
      ['http://homeoint.org/robots.txt', htmlResponse('User-agent: *\nAllow: /\n')],
      [INDEX_URL, htmlResponse(INDEX_HTML)],
    ]);
    const fetchImpl = async (url) => {
      const response = responses.get(url);
      if (!response) throw new Error(`unexpected fetch ${url}`);
      return response;
    };
    await assert.rejects(
      crawlSite({ cacheRoot, chapters: ['nope'], delayMs: 2000, fetchImpl, sleep: async () => {} }),
      /Unknown chapter/i,
    );
  } finally {
    await rm(cacheRoot, { recursive: true, force: true });
  }
});

test('crawlSite respects robots.txt disallow rules', async () => {
  const cacheRoot = await mkdtemp(path.join(os.tmpdir(), 'kent-crawl-'));
  try {
    const responses = new Map([
      ['http://homeoint.org/robots.txt', htmlResponse('User-agent: *\nDisallow: /books/\n')],
      [INDEX_URL, htmlResponse(INDEX_HTML)],
    ]);
    const fetchImpl = async (url) => {
      const response = responses.get(url);
      if (!response) throw new Error(`unexpected fetch ${url}`);
      return response;
    };
    await assert.rejects(
      crawlSite({ cacheRoot, chapters: ['hearing'], delayMs: 2000, fetchImpl, sleep: async () => {} }),
      /Blocked by robots\.txt/i,
    );
  } finally {
    await rm(cacheRoot, { recursive: true, force: true });
  }
});

test('createFetcher backs off on 5xx and 429 and honours Retry-After', async () => {
  const sleeps = [];
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) return htmlResponse('busy', 503);
    if (calls === 2) return htmlResponse('slow down', 429, { 'retry-after': '3' });
    return htmlResponse('ok');
  };
  const fetcher = createFetcher({
    fetchImpl,
    delayMs: 2000,
    maxRetries: 2,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  });
  const result = await fetcher.fetchBytes(INDEX_URL);
  assert.equal(result.status, 200);
  assert.equal(calls, 3);
  // 2000 backoff after 503, then 2000 inter-request delay, then 3000 Retry-After, then 2000 delay.
  assert.ok(sleeps.includes(3000));
  assert.ok(sleeps.filter((ms) => ms === 2000).length >= 2);
  assert.equal(DEFAULT_DELAY_MS, 2000);
});
