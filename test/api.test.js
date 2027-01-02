// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import searchHandler from '../api/search.js';
import chaptersHandler from '../api/chapters.js';
import rubricHandler from '../api/rubric/[id].js';
import rubricsHandler from '../api/rubrics.js';
import { getRubric, resetStoreForTests } from '../store.js';

/** Minimal fake ServerResponse recording status, headers and body. */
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

/** @param {string} method @param {string} url @param {Record<string, unknown>} [extra] */
function createFakeReq(method, url, extra = {}) {
  return { method, url, ...extra };
}

async function call(handler, req) {
  const res = createFakeRes();
  await handler(req, res);
  return {
    res,
    status: res.statusCode,
    body: res.getBody() === undefined ? undefined : JSON.parse(String(res.getBody())),
  };
}

test('search handler rejects non-GET/HEAD with 405 and Allow', async () => {
  const { res, status, body } = await call(searchHandler, createFakeReq('POST', '/api/search?q=x'));
  assert.equal(status, 405);
  assert.equal(res.getHeader('allow'), 'GET, HEAD');
  assert.deepEqual(body, { error: 'method_not_allowed' });
});

test('search handler validates and bounds query, limit and chapter', async () => {
  for (const [url, expected] of [
    ['/api/search', 'missing_query'],
    ['/api/search?q=%20%20', 'missing_query'],
    [`/api/search?q=${'a'.repeat(201)}`, 'query_too_long'],
    ['/api/search?q=headache&limit=abc', 'invalid_limit'],
    ['/api/search?q=headache&limit=0', 'invalid_limit'],
    ['/api/search?q=headache&limit=101', 'invalid_limit'],
    ['/api/search?q=headache&chapter=../head', 'invalid_chapter'],
    ['/api/search?q=headache&chapter=not-a-chapter', 'invalid_chapter'],
  ]) {
    const { status, body } = await call(searchHandler, createFakeReq('GET', url));
    assert.equal(status, 400, url);
    assert.deepEqual(body, { error: expected }, url);
  }
});

test('search handler returns Bangla search JSON with source metadata', async () => {
  const url = `/api/search?q=${encodeURIComponent('মাথা ব্যথা')}&limit=3`;
  const { res, status, body } = await call(searchHandler, createFakeReq('GET', url));
  assert.equal(status, 200);
  assert.equal(res.getHeader('content-type'), 'application/json; charset=utf-8');
  assert.equal(body.query, 'মাথা ব্যথা');
  assert.deepEqual(body.translated.englishTerms, ['headache']);
  assert.equal(body.limit, 3);
  assert.equal(body.chapter, null);
  assert.equal(body.results.length, 3);
  assert.ok(body.total > 3);
  assert.equal(body.results[0].id, 'head-132-32');
  assert.equal(body.results[0].matchPercent, 100);
  assert.equal(body.results[0].page, 132);
  assert.equal(body.results[0].depth, 0);
  assert.ok(body.results[0].path.includes('HEAD'));
  assert.match(body.results[0].sourceUrl, /#P\d+$/);
  assert.ok(Array.isArray(body.results[0].remedies));
});

test('search handler accepts chapter=all and a valid chapter filter', async () => {
  const all = await call(searchHandler, createFakeReq('GET', '/api/search?q=headache&chapter=all&limit=1'));
  assert.equal(all.status, 200);
  assert.equal(all.body.chapter, null);
  const filtered = await call(searchHandler, createFakeReq('GET', '/api/search?q=headache&chapter=mind&limit=5'));
  assert.equal(filtered.status, 200);
  assert.equal(filtered.body.chapter, 'mind');
  assert.ok(filtered.body.results.every((item) => item.chapterId === 'mind'));
});

test('search handler returns 500 internal_error without leaking details on unexpected failure', async () => {
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, body } = await call(searchHandler, createFakeReq('GET', 'http://['));
    assert.equal(status, 500);
    assert.deepEqual(body, { error: 'internal_error' });
  } finally {
    console.error = originalError;
  }
});

