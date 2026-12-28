// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeEntities, decodeHtmlBytes, tokenize, toBlocks } from '../lib/html-lite.js';

test('decodeEntities handles named, numeric and windows-1252 numeric references', () => {
  assert.equal(decodeEntities('A &amp; B &lt;tag&gt; &quot;x&quot; a&nbsp;b'), 'A & B <tag> "x" a\u00a0b');
  assert.equal(decodeEntities('otorrh&#156;a'), 'otorrhœa');
  assert.equal(decodeEntities('&#x0153; &#339; &#8212;'), 'œ œ —');
  assert.equal(decodeEntities('&copy; &ndash; &OElig; &oelig;'), '© – Œ œ');
});

test('decodeEntities leaves unknown references untouched for validation to flag', () => {
  assert.equal(decodeEntities('&doesnotexist; &amp'), '&doesnotexist; &amp');
});

test('decodeHtmlBytes uses the meta charset and defaults to windows-1252', () => {
  // 0x92 is a right single quote in windows-1252; in UTF-8 it is invalid.
  const win = Uint8Array.from([0x3c, 0x6d, 0x65, 0x74, 0x61, 0x3e, 0x92, 0x3c, 0x2f, 0x6d, 0x65, 0x74, 0x61, 0x3e]);
  assert.equal(decodeHtmlBytes(win), '<meta>’</meta>');

  const utf8 = Buffer.from('<meta charset="utf-8">œ–', 'utf8');
  assert.equal(decodeHtmlBytes(utf8), '<meta charset="utf-8">œ–');
});

test('tokenize tolerates quotes containing > and self-closing tags', () => {
  const tokens = tokenize('<p align="CENTER" title="a > b">Hi<br><img src="x.png" /></p>');
  assert.deepEqual(tokens[0], {
    type: 'open',
    name: 'p',
    attrs: { align: 'CENTER', title: 'a > b' },
    selfClosing: false,
  });
  assert.deepEqual(tokens[1], { type: 'text', value: 'Hi' });
  assert.equal(tokens[2].type === 'open' && tokens[2].name, 'br');
  const img = tokens.find((t) => t.type === 'open' && t.name === 'img');
  assert.ok(img && img.type === 'open' && img.selfClosing === true);
  assert.deepEqual(tokens.at(-1), { type: 'close', name: 'p' });
});

test('tokenize skips comments and doctype, and malformed < becomes text', () => {
  const tokens = tokenize('<!doctype html><!-- hidden -->a < b <p>x</p>');
  assert.equal(tokens.some((t) => t.type === 'text' && t.value.includes('hidden')), false);
  assert.equal(tokens.some((t) => t.type === 'text' && t.value.includes('<')), true);
  assert.equal(tokens.some((t) => t.type === 'open' && t.name === 'p'), true);
});

test('toBlocks tracks dir depth and malformed overlapping formatting state', () => {
  const html = [
    '<dir><dir>',
    '<p>TOP : <i><font COLOR="#0000ff">Bell.</font>, </i>acon.</p>',
    '<dir>',
    '<p>child : <b><font COLOR="#FF0000">Merc.</b></font>, <b><font COLOR="#ff0000">Puls.</p>',
    '</font></b>',
    '</dir>',
    '</dir></dir>',
  ].join('\n');
  const blocks = toBlocks(html);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].depth, 2);
  assert.equal(blocks[1].depth, 3);

  const runs0 = blocks[0].runs;
  assert.equal(runs0.find((r) => r.text === 'Bell.').italic, true);
  assert.equal(runs0.find((r) => r.text === 'Bell.').color, '0000ff');
  const acon = runs0.find((r) => r.text.startsWith('acon.'));
  assert.deepEqual({ bold: acon.bold, italic: acon.italic, color: acon.color }, { bold: false, italic: false, color: '' });

  const runs1 = blocks[1].runs;
  const merc = runs1.find((r) => r.text === 'Merc.');
  assert.deepEqual({ bold: merc.bold, italic: merc.italic, color: merc.color }, { bold: true, italic: false, color: 'ff0000' });
  const puls = runs1.find((r) => r.text.startsWith('Puls.'));
  assert.deepEqual({ bold: puls.bold, italic: puls.italic, color: puls.color }, { bold: true, italic: false, color: 'ff0000' });
});

test('toBlocks ignores head content and records anchors/links per paragraph', () => {
  const html =
    '<head><title>T</title><meta charset="windows-1252"></head>' +
    '<p><a HREF="../kentrep/kenthear.htm">HEARING</a> <a NAME="P321">p. 321</a></p>' +
    '<p>ACUTE : Acon.</p>';
  const blocks = toBlocks(html);
  assert.equal(blocks.length, 2);
  assert.deepEqual(blocks[0].anchors.map((a) => a.name), ['P321']);
  assert.deepEqual(blocks[0].links.map((l) => [l.href, l.text.trim()]), [['../kentrep/kenthear.htm', 'HEARING']]);
  assert.equal(blocks[1].runs.map((r) => r.text).join(''), 'ACUTE : Acon.');
});

test('toBlocks flushes when a new <p> starts without closing the previous one', () => {
  const blocks = toBlocks('<p>one<p>two</p><dir><p>three</dir><p>four');
  assert.deepEqual(blocks.map((b) => [b.runs.map((r) => r.text).join(''), b.depth]), [
    ['one', 0],
    ['two', 0],
    ['three', 1],
    ['four', 0],
  ]);
});
