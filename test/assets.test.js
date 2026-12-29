// @ts-check
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { readFile, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from '../server.js';
import { installFakeDom } from './support/fake-dom.js';
import { bootRoute } from './support/app-harness.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');

/** @type {import('node:http').Server} */
let server;
let baseUrl = '';
/** @type {{ urls: Set<string>, scripts: any[], moduleGraph: Map<string, string>, jsFiles: string[], html: string, cssText: string }} */
let site;
let importCounter = 0;

/** @param {string} attrs */
function parseAttrs(attrs) {
  const out = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let match;
  while ((match = re.exec(attrs))) {
    out[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return out;
}

/** @param {string} source */
function importSpecifiers(source) {
  const specs = [];
  const re = /(?:^|\n)[ \t]*(?:import|export)[^\n]*?\bfrom\s+['"]([^'"]+)['"]|(?:^|\n)[ \t]*import\s+['"]([^'"]+)['"]/g;
  let match;
  while ((match = re.exec(source))) specs.push(match[1] ?? match[2]);
  return specs;
}

/** @param {string} urlPath */
async function exactCasePath(urlPath) {
  const parts = urlPath.replace(/^\/+/, '').split('/');
  let current = PUBLIC;
  for (const part of parts) {
    const entries = await readdir(current);
    assert.ok(entries.includes(part), `missing or wrong-case path segment "${part}" in ${urlPath}`);
    current = path.join(current, part);
  }
  return current;
}

/** @param {string} dir @param {string[]} out */
async function collectJsFiles(dir, out) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await collectJsFiles(full, out);
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

async function collectSite() {
  const html = await readFile(path.join(PUBLIC, 'index.html'), 'utf8');
  const urls = new Set(['/']);
  const scripts = [];

  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = parseAttrs(match[1]);
    const inline = match[2].trim();
    assert.equal(inline, '', 'index.html must not contain inline script code');
    assert.ok(attrs.src, 'every script in index.html must have a src attribute');
    assert.ok(attrs.src.startsWith('/') && !attrs.src.startsWith('//'), `script src must be local: ${attrs.src}`);
    urls.add(attrs.src);
    scripts.push({ src: attrs.src, type: attrs.type ?? 'classic' });
  }
  assert.equal(scripts.length, 2);
  const guardIndex = scripts.findIndex((s) => s.src === '/js/boot-guard.js');
  const appIndex = scripts.findIndex((s) => s.src === '/js/app.js');
  assert.ok(guardIndex >= 0 && appIndex > guardIndex, 'boot-guard.js must load before app.js');
  assert.notEqual(scripts[guardIndex].type, 'module', 'boot-guard.js must be a classic script');
  assert.equal(scripts[appIndex].type, 'module');

  for (const match of html.matchAll(/<link\b([^>]*)>/gi)) {
    const attrs = parseAttrs(match[1]);
    if (!attrs.href) continue;
    assert.ok(attrs.href.startsWith('/') && !attrs.href.startsWith('//'), `link href must be local: ${attrs.href}`);
    urls.add(attrs.href);
  }

  assert.doesNotMatch(html, /<style\b/i, 'index.html must not rely on inline styles');
  assert.doesNotMatch(html, /\sstyle="/i, 'index.html must not use style attributes');
  assert.doesNotMatch(html, /\son[a-z]+="/i, 'index.html must not use inline event handlers');

  const cssFiles = [...urls].filter((url) => url.endsWith('.css'));
  let cssText = '';
  for (const cssUrl of cssFiles) {
    const cssPath = await exactCasePath(cssUrl);
    const css = await readFile(cssPath, 'utf8');
    cssText += `\n${css}`;
    assert.doesNotMatch(css, /@import\b/i, `${cssUrl} must not use @import`);
    for (const match of css.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi)) {
      const ref = match[2].trim();
      if (ref.startsWith('data:')) continue;
      assert.ok(!/^https?:|^\/\//i.test(ref), `${cssUrl} must not load external URL ${ref}`);
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(cssUrl), ref));
      assert.ok(resolved.startsWith('/'), `bad CSS url ${ref}`);
      await exactCasePath(resolved);
      urls.add(resolved);
    }
  }

  const moduleGraph = new Map();
  const queue = ['/js/app.js'];
  while (queue.length) {
    const moduleUrl = /** @type {string} */ (queue.shift());
    if (moduleGraph.has(moduleUrl)) continue;
    assert.ok(moduleUrl.startsWith('/js/') && moduleUrl.endsWith('.js'), `bad module URL ${moduleUrl}`);
    const filePath = await exactCasePath(moduleUrl);
    moduleGraph.set(moduleUrl, filePath);
    urls.add(moduleUrl);
    const source = await readFile(filePath, 'utf8');
    for (const specifier of importSpecifiers(source)) {
      assert.match(specifier, /^\.\.?\//, `${moduleUrl}: bare or remote import "${specifier}"`);
      assert.ok(specifier.endsWith('.js'), `${moduleUrl}: import "${specifier}" must end with .js`);
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(moduleUrl), specifier));
      assert.ok(resolved.startsWith('/js/'), `${moduleUrl}: import escapes /js/: ${specifier}`);
      queue.push(resolved);
    }
  }

  const jsFiles = await collectJsFiles(path.join(PUBLIC, 'js'), []);
  for (const file of jsFiles) {
    const url = `/js/${path.relative(path.join(PUBLIC, 'js'), file).split(path.sep).join('/')}`;
    if (url === '/js/boot-guard.js') continue;
    assert.ok(moduleGraph.has(url), `module ${url} is not reachable from app.js`);
  }

  return { urls, scripts, moduleGraph, jsFiles, html, cssText };
}

