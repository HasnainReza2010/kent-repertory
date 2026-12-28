// @ts-check
/**
 * GET /api/rubric/:id — one rubric with chapter metadata, source link and remedies.
 * Vercel supplies req.query.id; server.js supplies the same property locally.
 */
import { getRubric } from '../../store.js';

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

    const found = await getRubric(id);
    if (!found) {
      sendJson(req, res, 404, { error: 'not_found' });
      return;
    }
    sendJson(req, res, 200, { chapter: found.chapter, rubric: found.rubric });
  } catch (err) {
    console.error(err);
    if (!res.headersSent) {
      sendJson(req, res, 500, { error: 'internal_error' });
    } else {
      res.end();
    }
  }
}
