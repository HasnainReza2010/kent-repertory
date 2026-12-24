---
name: vercel-deploy
description: How to structure, run locally and deploy Kent Repertory on Vercel as a framework-free project (static files in public/ plus plain Node serverless functions in api/), and keep it portable to a VPS. Use this skill whenever you add or change an API route, create or edit vercel.json, deal with data files or index loading in serverless functions, handle env vars or caching headers, or prepare/debug a deployment.
---

# Vercel deployment (no framework)

**Always check the current Vercel documentation for limits and config keys before relying on any number or option below** — platform limits and defaults change. This skill gives the shape; verify details on the first deploy.

## Project shape

```
public/        static assets, served at the site root
api/           one file per route: api/search.js → /api/search
lib/           shared logic imported by api/ handlers and by server.js
data/processed/ + search index files, bundled with the functions
server.js      local dev server (mirrors Vercel routing)
vercel.json    minimal config
package.json   { "type": "module", "scripts": { "dev": "node server.js", "test": "node --test" } }  — no dependencies
```

No build step. In `vercel.json` (or project settings) set the output directory to `public` and leave the build command empty; confirm on the first deployment that `/` serves `public/index.html` and `/api/health` responds.

Typical minimal `vercel.json` (verify keys against current docs):

```json
{
  "outputDirectory": "public",
  "functions": {
    "api/**/*.js": { "includeFiles": "data/processed/**" }
  }
}
```

`includeFiles` is how data files get bundled into the function; confirm the glob actually ships the files by hitting an endpoint that reads one.

## Handler pattern

Plain Node, ES modules, no Express. Keep handlers thin; call `lib/`.

```js
// api/search.js
import { search } from '../lib/search.js';

export default async function handler(req, res) {
  try {
    if (req.method !== 'GET') { res.statusCode = 405; res.setHeader('Allow', 'GET'); return res.end(); }
    const url = new URL(req.url, 'http://localhost');
    const q = (url.searchParams.get('q') ?? '').slice(0, 200);
    const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') ?? '20', 10) || 20, 1), 100);
    const result = await search({ q, chapter: url.searchParams.get('chapter'), limit });
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.end(JSON.stringify(result));
  } catch (err) {
    console.error(err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'internal_error' }));
  }
}
```

Parse URLs with `new URL(...)` yourself rather than depending on helper properties of `req`, so the same handler runs in `server.js` and on a VPS. Validate and bound every parameter. Never echo raw errors to the client.

## Large data and cold starts

- Load the index **lazily at module scope** and reuse it across invocations:

```js
let indexPromise;
export const getIndex = () => (indexPromise ??= loadIndex());
```

- Measure after Phase 1: total size of processed data and index, cold-start time of `/api/search`, memory use. Record the numbers in `docs/DECISIONS.md`.
- If cold start is too slow, split the index per chapter and load only the requested chapter(s), or lean on caching headers. If still too slow, record the problem and ask before introducing a database — that is the one planned dependency exception.
- Keep function bundles under platform size limits; do not ship `data/raw/`. Add a `.vercelignore` for `data/raw`, `test`, `docs`, `scripts`.

## Local dev parity

`server.js` uses `node:http`, serves `public/`, and maps `/api/<name>` to `api/<name>.js` via dynamic `import()`, adding the small response helpers handlers rely on (only `statusCode`, `setHeader`, `end` — the plain Node API — so no helpers are needed). Run: `node server.js`. Tests import `lib/` directly; handler tests call the handler with fake `req`/`res`.

## Config and secrets

- No secrets are needed in the MVP. If one is ever required, use Vercel environment variables, read via `process.env`, never commit them, provide `.env.example`.
- Add basic security headers for the static site (CSP allowing only self, `X-Content-Type-Options`, `Referrer-Policy`) via `vercel.json` `headers`; verify the CSP does not break fonts/inline styles you actually use.

## Deployment workflow

1. Push to GitHub; Vercel creates a preview deployment per branch/PR. Test the preview on a phone.
2. Smoke test: `/`, each tab, `/api/health`, a Bangla search, a matrix calculation, CSV export.
3. Merge to `main` → production.
4. Note any limit hit (size, duration, memory) in `docs/DECISIONS.md`.

## Portability to a VPS

Because handlers are plain `(req, res)` functions and logic is in `lib/`, `server.js` can serve production behind a reverse proxy (Nginx/Caddy) under systemd or pm2. Don't import anything Vercel-specific in `lib/` or `api/`.
