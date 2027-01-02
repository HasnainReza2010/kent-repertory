// @ts-check
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createServer } from '../server.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** @type {import('node:http').Server} */
let server;
let baseUrl = '';

/**
 * Raw HTTP request so percent-encoded traversal paths are not normalised by fetch().
 * @param {string} rawPath
 * @returns {Promise<{ status: number, body: string }>}
 */
function rawGet(rawPath) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port: server.address().port, method: 'GET', path: rawPath },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

before(async () => {
  server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  server.close();
  await once(server, 'close');
});

test('GET / serves public/index.html with Bangla-first document', async () => {
  const res = await fetch(`${baseUrl}/`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8');
  const body = await res.text();
  const expected = await readFile(path.join(ROOT, 'public/index.html'), 'utf8');
  assert.equal(body, expected);
  assert.match(body, /<html lang="bn">/);
  assert.match(body, /<h1>কেন্ট রেপার্টরি/);
});

test('GET /api/health returns JSON status ok', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { status: 'ok', service: 'kent-repertory' });
});

test('GET /api/chapters returns chapters and totals', async () => {
  const res = await fetch(`${baseUrl}/api/chapters`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.chapters.length, 38);
  assert.equal(body.totals.rubrics, 65607);
  assert.equal(body.parserVersion, '0.1.0');
});

test('GET /api/search returns relevant Bangla results', async () => {
  const query = encodeURIComponent('মাথা ব্যথা');
  const res = await fetch(`${baseUrl}/api/search?q=${query}&limit=2`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.results.length, 2);
  assert.equal(body.results[0].id, 'head-132-32');
  assert.deepEqual(body.translated.englishTerms, ['headache']);
});

test('GET /api/search rejects missing query and bad limit with JSON 400', async () => {
  const missing = await fetch(`${baseUrl}/api/search`);
  assert.equal(missing.status, 400);
  assert.deepEqual(await missing.json(), { error: 'missing_query' });

  const badLimit = await fetch(`${baseUrl}/api/search?q=headache&limit=1000`);
  assert.equal(badLimit.status, 400);
  assert.deepEqual(await badLimit.json(), { error: 'invalid_limit' });
});

test('GET /api/rubric/:id returns a rubric with chapter metadata', async () => {
  const res = await fetch(`${baseUrl}/api/rubric/head-132-32`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.chapter.id, 'head');
  assert.equal(body.rubric.id, 'head-132-32');
  assert.equal(body.rubric.page, 132);
  assert.match(body.rubric.sourceUrl, /#P132$/);

  const missing = await fetch(`${baseUrl}/api/rubric/head-999-99`);
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: 'not_found' });
});

test('dynamic rubric route rejects traversal and extra segments', async () => {
  const traversal = await rawGet('/api/rubric/..%2f..%2fpackage.json');
  assert.equal(traversal.status, 404);
  assert.deepEqual(JSON.parse(traversal.body), { error: 'not_found' });

  const nested = await rawGet('/api/rubric/head-132-32/extra');
  assert.equal(nested.status, 404);
  assert.deepEqual(JSON.parse(nested.body), { error: 'not_found' });

  const noId = await fetch(`${baseUrl}/api/rubric`);
  assert.equal(noId.status, 404);
  assert.deepEqual(await noId.json(), { error: 'not_found' });
});

test('POST /api/health returns 405 with Allow header', async () => {
  const res = await fetch(`${baseUrl}/api/health`, { method: 'POST' });
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'GET, HEAD');
  assert.deepEqual(await res.json(), { error: 'method_not_allowed' });
});

test('unknown API route returns JSON 404', async () => {
  const res = await fetch(`${baseUrl}/api/does-not-exist`);
  assert.equal(res.status, 404);
  assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.deepEqual(await res.json(), { error: 'not_found' });
});

test('invalid API route names are rejected without importing files', async () => {
  const bad = await rawGet('/api/..%2f..%2fpackage.json');
  assert.equal(bad.status, 404);
  assert.deepEqual(JSON.parse(bad.body), { error: 'not_found' });

  const nested = await rawGet('/api/health/extra');
  assert.equal(nested.status, 404);
  assert.deepEqual(JSON.parse(nested.body), { error: 'not_found' });
});

