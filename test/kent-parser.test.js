// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  gradeFromStyle,
  parseChapterPages,
  parseChapterToc,
  parseIndex,
  parseRemedies,
  selectChapters,
} from '../lib/kent-parser.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'fixtures');

function fixture(name) {
  return fs.readFileSync(path.join(FIXTURES, name), 'utf8');
}

const INDEX_HTML = `<html><body>
<p><a href="kentpref.htm">Preface</a></p>
<p><a href="kentmind.htm">Mind</a> (1-95) <a href="kentvert.htm">Vertigo</a> (96-106)</p>
<p><a href="kenthear.htm">Hearing</a> (321-323) <a href="kent0095.htm">page file</a></p>
<p><a href="kentrep1/index.htm">Other</a> (999-1000)</p>
</body></html>`;

test('parseIndex extracts ordered chapters with page ranges and ignores nav links', () => {
  const { chapters } = parseIndex(INDEX_HTML, 'http://homeoint.org/books/kentrep/index.htm');
  assert.deepEqual(
    chapters.map((c) => [c.id, c.name, c.href, c.firstPage, c.lastPage, c.tocUrl]),
    [
      ['mind', 'Mind', 'kentmind.htm', 1, 95, 'http://homeoint.org/books/kentrep/kentmind.htm'],
      ['vertigo', 'Vertigo', 'kentvert.htm', 96, 106, 'http://homeoint.org/books/kentrep/kentvert.htm'],
      ['hearing', 'Hearing', 'kenthear.htm', 321, 323, 'http://homeoint.org/books/kentrep/kenthear.htm'],
    ],
  );
  assert.throws(() => selectChapters(chapters, ['nope']), /Unknown chapter/);
  assert.deepEqual(
    selectChapters(chapters, ['hearing']).map((c) => c.id),
    ['hearing'],
  );
});

test('parseChapterToc resolves relative page links, keeps entries and dedupes page files', () => {
  const html = `<html><head><title>Kent repertory : VERTIGO</title></head><body>
  <p>Vertigo (<a href="kent0095.htm#P96">p. 96</a>)<br>
  Vertigo (<a href="kent0095.htm#P100">p. 100</a>)<br>
  Vertigo (<a href="../kentrep1/kent0100.htm#P101">p. 101</a>)<br>
  Boundary heading (<a href="../kentrep1/kent0090.htm#BOUNDARY">p. 90</a>)</p>
  <p><a href="index.htm">KENT</a></p></body></html>`;
  const toc = parseChapterToc(html, 'http://homeoint.org/books/kentrep/kentvert.htm');
  assert.equal(toc.title, 'Kent repertory : VERTIGO');
  assert.equal(toc.entries.length, 4);
  assert.deepEqual(toc.entries[2], {
    href: '../kentrep1/kent0100.htm#P101',
    url: 'http://homeoint.org/books/kentrep1/kent0100.htm#P101',
    anchor: 'P101',
  });
  assert.equal(toc.entries[3].anchor, 'BOUNDARY');
  assert.deepEqual(toc.pageFiles, [
    'http://homeoint.org/books/kentrep/kent0095.htm',
    'http://homeoint.org/books/kentrep1/kent0100.htm',
    'http://homeoint.org/books/kentrep1/kent0090.htm',
  ]);
});

test('gradeFromStyle maps only the three confirmed grade styles', () => {
  assert.equal(gradeFromStyle(false, false, ''), 1);
  assert.equal(gradeFromStyle(false, false, '000000'), 1);
  assert.equal(gradeFromStyle(false, true, '0000ff'), 2);
  assert.equal(gradeFromStyle(true, false, 'ff0000'), 3);
  assert.equal(gradeFromStyle(false, false, 'ff0000'), null);
  assert.equal(gradeFromStyle(true, true, 'ff0000'), null);
  assert.equal(gradeFromStyle(false, true, '000000'), null);
});