before(async () => {
  site = await collectSite();
  server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) {
    server.close();
    await once(server, 'close');
  }
});

test('server serves every script, stylesheet, font and imported module with 200 and correct MIME', async () => {
  assert.ok(site.urls.size >= 15);
  for (const url of site.urls) {
    const res = await fetch(`${baseUrl}${url}`);
    assert.equal(res.status, 200, `${url} must return 200`);
    const contentType = res.headers.get('content-type') ?? '';
    if (url === '/') assert.match(contentType, /^text\/html\b/);
    else if (url.endsWith('.js')) assert.match(contentType, /^text\/javascript\b/, `${url}: ${contentType}`);
    else if (url.endsWith('.css')) assert.match(contentType, /^text\/css\b/, `${url}: ${contentType}`);
    else if (url.endsWith('.woff2')) assert.equal(contentType, 'font/woff2', `${url}: ${contentType}`);
    const body = await res.arrayBuffer();
    assert.ok(body.byteLength > 0, `${url} must not be empty`);
  }
});

test('CSP allows every resource index.html uses and nothing inline/external', async () => {
  const res = await fetch(`${baseUrl}/`);
  const csp = res.headers.get('content-security-policy') ?? '';
  const directives = new Map();
  for (const part of csp.split(';')) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name) directives.set(name, values);
  }
  assert.deepEqual(directives.get('default-src'), ["'self'"]);
  assert.deepEqual(directives.get('script-src'), ["'self'"]);
  assert.deepEqual(directives.get('style-src'), ["'self'"]);
  assert.deepEqual(directives.get('font-src'), ["'self'"]);
  assert.ok(directives.get('img-src')?.includes("'self'"));
  assert.ok(!csp.includes("'unsafe-inline'"));
  assert.ok(!csp.includes("'unsafe-eval'"));

  for (const url of site.urls) {
    assert.ok(url.startsWith('/') && !url.startsWith('//'), `same-origin resource expected: ${url}`);
  }
  assert.doesNotMatch(site.html, /<script\b[^>]*>[^<]+<\/script>/i, 'no inline script content');
  assert.doesNotMatch(site.cssText, /url\(\s*['"]?https?:/i, 'no external CSS URLs');
});

test('every public/js file passes node --check and modules import without top-level exceptions', async () => {
  assert.ok(site.jsFiles.length >= 12);
  for (const file of site.jsFiles) {
    const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    assert.equal(result.status, 0, `${file}: ${result.stderr}`);
  }

  for (const file of site.jsFiles) {
    if (file.endsWith('/boot-guard.js')) continue;
    if (file.endsWith('/app.js')) {
      const { win } = await bootRoute('#/search');
      assert.equal(win.__kentBooted, true);
      continue;
    }
    installFakeDom();
    importCounter += 1;
    const url = new URL(pathToFileURL(file).href);
    url.searchParams.set('module-import-test', String(importCounter));
    await import(url.href);
  }
});
