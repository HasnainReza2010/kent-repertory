// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { STRINGS, t, chapterLabel, quickQueries } from '../public/js/i18n.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');

const DISCLAIMER_EN =
  "Rankings and scores are computed only from the repertory's source grades and the stated scoring logic. They are a reference aid, not medical advice, a diagnosis or a prescription.";
const DISCLAIMER_BN =
  'র‍্যাংকিং ও স্কোর শুধুমাত্র রেপার্টরির সোর্স গ্রেড ও নির্ধারিত লজিকের ওপর ভিত্তি করে তৈরি। এটি চিকিৎসা পরামর্শ, রোগনির্ণয় বা প্রেসক্রিপশনের বিকল্প নয়।';

test('all UI copy exists in both Bangla and English with identical keys', () => {
  assert.deepEqual(Object.keys(STRINGS.bn).sort(), Object.keys(STRINGS.en).sort());
  for (const language of ['bn', 'en']) {
    for (const [key, value] of Object.entries(STRINGS[language])) {
      if (key === 'quickQueries') {
        assert.ok(Array.isArray(value) && value.length >= 3 && value.every((item) => typeof item === 'string'));
      } else {
        assert.equal(typeof value, 'string', `${language}.${key}`);
        assert.ok(value.trim().length > 0, `${language}.${key} is not empty`);
      }
    }
  }
  assert.deepEqual(quickQueries('bn'), STRINGS.bn.quickQueries);
  assert.equal(t('bn', 'results.count', { count: 5 }), '5টি রুব্রিক মিলেছে');
  assert.equal(t('en', 'results.count', { count: 5 }), 'Rubrics matched: 5');
  assert.equal(t('en', 'missing.key'), 'missing.key');
});

test('clinical disclaimer is verbatim in both languages', () => {
  assert.equal(STRINGS.en['disclaimer.text'], DISCLAIMER_EN);
  assert.equal(STRINGS.bn['disclaimer.text'], DISCLAIMER_BN);
});