test('parseRemedies keeps abbreviation casing and flags mixed or unknown styles', () => {
  const plain = parseRemedies([{ text: ' Acon., Nux-v. ', bold: false, italic: false, color: '' }]);
  assert.deepEqual(plain.remedies, [
    { abbr: 'Acon.', grade: 1 },
    { abbr: 'Nux-v.', grade: 1 },
  ]);
  assert.deepEqual(plain.issues, []);

  const mixed = parseRemedies([
    { text: 'A', bold: false, italic: false, color: '' },
    { text: 'con.', bold: true, italic: false, color: 'ff0000' },
  ]);
  assert.deepEqual(mixed.remedies, []);
  assert.equal(mixed.issues[0].kind, 'mixed_remedy_style');

  const unknown = parseRemedies([{ text: 'Bell.', bold: false, italic: false, color: 'ff0000' }]);
  assert.deepEqual(unknown.remedies, []);
  assert.equal(unknown.issues[0].kind, 'unexpected_remedy_style');

  const invalid = parseRemedies([{ text: 'not a remedy', bold: false, italic: false, color: '' }]);
  assert.equal(invalid.issues[0].kind, 'invalid_remedy_abbr');
});

test('golden fixture: grades, entities, anchors, links and malformed overlapping tags', () => {
  const chapter = {
    id: 'test',
    name: 'Test',
    slug: 'test',
    href: 'kenttest.htm',
    tocUrl: 'http://homeoint.org/books/kentrep/kenttest.htm',
    firstPage: 1,
    lastPage: 1,
  };
  const result = parseChapterPages({
    chapter,
    pageDocs: [{ url: 'http://homeoint.org/books/kentrep/kent0001.htm', html: fixture('grades-and-entities.html') }],
  });
  assert.deepEqual(result, JSON.parse(fixture('grades-and-entities.expected.json')));
});

test('golden fixture: real Hearing p.321 (42 rubrics, all three grades)', () => {
  const chapter = {
    id: 'hearing',
    name: 'Hearing',
    slug: 'hearing',
    href: 'kenthear.htm',
    tocUrl: 'http://homeoint.org/books/kentrep/kenthear.htm',
    firstPage: 321,
    lastPage: 321,
  };
  const result = parseChapterPages({
    chapter,
    pageDocs: [
      { url: 'http://homeoint.org/books/kentrep1/kent0320.htm', html: fixture('hearing-p321.html') },
    ],
  });
  assert.deepEqual(result, JSON.parse(fixture('hearing-p321.expected.json')));
});

test('golden fixture: real Vertigo p.100 (malformed dir depth clamped and reported)', () => {
  const chapter = {
    id: 'vertigo',
    name: 'Vertigo',
    slug: 'vertigo',
    href: 'kentvert.htm',
    tocUrl: 'http://homeoint.org/books/kentrep/kentvert.htm',
    firstPage: 100,
    lastPage: 100,
  };
  const result = parseChapterPages({
    chapter,
    pageDocs: [
      { url: 'http://homeoint.org/books/kentrep/kent0095.htm', html: fixture('vertigo-p100.html') },
    ],
  });
  assert.deepEqual(result, JSON.parse(fixture('vertigo-p100.expected.json')));
  const amel = result.rubrics.find((r) => r.id === 'vertigo-100-05');
  assert.deepEqual(amel.path, ['VERTIGO', 'HOUSE, in', 'amel.']);
  assert.equal(amel.depth, 1);
  assert.equal(result.rubrics.find((r) => r.id === 'vertigo-100-04').text, 'HOUSE, in');
});

test('cross-page running header is skipped and page-start children attach to the previous rubric', () => {
  const page1 = `<html><body><dir><dir>
  <p><a href="kenttest.htm">TEST</a> <a NAME="P1">p. 1</a></p>
  <p>TEST</p><p>----------</p>
  <p><b>IMPAIRED</b> : <b><font COLOR="#ff0000">Acon.</b></font>, bell.</p>
  </dir></dir></body></html>`;
  const page2 = `<html><body><dir><dir>
  <p><a href="kenttest.htm">TEST</a> <a NAME="P2">p. 2</a></p>
  <p>IMPAIRED, right</p><p>----------</p><dir>
  <p>right : <i><font COLOR="#0000ff">Arn.</font>, </i>calc.</p><dir>
  <p>then left : Elaps.</p></dir>
  <p>left : Anac.</p>
  </dir></dir></dir></body></html>`;
  const chapter = {
    id: 'test',
    name: 'Test',
    slug: 'test',
    href: 'kenttest.htm',
    tocUrl: 'http://homeoint.org/books/kentrep/kenttest.htm',
    firstPage: 1,
    lastPage: 2,
  };
  const result = parseChapterPages({
    chapter,
    pageDocs: [
      { url: 'http://homeoint.org/books/kentrep/kent0001.htm', html: page1 },
      { url: 'http://homeoint.org/books/kentrep/kent0002.htm', html: page2 },
    ],
  });
  assert.deepEqual(result.pages, [1, 2]);
  assert.deepEqual(
    result.rubrics.map((r) => [r.id, r.depth, r.parentId, r.text, r.path]),
    [
      ['test-1-01', 0, null, 'IMPAIRED', ['TEST', 'IMPAIRED']],
      ['test-2-01', 1, 'test-1-01', 'right', ['TEST', 'IMPAIRED', 'right']],
      ['test-2-02', 2, 'test-2-01', 'then left', ['TEST', 'IMPAIRED', 'right', 'then left']],
      ['test-2-03', 1, 'test-1-01', 'left', ['TEST', 'IMPAIRED', 'left']],
    ],
  );
  assert.deepEqual(result.report, []);
  assert.deepEqual(result.rubrics[1].remedies, [
    { abbr: 'Arn.', grade: 2 },
    { abbr: 'calc.', grade: 1 },
  ]);
});

