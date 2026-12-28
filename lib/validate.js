// @ts-check
/**
 * Pure validation rules for processed Kent's Repertory data.
 * Used by scripts/validate.js and directly by tests.
 */

export const EXPECTED_RUBRIC_APPROX = 91999;
export const RUBRIC_TOLERANCE = 0.1;
export const RUBRIC_WARN_TOLERANCE = 0.02;

const LEFTOVER_MARKUP = /(?:<\/?[a-zA-Z][^>]*>|&(?:#\d+|#x[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);|\u00a0)/;
const REMAINDER_FAULT = LEFTOVER_MARKUP;

/**
 * @param {unknown} value
 * @returns {value is Record<string, any>}
 */
function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * @param {any} remedies
 * @returns {number} number of grade 1, 2 or 3 remedies
 */
function validGrade(remedy) {
  return remedy && Number.isInteger(remedy.grade) && remedy.grade >= 1 && remedy.grade <= 3;
}

/**
 * @param {{
 *   chapterFiles: { file: string, chapter: any, rubrics: any[] }[],
 *   manifest: any,
 *   parseReport: any,
 *   allowPartial?: boolean,
 *   expectedRubricCount?: number,
 *   rubricTolerance?: number,
 * }} input
 */
export function validateProcessedData(input) {
  const failures = [];
  const warnings = [];
  const expectedRubricCount = input.expectedRubricCount ?? EXPECTED_RUBRIC_APPROX;
  const rubricTolerance = input.rubricTolerance ?? RUBRIC_TOLERANCE;
  const allowPartial = input.allowPartial === true;
  const { manifest, parseReport, chapterFiles } = input;

  if (!isObject(manifest)) {
    failures.push('manifest.json is missing or not an object');
  }
  if (!isObject(parseReport)) {
    failures.push('parse-report.json is missing or not an object');
  }
  if (!Array.isArray(chapterFiles)) {
    failures.push('chapter files were not provided as an array');
  }
  if (failures.length) {
    return { ok: false, failures, warnings, summary: null };
  }

  if (typeof manifest.parserVersion !== 'string' || !manifest.parserVersion) {
    failures.push('manifest.parserVersion must be a non-empty string');
  }
  if (!Number.isInteger(manifest.indexChapterCount) || manifest.indexChapterCount <= 0) {
    failures.push('manifest.indexChapterCount must be a positive integer');
  }
  if (!Array.isArray(manifest.chapters)) {
    failures.push('manifest.chapters must be an array');
  }
  if (!Array.isArray(parseReport.items)) {
    failures.push('parse-report.items must be an array');
  }
  if (failures.length) {
    return { ok: false, failures, warnings, summary: null };
  }

  const manifestChapterIds = new Set();
  const manifestById = new Map();
  for (const entry of manifest.chapters) {
    if (!isObject(entry) || typeof entry.id !== 'string' || !entry.id) {
      failures.push('manifest.chapters contains an entry without a valid id');
      continue;
    }
    if (manifestChapterIds.has(entry.id)) {
      failures.push(`manifest.chapters contains duplicate chapter id "${entry.id}"`);
    }
    manifestChapterIds.add(entry.id);
    manifestById.set(entry.id, entry);
  }

  const seenChapterIds = new Set();
  const seenFileNames = new Set();
  const seenRubricIds = new Set();
  const gradeHistogram = { 1: 0, 2: 0, 3: 0 };
  /** @type {Record<string, { 1: number, 2: number, 3: number }>} */
  const chapterGrades = {};
  let totalRubrics = 0;
  let totalRemedies = 0;

  for (const fileEntry of chapterFiles) {
    const { file, chapter, rubrics } = fileEntry;
    const label = file || (isObject(chapter) && chapter.id) || '(unknown file)';
    if (seenFileNames.has(file)) failures.push(`duplicate chapter file "${file}"`);
    seenFileNames.add(file);
    if (!isObject(chapter)) {
      failures.push(`${label}: missing chapter object`);
      continue;
    }
    if (typeof chapter.id !== 'string' || !chapter.id) failures.push(`${label}: chapter.id is missing`);
    else {
      if (seenChapterIds.has(chapter.id)) failures.push(`${label}: duplicate chapter id "${chapter.id}"`);
      seenChapterIds.add(chapter.id);
      if (file !== `${chapter.id}.json`) {
        failures.push(`${label}: file name must be "${chapter.id}.json"`);
      }
      if (!manifestById.has(chapter.id)) {
        failures.push(`${label}: chapter "${chapter.id}" is not listed in manifest.chapters`);
      }
    }
    for (const field of ['name', 'slug', 'sourceUrl']) {
      if (typeof chapter[field] !== 'string' || !chapter[field].trim()) {
        failures.push(`${label}: chapter.${field} is missing or empty`);
      }
    }
    if (typeof chapter.id === 'string' && typeof chapter.slug === 'string') {
      const expectedSlug = chapter.name
        ? String(chapter.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
        : '';
      if (chapter.slug !== chapter.id) failures.push(`${label}: chapter.slug must equal chapter.id`);
      if (expectedSlug && chapter.slug !== expectedSlug) {
        failures.push(`${label}: chapter.slug "${chapter.slug}" does not match name slug "${expectedSlug}"`);
      }
    }
    if (typeof chapter.sourceUrl === 'string') {
      try {
        const url = new URL(chapter.sourceUrl);
        if (!/^https?:$/.test(url.protocol)) failures.push(`${label}: chapter.sourceUrl must be http(s)`);
      } catch {
        failures.push(`${label}: chapter.sourceUrl is not a valid URL`);
      }
    }
    if (!Array.isArray(rubrics)) {
      failures.push(`${label}: rubrics is not an array`);
      continue;
    }
    if (chapter.rubricCount !== rubrics.length) {
      failures.push(
        `${label}: chapter.rubricCount (${chapter.rubricCount}) does not match actual rubric count (${rubrics.length})`,
      );
    }
    const manifestEntry = typeof chapter.id === 'string' ? manifestById.get(chapter.id) : null;
    if (manifestEntry) {
      for (const field of ['name', 'slug', 'sourceUrl', 'rubricCount']) {
        if (manifestEntry[field] !== chapter[field]) {
          failures.push(
            `${label}: manifest chapter.${field} (${String(manifestEntry[field])}) does not match chapter file (${String(chapter[field])})`,
          );
        }
      }
    }

    const chapterGradeCounts = { 1: 0, 2: 0, 3: 0 };
    const seenIdsInChapter = new Map();
    let previousDepth = null;
    let chapterRemedies = 0;

    for (let index = 0; index < rubrics.length; index += 1) {
      const rubric = rubrics[index];
      const position = `${label}#${index + 1}`;
      if (!isObject(rubric)) {
        failures.push(`${position}: rubric is not an object`);
        continue;
      }
      if (typeof rubric.id !== 'string' || !rubric.id) {
        failures.push(`${position}: rubric.id is missing`);
      } else {
        if (seenRubricIds.has(rubric.id)) failures.push(`${position}: duplicate rubric id "${rubric.id}"`);
        seenRubricIds.add(rubric.id);
        seenIdsInChapter.set(rubric.id, rubric);
      }
      if (rubric.chapterId !== chapter.id) {
        failures.push(`${position}: rubric.chapterId "${rubric.chapterId}" does not match chapter "${chapter.id}"`);
      }
      if (typeof rubric.text !== 'string' || !rubric.text.trim()) {
        failures.push(`${position}: rubric.text is empty`);
      } else {
        if (REMAINDER_FAULT.test(rubric.text)) {
          failures.push(`${position}: rubric.text has leftover tags, entities or non-breaking spaces: ${JSON.stringify(rubric.text)}`);
        }
        if (rubric.text !== rubric.text.trim() || rubric.text.includes('  ')) {
          warnings.push(`${position}: rubric.text has untrimmed or repeated whitespace: ${JSON.stringify(rubric.text)}`);
        }
      }
      if (!Number.isInteger(rubric.depth) || rubric.depth < 0) {
        failures.push(`${position}: rubric.depth must be a non-negative integer`);
      } else if (previousDepth !== null && rubric.depth > previousDepth + 1) {
        failures.push(`${position}: depth jump > 1 (depth ${rubric.depth} follows depth ${previousDepth})`);
      }
      if (Number.isInteger(rubric.depth)) previousDepth = rubric.depth;

      if (!Number.isInteger(rubric.page) || rubric.page <= 0) {
        failures.push(`${position}: rubric.page must be a positive integer`);
      }
      if (typeof rubric.sourceUrl !== 'string' || !rubric.sourceUrl) {
        failures.push(`${position}: rubric.sourceUrl is missing`);
      } else {
        const pageMatch = /#P(\d+)$/.exec(rubric.sourceUrl);
        if (!pageMatch) failures.push(`${position}: rubric.sourceUrl must end with #P<page>`);
        else if (Number(pageMatch[1]) !== rubric.page) {
          failures.push(`${position}: rubric.sourceUrl page does not match rubric.page ${rubric.page}`);
        }
        try {
          const url = new URL(rubric.sourceUrl);
          if (!/^https?:$/.test(url.protocol)) failures.push(`${position}: rubric.sourceUrl must be http(s)`);
        } catch {
          failures.push(`${position}: rubric.sourceUrl is not a valid URL`);
        }
      }
      if (!Array.isArray(rubric.path) || rubric.path.length === 0) {
        failures.push(`${position}: rubric.path is empty or not an array`);
      } else {
        if (rubric.path.some((part) => typeof part !== 'string' || !part.trim())) {
          failures.push(`${position}: rubric.path has an empty segment`);
        }
        for (const part of rubric.path) {
          if (typeof part === 'string' && REMAINDER_FAULT.test(part)) {
            failures.push(`${position}: rubric.path has leftover tags or entities: ${JSON.stringify(part)}`);
          }
        }
        if (typeof rubric.text === 'string' && rubric.path[rubric.path.length - 1] !== rubric.text) {
          failures.push(`${position}: rubric.path last segment does not equal rubric.text`);
        }
        if (typeof chapter.name === 'string' && rubric.path[0] !== chapter.name.toUpperCase()) {
          failures.push(`${position}: rubric.path must start with chapter name "${chapter.name.toUpperCase()}"`);
        }
        if (Number.isInteger(rubric.depth) && rubric.path.length !== rubric.depth + 2) {
          failures.push(
            `${position}: rubric.path length ${rubric.path.length} should be depth + 2 (${rubric.depth + 2})`,
          );
        }
      }

      if (rubric.depth === 0) {
        if (rubric.parentId !== null) failures.push(`${position}: depth 0 rubric must have parentId null`);
      } else if (Number.isInteger(rubric.depth) && rubric.depth > 0) {
        if (typeof rubric.parentId !== 'string' || !rubric.parentId) {
          failures.push(`${position}: missing parent for depth ${rubric.depth} rubric`);
        } else {
          const parent = seenIdsInChapter.get(rubric.parentId);
          if (!parent) {
            failures.push(`${position}: parentId "${rubric.parentId}" does not reference an earlier rubric`);
          } else {
            if (parent.depth !== rubric.depth - 1) {
              failures.push(
                `${position}: parent "${rubric.parentId}" has depth ${parent.depth}, expected ${rubric.depth - 1}`,
              );
            }
            if (
              Array.isArray(parent.path) &&
              Array.isArray(rubric.path) &&
              JSON.stringify(parent.path) !== JSON.stringify(rubric.path.slice(0, -1))
            ) {
              failures.push(`${position}: rubric.path does not extend its parent's path`);
            }
          }
        }
      }

      if (!Array.isArray(rubric.remedies)) {
        failures.push(`${position}: rubric.remedies is not an array`);
        continue;
      }
      const seenAbbrs = new Map();
      for (const remedy of rubric.remedies) {
        if (!isObject(remedy)) {
          failures.push(`${position}: remedy is not an object`);
          continue;
        }
        if (typeof remedy.abbr !== 'string' || remedy.abbr.trim() === '') {
          failures.push(`${position}: remedy has an empty abbreviation`);
        } else {
          if (remedy.abbr !== remedy.abbr.trim() || /[\s,]/.test(remedy.abbr)) {
            failures.push(`${position}: remedy abbreviation "${remedy.abbr}" has whitespace or commas`);
          }
          const key = remedy.abbr.toLowerCase();
          if (seenAbbrs.has(key)) {
            failures.push(`${position}: duplicate remedy abbreviation "${remedy.abbr}" (also "${seenAbbrs.get(key)}")`);
          } else {
            seenAbbrs.set(key, remedy.abbr);
          }
        }
        if (!validGrade(remedy)) {
          failures.push(`${position}: remedy "${remedy.abbr}" has invalid grade ${JSON.stringify(remedy.grade)}`);
        } else {
          gradeHistogram[remedy.grade] += 1;
          chapterGradeCounts[remedy.grade] += 1;
          totalRemedies += 1;
          chapterRemedies += 1;
        }
      }
    }

    totalRubrics += rubrics.length;
    chapterGrades[chapter.id] = chapterGradeCounts;
    if (chapterRemedies > 0 && chapterGradeCounts[3] === 0) {
      failures.push(
        `${label}: implausible grade distribution: 0 grade-3 (bold) remedies among ${chapterRemedies} remedies`,
      );
    }
    if (chapterRemedies > 0 && chapterGradeCounts[1] === 0) {
      warnings.push(`${label}: grade distribution has 0 grade-1 (plain) remedies`);
    }
    if (chapterRemedies > 0 && chapterGradeCounts[2] === 0) {
      warnings.push(`${label}: grade distribution has 0 grade-2 (italic) remedies`);
    }
  }

  const indexCount = manifest.indexChapterCount;
  if (chapterFiles.length > indexCount) {
    failures.push(`processed chapter count ${chapterFiles.length} exceeds index chapter count ${indexCount}`);
  } else if (chapterFiles.length !== indexCount) {
    if (allowPartial) {
      warnings.push(
        `partial validation: processed ${chapterFiles.length} of ${indexCount} index chapters; full chapter-count check skipped (--allow-partial)`,
      );
    } else {
      failures.push(`chapter count ${chapterFiles.length} does not match index chapter count ${indexCount}`);
    }
  }
  if (!allowPartial && manifest.scope !== 'full') {
    failures.push(`manifest.scope is "${manifest.scope}", expected "full" for a full validation`);
  }
  if (manifest.chapters.length !== chapterFiles.length) {
    failures.push(
      `manifest lists ${manifest.chapters.length} chapter(s) but ${chapterFiles.length} chapter file(s) were provided`,
    );
  }

  // Totals in the manifest must match the files actually present.
  const totals = manifest.totals;
  if (!isObject(totals)) {
    failures.push('manifest.totals is missing');
  } else {
    if (totals.chapters !== chapterFiles.length) {
      failures.push(`manifest.totals.chapters (${totals.chapters}) != ${chapterFiles.length}`);
    }
    if (totals.rubrics !== totalRubrics) {
      failures.push(`manifest.totals.rubrics (${totals.rubrics}) != actual ${totalRubrics}`);
    }
    if (totals.remedies !== totalRemedies) {
      failures.push(`manifest.totals.remedies (${totals.remedies}) != actual ${totalRemedies}`);
    }
    const hist = totals.gradeHistogram;
    if (!isObject(hist)) {
      failures.push('manifest.totals.gradeHistogram is missing');
    } else {
      for (const grade of ['1', '2', '3']) {
        if (hist[grade] !== gradeHistogram[Number(grade)]) {
          failures.push(
            `manifest grade histogram grade ${grade} (${hist[grade]}) != actual ${gradeHistogram[Number(grade)]}`,
          );
        }
      }
    }
  }

  const rubricDeviation = expectedRubricCount > 0 ? (totalRubrics - expectedRubricCount) / expectedRubricCount : 0;
  if (!allowPartial) {
    if (Math.abs(rubricDeviation) > rubricTolerance) {
      warnings.push(
        `total rubric count ${totalRubrics} deviates strongly from PRD estimate ~${expectedRubricCount} ` +
          `(${(rubricDeviation * 100).toFixed(1)}% vs allowed ±${(rubricTolerance * 100).toFixed(0)}%); ` +
          'report for review (the PRD estimate is approximate — see docs/DECISIONS.md)',
      );
    } else if (Math.abs(rubricDeviation) > RUBRIC_WARN_TOLERANCE) {
      warnings.push(
        `total rubric count ${totalRubrics} is ${(rubricDeviation * 100).toFixed(1)}% from PRD estimate ~${expectedRubricCount} ` +
          '(within tolerance, review)',
      );
    }
  } else if (Math.abs(rubricDeviation) > RUBRIC_WARN_TOLERANCE) {
    warnings.push(
      `partial validation: ${totalRubrics} rubrics parsed so far vs PRD estimate ~${expectedRubricCount}; ` +
        'full rubric-count check skipped (--allow-partial)',
    );
  }

  if (manifest.parseReport && isObject(manifest.parseReport)) {
    if (manifest.parseReport.itemCount !== parseReport.items.length) {
      failures.push(
        `manifest.parseReport.itemCount (${manifest.parseReport.itemCount}) != parse-report items (${parseReport.items.length})`,
      );
    }
  }
  const reportKinds = {};
  for (let index = 0; index < parseReport.items.length; index += 1) {
    const item = parseReport.items[index];
    if (!isObject(item)) {
      failures.push(`parse-report item ${index + 1} is not an object`);
      continue;
    }
    if (typeof item.chapter !== 'string' || !item.chapter) {
      failures.push(`parse-report item ${index + 1} is missing chapter`);
    }
    if (typeof item.kind !== 'string' || !item.kind) {
      failures.push(`parse-report item ${index + 1} is missing kind`);
    } else {
      reportKinds[item.kind] = (reportKinds[item.kind] || 0) + 1;
    }
    if (typeof item.snippet !== 'string') {
      failures.push(`parse-report item ${index + 1} is missing snippet`);
    }
  }
  if (parseReport.items.length > 0) {
    warnings.push(
      `parse-report contains ${parseReport.items.length} item(s) for review: ${Object.entries(reportKinds)
        .map(([kind, count]) => `${kind}=${count}`)
        .join(', ')}`,
    );
  }

  return {
    ok: failures.length === 0,
    failures,
    warnings,
    summary: {
      chapters: chapterFiles.length,
      indexChapterCount: indexCount,
      scope: manifest.scope,
      rubrics: totalRubrics,
      remedies: totalRemedies,
      gradeHistogram,
      chapterGrades,
      expectedRubricsApprox: expectedRubricCount,
      rubricDeviation,
      reportItems: parseReport.items.length,
      reportKinds,
    },
  };
}
