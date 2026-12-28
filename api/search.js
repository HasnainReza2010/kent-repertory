// @ts-check
/**
 * GET /api/search?q=<query>&chapter=<chapter-id>&limit=<1..100>
 * Plain (req, res) handler shared by Vercel, the local server and a VPS.
 */
import { searchIndex, DEFAULT_LIMIT, MAX_LIMIT } from '../lib/search.js';
import { getDictionary, getIndex, getManifest } from '../store.js';

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {unknown} payload
 */
function sendJson(req, res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Length', String(Buffer.byteLength(body)));
  res.end(req.method === 'HEAD' ? undefined : body);
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 */
export default async function handler(req, res) {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.statusCode = 405;
      res.setHeader('Allow', 'GET, HEAD');
      sendJson(req, res, 405, { error: 'method_not_allowed' });
      return;
    }

    const url = new URL(req.url ?? '/', 'http://localhost');
    const q = (url.searchParams.get('q') ?? '').trim();
    if (!q) {
      sendJson(req, res, 400, { error: 'missing_query' });
      return;
    }
    if (q.length > 200) {
      sendJson(req, res, 400, { error: 'query_too_long' });
      return;
    }

    const chapterParam = (url.searchParams.get('chapter') ?? '').trim().toLowerCase();
    let chapter = null;
    if (chapterParam && chapterParam !== 'all') {
      if (!/^[a-z0-9-]+$/.test(chapterParam)) {
        sendJson(req, res, 400, { error: 'invalid_chapter' });
        return;
      }
      const manifest = await getManifest();
      const chapters = Array.isArray(manifest?.chapters) ? manifest.chapters : [];
      if (!chapters.some((item) => item?.id === chapterParam)) {
        sendJson(req, res, 400, { error: 'invalid_chapter' });
        return;
      }
      chapter = chapterParam;
    }

    const limitParam = url.searchParams.get('limit');
    let limit = DEFAULT_LIMIT;
    if (limitParam !== null) {
      if (!/^\d+$/.test(limitParam)) {
        sendJson(req, res, 400, { error: 'invalid_limit' });
        return;
      }
      limit = Number.parseInt(limitParam, 10);
      if (limit < 1 || limit > MAX_LIMIT) {
        sendJson(req, res, 400, { error: 'invalid_limit' });
        return;
      }
    }

    const [dictionary, index] = await Promise.all([getDictionary(), getIndex()]);
    const result = searchIndex(index, { query: q, chapter, limit, dictionary });
    sendJson(req, res, 200, result);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) {
      sendJson(req, res, 500, { error: 'internal_error' });
    } else {
      res.end();
    }
  }
}
