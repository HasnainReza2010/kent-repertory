// @ts-check
/**
 * Local development server for Kent Repertory.
 *
 * - Serves static files from public/.
 * - Maps /api/<name> to api/<name>.js and /api/rubric/<id> to api/rubric/[id].js
 *   (default export: (req, res) => void|Promise<void>).
 * - Uses only the plain Node (req, res) API so the same handlers run on Vercel or a VPS.
 */
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const API_DIR = path.join(ROOT, 'api');

/** Kept in sync with vercel.json (asserted by test/server.test.js). */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

/** @param {import('node:http').ServerResponse} res */
function applySecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', CSP);
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {unknown} payload
 */
function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', String(Buffer.byteLength(body)));
  res.end(body);
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {string} message
 */
function sendText(res, status, message) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end(message);
}

/**
 * Serve a file from public/. Rejects traversal outside PUBLIC_DIR.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string} pathname
 */
async function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Method Not Allowed');
    return;
  }

  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    sendText(res, 400, 'Bad Request');
    return;
  }
  if (decoded.includes('\0')) {
    sendText(res, 400, 'Bad Request');
    return;
  }

  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const filePath = path.resolve(PUBLIC_DIR, relative);
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
    sendText(res, 404, 'Not Found');
    return;
  }

  let info;
  try {
    info = await stat(filePath);
  } catch (err) {
    if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) {
      sendText(res, 404, 'Not Found');
      return;
    }
    throw err;
  }
  if (!info.isFile()) {
    sendText(res, 404, 'Not Found');
    return;
  }

  const data = await readFile(filePath);
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream');
  res.setHeader('Content-Length', String(data.length));
  res.setHeader('Cache-Control', 'no-cache');
  res.end(req.method === 'HEAD' ? undefined : data);
}

/**
 * Resolve an API route to a handler file.
 * Supports /api/<name> -> api/<name>.js and /api/rubric/<id> -> api/rubric/[id].js.
 * @param {string} pathname
 * @returns {{ routeFile: string, moduleUrl: string, label: string, query: Record<string, string> } | null}
 */
function resolveApiRoute(pathname) {
  const name = pathname.slice('/api/'.length);
  if (/^[a-z0-9-]+$/.test(name)) {
    const routeFile = path.join(API_DIR, `${name}.js`);
    return {
      routeFile,
      moduleUrl: pathToFileURL(routeFile).href,
      label: `api/${name}.js`,
      query: {},
    };
  }

  const dynamicMatch = /^rubric\/([a-z0-9-]+)$/.exec(name);
  if (dynamicMatch) {
    const routeFile = path.join(API_DIR, 'rubric', '[id].js');
    return {
      routeFile,
      moduleUrl: pathToFileURL(routeFile).href,
      label: 'api/rubric/[id].js',
      query: { id: dynamicMatch[1] },
    };
  }
  return null;
}

/**
 * Load and run the API handler for /api/....
 * @param {import('node:http').IncomingMessage & { query?: Record<string, string> }} req
 * @param {import('node:http').ServerResponse} res
 * @param {string} pathname
 */
async function handleApi(req, res, pathname) {
  const route = resolveApiRoute(pathname);
  if (!route) {
    sendJson(res, 404, { error: 'not_found' });
    return;
  }

  let mod;
  try {
    mod = await import(route.moduleUrl);
  } catch (err) {
    const isMissingRoute =
      err &&
      err.code === 'ERR_MODULE_NOT_FOUND' &&
      (String(err.message).includes(route.routeFile) || err.url === route.moduleUrl);
    if (isMissingRoute) {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }
    throw err;
  }

  if (typeof mod.default !== 'function') {
    throw new Error(`API route ${route.label} must have a default export function`);
  }
  if (Object.keys(route.query).length) {
    req.query = { ...(req.query ?? {}), ...route.query };
  }
  await mod.default(req, res);
  if (!res.writableEnded) res.end();
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 */
async function handleRequest(req, res) {
  applySecurityHeaders(res);
  const url = new URL(req.url ?? '/', 'http://localhost');
  const pathname = url.pathname;

  if (pathname === '/api' || pathname.startsWith('/api/')) {
    await handleApi(req, res, pathname);
    return;
  }
  await serveStatic(req, res, pathname);
}

/**
 * Create the local server without starting it (useful for tests).
 * @returns {import('node:http').Server}
 */
export function createServer() {
  return http.createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      console.error(err);
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'internal_error' });
      } else {
        res.end();
      }
    });
  });
}

const isMain =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const port = Number.parseInt(process.env.PORT ?? '3000', 10) || 3000;
  createServer().listen(port, () => {
    console.log(`Kent Repertory dev server: http://localhost:${port}`);
  });
}