test('chapters handler returns all chapters and totals', async () => {
  const { status, body } = await call(chaptersHandler, createFakeReq('GET', '/api/chapters'));
  assert.equal(status, 200);
  assert.equal(body.chapters.length, 38);
  assert.equal(body.totals.rubrics, 65607);
  assert.equal(body.totals.remedies, 447776);
  assert.ok(body.chapters.some((chapter) => chapter.id === 'genitalia-female'));
  const badMethod = await call(chaptersHandler, createFakeReq('POST', '/api/chapters'));
  assert.equal(badMethod.status, 405);
  assert.equal(badMethod.res.getHeader('allow'), 'GET, HEAD');
});

test('rubric handler returns Clarify detail with paged direct children, summaries and questions', async () => {
  const full = await call(rubricHandler, createFakeReq('GET', '/api/rubric/head-132-32'));
  assert.equal(full.status, 200);
  assert.equal(full.body.chapter.id, 'head');
  assert.equal(full.body.rubric.id, 'head-132-32');
  assert.equal(full.body.rubric.text, 'PAIN, headache in general');
  assert.equal(full.body.parent, null);
  assert.equal(full.body.children.total, 314);
  assert.equal(full.body.children.limit, 24);
  assert.equal(full.body.children.offset, 0);
  assert.equal(full.body.children.hasMore, true);
  assert.equal(full.body.children.items.length, 24);
  for (const child of full.body.children.items) {
    assert.equal(typeof child.id, 'string');
    assert.equal(typeof child.text, 'string');
    assert.ok(Number.isInteger(child.childCount) && child.childCount >= 0);
    assert.equal(child.grades[1] + child.grades[2] + child.grades[3], child.remedyCount);
    assert.ok(full.body.categories.some((category) => category.id === child.category));
  }
  assert.ok(full.body.questions.items.length >= 1);
  assert.equal(full.body.questions.generic.length, 3);
  for (const question of full.body.questions.items) {
    assert.ok(question.options.length > 0);
    assert.ok(question.text.en.includes(question.options[0].text));
    assert.ok(!question.text.en.includes('{options}'));
  }
  assert.ok(full.body.categories.some((category) => category.id === 'other'));

  const paged = await call(
    rubricHandler,
    createFakeReq('GET', '/api/rubric/head-132-32?childrenLimit=5&childrenOffset=5'),
  );
  assert.equal(paged.status, 200);
  assert.equal(paged.body.children.total, 314);
  assert.equal(paged.body.children.limit, 5);
  assert.equal(paged.body.children.offset, 5);
  assert.equal(paged.body.children.items.length, 5);
  assert.equal(paged.body.children.hasMore, true);
  const firstIds = new Set(full.body.children.items.slice(0, 5).map((child) => child.id));
  assert.ok(paged.body.children.items.every((child) => !firstIds.has(child.id)));

  const tail = await call(
    rubricHandler,
    createFakeReq('GET', '/api/rubric/head-132-32?childrenLimit=100&childrenOffset=300'),
  );
  assert.equal(tail.status, 200);
  assert.equal(tail.body.children.items.length, 14);
  assert.equal(tail.body.children.hasMore, false);
});

test('rubric handler serves leaf, small, child and orphan rubrics without breaking', async () => {
  const leaf = await call(rubricHandler, createFakeReq('GET', '/api/rubric/mind-1-01'));
  assert.equal(leaf.status, 200);
  assert.equal(leaf.body.children.total, 0);
  assert.deepEqual(leaf.body.children.items, []);
  assert.equal(leaf.body.questions.items.length, 0);
  assert.equal(leaf.body.questions.generic.length, 3);

  const small = await call(rubricHandler, createFakeReq('GET', '/api/rubric/cough-780-28'));
  assert.equal(small.status, 200);
  assert.equal(small.body.children.total, 5);
  assert.equal(small.body.children.hasMore, false);

  const child = await call(rubricHandler, createFakeReq('GET', '/api/rubric/head-132-33'));
  assert.equal(child.status, 200);
  assert.equal(child.body.parent.id, 'head-132-32');
  assert.equal(child.body.children.total, 0);

  const orphan = await call(rubricHandler, createFakeReq('GET', '/api/rubric/ear-286-01'));
  assert.equal(orphan.status, 200);
  assert.equal(orphan.body.rubric.depth, 0);
  assert.equal(orphan.body.parent, null);
  assert.equal(orphan.body.children.total, 0);
});

