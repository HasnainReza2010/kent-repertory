// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/health.js';

/** Minimal fake ServerResponse that records headers and body. */
function createFakeRes() {
  /** @type {Map<string, string>} */
  const headers = new Map();
  let body;
  const res = {
    statusCode: 200,
    headersSent: false,
    writableEnded: false,
    /** @param {string} name @param {string} value */
    setHeader(name, value) {
      headers.set(name.toLowerCase(), String(value));
    },
    /** @param {string} name */
    getHeader(name) {
      return headers.get(name.toLowerCase());
    },
    /** @param {string} [chunk] */
    end(chunk) {
      if (chunk !== undefined) body = String(chunk);
      res.writableEnded = true;
      res.headersSent = true;
    },
    getBody: () => body,
  };
  return res;
}

test('GET /api/health returns 200 with service status JSON', () => {
  const res = createFakeRes();
  handler({ method: 'GET' }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.getHeader('content-type'), 'application/json; charset=utf-8');
  assert.equal(res.getHeader('cache-control'), 'no-store');
  assert.deepEqual(JSON.parse(res.getBody()), {
    status: 'ok',
    service: 'kent-repertory',
  });
  assert.equal(res.writableEnded, true);
});

test('HEAD /api/health returns 200 with headers and no body', () => {
  const res = createFakeRes();
  handler({ method: 'HEAD' }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.getHeader('content-type'), 'application/json; charset=utf-8');
  assert.equal(res.getBody(), undefined);
  assert.equal(Number(res.getHeader('content-length')) > 0, true);
});

test('POST /api/health returns 405 with Allow header and JSON error', () => {
  const res = createFakeRes();
  handler({ method: 'POST' }, res);

  assert.equal(res.statusCode, 405);
  assert.equal(res.getHeader('allow'), 'GET, HEAD');
  assert.equal(res.getHeader('content-type'), 'application/json; charset=utf-8');
  assert.deepEqual(JSON.parse(res.getBody()), { error: 'method_not_allowed' });
});

test('DELETE /api/health returns 405', () => {
  const res = createFakeRes();
  handler({ method: 'DELETE' }, res);

  assert.equal(res.statusCode, 405);
  assert.equal(res.getHeader('allow'), 'GET, HEAD');
});
