// @ts-check
/**
 * GET /api/rubric/:id — one rubric with chapter data, source metadata, parent,
 * summary-paged direct children, modality categories and rule-based questions.
 * Vercel supplies req.query.id; server.js supplies the same property locally.
 */
import { getChapter, getClarifyConfig, getDictionary, getRubric } from '../../store.js';
import {
  DEFAULT_CHILDREN_LIMIT,
  MAX_CHILDREN_LIMIT,
  buildRubricDetail,
  createReverseGlossary,
} from '../../lib/clarify.js';

const MAX_CHILDREN_OFFSET = 100000;

/**
 * @param {import('node:http').IncomingMessage & { query?: Record<string, unknown> }} req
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
 * Resolve the dynamic id from Vercel's req.query or the request path.
 * @param {import('node:http').IncomingMessage & { query?: Record<string, unknown> }} req
 * @returns {string | null}
 */
function resolveId(req) {
  const fromQuery = req.query && typeof req.query.id === 'string' ? req.query.id : null;
  if (fromQuery !== null) return fromQuery;
  const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
  const prefix = '/api/rubric/';
  if (!pathname.startsWith(prefix)) return null;
  const rest = pathname.slice(prefix.length);
  if (!rest || rest.includes('/')) return null;
  try {
    return decodeURIComponent(rest);
  } catch {
    return null;
  }
}

/**
 * Parse a bounded non-negative integer query parameter.
 * @param {string | null} raw
 * @param {number} fallback
 * @param {number} min
 * @param {number} max
 * @returns {number | null} null when invalid
 */
function parseBoundedInt(raw, fallback, min, max) {
  if (raw === null) return fallback;
  if (!/^\d+$/.test(raw)) return null;
  const value = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(value) || value < min || value > max) return null;
  return value;
}

/**
 * @param {import('node:http').IncomingMessage & { query?: Record<string, unknown> }} req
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

    const id = resolveId(req);
    if (!id || id.length > 80 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) {
      sendJson(req, res, 400, { error: 'invalid_id' });
      return;
    }

    const url = new URL(req.url ?? '/', 'http://localhost');
    const childLimit = parseBoundedInt(
      url.searchParams.get('childrenLimit'),
      DEFAULT_CHILDREN_LIMIT,
      1,
      MAX_CHILDREN_LIMIT,
    );
    if (childLimit === null) {
      sendJson(req, res, 400, { error: 'invalid_children_limit' });
      return;
    }
    const childOffset = parseBoundedInt(url.searchParams.get('childrenOffset'), 0, 0, MAX_CHILDREN_OFFSET);
    if (childOffset === null) {
      sendJson(req, res, 400, { error: 'invalid_children_offset' });
      return;
    }

    const found = await getRubric(id);
    if (!found) {
      sendJson(req, res, 404, { error: 'not_found' });
      return;
    }

    const [chapterData, dictionary, config] = await Promise.all([
      getChapter(found.chapter.id),
      getDictionary(),
      getClarifyConfig(),
    ]);
    const glossary = createReverseGlossary(dictionary);
    const payload = buildRubricDetail({
      chapter: found.chapter,
      rubric: found.rubric,
      rubrics: Array.isArray(chapterData?.rubrics) ? chapterData.rubrics : [],
      config,
      glossary,
      childLimit,
      childOffset,
    });
    sendJson(req, res, 200, payload);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) {
      sendJson(req, res, 500, { error: 'internal_error' });
    } else {
      res.end();
    }
  }
}