test('rubric handler validates childrenLimit and childrenOffset bounds', async () => {
  for (const query of [
    'childrenLimit=0',
    'childrenLimit=101',
    'childrenLimit=abc',
    'childrenLimit=-1',
    'childrenLimit=1.5',
  ]) {
    const { status, body } = await call(
      rubricHandler,
      createFakeReq('GET', `/api/rubric/head-132-32?${query}`),
    );
    assert.equal(status, 400, query);
    assert.deepEqual(body, { error: 'invalid_children_limit' }, query);
  }
  for (const query of ['childrenOffset=-1', 'childrenOffset=abc', 'childrenOffset=100001']) {
    const { status, body } = await call(
      rubricHandler,
      createFakeReq('GET', `/api/rubric/head-132-32?${query}`),
    );
    assert.equal(status, 400, query);
    assert.deepEqual(body, { error: 'invalid_children_offset' }, query);
  }
});

test('rubric handler returns rubric by req.query.id and by path fallback', async () => {
  const viaQuery = await call(
    rubricHandler,
    createFakeReq('GET', '/api/rubric/ignored', { query: { id: 'head-132-32' } }),
  );
  assert.equal(viaQuery.status, 200);
  assert.equal(viaQuery.body.chapter.id, 'head');
  assert.equal(viaQuery.body.rubric.id, 'head-132-32');
  assert.equal(viaQuery.body.rubric.page, 132);
  assert.equal(viaQuery.body.rubric.depth, 0);
  assert.match(viaQuery.body.rubric.sourceUrl, /#P132$/);
  assert.ok(viaQuery.body.rubric.remedies.length > 0);

  const viaPath = await call(rubricHandler, createFakeReq('GET', '/api/rubric/cough-780-28'));
  assert.equal(viaPath.status, 200);
  assert.equal(viaPath.body.rubric.id, 'cough-780-28');
  assert.equal(viaPath.body.chapter.id, 'cough');
});

test('rubric handler validates id, returns 404 for missing and 405 for wrong method', async () => {
  const invalid = await call(rubricHandler, createFakeReq('GET', '/api/rubric/ignored', { query: { id: '../x' } }));
  assert.equal(invalid.status, 400);
  assert.deepEqual(invalid.body, { error: 'invalid_id' });

  const missingQuery = await call(rubricHandler, createFakeReq('GET', '/api/other'));
  assert.equal(missingQuery.status, 400);
  assert.deepEqual(missingQuery.body, { error: 'invalid_id' });

  const missing = await call(rubricHandler, createFakeReq('GET', '/api/rubric/head-999-99'));
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.body, { error: 'not_found' });

  const post = await call(
    rubricHandler,
    createFakeReq('POST', '/api/rubric/head-132-32', { query: { id: 'head-132-32' } }),
  );
  assert.equal(post.status, 405);
  assert.equal(post.res.getHeader('allow'), 'GET, HEAD');
});

test('store resolves rubric chapter metadata and resets caches cleanly', async () => {
  const found = await getRubric('genitalia-female-733-41');
  assert.ok(found);
  assert.equal(found.chapter.id, 'genitalia-female');
  assert.equal(found.rubric.chapterId, 'genitalia-female');
  assert.equal(await getRubric('missing-1-01'), null);
  resetStoreForTests();
  assert.ok(await getRubric('head-132-32'));
});

