#!/usr/bin/env node
// @ts-check
/**
 * Manual validation CLI: checks data/processed against the ingestion rules,
 * prints a summary (chapters, rubrics, remedies, grade histogram, report items)
 * and exits non-zero on any failure.
 *
 * Usage:
 *   node scripts/validate.js --allow-partial   # pilot checkpoint only
 *   node scripts/validate.js                   # full crawl validation
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateProcessedData } from '../lib/validate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @param {string[]} argv
 */
function parseArgs(argv) {
  const options = {
    processedDir: path.join(ROOT, 'data', 'processed'),
    allowPartial: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--allow-partial') options.allowPartial = true;
    else if (arg === '--processed') {
      const value = argv[i + 1];
      if (!value) throw new Error('--processed needs a directory');
      options.processedDir = path.resolve(value);
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

const HELP = `Usage:
  node scripts/validate.js [--processed <dir>] [--allow-partial]

Reads manifest.json, parse-report.json and <chapter>.json files from
data/processed, validates them, prints a summary and exits non-zero on failure.
--allow-partial permits a pilot subset (chapter-count and rubric-count checks
against the full index/PRD are reported as warnings instead of failures).`;

/** @param {string} file */
async function readJson(file) {
  const text = await fs.readFile(file, 'utf8');
  return JSON.parse(text);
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

  let result;
  let parseReport;
  try {
    const manifest = await readJson(path.join(options.processedDir, 'manifest.json'));
    parseReport = await readJson(path.join(options.processedDir, 'parse-report.json'));
    const entries = await fs.readdir(options.processedDir);
    const ignored = new Set(['manifest.json', 'parse-report.json', 'remedies.json']);
    const chapterFiles = [];
    for (const name of entries.sort()) {
      if (!name.endsWith('.json') || ignored.has(name)) continue;
      const data = await readJson(path.join(options.processedDir, name));
      chapterFiles.push({ file: name, chapter: data.chapter, rubrics: data.rubrics });
    }
    result = validateProcessedData({
      chapterFiles,
      manifest,
      parseReport,
      allowPartial: options.allowPartial,
    });
  } catch (err) {
    console.error(`validation failed to load processed data: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  const summary = result.summary;
  console.log('Validation summary');
  if (summary) {
    console.log(
      `  chapters: ${summary.chapters} of ${summary.indexChapterCount} index chapters (scope: ${summary.scope}` +
        `${options.allowPartial ? ', --allow-partial' : ''})`,
    );
    console.log(
      `  rubrics: ${summary.rubrics} (PRD approx ~${summary.expectedRubricsApprox}; deviation ${(
        summary.rubricDeviation * 100
      ).toFixed(1)}%)`,
    );
    console.log(`  remedies: ${summary.remedies}`);
    console.log(
      `  grade histogram: grade 1 = ${summary.gradeHistogram[1]}, grade 2 = ${summary.gradeHistogram[2]}, grade 3 = ${summary.gradeHistogram[3]}`,
    );
    console.log('  per chapter:');
    for (const [id, grades] of Object.entries(summary.chapterGrades)) {
      console.log(
        `    ${id}: grades ${grades[1]}/${grades[2]}/${grades[3]} (total ${grades[1] + grades[2] + grades[3]})`,
      );
    }
    console.log(
      `  parse report: ${summary.reportItems} item(s)` +
        (Object.keys(summary.reportKinds).length
          ? ` [${Object.entries(summary.reportKinds)
              .map(([kind, count]) => `${kind}: ${count}`)
              .join(', ')}]`
          : ''),
    );
    const snippets = parseReport.items.slice(0, 20);
    if (snippets.length > 0) {
      console.log('  unparsed/anomaly snippets:');
      for (const item of snippets) {
        console.log(
          `    - [${item.kind}] ${item.chapter} p.${item.page ?? '?'} @${item.position ?? '?'}: ` +
            `${JSON.stringify(item.snippet)} — ${item.detail}`,
        );
      }
      if (parseReport.items.length > snippets.length) {
        console.log(`    … ${parseReport.items.length - snippets.length} more in parse-report.json`);
      }
    }
  }
  if (result.warnings.length > 0) {
    console.log('Warnings:');
    for (const warning of result.warnings) console.log(`  - ${warning}`);
  }
  if (result.failures.length > 0) {
    console.log('Failures:');
    for (const failure of result.failures) console.log(`  - ${failure}`);
  }
  console.log(`Result: ${result.ok ? 'PASS' : 'FAIL'}`);
  process.exit(result.ok ? 0 : 1);
}

main();