test('duplicate page copies are skipped with one report item; missing pages are reported', () => {
  const page = `<html><body><dir><dir>
  <p><a href="kenttest.htm">TEST</a> <a NAME="P1">p. 1</a></p>
  <p>TEST</p><p>----------</p><p>ONE : Acon.</p>
  </dir></dir></body></html>`;
  const chapter = {
    id: 'test',
    name: 'Test',
    slug: 'test',
    href: 'kenttest.htm',
    tocUrl: 'http://homeoint.org/books/kentrep/kenttest.htm',
    firstPage: 1,
    lastPage: 2,
  };
  const result = parseChapterPages({
    chapter,
    pageDocs: [
      { url: 'http://homeoint.org/books/kentrep/kent0001.htm', html: page },
      { url: 'http://homeoint.org/books/kentrep/kent0002.htm', html: page },
    ],
  });
  assert.equal(result.rubrics.length, 1);
  assert.equal(result.rubrics[0].text, 'ONE');
  assert.deepEqual(
    result.report.map((r) => [r.kind, r.page]),
    [
      ['duplicate_page', 1],
      ['missing_page', 2],
    ],
  );
});

test('spot-check list of 50 manually verified pilot rubrics matches parsed output', () => {
  const spotCheck = JSON.parse(fixture('spot-check.json'));
  assert.equal(spotCheck.items.length, 50);
  const chapters = {
    'hearing-p321': {
      chapter: {
        id: 'hearing',
        name: 'Hearing',
        slug: 'hearing',
        href: 'kenthear.htm',
        tocUrl: 'http://homeoint.org/books/kentrep/kenthear.htm',
        firstPage: 321,
        lastPage: 321,
      },
      url: 'http://homeoint.org/books/kentrep1/kent0320.htm',
    },
    'vertigo-p100': {
      chapter: {
        id: 'vertigo',
        name: 'Vertigo',
        slug: 'vertigo',
        href: 'kentvert.htm',
        tocUrl: 'http://homeoint.org/books/kentrep/kentvert.htm',
        firstPage: 100,
        lastPage: 100,
      },
      url: 'http://homeoint.org/books/kentrep/kent0095.htm',
    },
  };
  const parsedByFixture = {};
  for (const [name, spec] of Object.entries(chapters)) {
    parsedByFixture[name] = new Map(
      parseChapterPages({
        chapter: spec.chapter,
        pageDocs: [{ url: spec.url, html: fixture(`${name}.html`) }],
      }).rubrics.map((rubric) => [rubric.id, rubric]),
    );
  }
  for (const item of spotCheck.items) {
    const rubric = parsedByFixture[item.fixture].get(item.id);
    assert.ok(rubric, `${item.id} should be parsed`);
    assert.equal(rubric.page, item.page);
    assert.equal(rubric.depth, item.depth);
    assert.equal(rubric.parentId, item.parentId);
    assert.deepEqual(rubric.path, item.path);
    assert.equal(rubric.text, item.text);
    assert.equal(rubric.remedies.length, item.remedyCount);
    const grades = { 1: 0, 2: 0, 3: 0 };
    for (const remedy of rubric.remedies) grades[remedy.grade] += 1;
    assert.deepEqual(grades, item.grades);
    assert.deepEqual(rubric.remedies.slice(0, 4), item.firstRemedies);
    assert.deepEqual(rubric.remedies.slice(-2), item.lastRemedies);
  }
});