test('static files cannot escape public/ via encoded traversal', async () => {
  const res = await rawGet('/..%2f..%2fpackage.json');
  assert.equal(res.status, 404);
  assert.equal(res.body, 'Not Found');
});

test('unknown static path returns 404', async () => {
  const res = await fetch(`${baseUrl}/missing.html`);
  assert.equal(res.status, 404);
});

test('static route rejects methods other than GET/HEAD with 405', async () => {
  const res = await fetch(`${baseUrl}/`, { method: 'POST' });
  assert.equal(res.status, 405);
  assert.equal(res.headers.get('allow'), 'GET, HEAD');
});

test('security headers match vercel.json', async () => {
  const vercel = JSON.parse(await readFile(path.join(ROOT, 'vercel.json'), 'utf8'));
  assert.equal(vercel.outputDirectory, 'public');
  const rule = vercel.headers.find((h) => h.source === '/(.*)');
  assert.ok(rule, 'vercel.json must define headers for /(.*)');
  const fromVercel = Object.fromEntries(rule.headers.map((h) => [h.key, h.value]));

  for (const route of ['/', '/api/health']) {
    const res = await fetch(`${baseUrl}${route}`);
    for (const key of ['X-Content-Type-Options', 'Referrer-Policy', 'Content-Security-Policy']) {
      assert.equal(res.headers.get(key), fromVercel[key], `${route} header ${key}`);
    }
  }
  assert.match(fromVercel['Content-Security-Policy'], /default-src 'self'/);
  assert.match(fromVercel['Content-Security-Policy'], /frame-ancestors 'none'/);
});

test('HEAD / returns headers without a body', async () => {
  const res = await fetch(`${baseUrl}/`, { method: 'HEAD' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(await res.text(), '');
});

test('vercel.json bundles search, dictionary and processed data but not raw HTML', async () => {
  const vercel = JSON.parse(await readFile(path.join(ROOT, 'vercel.json'), 'utf8'));
  const fn = vercel.functions?.['api/**/*.js'];
  assert.ok(fn, 'vercel.json must configure api functions');
  assert.match(fn.includeFiles, /data\/\{clarify,dictionary,index,processed\}/);

  const ignore = await readFile(path.join(ROOT, '.vercelignore'), 'utf8');
  const ignoredLines = ignore.split(/\r?\n/).map((line) => line.trim());
  assert.ok(ignoredLines.includes('data/raw'));
  assert.ok(ignoredLines.includes('data/fixtures'));
  assert.ok(!ignoredLines.includes('data/clarify'));
  assert.ok(!ignoredLines.includes('data/dictionary'));
  assert.ok(!ignoredLines.includes('data/index'));
  assert.ok(!ignoredLines.includes('data/processed'));
});

test('GET /api/rubrics returns batched rubrics and validates ids', async () => {
  const res = await fetch(`${baseUrl}/api/rubrics?ids=head-132-32,cough-780-28`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = await res.json();
  assert.deepEqual(body.rubrics.map((rubric) => rubric.id), ['head-132-32', 'cough-780-28']);
  assert.deepEqual(body.missing, []);
  assert.ok(body.rubrics.every((rubric) => Array.isArray(rubric.remedies) && rubric.remedies.length > 0));

  const bad = await fetch(`${baseUrl}/api/rubrics?ids=../x`);
  assert.equal(bad.status, 400);
  assert.deepEqual(await bad.json(), { error: 'invalid_id' });
});

test('GET /api/rubrics?score=1 returns the scored Case Matrix payload', async () => {
  const res = await fetch(`${baseUrl}/api/rubrics?ids=head-132-32,cough-780-28&score=1`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.scoring.basketSize, 2);
  assert.deepEqual(body.scoring.rubrics.map((rubric) => rubric.code), ['R1', 'R2']);
  assert.ok(body.scoring.entries.length > 0);
  assert.equal(body.scoring.entries[0].winner, true);
});
