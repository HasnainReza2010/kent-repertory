// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PARSE_CLI = path.join(ROOT, 'scripts', 'parse.js');
const VALIDATE_CLI = path.join(ROOT, 'scripts', 'validate.js');

const INDEX_HTML = `<html><body>
<p><a href="kentpref.htm">Preface</a></p>
<p><a href="kenttest.htm">Test</a> (1-1)</p>
<p><a href="kentother.htm">Other</a> (2-2)</p>
</body></html>`;

const TOC_HTML = `<html><head><title>Kent repertory : TEST</title></head><body>
<p>Test (<a href="kent0001.htm#P1">p. 1</a>)</p>
</body></html>`;

const PAGE_HTML = `<html><body><dir><dir>
<p><a href="kenttest.htm">TEST</a> <a NAME="P1">p. 1</a></p>
<p>TEST</p>
<p>----------</p>
<p><b>HEADACHE</b> : Acon., <i><font COLOR="#0000ff">Bell.</font>, </i><b><font COLOR="#ff0000">Calc.</b></font></p><dir>
<p>morning : <i><font COLOR="#0000ff">Nat-m.</p>
</dir></dir></dir></body></html>`;

async function writeCache(cacheRoot) {
  const dir = path.join(cacheRoot, 'books', 'kentrep');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'index.htm'), INDEX_HTML, 'utf8');
  await writeFile(path.join(dir, 'kenttest.htm'), TOC_HTML, 'utf8');
  await writeFile(path.join(dir, 'kent0001.htm'), PAGE_HTML, 'utf8');
}

function runCli(script, args) {
  return spawnSync(process.execPath, [script, ...args], { cwd: ROOT, encoding: 'utf8' });
}

test('parse CLI writes deterministic chapter JSON, manifest and parse report', async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'kent-parse-'));
  try {
    const cacheRoot = path.join(tmp, 'raw');
    const outDir = path.join(tmp, 'processed');
    await writeCache(cacheRoot);

    const first = runCli(PARSE_CLI, ['--chapters', 'test', '--cache', cacheRoot, '--out', outDir]);
    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stdout, /Parsed 1 chapter\(s\)/);

    const chapterPath = path.join(outDir, 'test.json');
    const chapterText = await readFile(chapterPath, 'utf8');
    const chapter = JSON.parse(chapterText);
    assert.equal(chapter.chapter.id, 'test');
    assert.equal(chapter.chapter.rubricCount, 2);
    assert.equal(chapter.rubrics[0].path.join(' / '), 'TEST / HEADACHE');
    assert.equal(chapter.rubrics[1].parentId, chapter.rubrics[0].id);

    const manifest = JSON.parse(await readFile(path.join(outDir, 'manifest.json'), 'utf8'));
    assert.equal(manifest.scope, 'partial');
    assert.equal(manifest.totals.chapters, 1);
    assert.equal(manifest.totals.rubrics, 2);
    assert.equal(manifest.totals.remedies, 4);
    assert.equal(manifest.parseReport.itemCount, 0);
    assert.equal(JSON.stringify(manifest).includes('generatedAt'), false);

    const report = JSON.parse(await readFile(path.join(outDir, 'parse-report.json'), 'utf8'));
    assert.deepEqual(report.items, []);

    const second = runCli(PARSE_CLI, ['--chapters=test', '--cache', cacheRoot, '--out', outDir]);
    assert.equal(second.status, 0, second.stderr);
    assert.equal(await readFile(chapterPath, 'utf8'), chapterText);
    assert.equal(
      await readFile(path.join(outDir, 'manifest.json'), 'utf8'),
      JSON.stringify(manifest, null, 2) + '\n',
    );

    const validation = runCli(VALIDATE_CLI, ['--processed', outDir, '--allow-partial']);
    assert.equal(validation.status, 0, validation.stdout + validation.stderr);
    assert.match(validation.stdout, /Result: PASS/);
    assert.match(validation.stdout, /rubrics: 2/);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('parse CLI fails clearly on missing cached files and bad arguments', async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'kent-parse-'));
  try {
    const cacheRoot = path.join(tmp, 'raw');
    const outDir = path.join(tmp, 'processed');
    await writeCache(cacheRoot);
    await rm(path.join(cacheRoot, 'books', 'kentrep', 'kent0001.htm'));

    const missing = runCli(PARSE_CLI, ['--chapters', 'test', '--cache', cacheRoot, '--out', outDir]);
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /Cached file missing/);
    assert.match(missing.stderr, /scripts\/crawl\.js/);

    const noChapter = runCli(PARSE_CLI, ['--cache', cacheRoot, '--out', outDir]);
    assert.equal(noChapter.status, 2);
    assert.match(noChapter.stderr, /--chapters/);

    const unknown = runCli(PARSE_CLI, ['--chapters', 'nope', '--cache', cacheRoot, '--out', outDir]);
    assert.equal(unknown.status, 1);
    assert.match(unknown.stderr, /Unknown chapter/);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
