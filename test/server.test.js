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
