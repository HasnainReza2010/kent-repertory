#!/usr/bin/env node
// @ts-check
/**
 * Manual parser CLI: cached raw HTML in data/raw -> data/processed/*.json + manifest.
 *
 * Usage:
 *   node scripts/parse.js --chapters hearing,vertigo
 *   node scripts/parse.js --all
 *
 * Never touches the network; parse from the cache written by scripts/crawl.js.
 * Output JSON is deterministic (no timestamps), so re-running is diff-free.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  INDEX_URL,
  PARSER_VERSION,
  parseChapterPages,
  parseChapterToc,
  parseIndex,
  selectChapters,
} from '../lib/kent-parser.js';
import { decodeHtmlBytes } from '../lib/html-lite.js';
import { cachePathFor, urlToCacheRel } from '../lib/crawl.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @param {string[]} argv
 */
function parseArgs(argv) {
  /** @type {{ chapters: string[] | null, all: boolean, cacheRoot: string, outDir: string, help: boolean }} */
  const options = {
    chapters: null,
    all: false,
    cacheRoot: path.join(ROOT, 'data', 'raw'),
    outDir: path.join(ROOT, 'data', 'processed'),
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--all') options.all = true;
    else if (arg === '--chapters') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error('--chapters needs a comma-separated value');
      options.chapters = value.split(',').map((s) => s.trim()).filter(Boolean);
      i += 1;
    } else if (arg.startsWith('--chapters=')) {
      options.chapters = arg.slice('--chapters='.length).split(',').map((s) => s.trim()).filter(Boolean);
    } else if (arg === '--cache') {
      const value = argv[i + 1];
      if (!value) throw new Error('--cache needs a directory');
      options.cacheRoot = path.resolve(value);
      i += 1;
    } else if (arg === '--out') {
      const value = argv[i + 1];
      if (!value) throw new Error('--out needs a directory');
      options.outDir = path.resolve(value);
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

const HELP = `Usage:
  node scripts/parse.js --chapters <id[,id...]> [--cache <dir>] [--out <dir>]
  node scripts/parse.js --all [--cache <dir>] [--out <dir>]

Reads cached raw HTML from data/raw (never the network), parses the selected
chapters and writes:
  <out>/<chapter-id>.json      chapter + rubrics
  <out>/parse-report.json      unrecognised / anomalous items
  <out>/manifest.json          chapters, counts, parser version (no timestamps)

Defaults: --cache data/raw --out data/processed. Use --all only after the full
crawl has been approved and completed.`;

/**
 * @param {string} file
 * @returns {Promise<Buffer>}
 */
async function readRequired(file) {
  try {
    return await readFileBuffer(file);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      throw new Error(`Cached file missing: ${file} (run scripts/crawl.js first)`);
    }
    throw err;
  }
}

/** @param {string} file */
async function readFileBuffer(file) {
  return fs.readFile(file);
}

/** @param {string} file @param {string} content */
async function writeJson(file, content) {
  await fs.writeFile(file, content, 'utf8');
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(2);
  }
  if (options.help) {
    console.log(HELP);
    return;
  }
  if (!options.all && (!options.chapters || options.chapters.length === 0)) {
    console.error('error: specify --chapters <ids> for a pilot parse or --all for every chapter');
    process.exit(2);
  }
  if (options.all && options.chapters) {
    console.error('error: use either --chapters or --all, not both');
    process.exit(2);
  }

  try {
    const indexFile = cachePathFor(options.cacheRoot, urlToCacheRel(INDEX_URL));
    const indexHtml = decodeHtmlBytes(await readRequired(indexFile));
    const { chapters: allChapters } = parseIndex(indexHtml, INDEX_URL);
    const targets = selectChapters(allChapters, options.all ? null : options.chapters);
    await fs.mkdir(options.outDir, { recursive: true });

    /** @type {{ id: string, name: string, slug: string, sourceUrl: string, rubricCount: number }[]} */
    const manifestChapters = [];
    /** @type {import('../lib/kent-parser.js').ParseReportItem[]} */
    const reportItems = [];
    const gradeHistogram = { 1: 0, 2: 0, 3: 0 };
    let totalRubrics = 0;
    let totalRemedies = 0;
    const chapterSummaries = [];

    for (const chapter of targets) {
      const tocFile = cachePathFor(options.cacheRoot, urlToCacheRel(chapter.tocUrl));
      const tocHtml = decodeHtmlBytes(await readRequired(tocFile));
      const toc = parseChapterToc(tocHtml, chapter.tocUrl);
      if (toc.pageFiles.length === 0) {
        throw new Error(`No page files found in chapter TOC: ${chapter.tocUrl}`);
      }
      const pageDocs = [];
      for (const pageUrl of toc.pageFiles) {
        const pageFile = cachePathFor(options.cacheRoot, urlToCacheRel(pageUrl));
        const html = decodeHtmlBytes(await readRequired(pageFile));
        pageDocs.push({ url: pageUrl, html });
      }
      const result = parseChapterPages({ chapter, pageDocs });
      const chapterJson = `${JSON.stringify({ chapter: result.chapter, rubrics: result.rubrics }, null, 2)}\n`;
      await writeJson(path.join(options.outDir, `${chapter.id}.json`), chapterJson);

      manifestChapters.push(result.chapter);
      reportItems.push(...result.report);
      totalRubrics += result.rubrics.length;
      let chapterRemedies = 0;
      const chapterGrades = { 1: 0, 2: 0, 3: 0 };
      for (const rubric of result.rubrics) {
        for (const remedy of rubric.remedies) {
          gradeHistogram[remedy.grade] += 1;
          chapterGrades[remedy.grade] += 1;
          chapterRemedies += 1;
        }
      }
      totalRemedies += chapterRemedies;
      chapterSummaries.push({
        id: chapter.id,
        pages: result.pages.length > 0 ? `${result.pages[0]}-${result.pages.at(-1)}` : 'none',
        rubrics: result.rubrics.length,
        remedies: chapterRemedies,
        grades: chapterGrades,
        reportItems: result.report.length,
      });
    }

    const parseReport = {
      parserVersion: PARSER_VERSION,
      itemCount: reportItems.length,
      items: reportItems,
    };
    const scope = targets.length === allChapters.length ? 'full' : 'partial';
    const manifest = {
      parserVersion: PARSER_VERSION,
      indexUrl: INDEX_URL,
      indexChapterCount: allChapters.length,
      scope,
      chapters: manifestChapters,
      totals: {
        chapters: manifestChapters.length,
        rubrics: totalRubrics,
        remedies: totalRemedies,
        gradeHistogram: {
          '1': gradeHistogram[1],
          '2': gradeHistogram[2],
          '3': gradeHistogram[3],
        },
      },
      parseReport: {
        file: 'parse-report.json',
        itemCount: reportItems.length,
      },
    };
    await writeJson(path.join(options.outDir, 'parse-report.json'), `${JSON.stringify(parseReport, null, 2)}\n`);
    await writeJson(path.join(options.outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

    console.log(`Parsed ${targets.length} chapter(s) from ${options.cacheRoot}`);
    for (const summary of chapterSummaries) {
      console.log(
        `  - ${summary.id}: pages ${summary.pages}, rubrics ${summary.rubrics}, remedies ${summary.remedies}, ` +
          `grades ${summary.grades[1]}/${summary.grades[2]}/${summary.grades[3]}, report items ${summary.reportItems}`,
      );
    }
    console.log(
      `Total: rubrics ${totalRubrics}, remedies ${totalRemedies}, ` +
        `grades ${gradeHistogram[1]}/${gradeHistogram[2]}/${gradeHistogram[3]}, report items ${reportItems.length}`,
    );
    const kinds = {};
    for (const item of reportItems) kinds[item.kind] = (kinds[item.kind] || 0) + 1;
    if (reportItems.length > 0) console.log(`Parse report kinds: ${JSON.stringify(kinds)}`);
    console.log(`Wrote ${path.join(options.outDir, 'manifest.json')} and parse-report.json`);
  } catch (err) {
    console.error(`parse failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}

main();