test('multiple colons: separator is the last colon outside parentheses', () => {
  const html = `<html><body><dir><dir>
  <p><a href="kenttest.htm">TEST</a> <a NAME="P1">p. 1</a></p>
  <p>TEST</p><p>----------</p>
  <p>HEADACHE</b> : <i><font COLOR="#0000ff">Acon.</p>
  <p>afternoon, increasing until midnight: every third attack alternately more or less violent : <i><font COLOR="#0000ff">Lob.</p>
  <p>slow (See <a HREF="kent0655.htm#feeblestream">Feeble</a>: <a HREF="kent0660.htm#thinstream">Thin Stream</a>, <a HREF="kent0660.htm#urinationretarded">Retarded</a>)</p>
  </dir></dir></body></html>`;
  const chapter = {
    id: 'test',
    name: 'Test',
    slug: 'test',
    href: 'kenttest.htm',
    tocUrl: 'http://homeoint.org/books/kentrep/kenttest.htm',
    firstPage: 1,
    lastPage: 1,
  };
  const result = parseChapterPages({
    chapter,
    pageDocs: [{ url: 'http://homeoint.org/books/kentrep/kent0001.htm', html }],
  });
  assert.deepEqual(
    result.rubrics.map((r) => [r.text, r.remedies]),
    [
      ['HEADACHE', [{ abbr: 'Acon.', grade: 2 }]],
      [
        'afternoon, increasing until midnight: every third attack alternately more or less violent',
        [{ abbr: 'Lob.', grade: 2 }],
      ],
      ['slow (See Feeble: Thin Stream, Retarded)', []],
    ],
  );
  assert.deepEqual(result.report, []);
});

test('pages owned by another chapter are not reported as missing', () => {
  const page1 = `<html><body><dir><dir>
  <p><a href="kenttest.htm">TEST</a> <a NAME="P1">p. 1</a></p>
  <p>TEST</p><p>----------</p><p>ONE : Acon.</p>
  </dir></dir></body></html>`;
  const page2 = `<html><body><dir><dir>
  <p><a href="kentother.htm">OTHER</a> <a NAME="P2">p. 2</a></p>
  <p>OTHER</p><p>----------</p><p>TWO : Bell.</p>
  </dir></dir></body></html>`;
  const chapter = {
    id: 'test',
    name: 'Test',
    slug: 'test',
    href: 'kenttest.htm',
    tocUrl: 'http://homeoint.org/books/kentrep/kenttest.htm',
    firstPage: 1,
    lastPage: 2,
  };
  const result = parseChapterPages({
    chapter,
    pageDocs: [
      { url: 'http://homeoint.org/books/kentrep/kent0001.htm', html: page1 },
      { url: 'http://homeoint.org/books/kentrep/kent0002.htm', html: page2 },
    ],
  });
  assert.deepEqual(result.pages, [1]);
  assert.equal(result.rubrics.length, 1);
  assert.deepEqual(result.report, []);
});

test('malformed extra dir nesting keeps siblings at the same clamped depth', () => {
  const html = `<html><body><dir><dir>
  <p><a href="kenttest.htm">TEST</a> <a NAME="P1">p. 1</a></p>
  <p>TEST</p><p>----------</p>
  <p><b>READING</b>, while : Am-c.</p><dir><dir>
  <p>aloud : Manc.</p><p>too long : Arn.</p><p>walking amel. : Am-c.</p></dir>
  <p>after : Kali-c.</p></dir></dir></dir></body></html>`;
  const chapter = {
    id: 'test',
    name: 'Test',
    slug: 'test',
    href: 'kenttest.htm',
    tocUrl: 'http://homeoint.org/books/kentrep/kenttest.htm',
    firstPage: 1,
    lastPage: 1,
  };
  const result = parseChapterPages({
    chapter,
    pageDocs: [{ url: 'http://homeoint.org/books/kentrep/kent0001.htm', html }],
  });
  assert.deepEqual(
    result.rubrics.map((r) => [r.text, r.depth, r.parentId]),
    [
      ['READING, while', 0, null],
      ['aloud', 1, 'test-1-01'],
      ['too long', 1, 'test-1-01'],
      ['walking amel.', 1, 'test-1-01'],
      ['after', 1, 'test-1-01'],
    ],
  );
  assert.equal(result.report.length, 3);
  assert.ok(result.report.every((r) => r.kind === 'depth_clamped'));
});
