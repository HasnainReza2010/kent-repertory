// @ts-check
/**
 * GET /api/rubrics?ids=a,b,c — batch fetch of up to 50 rubrics with remedies.
 * Preserves requested order (duplicate ids are returned once) and reports
 * valid-but-missing ids in `missing`. With `score=1`, also returns the
 * deterministic Case Matrix scoring result under `scoring`.
 */
import { getRubrics } from '../store.js';
import { scoreCase } from '../lib/scoring.js';

const MAX_IDS = 50;
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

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
    const raw = (url.searchParams.get('ids') ?? '').trim();
    if (!raw) {
      sendJson(req, res, 400, { error: 'missing_ids' });
      return;
    }
    const parts = raw.split(',').map((value) => value.trim());
    if (parts.length > MAX_IDS) {
      sendJson(req, res, 400, { error: 'too_many_ids' });
      return;
    }
    for (const id of parts) {
      if (!id || id.length > 80 || !ID_PATTERN.test(id)) {
        sendJson(req, res, 400, { error: 'invalid_id' });
        return;
      }
    }
    const uniqueIds = [...new Set(parts)];
    const found = await getRubrics(uniqueIds);
    const foundIds = new Set(found.map((rubric) => rubric.id));
    const missing = uniqueIds.filter((id) => !foundIds.has(id));
    const includeScore = url.searchParams.get('score') === '1';
    const payload = includeScore
      ? { rubrics: found, missing, scoring: scoreCase(found) }
      : { rubrics: found, missing };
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
