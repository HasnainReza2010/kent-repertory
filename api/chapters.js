// @ts-check
/**
 * GET /api/chapters — all 38 chapters and dataset totals from the manifest.
 */
import { getManifest } from '../store.js';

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

    const manifest = await getManifest();
    sendJson(req, res, 200, {
      chapters: Array.isArray(manifest?.chapters) ? manifest.chapters : [],
      totals: manifest?.totals ?? null,
      parserVersion: manifest?.parserVersion ?? null,
    });
  } catch (err) {
    console.error(err);
    if (!res.headersSent) {
      sendJson(req, res, 500, { error: 'internal_error' });
    } else {
      res.end();
    }
  }
}
