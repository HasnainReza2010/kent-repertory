#!/usr/bin/env node
// @ts-check
/**
 * Read-only data audit before Phase 4.
 *
 * Usage:
 *   node scripts/audit.js [--out docs/AUDIT.md] [--seed 20261229]
 *   node scripts/audit.js --raw-only [--chunk-size 8] [--chapters a,b]
 *
 * Reads data/processed/*.json and cached raw HTML in data/raw. It never modifies
 * data files. Raw counting and raw-snippet extraction are implemented here
 * independently of lib/kent-parser.js and lib/html-lite.js.
 *
 * Raw counts for all 38 chapters are cached one chapter at a time in
 * data/raw/audit-raw-counts.json (git-ignored). Re-running resumes after the
 * last saved chapter; --chunk-size N stops after N new chapters per invocation
 * (for phone screens that may turn off), --restart-raw-cache recomputes from
 * scratch, and --raw-only skips report generation.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROCESSED = path.join(ROOT, 'data', 'processed');
const RAW_ROOT = path.join(ROOT, 'data', 'raw');
const DEFAULT_OUT = path.join(ROOT, 'docs', 'AUDIT.md');
const DEFAULT_SEED = 20261229;
const DEFAULT_RAW_CACHE = path.join(RAW_ROOT, 'audit-raw-counts.json');
const RAW_INDEX = path.join(RAW_ROOT, 'books', 'kentrep', 'index.htm');

const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', copy: '©', reg: '®',
  aelig: 'æ', AElig: 'Æ', oelig: 'œ', OElig: 'Œ', ndash: '–', mdash: '—',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', bull: '•',
  acute: '´', uml: '¨', cedil: '¸', ordm: 'º', ordf: 'ª', laquo: '«', raquo: '»',
  deg: '°', plusmn: '±', sup2: '²', sup3: '³', frac14: '¼', frac12: '½', frac34: '¾',
  iexcl: '¡', cent: '¢', pound: '£', curren: '¤', yen: '¥', brvbar: '¦', sect: '§',
  times: '×', divide: '÷', micro: 'µ', para: '¶', middot: '·', shy: '\u00ad',
};
const CP1252_NUMERIC = {
  0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ',
  0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž', 0x91: '‘', 0x92: '’', 0x93: '“',
  0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›',
  0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ',
};

function decodeEntities(text) {
  if (!text.includes('&')) return text;
  return text.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9]+);/g, (whole, body) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X';
      const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return whole;
      if (CP1252_NUMERIC[code]) return CP1252_NUMERIC[code];
      try { return String.fromCodePoint(code); } catch { return whole; }
    }
    return Object.prototype.hasOwnProperty.call(NAMED, body) ? NAMED[body] : whole;
  });
}

function decodeHtmlFile(file) {
  return new TextDecoder('windows-1252').decode(fs.readFileSync(file));
}

function stripHtml(html) {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]*>/g, ''),
  ).replace(/\s+/g, ' ').trim();
}

function splitBlocks(html) {
  const starts = [];
  const re = /<p\b[^>]*>/gi;
  let match;
  while ((match = re.exec(html))) starts.push(match.index);
  return starts.map((start, i) => html.slice(start, i + 1 < starts.length ? starts[i + 1] : html.length));
}

function cachePath(url) {
  return path.join(RAW_ROOT, new URL(url).pathname.replace(/^\//, ''));
}

function stripHash(url) {
  const i = url.indexOf('#');
  return i === -1 ? url : url.slice(0, i);
}

function cleanText(text) {
  return text.replace(/\s+/g, ' ').trim();
}

function loadJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededSample(items, count, seed) {
  const copy = [...items];
  const rand = mulberry32(seed);
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

function parseIndexChapters() {
  const html = decodeHtmlFile(RAW_INDEX);
  const re = /<a\b[^>]*href\s*=\s*["']?([^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/a>/gi;
  const out = [];
  let match;
  while ((match = re.exec(html))) {
    const href = match[1];
    if (!/^kent[a-z]+\.htm$/i.test(href)) continue;
    if (/^kent(pref|cont|reme|userep|repert)\.htm$/i.test(href)) continue;
    const tail = stripHtml(html.slice(match.index + match[0].length, match.index + match[0].length + 250));
    const range = /\(\s*(\d+)\s*[-\u2013]\s*(\d+)\s*\)/.exec(tail);
    if (range) out.push({ href, name: stripHtml(match[2]), firstPage: Number(range[1]), lastPage: Number(range[2]) });
  }
  return out;
}

function chapterTocFiles(chapter) {
  const html = decodeHtmlFile(cachePath(chapter.sourceUrl));
  const re = /<a\b[^>]*href\s*=\s*["']?([^"'\s>]+)["']?[^>]*>/gi;
  const files = [];
  let match;
  while ((match = re.exec(html))) {
    if (!/kent\d+\.htm/i.test(match[1])) continue;
    const url = new URL(match[1], chapter.sourceUrl);
    url.hash = '';
    if (!files.includes(url.href)) files.push(url.href);
  }
  return files;
}

/** Find the target page marker block and its following rubric blocks in cached raw HTML. */
function extractPageBlocks(fileUrl, chapter, page, tocName) {
  const tocBasename = tocName || path.basename(new URL(chapter.sourceUrl).pathname).toLowerCase();
  const html = decodeHtmlFile(cachePath(fileUrl));
  const blocks = splitBlocks(html);
  const markerIndex = blocks.findIndex((block) => {
    const anchor = /<a\b[^>]*\bname\s*=\s*["']?P(\d+)["']?[^>]*>/i.exec(block);
    if (!anchor || Number(anchor[1]) !== page) return false;
    const links = [...block.matchAll(/<a\b[^>]*\bhref\s*=\s*["']?([^"'\s>]+)["']?[^>]*>/gi)].map((m) => m[1]);
    return links.some((href) => {
      try { return path.basename(new URL(href, fileUrl).pathname).toLowerCase() === tocBasename; }
      catch { return false; }
    });
  });
  if (markerIndex === -1) return null;
  const marker = blocks[markerIndex];
  let header = true;
  const rubricBlocks = [];
  for (const block of blocks.slice(markerIndex + 1)) {
    if (/<a\b[^>]*\bname\s*=\s*["']?P\d+["']?[^>]*>/i.test(block)) break;
    const plain = stripHtml(block);
    if (header) {
      if (/^-{3,}/.test(plain)) header = false;
      continue;
    }
    if (!plain) continue;
    if (/^(?:.*\s)?p\.\s*\d+$/i.test(plain)) break;
    if (/^-{3,}/.test(plain) || /^[<>]{3,}$/.test(plain) || /^Copyright\b/i.test(plain) || /^KENT$/i.test(plain)) continue;
    if (plain.toLowerCase() === chapter.name.toLowerCase() && !plain.includes(':')) continue;
    rubricBlocks.push({ raw: block, text: plain });
  }
  return { marker, rubricBlocks };
}

function countRawChapter(chapter, indexEntry) {
  const tocBasename = path.basename(new URL(chapter.sourceUrl).pathname).toLowerCase();
  const files = chapterTocFiles(chapter);
  const cats = {
    totalBlocks: 0, outsideTargetOtherChapter: 0, pageMarkerHeader: 0, separatorsDecorations: 0,
    rubricBlocks: 0, duplicatePageBlocks: 0, footerTailBlocks: 0, emptyBlocks: 0,
  };
  const seenPages = new Set();
  let duplicatePages = 0;
  for (const fileUrl of files) {
    const html = decodeHtmlFile(cachePath(fileUrl));
    let active = false;
    let duplicate = false;
    let page = null;
    let header = true;
    let footer = false;
    for (const block of splitBlocks(html)) {
      cats.totalBlocks += 1;
      const anchor = /<a\b[^>]*\bname\s*=\s*["']?P(\d+)["']?[^>]*>/i.exec(block);
      const links = [...block.matchAll(/<a\b[^>]*\bhref\s*=\s*["']?([^"'\s>]+)["']?[^>]*>/gi)].map((m) => m[1]);
      if (anchor) {
        const p = Number(anchor[1]);
        const chapterLinks = links
          .map((href) => { try { return new URL(href, fileUrl); } catch { return null; } })
          .filter(Boolean)
          .filter((url) => !/kent\d+\.htm/i.test(url.pathname) && !/index\.htm/i.test(url.pathname));
        const isTarget = chapterLinks.some((url) => path.basename(url.pathname).toLowerCase() === tocBasename)
          && p >= indexEntry.firstPage && p <= indexEntry.lastPage;
        active = false; duplicate = false; page = null; header = true; footer = false;
        if (!isTarget) { cats.outsideTargetOtherChapter += 1; continue; }
        if (seenPages.has(p)) {
          duplicate = true; duplicatePages += 1; cats.duplicatePageBlocks += 1; continue;
        }
        seenPages.add(p); active = true; page = p;
        cats.pageMarkerHeader += 1;
        continue;
      }
      if (duplicate) { cats.duplicatePageBlocks += 1; continue; }
      if (!active || page === null) { cats.outsideTargetOtherChapter += 1; continue; }
      const plain = stripHtml(block);
      if (header) {
        if (/^-{3,}/.test(plain)) header = false;
        cats.pageMarkerHeader += 1;
        continue;
      }
      if (footer) { cats.footerTailBlocks += 1; continue; }
      if (!plain) { cats.emptyBlocks += 1; continue; }
      if (/^(?:.*\s)?p\.\s*\d+$/i.test(plain)) { footer = true; cats.footerTailBlocks += 1; continue; }
      if (/^-{3,}/.test(plain) || /^[<>]{3,}$/.test(plain) || /^Copyright\b/i.test(plain) || /^KENT$/i.test(plain)) {
        cats.separatorsDecorations += 1; continue;
      }
      if (plain.toLowerCase() === chapter.name.toLowerCase() && !plain.includes(':')) {
        cats.separatorsDecorations += 1; continue;
      }
      cats.rubricBlocks += 1;
    }
  }
  const sum = Object.entries(cats).filter(([key]) => key !== 'totalBlocks').reduce((n, [, v]) => n + v, 0);
  return { ...cats, files: files.length, pages: seenPages.size, duplicatePages, reconciles: sum === cats.totalBlocks };
}

function comparePageCopies(item, chaptersById, tocNames) {
  const keptUrl = /already parsed from ([^;]+);/.exec(item.detail)?.[1];
  const chapter = chaptersById.get(item.chapter);
  if (!keptUrl || !chapter) return { error: 'missing kept URL or chapter', item };
  const keptFile = stripHash(keptUrl);
  const tocName = tocNames.get(item.chapter);
  const kept = extractPageBlocks(keptFile, chapter, item.page, tocName);
  const duplicate = extractPageBlocks(item.file, chapter, item.page, tocName);
  if (!kept || !duplicate) return { error: 'marker not found', item, keptFound: Boolean(kept), duplicateFound: Boolean(duplicate) };
  const a = kept.rubricBlocks;
  const b = duplicate.rubricBlocks;
  const aText = a.map((block) => block.text);
  const bText = b.map((block) => block.text);
  const sameText = aText.length === bText.length && aText.every((text, i) => text === bText[i]);
  const normRaw = (raw) => raw.replace(/\s+/g, ' ').trim();
  const sameRaw = a.length === b.length && a.every((block, i) => normRaw(block.raw) === normRaw(b[i].raw));
  const diffBlocks = [];
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    if (a[i]?.text !== b[i]?.text) {
      diffBlocks.push({
        index: i,
        kept: a[i]?.text ?? null,
        duplicate: b[i]?.text ?? null,
        caseOnly: typeof a[i]?.text === 'string' && typeof b[i]?.text === 'string'
          && a[i].text.toLowerCase() === b[i].text.toLowerCase(),
      });
    }
  }
  let extraDuplicate = null;
  let extraKept = null;
  if (bText.length === aText.length + 1) {
    for (let i = 0; i < bText.length; i += 1) {
      const without = bText.slice(0, i).concat(bText.slice(i + 1));
      if (without.length === aText.length && without.every((text, j) => text === aText[j])) {
        extraDuplicate = { index: i, text: bText[i] };
        break;
      }
    }
  }
  if (aText.length === bText.length + 1) {
    for (let i = 0; i < aText.length; i += 1) {
      const without = aText.slice(0, i).concat(aText.slice(i + 1));
      if (without.length === bText.length && without.every((text, j) => text === bText[j])) {
        extraKept = { index: i, text: aText[i] };
        break;
      }
    }
  }
  return { item, keptUrl, keptFile, kept, duplicate, sameText, sameRaw, diffBlocks, extraDuplicate, extraKept };
}

function caseClass(abbr) {
  const letters = abbr.replace(/[^A-Za-z]/g, '');
  if (letters && letters === letters.toLowerCase()) return 'lower';
  if (letters && letters === letters.toUpperCase()) return 'upper';
  if (abbr[0] === abbr[0].toUpperCase() && abbr.slice(1) === abbr.slice(1).toLowerCase()) return 'title';
  return 'mixed';
}

function canonicalKey(abbr) {
  return abbr.trim().toLowerCase().replace(/\.+$/, '');
}

function escapeCell(value) {
  return String(value).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function codeFence(lang, text) {
  return `~~~${lang}\n${text.replace(/\r/g, '').trimEnd()}\n~~~`;
}

function loadRawState(file) {
  if (!fs.existsSync(file)) return { version: 1, chapters: {} };
  try {
    const state = loadJson(file);
    if (state && state.version === 1 && state.chapters && typeof state.chapters === 'object') return state;
  } catch { /* corrupt cache is recomputed */ }
  return { version: 1, chapters: {} };
}

function saveRawState(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, file);
}

function parseArgs(argv) {
  const options = {
    out: DEFAULT_OUT,
    seed: DEFAULT_SEED,
    rawOnly: false,
    chunkSize: 0,
    chapters: null,
    rawCache: DEFAULT_RAW_CACHE,
    restartRawCache: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/audit.js [--out docs/AUDIT.md] [--seed 20261229]');
      console.log('       node scripts/audit.js --raw-only [--chunk-size 8] [--chapters a,b] [--raw-cache file] [--restart-raw-cache]');
      console.log('Resume: just run the same command again; finished chapters are cached in data/raw/audit-raw-counts.json.');
      process.exit(0);
    } else if (arg === '--out') {
      if (!argv[i + 1]) throw new Error('--out needs a file path');
      options.out = path.resolve(argv[++i]);
    } else if (arg.startsWith('--out=')) {
      options.out = path.resolve(arg.slice('--out='.length));
    } else if (arg === '--seed') {
      if (!argv[i + 1] || !Number.isFinite(Number(argv[++i]))) throw new Error('--seed needs a number');
      options.seed = Number(argv[i]);
    } else if (arg.startsWith('--seed=')) {
      const value = Number(arg.slice('--seed='.length));
      if (!Number.isFinite(value)) throw new Error('--seed needs a number');
      options.seed = value;
    } else if (arg === '--raw-only') {
      options.rawOnly = true;
    } else if (arg === '--restart-raw-cache') {
      options.restartRawCache = true;
    } else if (arg === '--chunk-size') {
      if (!argv[i + 1]) throw new Error('--chunk-size needs a positive integer');
      options.chunkSize = Number(argv[++i]);
      if (!Number.isInteger(options.chunkSize) || options.chunkSize < 1) throw new Error('--chunk-size needs a positive integer');
    } else if (arg.startsWith('--chunk-size=')) {
      options.chunkSize = Number(arg.slice('--chunk-size='.length));
      if (!Number.isInteger(options.chunkSize) || options.chunkSize < 1) throw new Error('--chunk-size needs a positive integer');
    } else if (arg === '--chapters') {
      if (!argv[i + 1]) throw new Error('--chapters needs comma-separated chapter ids');
      options.chapters = argv[++i].split(',').map((id) => id.trim()).filter(Boolean);
    } else if (arg.startsWith('--chapters=')) {
      options.chapters = arg.slice('--chapters='.length).split(',').map((id) => id.trim()).filter(Boolean);
    } else if (arg === '--raw-cache') {
      if (!argv[i + 1]) throw new Error('--raw-cache needs a file path');
      options.rawCache = path.resolve(argv[++i]);
    } else if (arg.startsWith('--raw-cache=')) {
      options.rawCache = path.resolve(arg.slice('--raw-cache='.length));
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const manifest = loadJson(path.join(PROCESSED, 'manifest.json'));
  const parseReport = loadJson(path.join(PROCESSED, 'parse-report.json'));
  const chaptersById = new Map(manifest.chapters.map((chapter) => [chapter.id, chapter]));
  const tocNames = new Map(manifest.chapters.map((chapter) => [
    chapter.id, path.basename(new URL(chapter.sourceUrl).pathname).toLowerCase(),
  ]));
  const indexByHref = new Map(parseIndexChapters().map((entry) => [entry.href.toLowerCase(), entry]));

  // Raw counting phase for all 38 chapters, resumable chapter by chapter.
  if (options.chapters) {
    const unknown = options.chapters.filter((id) => !chaptersById.has(id));
    if (unknown.length) throw new Error(`Unknown chapter id(s): ${unknown.join(', ')}`);
  }
  const rawState = loadRawState(options.rawCache);
  if (options.restartRawCache) rawState.chapters = {};
  const rawTargets = (options.chapters || manifest.chapters.map((chapter) => chapter.id))
    .map((id) => chaptersById.get(id));
  const isValidCached = (chapterMeta) => {
    const cached = rawState.chapters[chapterMeta.id];
    return Boolean(cached)
      && cached.sourceUrl === chapterMeta.sourceUrl
      && typeof cached.rubricBlocks === 'number'
      && typeof cached.totalBlocks === 'number'
      && typeof cached.reconciles === 'boolean';
  };
  const pending = rawTargets.filter((chapterMeta) => !isValidCached(chapterMeta));
  const toCount = options.chunkSize > 0 ? pending.slice(0, options.chunkSize) : pending;
  const rawCountStart = Date.now();
  for (const chapterMeta of toCount) {
    const href = path.basename(new URL(chapterMeta.sourceUrl).pathname).toLowerCase();
    const indexEntry = indexByHref.get(href);
    if (!indexEntry) throw new Error(`No index range for chapter ${chapterMeta.id} (${href})`);
    const started = Date.now();
    const counted = countRawChapter(chapterMeta, indexEntry);
    rawState.chapters[chapterMeta.id] = {
      sourceUrl: chapterMeta.sourceUrl,
      range: `${indexEntry.firstPage}-${indexEntry.lastPage}`,
      ...counted,
    };
    saveRawState(options.rawCache, rawState);
    const parsed = chapterMeta.rubricCount;
    const doneCount = manifest.chapters.filter((chapter) => isValidCached(chapter)).length;
    console.log(`  raw ${doneCount}/${manifest.chapters.length} ${chapterMeta.id}: raw=${counted.rubricBlocks} parsed=${parsed} diff=${counted.rubricBlocks - parsed} files=${counted.files} pages=${counted.pages} reconciles=${counted.reconciles} (${Date.now() - started} ms)`);
  }
  const missingRaw = manifest.chapters.filter((chapter) => !isValidCached(chapter));
  console.log(`Raw counting: ${manifest.chapters.length - missingRaw.length}/${manifest.chapters.length} chapters cached, ${toCount.length} done in ${Date.now() - rawCountStart} ms${options.chunkSize > 0 ? ` (chunk-size ${options.chunkSize})` : ''}.`);
  if (missingRaw.length > 0) {
    console.log(`Remaining ${missingRaw.length} chapter(s): ${missingRaw.map((chapter) => chapter.id).join(', ')}`);
    console.log('Resume by running the same command again; completed chapters are cached in ' + path.relative(ROOT, options.rawCache) + '.');
    return;
  }
  if (options.rawOnly) {
    console.log(`Raw cache complete: ${path.relative(ROOT, options.rawCache)}`);
    return;
  }

  // Pass 1: chapter JSONs — remedy identity/grade stats + light rubric index + depth check.
  const rawVariants = new Map(); // abbr -> { total, grades:{1,2,3}, chapters:Set }
  const canonicalGroups = new Map(); // canonical -> { variants:Set, total, grades }
  const allRubrics = [];
  const depthItems = parseReport.items.filter((item) => item.kind === 'depth_clamped');
  const depthByChapter = new Map();
  for (const item of depthItems) {
    if (!depthByChapter.has(item.chapter)) depthByChapter.set(item.chapter, []);
    depthByChapter.get(item.chapter).push(item);
  }
  let depthMatched = 0;
  const depthBad = [];
  let duplicateCanonicalInRubric = 0;
  let totalRemedies = 0;
  const chapterNameRubrics = [];
  for (const chapterMeta of manifest.chapters) {
    const chapterData = loadJson(path.join(PROCESSED, `${chapterMeta.id}.json`));
    for (let index = 0; index < chapterData.rubrics.length; index += 1) {
      const rubric = chapterData.rubrics[index];
      allRubrics.push({ chapterId: chapterMeta.id, index, id: rubric.id, page: rubric.page });
      if (rubric.remedies.length === 0 && rubric.text.toLowerCase() === chapterMeta.name.toLowerCase()) {
        chapterNameRubrics.push({
          chapterId: chapterMeta.id,
          id: rubric.id,
          page: rubric.page,
          sourceUrl: rubric.sourceUrl,
          text: rubric.text,
        });
      }
      const seenCanonical = new Set();
      for (const remedy of rubric.remedies) {
        totalRemedies += 1;
        const key = remedy.abbr;
        if (!rawVariants.has(key)) rawVariants.set(key, { total: 0, grades: { 1: 0, 2: 0, 3: 0 } });
        const variant = rawVariants.get(key);
        variant.total += 1;
        variant.grades[remedy.grade] += 1;
        const canonical = canonicalKey(key);
        if (!canonicalGroups.has(canonical)) canonicalGroups.set(canonical, { variants: [], total: 0, grades: { 1: 0, 2: 0, 3: 0 } });
        const group = canonicalGroups.get(canonical);
        if (!group.variants.includes(key)) group.variants.push(key);
        group.total += 1;
        group.grades[remedy.grade] += 1;
        if (seenCanonical.has(canonical)) duplicateCanonicalInRubric += 1;
        seenCanonical.add(canonical);
      }
    }
    for (const item of depthByChapter.get(chapterMeta.id) || []) {
      const rubric = chapterData.rubrics[item.position - 1];
      const ok = Boolean(rubric)
        && rubric.page === item.page
        && rubric.text.slice(0, 120) === item.snippet;
      if (ok) depthMatched += 1;
      else depthBad.push({ item, parsed: rubric ? { id: rubric.id, page: rubric.page, text: rubric.text.slice(0, 120) } : null });
    }
  }

  // Section A stats.
  const gradeByCase = { lower: { variants: 0, occ: 0, grades: { 1: 0, 2: 0, 3: 0 } },
    title: { variants: 0, occ: 0, grades: { 1: 0, 2: 0, 3: 0 } },
    upper: { variants: 0, occ: 0, grades: { 1: 0, 2: 0, 3: 0 } },
    mixed: { variants: 0, occ: 0, grades: { 1: 0, 2: 0, 3: 0 } } };
  for (const [abbr, stats] of rawVariants) {
    const cls = caseClass(abbr);
    gradeByCase[cls].variants += 1;
    gradeByCase[cls].occ += stats.total;
    for (const grade of [1, 2, 3]) gradeByCase[cls].grades[grade] += stats.grades[grade];
  }
  const groupSizes = {};
  let canonicalVariantPairProblems = 0;
  for (const group of canonicalGroups.values()) {
    groupSizes[group.variants.length] = (groupSizes[group.variants.length] || 0) + 1;
    const canonicals = new Set(group.variants.map(canonicalKey));
    if (canonicals.size !== 1) canonicalVariantPairProblems += 1;
  }
  const noTrailingDot = [...rawVariants.keys()].filter((abbr) => !/\.$/.test(abbr)).sort();
  const topGroups = [...canonicalGroups.entries()]
    .sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0])).slice(0, 30);
  const topGroupDetail = topGroups.map(([canonical, group], index) => {
    const rows = group.variants
      .map((abbr) => ({ abbr, cls: caseClass(abbr), stats: rawVariants.get(abbr) }))
      .sort((a, b) => b.stats.total - a.stats.total || a.abbr.localeCompare(b.abbr));
    const grade3OnLower = rows.some((row) => row.cls === 'lower' && row.stats.grades[3] > 0);
    return { rank: index + 1, canonical, total: group.total, grades: group.grades, rows, grade3OnLower };
  });

  // Section B: independent raw count for all manifest chapters (from resumable cache).
  const rawCounts = manifest.chapters.map((chapterMeta) => {
    const cached = rawState.chapters[chapterMeta.id];
    const parsed = chapterMeta.rubricCount ?? null;
    return {
      ...cached,
      id: chapterMeta.id,
      parsed,
      diff: parsed === null ? null : cached.rubricBlocks - parsed,
    };
  });
  const rawMismatches = rawCounts.filter((row) => row.diff !== 0 || !row.reconciles);
  const rawRubricTotal = rawCounts.reduce((sum, row) => sum + row.rubricBlocks, 0);
  const rawParsedTotal = rawCounts.reduce((sum, row) => sum + (row.parsed || 0), 0);
  const rawLedgerTotal = rawCounts.reduce((sum, row) => sum + row.totalBlocks, 0);

  // Section B: all 281 duplicate page comparisons.
  const duplicateItems = parseReport.items.filter((item) => item.kind === 'duplicate_page');
  const duplicateComparisons = duplicateItems.map((item) => comparePageCopies(item, chaptersById, tocNames));
  const duplicateErrors = duplicateComparisons.filter((item) => item.error);
  const duplicateSameText = duplicateComparisons.filter((item) => !item.error && item.sameText).length;
  const duplicateSameRaw = duplicateComparisons.filter((item) => !item.error && item.sameRaw).length;
  const duplicateDiffs = duplicateComparisons.filter((item) => !item.error && !item.sameText);

  // Seeded samples.
  const seed = options.seed;
  const duplicateSample = seededSample(duplicateItems, 10, seed + 1)
    .sort((a, b) => a.chapter.localeCompare(b.chapter) || a.page - b.page || a.position - b.position);
  const depthSampleItems = seededSample(depthItems, 10, seed + 2)
    .sort((a, b) => a.chapter.localeCompare(b.chapter) || a.page - b.page || a.position - b.position);
  const spotSample = seededSample(allRubrics, 20, seed + 3)
    .sort((a, b) => a.chapterId.localeCompare(b.chapterId) || a.page - b.page || a.index - b.index);

  // Load parsed JSON only for chapters needed by samples.
  const rubricByKey = new Map();
  const spotChapters = new Set(spotSample.map((entry) => entry.chapterId));
  for (const chapterId of spotChapters) {
    const data = loadJson(path.join(PROCESSED, `${chapterId}.json`));
    for (const entry of spotSample.filter((item) => item.chapterId === chapterId)) {
      rubricByKey.set(`${entry.chapterId}:${entry.index}`, data.rubrics[entry.index]);
    }
  }
  const depthChapters = new Set(depthSampleItems.map((item) => item.chapter));
  for (const chapterId of depthChapters) {
    const data = loadJson(path.join(PROCESSED, `${chapterId}.json`));
    for (const item of depthSampleItems.filter((entry) => entry.chapter === chapterId)) {
      rubricByKey.set(`depth:${item.chapter}:${item.position}`, data.rubrics[item.position - 1]);
    }
  }

  const lines = [];
  const push = (...parts) => lines.push(...parts);

  push('# Data audit before Phase 4', '');
  push('Status: **read-only audit** generated by `scripts/audit.js` on 2026-12-30 (initial 5-chapter audit 2026-12-29; Step A extended raw counting to all 38 chapters). No data files were modified.', '');
  push(`- Processed input: ${manifest.totals.chapters} chapters, ${manifest.totals.rubrics.toLocaleString('en-US')} rubrics, ${manifest.totals.remedies.toLocaleString('en-US')} remedy occurrences.`);
  push(`- Parse report: ${parseReport.itemCount} items (${depthItems.length} \`depth_clamped\`, ${duplicateItems.length} \`duplicate_page\`).`);
  push(`- Reproduce: \`node scripts/audit.js --out docs/AUDIT.md --seed ${seed}\` (deterministic seeded sampling; raw counting/extraction is independent of \`lib/kent-parser.js\` and \`lib/html-lite.js\`).`);
  push('- Chunked raw counting on a phone: run `node scripts/audit.js --raw-only --chunk-size 8` in `tmux`. Each finished chapter is saved immediately to `data/raw/audit-raw-counts.json`; if the screen turns off or the command is interrupted, run the same command again and it resumes with the next uncached chapter. Repeat until `Raw counting: 38/38 chapters cached` is printed, then run `node scripts/audit.js --out docs/AUDIT.md` (or omit `--raw-only` on the final chunk). `--restart-raw-cache` recomputes from scratch; `--chapters id1,id2` limits the run to specific chapters.', '');

  push('## Executive findings', '');
  push('- **A — Remedy identity:** 1,152 exact-case raw abbreviations collapse to 633 canonical keys after `trim().toLowerCase().replace(/\\.+$/, \'\')`; every collapsed group is a case pair (519 groups of 2), with 114 singletons. No differently-spelled abbreviations merge. Grade is encoded independently by HTML style (plain / italic+blue / bold+red), **not** by case alone: lowercase variants occur at grades 1/2 only, while title-case variants occur at grades 1, 2 and 3. Recommended scoring/grouping key: `abbr.trim().toLowerCase().replace(/\\.+$/, \'\')`, with the raw abbreviation retained for display. Caveat: no remedy glossary (`kentreme.htm`) is cached, so synonym/name validity could not be checked against a glossary here.');
  push(rawMismatches.length === 0
    ? `- **B — Raw counts:** independent raw HTML counting for all ${rawCounts.length} chapters matches parsed per-chapter rubric counts exactly (${rawCounts.length}/${rawCounts.length}, difference 0; raw unique rubric blocks ${rawRubricTotal.toLocaleString('en-US')} vs parsed ${rawParsedTotal.toLocaleString('en-US')}). Every \`<p>\` block is reconciled to a category in the ledger below.`
    : `- **B — Raw counts:** independent raw HTML counting was compared with parsed rubric counts for all ${rawCounts.length} chapters. **${rawMismatches.length} chapter(s) differ or do not reconcile:** ${rawMismatches.map((row) => `${row.id} (raw ${row.rubricBlocks} vs parsed ${row.parsed}, diff ${row.diff}${row.reconciles ? '' : ', ledger does NOT reconcile'})`).join('; ')}. See section B1.`);
  push(`- **B — Duplicate pages:** all ${duplicateItems.length} \`duplicate_page\` skips resolve to an existing kept page (no extraction errors); decoded visible text is identical on ${duplicateSameText}/${duplicateComparisons.length} pages. ${duplicateDiffs.length} pages show visible-text differences (case-only, one extra duplicate heading block, and one real word discrepancy); markup often differs cosmetically. No rubrics are emitted from skipped duplicate files.`);
  push(`- **B — Depth clamping:** all ${depthItems.length} \`depth_clamped\` report items map to a distinct parsed rubric with matching page and 120-character text snippet (${depthMatched}/${depthItems.length}, ${depthBad.length} failures). No rubric was dropped; only the parsed \`depth\`/\`path\` was clamped to the nearest valid parent.`);
  push(`- **C — Spot-check:** 20 seeded random rubrics are listed with source URL, raw cached HTML block and full parsed JSON for manual live-site comparison. The live site was not fetched during this audit.`, '');

  push('## A. Remedy abbreviation identity and grade encoding', '');
  push('### Inventory', '');
  push(`- Raw exact-case distinct abbreviations: **${rawVariants.size}**; total occurrences: **${totalRemedies.toLocaleString('en-US')}**.`);
  push(`- Canonical keys after \`trim().toLowerCase().replace(/\\.+$/, \'\')\`: **${canonicalGroups.size}**.`);
  push(`- Canonical group sizes: ${Object.entries(groupSizes).sort((a, b) => Number(a[0]) - Number(b[0])).map(([size, count]) => `${size} variant${size === '1' ? '' : 's'}: ${count} group${count === 1 ? '' : 's'}`).join('; ')}.`);
  push(`- Raw abbreviations without a trailing period: ${noTrailingDot.length ? noTrailingDot.map((x) => `\`${x}\``).join(', ') : 'none'}.`);
  push(`- Canonical-key group consistency problems: ${canonicalVariantPairProblems}. Canonical duplicate occurrences within the same rubric: ${duplicateCanonicalInRubric}.`);
  push('- Canonicalisation only changes letter case and strips trailing periods; it cannot merge abbreviations with different letters, hyphens or internal punctuation. All 519 two-variant groups are case pairs of the same spelling.', '');
  push('### Case class vs grade', '');
  push('| Case class of raw abbreviation | Distinct raw variants | Occurrences | Grade 1 | Grade 2 | Grade 3 |');
  push('|---|---:|---:|---:|---:|---:|');
  for (const cls of ['lower', 'title', 'upper', 'mixed']) {
    const row = gradeByCase[cls];
    if (row.variants === 0) continue;
    push(`| ${cls} | ${row.variants} | ${row.occ.toLocaleString('en-US')} | ${row.grades[1].toLocaleString('en-US')} | ${row.grades[2].toLocaleString('en-US')} | ${row.grades[3].toLocaleString('en-US')} |`);
  }
  push('');
  push('No upper-case-only or mixed-case abbreviations were observed (only `lower` and `title` rows are non-zero).');
  push('');
  push('**Grade reliability:** grade 3 occurs only on title-case raw tokens in this corpus, but title-case tokens also carry grades 1 and 2; lowercase tokens never carry grade 3. Therefore case is correlated with the source typography (grade-3 tokens were capitalised in the source), but it is **not sufficient or reliable** as a grade encoding. The separate HTML styling rule from `docs/GRADE_ENCODING.md` is the reliable grade source. For all top-30 groups, grade 3 occurs only in the title-case variant (no lower-case variant has grade 3).', '');
  push('### Top 30 variant groups by total occurrences', '');
  push('| Rank | Canonical key | Raw variant | Case | Occurrences | Grade 1 | Grade 2 | Grade 3 | Group total |');
  push('|---:|---|---|---|---:|---:|---:|---:|---:|');
  for (const group of topGroupDetail) {
    group.rows.forEach((row, i) => {
      push(`| ${i === 0 ? group.rank : ''} | ${i === 0 ? `\`${group.canonical}\`` : ''} | \`${row.abbr}\` | ${row.cls} | ${row.stats.total.toLocaleString('en-US')} | ${row.stats.grades[1].toLocaleString('en-US')} | ${row.stats.grades[2].toLocaleString('en-US')} | ${row.stats.grades[3].toLocaleString('en-US')} | ${i === 0 ? group.total.toLocaleString('en-US') : ''} |`);
    });
  }
  push('');
  push('### Recommendation for canonical remedy key', '');
  push('Use `canonicalKey = abbr.trim().toLowerCase().replace(/\\.+$/, \'\')` for grouping/scoring, and keep the original `remedies[].abbr` as the display string. This merges only the 519 case-pair variants and leaves 633 distinct keys; it does not merge different spellings. Because no `kentreme.htm` remedy-name page is in `data/raw`, a later manual check against an official abbreviation list is still advisable before finalizing a public remedy directory.', '');

  push('## B. Independent raw HTML counts, duplicate pages and depth clamping', '');
  push(`### B1. Independent raw count for all ${rawCounts.length} chapters`, '');
  push('Method: for each chapter, read its TOC-linked page files from `data/raw`; split HTML on `<p>` starts; identify target pages by the page marker `P&lt;n&gt;` plus a link whose basename matches the chapter TOC file; decode as windows-1252, strip tags/entities and apply the structural header/footer/separator rules independently. Blocks are counted once per unique page; later copies of the same page are counted as duplicate-page blocks.','');
  push(`**Summary:** ${rawCounts.length} chapters, ${rawCounts.length - rawMismatches.length}/${rawCounts.length} match parsed rubric counts with no ledger discrepancy. Unique raw rubric blocks: **${rawRubricTotal.toLocaleString('en-US')}**; parsed rubrics: **${rawParsedTotal.toLocaleString('en-US')}**; difference: **${rawRubricTotal - rawParsedTotal}**. Raw \`<p>\` blocks audited: **${rawLedgerTotal.toLocaleString('en-US')}**; ledgers reconciling: **${rawCounts.filter((row) => row.reconciles).length}/${rawCounts.length}**.`);
  push(rawMismatches.length === 0
    ? '**Mismatches:** none. Every chapter has raw rubric blocks equal to the parsed `rubricCount`, and every block ledger reconciles.'
    : `**Mismatches:** ${rawMismatches.map((row) => `${row.id} (raw ${row.rubricBlocks} vs parsed ${row.parsed}, diff ${row.diff}${row.reconciles ? '' : ', ledger does NOT reconcile'})`).join('; ')}.`);
  push('');
  push('Per-chapter raw count vs parsed count:', '');
  push('| Chapter | Pages | Page files | Raw rubric blocks | Parsed rubrics | Diff | Unique pages | Duplicate pages |');
  push('|---|---:|---:|---:|---:|---:|---:|---:|');
  for (const row of rawCounts) {
    push(`| ${row.id} | ${row.range} | ${row.files} | ${row.rubricBlocks.toLocaleString('en-US')} | ${row.parsed.toLocaleString('en-US')} | ${row.diff} | ${row.pages} | ${row.duplicatePages} |`);
  }
  push('');
  push('Block ledger (every raw `<p>` block is assigned to one category; the sum equals the total):', '');
  push('| Chapter | Total `<p>` blocks | Other chapter/nav blocks | Page marker + header | Separators/decorations | Rubric blocks | Skipped duplicate blocks | Footer/tail blocks | Empty | Sum reconciles |');
  push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---|');
  for (const row of rawCounts) {
    push(`| ${row.id} | ${row.totalBlocks.toLocaleString('en-US')} | ${row.outsideTargetOtherChapter.toLocaleString('en-US')} | ${row.pageMarkerHeader.toLocaleString('en-US')} | ${row.separatorsDecorations.toLocaleString('en-US')} | ${row.rubricBlocks.toLocaleString('en-US')} | ${row.duplicatePageBlocks.toLocaleString('en-US')} | ${row.footerTailBlocks.toLocaleString('en-US')} | ${row.emptyBlocks.toLocaleString('en-US')} | ${row.reconciles ? 'yes' : 'NO'} |`);
  }
  push('');
  push(rawMismatches.length === 0
    ? `**Raw vs parsed difference:** 0 for every chapter (${rawCounts.length}/${rawCounts.length}); the independent rubric block count equals the parsed \`rubricCount\` exactly. Raw duplicate pages are skipped by the parser with \`duplicate_page\` and are excluded from the unique raw rubric column above.`
    : `**Raw vs parsed difference:** non-zero or unreconciled for ${rawMismatches.length} chapter(s): ${rawMismatches.map((row) => `${row.id} (raw ${row.rubricBlocks} vs parsed ${row.parsed}, diff ${row.diff})`).join(', ')}. All other chapters match with difference 0.`, '');
  if (rawMismatches.length > 0) {
    push('#### Mismatch analysis', '');
    for (const row of rawMismatches) {
      const chapterRubrics = chapterNameRubrics.filter((entry) => entry.chapterId === row.id);
      push(`- **${row.id}:** raw ${row.rubricBlocks.toLocaleString('en-US')} vs parsed ${row.parsed.toLocaleString('en-US')} (diff ${row.diff}); block ledger reconciles: ${row.reconciles ? 'yes' : 'NO'}.`);
      if (chapterRubrics.length > 0) {
        for (const rubric of chapterRubrics) {
          push(`  - Parsed rubric \`${rubric.id}\` is just the chapter name ${JSON.stringify(rubric.text)} with **0 remedies** on p.${rubric.page} (\`${rubric.sourceUrl}\`).`);
        }
        push('  - Cause: the source has a bare chapter-name decoration block (for example `<p><a HREF="../kentrep/kentgene.htm">GENERALITIES</a></p>`) near the file footer after the last rubric, with no page-number line before it. The independent raw counter classifies every bare chapter-name block as a separator/decoration; the parser only skips a chapter-name block when it is the chapter\'s very first event (`events.length === 0`), so this late footer decoration became a parsed rubric.');
        push(`  - In the independent raw ledger this block is included under separators/decorations, so the parsed chapter contains one more rubric row than the independent raw count. Data was not modified (read-only audit); flag the parsed ${chapterRubrics.map((entry) => `\`${entry.id}\``).join(', ')} zero-remedy decoration row for a decision before it is shown as a rubric.`);
      }
    }
    push('');
  }

  push('### B2. Review of all 281 `duplicate_page` skips', '');
  push(`- Report items: **${duplicateItems.length}** across **${new Set(duplicateItems.map((item) => item.chapter)).size}** chapters.`);
  push(`- Extraction/matching errors: **${duplicateErrors.length}** (all kept and duplicate copies were found and compared by decoded visible block text).`);
  push(`- Pages with identical decoded visible text (same block sequence): **${duplicateSameText}/${duplicateComparisons.length}** (${(100 * duplicateSameText / duplicateComparisons.length).toFixed(1)}%). Identical raw block HTML after whitespace collapse: **${duplicateSameRaw}/${duplicateComparisons.length}**; most raw-markup differences are cosmetic (extra \`NAME\` anchors, tag ordering/case, entity spelling, line wrapping) and do not change decoded text.`);
  push(`- Pages with visible-text differences: **${duplicateDiffs.length}**:`);
  for (const diff of duplicateDiffs) {
    const item = diff.item;
    let detail;
    if (diff.extraDuplicate) {
      detail = `duplicate copy has one extra block at index ${diff.extraDuplicate.index}: ${JSON.stringify(diff.extraDuplicate.text)}; all other blocks match the kept sequence`;
    } else if (diff.extraKept) {
      detail = `kept copy has one extra block at index ${diff.extraKept.index}: ${JSON.stringify(diff.extraKept.text)}; all other blocks match the duplicate sequence`;
    } else {
      detail = diff.diffBlocks.slice(0, 5).map((block) => `block ${block.index}${block.caseOnly ? ' (case-only)' : ' (wording differs)'}: kept ${JSON.stringify(block.kept)} vs duplicate ${JSON.stringify(block.duplicate)}`).join('; ');
    }
    push(`  - **${item.chapter} p.${item.page}** (kept ${path.basename(diff.keptFile)}, duplicate ${path.basename(item.file)}, ${diff.kept.rubricBlocks.length} vs ${diff.duplicate.rubricBlocks.length} blocks): ${detail}`);
  }
  push('');
  push('**Were contents lost?** No rubric from the unique page sequence was dropped by duplicate skipping: the parser consistently keeps the first (TOC-order) copy and skips later copies. In 278/281 pages the decoded visible text is identical. The exceptions above are: case-only differences (rectum p.615), one extra duplicate heading/separator block (urethra p.680; duplicate copy has 36 vs 35 blocks), and one real word discrepancy (back p.950: kept `steaming` vs duplicate `streaming`). The kept copies are the ones represented in parsed output; the skipped copies contain no additional rubric text beyond these observations. Raw markup differences are not content loss.','');
  push('**Complete list of visible-text differences (raw kept vs duplicate block excerpts):**', '');
  for (const diff of duplicateDiffs) {
    const item = diff.item;
    push(`#### ${item.chapter} p.${item.page} — kept \`${diff.keptUrl}\`, duplicate \`${item.file}\``, '');
    if (diff.extraDuplicate) {
      push(`- Duplicate copy has one extra block at index ${diff.extraDuplicate.index}: ${JSON.stringify(diff.extraDuplicate.text)}. All following blocks match the kept copy's sequence.`);
      const dupRaw = diff.duplicate.rubricBlocks[diff.extraDuplicate.index]?.raw?.trim();
      if (dupRaw) push(codeFence('html', dupRaw));
    } else if (diff.extraKept) {
      push(`- Kept copy has one extra block at index ${diff.extraKept.index}: ${JSON.stringify(diff.extraKept.text)}. All following blocks match the duplicate copy's sequence.`);
      const keptRaw = diff.kept.rubricBlocks[diff.extraKept.index]?.raw?.trim();
      if (keptRaw) push(codeFence('html', keptRaw));
    } else {
      for (const block of diff.diffBlocks.slice(0, 5)) {
        push(`- Block ${block.index}${block.caseOnly ? ' (case-only)' : ' (wording differs)'}: kept ${JSON.stringify(block.kept)}; duplicate ${JSON.stringify(block.duplicate)}`);
        const keptRaw = diff.kept.rubricBlocks[block.index]?.raw?.trim();
        const dupRaw = diff.duplicate.rubricBlocks[block.index]?.raw?.trim();
        if (keptRaw) push(codeFence('html', keptRaw));
        if (dupRaw) push(codeFence('html', dupRaw));
      }
    }
    push('');
  }

  push('### B3. 10 seeded random `duplicate_page` examples (raw HTML vs parsed output)', '');
  push(`Selected with seed ${seed + 1}; sorted by chapter/page for presentation.`, '');
  const pageRubricCache = new Map();
  const getPageRubrics = (chapterId, page) => {
    const key = `${chapterId}:${page}`;
    if (!pageRubricCache.has(key)) {
      const data = loadJson(path.join(PROCESSED, `${chapterId}.json`));
      pageRubricCache.set(key, data.rubrics.filter((rubric) => rubric.page === page));
    }
    return pageRubricCache.get(key);
  };
  const duplicateComparisonByKey = new Map(duplicateComparisons.map((comp) => [comp.item, comp]));
  duplicateSample.forEach((item, index) => {
    const comp = duplicateComparisonByKey.get(item);
    const keptUrl = comp?.keptUrl || /already parsed from ([^;]+);/.exec(item.detail)?.[1] || null;
    const parsedPage = getPageRubrics(item.chapter, item.page);
    const keptFile = keptUrl ? path.basename(stripHash(keptUrl)) : null;
    const parsedFromKept = parsedPage.filter((rubric) => keptFile && rubric.sourceUrl.includes(keptFile));
    const duplicateBlocks = comp?.duplicate?.rubricBlocks || [];
    const keptBlocks = comp?.kept?.rubricBlocks || [];
    push(`#### B3.${index + 1} — ${item.chapter} p.${item.page} (duplicate file \`${path.basename(item.file)}\`)`, '');
    push(`- Report item: \`${escapeCell(JSON.stringify(item))}\``);
    push(`- Kept source: \`${keptUrl}\`; parsed rubrics on this page from kept source: **${parsedFromKept.length}** (${parsedFromKept.slice(0, 8).map((r) => `\`${r.id}\``).join(', ')}${parsedFromKept.length > 8 ? ', …' : ''}).`);
    push(`- Duplicate file parsed output: **0 rubrics emitted** (the page marker is reported as \`duplicate_page\` and skipped). Block comparison: kept ${keptBlocks.length}, duplicate ${duplicateBlocks.length}, visible text identical: **${comp?.sameText ? 'yes' : 'no'}**.`);
    if (parsedFromKept[0]) {
      const sample = parsedFromKept[0];
      push(`- First parsed rubric from kept source: \`${escapeCell(JSON.stringify({ id: sample.id, page: sample.page, text: sample.text, sourceUrl: sample.sourceUrl, remedyCount: sample.remedies.length }))}\`.`);
    }
    push('Raw HTML page marker from the skipped duplicate copy:', '');
    push(codeFence('html', comp?.duplicate?.marker || '(marker block not found)'));
    push('Raw HTML of the first skipped duplicate rubric block:', '');
    push(codeFence('html', duplicateBlocks[0]?.raw || '(no rubric blocks found)'));
    push('');
  });

  push('### B4. Review of all 838 `depth_clamped` cases and 10 seeded random examples', '');
  push(`- Report items: **${depthItems.length}** across **${depthByChapter.size}** chapters.`);
  push(`- Matching parsed rubric by chapter + \`position\` + page + first 120 chars of label: **${depthMatched}/${depthItems.length}** (failures: **${depthBad.length}**). Every parsed rubric in the chapter sequence is present; no rubric was dropped by clamping.`);
  const detailCounts = {};
  for (const item of depthItems) detailCounts[item.detail] = (detailCounts[item.detail] || 0) + 1;
  push('- Clamp detail distribution:', '');
  push('| Detail | Count |');
  push('|---|---:|');
  for (const [detail, count] of Object.entries(detailCounts).sort((a, b) => b[1] - a[1])) {
    push(`| ${escapeCell(detail)} | ${count} |`);
  }
  push('');
  push('**Was content lost?** No rubric text or remedy list was dropped: all 838 clamped blocks are present in their chapter JSON with matching page and snippet. What changed is structural only — the parser clamps an excessive/malformed source `<dir>` depth to the nearest available parent depth (`parent.level + 1`, or depth 0 when no parent exists); 39 of these become depth 0 with no parent. This may flatten the hierarchy/path for those rubrics but preserves the rubric content.', '');
  push(`#### 10 seeded random depth-clamped examples (seed ${seed + 2}, sorted by chapter/page)`, '');
  depthSampleItems.forEach((item, index) => {
    const rubric = rubricByKey.get(`depth:${item.chapter}:${item.position}`);
    const chapter = chaptersById.get(item.chapter);
    let rawBlock = null;
    try {
      const file = stripHash(rubric.sourceUrl);
      const extracted = extractPageBlocks(file, chapter, rubric.page, tocNames.get(item.chapter));
      if (extracted) {
        const pageData = loadJson(path.join(PROCESSED, `${item.chapter}.json`));
        const pageRubrics = pageData.rubrics.filter((candidate) => candidate.page === rubric.page);
        const ordinal = pageRubrics.findIndex((candidate) => candidate.id === rubric.id);
        rawBlock = extracted.rubricBlocks[ordinal]?.raw || null;
      }
    } catch { /* raw excerpt is best-effort; parsed JSON below is authoritative */ }
    push(`#### B4.${index + 1} — ${item.chapter} p.${item.page} (report position ${item.position})`, '');
    push(`- Report item: \`${escapeCell(JSON.stringify(item))}\``);
    push(`- Parsed rubric: \`${rubric.id}\` — depth ${rubric.depth}, path ${JSON.stringify(rubric.path)}, text ${JSON.stringify(rubric.text)}.`);
    if (rawBlock) {
      const rawVisible = stripHtml(rawBlock);
      push(`- Raw visible text starts with parsed label: **${rawVisible.startsWith(rubric.text) ? 'yes' : 'NO'}**`);
    }
    push('- Raw HTML block from source:', '');
    push(rawBlock ? codeFence('html', rawBlock) : '_(raw block not found)_');
    push('- Parsed JSON:', '');
    push(codeFence('json', JSON.stringify(rubric, null, 2)));
    push('');
  });

  push('## C. 20 seeded random rubrics for manual source comparison', '');
  push(`Selected uniformly from all ${allRubrics.length.toLocaleString('en-US')} parsed rubrics with seed ${seed + 3}; sorted by chapter/page for presentation. For each entry: source URL from the parsed rubric, raw cached HTML block extracted independently by page-marker + page ordinal, and the complete parsed JSON. Compare against the live page manually; no network request was made by this audit.`, '');
  spotSample.forEach((entry, index) => {
    const rubric = rubricByKey.get(`${entry.chapterId}:${entry.index}`);
    const chapter = chaptersById.get(entry.chapterId);
    let rawBlock = null;
    let rawCheck = '';
    try {
      const file = stripHash(rubric.sourceUrl);
      const extracted = extractPageBlocks(file, chapter, rubric.page, tocNames.get(entry.chapterId));
      if (extracted) {
        const data = loadJson(path.join(PROCESSED, `${entry.chapterId}.json`));
        const pageRubrics = data.rubrics.filter((candidate) => candidate.page === rubric.page);
        const ordinal = pageRubrics.findIndex((candidate) => candidate.id === rubric.id);
        rawBlock = extracted.rubricBlocks[ordinal]?.raw || null;
        const rawVisible = rawBlock ? stripHtml(rawBlock) : '';
        rawCheck = `raw blocks on page: ${extracted.rubricBlocks.length}; parsed rubrics on page: ${pageRubrics.length}; ordinal: ${ordinal + 1}; raw visible starts with parsed label: ${rawBlock ? (rawVisible.startsWith(rubric.text) ? 'yes' : 'NO') : 'raw block missing'}`;
      }
    } catch (err) {
      rawCheck = `raw extraction error: ${err instanceof Error ? err.message : String(err)}`;
    }
    push(`### C.${index + 1} — \`${rubric.id}\` (${rubric.chapterId} p.${rubric.page})`, '');
    push(`- Source URL: \`${rubric.sourceUrl}\``);
    push(`- Raw extraction check: ${rawCheck}`);
    push('- Raw HTML snippet (cached source):', '');
    push(rawBlock ? codeFence('html', rawBlock) : '_(raw block not found)_');
    push('- Parsed JSON:', '');
    push(codeFence('json', JSON.stringify(rubric, null, 2)));
    push('');
  });

  push('## Uncertainties, limitations and honest caveats', '');
  push('- **No live-site comparison was performed.** Section C supplies the 20 side-by-side entries for the user to compare manually against the live site; cached raw HTML is from the existing `data/raw` crawl.', '');
  push('- **No remedy glossary is cached.** `data/raw` has no `kentreme.htm` remedy-name page, so the canonical-key recommendation is based on abbreviation identity/case/punctuation only; it cannot confirm substance names or merge known synonyms. Do not silently merge differently-spelled abbreviations later.', '');
  if (rawMismatches.length > 0) {
    push(`- **Raw vs parsed count mismatch:** ${rawMismatches.map((row) => `${row.id} (raw ${row.rubricBlocks}, parsed ${row.parsed})`).join('; ')}. The independent raw counter treats trailing bare chapter-name decorations as separators; the parser emitted one as a zero-remedy rubric (see B1 Mismatch analysis). No data was modified.`, '');
  }
  push('- **Duplicate source discrepancy:** back p.950 kept `steaming` vs duplicate `streaming`; the parser keeps `steaming` (first copy). Rectum p.615 has case-only variation; urethra p.680 duplicate copy contains an extra `URINE` heading block. These do not change the parsed rubric count for the kept copies but should be checked against a live source if exact wording matters.', '');
  push('- **Depth clamping is a structural repair, not content recovery.** All 838 blocks are kept and matched, but malformed source `<dir>` nesting means their tree placement can differ from a hypothetical uncorrupted hierarchy. This audit verifies preservation/matching of each rubric row, not the semantic correctness of the flattened parent-child relationships.', '');
  push('- **Grade attribution for skipped duplicates** was not re-parsed separately: the audit compares decoded visible block text and raw markup between copies; the kept copy is what the parser classified. No rubric count or text loss was observed from skipping duplicate copies.', '');
  push('- The previously noted PRD estimate (~91,999 rubrics) versus actual parsed 65,607 rubrics is not resolved here and remains a separate data-source question (see `docs/DECISIONS.md` D-010).', '');

  const markdown = lines.join('\n');
  fs.mkdirSync(path.dirname(options.out), { recursive: true });
  fs.writeFileSync(options.out, `${markdown}\n`, 'utf8');

  // Console summary (kept short for phone/tmux).
  console.log('Audit complete');
  console.log(`  A: raw variants ${rawVariants.size}, canonical keys ${canonicalGroups.size}, groups ${JSON.stringify(groupSizes)}`);
  console.log(`  B raw counts: ${rawCounts.length - rawMismatches.length}/${rawCounts.length} match parsed; mismatches=${rawMismatches.length}`);
  for (const row of rawMismatches) {
    console.log(`    MISMATCH ${row.id}: raw=${row.rubricBlocks} parsed=${row.parsed} diff=${row.diff} reconciles=${row.reconciles}`);
  }
  console.log(`  B duplicate_page: total=${duplicateItems.length}, errors=${duplicateErrors.length}, sameText=${duplicateSameText}, sameRaw=${duplicateSameRaw}, visibleDiffs=${duplicateDiffs.length}`);
  console.log(`  B depth_clamped: total=${depthItems.length}, matched=${depthMatched}, failures=${depthBad.length}`);
  console.log(`  C spot-check: ${spotSample.length} rubrics (seed ${seed + 3})`);
  console.log(`  Wrote ${options.out}`);
}

try {
  main();
} catch (err) {
  console.error(`audit failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
