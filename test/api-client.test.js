// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, fetchChapters, fetchRubric, searchRubrics } from '../public/js/api.js';

/** @param {(url: string, init: RequestInit) => Promise<any>} handler */
async function withFetch(handler, run) {
  const original = globalThis.fetch;
  /** @type {string[]} */
  const urls = [];
  globalThis.fetch = async (url, init) => {
    urls.push(String(url));
    return handler(String(url), init ?? {});
  };
  try {
    return await run(urls);
  } finally {
    globalThis.fetch = original;
  }
}

test('searchRubrics builds encoded /api/search URLs and omits chapter=all', async () => {
  await withFetch(
    async () => ({ ok: true, status: 200, json: async () => ({ total: 0, results: [] }) }),
    async (urls) => {
      await searchRubrics({ query: 'মাথা ব্যথা', chapter: 'all', limit: 20 });
      await searchRubrics({ query: 'headache', chapter: 'head', limit: 50 });
      assert.equal(urls[0], '/api/search?q=%E0%A6%AE%E0%A6%BE%E0%A6%A5%E0%A6%BE+%E0%A6%AC%E0%A7%8D%E0%A6%AF%E0%A6%A5%E0%A6%BE&limit=20');
      assert.equal(urls[1], '/api/search?q=headache&limit=50&chapter=head');
    },
  );
});

test('fetchChapters and fetchRubric call the expected endpoints', async () => {
  await withFetch(
    async () => ({ ok: true, status: 200, json: async () => ({ chapters: [] }) }),
    async (urls) => {
      await fetchChapters();
      await fetchRubric('head-132-32');
      assert.deepEqual(urls, ['/api/chapters', '/api/rubric/head-132-32']);
    },
  );
});

test('fetchRubric adds bounded children paging parameters when supplied', async () => {
  await withFetch(
    async () => ({ ok: true, status: 200, json: async () => ({ rubric: {}, children: { items: [] } }) }),
    async (urls) => {
      await fetchRubric('head-132-32', { childrenLimit: 24 });
      await fetchRubric('head-132-32', { childrenLimit: 5, childrenOffset: 10 });
      assert.deepEqual(urls, [
        '/api/rubric/head-132-32?childrenLimit=24',
        '/api/rubric/head-132-32?childrenLimit=5&childrenOffset=10',
      ]);
    },
  );
});

test('API errors carry status and server error code without exposing internals', async () => {
  await withFetch(
    async () => ({ ok: false, status: 400, json: async () => ({ error: 'invalid_limit' }) }),
    async () => {
      await assert.rejects(
        () => searchRubrics({ query: 'headache', limit: 999 }),
        (err) => err instanceof ApiError && err.code === 'invalid_limit' && err.status === 400,
      );
    },
  );

  await withFetch(
    async () => ({ ok: false, status: 502, json: async () => { throw new Error('not json'); } }),
    async () => {
      await assert.rejects(() => fetchChapters(), (err) => err instanceof ApiError && err.code === 'http_error' && err.status === 502);
    },
  );

  await withFetch(
    async () => {
      throw new Error('offline');
    },
    async () => {
      await assert.rejects(() => fetchChapters(), (err) => err instanceof ApiError && err.code === 'network_error' && err.status === 0);
    },
  );
});

test('aborted searches rethrow AbortError so the view can ignore stale responses', async () => {
  await withFetch(
    async () => {
      const error = new Error('aborted');
      error.name = 'AbortError';
      throw error;
    },
    async () => {
      const controller = new AbortController();
      controller.abort();
      await assert.rejects(
        () => searchRubrics({ query: 'headache', signal: controller.signal }),
        (err) => err instanceof Error && err.name === 'AbortError' && !(err instanceof ApiError),
      );
    },
  );
});

test('fetchRubrics encodes the batch ids and optional score flag', async () => {
  await withFetch(
    async () => ({ ok: true, status: 200, json: async () => ({ rubrics: [], missing: [] }) }),
    async (urls) => {
      const { fetchRubrics } = await import('../public/js/api.js');
      await fetchRubrics(['head-132-32', 'cough-780-28']);
      await fetchRubrics(['head-132-32', 'cough-780-28'], { score: true });
      assert.equal(urls[0], '/api/rubrics?ids=head-132-32%2Ccough-780-28');
      assert.equal(urls[1], '/api/rubrics?ids=head-132-32%2Ccough-780-28&score=1');
    },
  );
});