test('rubrics batch handler returns requested rubrics in order with remedies and cache headers', async () => {
  const ids = ['cough-780-28', 'head-132-32', 'genitalia-female-733-41'];
  const { res, status, body } = await call(
    rubricsHandler,
    createFakeReq('GET', `/api/rubrics?ids=${ids.join(',')}`),
  );
  assert.equal(status, 200);
  assert.equal(res.getHeader('content-type'), 'application/json; charset=utf-8');
  assert.equal(res.getHeader('cache-control'), 'no-store');
  assert.deepEqual(body.rubrics.map((rubric) => rubric.id), ids);
  assert.deepEqual(body.missing, []);
  for (const rubric of body.rubrics) {
    assert.ok(Array.isArray(rubric.remedies) && rubric.remedies.length > 0);
    assert.ok(rubric.remedies.every((remedy) => typeof remedy.abbr === 'string' && [1, 2, 3].includes(remedy.grade)));
    assert.match(rubric.sourceUrl, /#P\d+$/);
    assert.equal(rubric.chapterId, rubric.id.slice(0, rubric.id.lastIndexOf('-', rubric.id.lastIndexOf('-') - 1)));
  }
});

test('rubrics batch handler dedupes ids and reports valid missing ids in order', async () => {
  const { status, body } = await call(
    rubricsHandler,
    createFakeReq('GET', '/api/rubrics?ids=head-132-32,head-999-99,head-132-32,missing-1-01'),
  );
  assert.equal(status, 200);
  assert.deepEqual(body.rubrics.map((rubric) => rubric.id), ['head-132-32']);
  assert.deepEqual(body.missing, ['head-999-99', 'missing-1-01']);
});

test('rubrics batch handler validates method, missing ids, count and id format', async () => {
  const post = await call(rubricsHandler, createFakeReq('POST', '/api/rubrics?ids=head-132-32'));
  assert.equal(post.status, 405);
  assert.equal(post.res.getHeader('allow'), 'GET, HEAD');
  assert.deepEqual(post.body, { error: 'method_not_allowed' });

  for (const url of [
    '/api/rubrics',
    '/api/rubrics?ids=',
    '/api/rubrics?ids=%20%20',
  ]) {
    const { status, body } = await call(rubricsHandler, createFakeReq('GET', url));
    assert.equal(status, 400, url);
    assert.deepEqual(body, { error: 'missing_ids' }, url);
  }

  const invalidUrls = [
    ['/api/rubrics?ids=head-132-32,', 'invalid_id'],
    ['/api/rubrics?ids=%20,%20', 'invalid_id'],
    ['/api/rubrics?ids=../etc/passwd', 'invalid_id'],
    ['/api/rubrics?ids=HEAD-132-32', 'invalid_id'],
    [`/api/rubrics?ids=${Array(51).fill('head-132-32').join(',')}`, 'too_many_ids'],
  ];
  for (const [url, expected] of invalidUrls) {
    const { status, body } = await call(rubricsHandler, createFakeReq('GET', url));
    assert.equal(status, 400, url);
    assert.equal(body.error, expected, url);
  }

  const fifty = await call(rubricsHandler, createFakeReq('GET', `/api/rubrics?ids=${Array(50).fill('head-132-32').join(',')}`));
  assert.equal(fifty.status, 200);
  assert.deepEqual(fifty.body.rubrics.map((rubric) => rubric.id), ['head-132-32']);
});

test('rubrics batch handler supports HEAD without a body and 500 without leaking details', async () => {
  const headRes = createFakeRes();
  await rubricsHandler(createFakeReq('HEAD', '/api/rubrics?ids=head-132-32'), headRes);
  assert.equal(headRes.statusCode, 200);
  assert.equal(headRes.getHeader('cache-control'), 'no-store');
  assert.equal(headRes.getBody(), undefined);

  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, body } = await call(rubricsHandler, createFakeReq('GET', 'http://['));
    assert.equal(status, 500);
    assert.deepEqual(body, { error: 'internal_error' });
  } finally {
    console.error = originalError;
  }
});

test('rubrics batch handler adds deterministic scoring only when score=1 is requested', async () => {
  const ids = ['cough-780-28', 'head-132-32'];
  const plain = await call(rubricsHandler, createFakeReq('GET', `/api/rubrics?ids=${ids.join(',')}`));
  assert.equal(plain.status, 200);
  assert.equal('scoring' in plain.body, false);

  const scored = await call(rubricsHandler, createFakeReq('GET', `/api/rubrics?ids=${ids.join(',')}&score=1`));
  assert.equal(scored.status, 200);
  const { scoreCase } = await import('../lib/scoring.js');
  assert.deepEqual(scored.body.scoring, scoreCase(scored.body.rubrics));
  assert.equal(scored.body.scoring.basketSize, 2);
  assert.deepEqual(scored.body.scoring.rubrics.map((rubric) => rubric.code), ['R1', 'R2']);
  assert.ok(scored.body.scoring.entries.length > 0);
  assert.equal(scored.res.getHeader('cache-control'), 'no-store');
});
