// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('package.json is an ES module project with zero dependencies and dev/test scripts', async () => {
  const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.scripts.dev, 'node server.js');
  assert.equal(pkg.scripts.test, 'node --test');
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    assert.equal(pkg[field], undefined, `${field} must be absent (zero dependencies)`);
  }
});

test('scaffold directories and required Phase 0 files exist', async () => {
  const entries = [
    'public',
    'public/index.html',
    'api',
    'api/health.js',
    'lib',
    'scripts',
    'data',
    'data/dictionary',
    'data/fixtures',
    'data/processed',
    'test',
    'docs',
    'docs/ROADMAP.md',
    'docs/DECISIONS.md',
    'server.js',
    'vercel.json',
    '.gitignore',
    '.vercelignore',
  ];
  for (const entry of entries) {
    await access(path.join(ROOT, entry));
  }
});

test('.gitignore excludes data/raw/', async () => {
  const ignore = await readFile(path.join(ROOT, '.gitignore'), 'utf8');
  assert.match(ignore, /^data\/raw\/$/m);
});

test('docs/ROADMAP.md contains the eight roadmap phases', async () => {
  const roadmap = await readFile(path.join(ROOT, 'docs/ROADMAP.md'), 'utf8');
  for (let phase = 0; phase <= 7; phase += 1) {
    assert.match(roadmap, new RegExp(`^\\| ${phase} \\|`, 'm'), `phase ${phase} row`);
  }
});