test('chapter labels cover all 38 manifest chapters', async () => {
  const manifest = JSON.parse(await readFile(path.join(ROOT, 'data/processed/manifest.json'), 'utf8'));
  assert.equal(manifest.chapters.length, 38);
  for (const chapter of manifest.chapters) {
    const bn = chapterLabel('bn', chapter.id, chapter.name);
    assert.notEqual(bn, chapter.name, `missing Bangla label for ${chapter.id}`);
    assert.match(bn, new RegExp(chapter.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.equal(chapterLabel('en', chapter.id, chapter.name), chapter.name);
  }
});

test('index.html has the Phase 3 shell, tabs, disclaimer and font preload', async () => {
  const html = await readFile(path.join(PUBLIC, 'index.html'), 'utf8');
  assert.match(html, /<html lang="bn">/);
  assert.match(html, /viewport-fit=cover/);
  assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1);
  assert.match(html, /<h1>কেন্ট রেপার্টরি/);
  assert.match(html, /data-i18n="disclaimer\.text"/);
  assert.ok(html.includes(DISCLAIMER_BN));
  assert.match(html, /css\/tokens\.css/);
  assert.match(html, /css\/base\.css/);
  assert.match(html, /css\/components\.css/);
  assert.match(html, /<script type="module" src="\/js\/app\.js"><\/script>/);

  const preloads = html.match(/rel="preload"/g) ?? [];
  assert.equal(preloads.length, 1, 'preload only the primary body font weight');
  assert.match(html, /rel="preload" href="\/fonts\/hind-siliguri-400-bengali\.woff2" as="font" type="font\/woff2" crossorigin/);

  for (const tab of ['search', 'clarify', 'matrix']) {
    assert.match(html, new RegExp(`role="tab"[^>]*id="tab-${tab}"[^>]*aria-controls="panel-${tab}"`));
    assert.match(html, new RegExp(`id="panel-${tab}"`));
  }
  assert.match(html, /id="basket-badge"[^>]*aria-hidden="true"/);
  assert.equal((html.match(/role="tabpanel"/g) ?? []).length, 3);
  assert.doesNotMatch(html, /\sstyle="/i);
  assert.doesNotMatch(html, /\son[a-z]+="/i);
  assert.doesNotMatch(html, /https?:\/\//i);
});

test('self-hosted fonts, CSS tokens and no third-party requests', async () => {
  const cssFiles = ['tokens.css', 'base.css', 'components.css'];
  const css = {};
  for (const file of cssFiles) {
    css[file] = await readFile(path.join(PUBLIC, 'css', file), 'utf8');
  }
  const faces = css['tokens.css'].match(/@font-face/g) ?? [];
  assert.equal(faces.length, 9);
  assert.equal((css['tokens.css'].match(/font-display:\s*swap/g) ?? []).length, 9);
  assert.doesNotMatch(css['tokens.css'], /https?:\/\//i);

  for (const file of cssFiles.slice(1)) {
    assert.doesNotMatch(css[file], /#[0-9a-f]{3,8}\b/i, `${file} must use tokens, not raw hex colours`);
    assert.doesNotMatch(css[file], /rgba?\(/i, `${file} must use tokens, not raw rgb colours`);
  }
  assert.match(css['tokens.css'], /:root\[data-theme="dark"\]/);
  assert.match(css['tokens.css'], /@media \(prefers-color-scheme: dark\)/);
  assert.match(css['base.css'], /prefers-reduced-motion: reduce/);
  assert.match(css['base.css'] + css['components.css'], /:focus-visible/);
  assert.match(css['components.css'], /safe-area-inset-bottom/);
  for (const width of ['768px', '900px', '1100px']) {
    assert.match(css['base.css'] + css['components.css'], new RegExp(`min-width: ${width}`));
  }
  assert.match(css['tokens.css'], /--tap-target:\s*44px/);
  assert.match(css['components.css'], /\.grade-2\s*\{[^}]*font-style:\s*italic/);
  assert.match(css['components.css'], /\.grade-3\s*\{[^}]*font-weight:\s*var\(--weight-bold\)/);
  assert.match(css['components.css'], /\.grade-1\s*\{[^}]*font-weight:\s*var\(--weight-regular\)/);

  const fontFiles = (await readdir(path.join(PUBLIC, 'fonts'))).filter((name) => name.endsWith('.woff2')).sort();
  assert.equal(fontFiles.length, 9);
  for (const file of fontFiles) {
    await access(path.join(PUBLIC, 'fonts', file));
    assert.ok(css['tokens.css'].includes(`../fonts/${file}`), `tokens.css must reference ${file}`);
  }
  await access(path.join(PUBLIC, 'fonts', 'OFL.txt'));
});

test('browser modules are syntax-valid and avoid unsafe DOM/network patterns', async () => {
  const jsDir = path.join(PUBLIC, 'js');
  const files = [];
  /** @param {string} dir */
  async function collect(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await collect(full);
      else if (entry.name.endsWith('.js')) files.push(full);
    }
  }
  await collect(jsDir);
  assert.ok(files.length >= 12, 'expected browser modules');

  for (const file of files) {
    const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    assert.equal(result.status, 0, `${file}: ${result.stderr}`);
    const source = await readFile(file, 'utf8');
    assert.doesNotMatch(source, /\.innerHTML\b/, `${file} must not use innerHTML`);
    assert.doesNotMatch(source, /insertAdjacentHTML|outerHTML|document\.write|\beval\(|new Function/, file);
    assert.doesNotMatch(source, /\son[a-z]+=/i, `${file} must not use inline handlers`);
    assert.doesNotMatch(source, /fonts\.googleapis|cdnjs|unpkg|jsdelivr/i, `${file} must not use a CDN`);
  }
});

test('Case Matrix CSS keeps table scroll contained, sticky header/first column and tabular numbers', async () => {
  const css = await readFile(path.join(PUBLIC, 'css', 'components.css'), 'utf8');
  assert.match(css, /\.matrix-table-wrap\s*\{[^}]*overflow-x:\s*auto/s);
  assert.match(css, /\.matrix-table thead th\s*\{[^}]*position:\s*sticky[^}]*top:\s*0/s);
  assert.match(css, /\.matrix-table \.matrix-rank-cell\s*\{[^}]*position:\s*sticky[^}]*left:\s*0/s);
  assert.match(css, /\.matrix-table[\s\S]*font-variant-numeric:\s*tabular-nums/);
  assert.match(css, /\.matrix-row\.winner-row/);
  assert.match(css, /\.coverage-meter/);
  assert.match(css, /\.clear-confirm/);
});
