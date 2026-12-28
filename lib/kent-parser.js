// @ts-check
/**
 * Pure parsers for the Kent's Repertory source at homeoint.org:
 *  - parseIndex: index.htm -> 38 chapter descriptors
 *  - parseChapterToc: chapter TOC page -> page-file URLs
 *  - parseChapterPages: page-file HTML -> rubrics with hierarchy, grades, page, source URL
 *
 * Grade encoding (confirmed in the Phase 1 pilot, see docs/GRADE_ENCODING.md):
 *   grade 1 = plain text
 *   grade 2 = italic + blue (#0000ff)
 *   grade 3 = bold + red (#ff0000)
 * Anything else is reported as a parse anomaly; grades are never guessed.
 */
import { toBlocks, tokenize } from './html-lite.js';

export const PARSER_VERSION = '0.1.0';
export const INDEX_URL = 'http://homeoint.org/books/kentrep/index.htm';

const NAV_TOC_FILES = new Set([
  'kentpref.htm', 'kentcont.htm', 'kentreme.htm', 'kentuserep.htm', 'kentrepert.htm',
]);

/** @param {string} text */
export function collapseText(text) {
  return text.replace(/\s+/g, ' ').trim();
}

/** @param {string} name */
export function slugify(name) {
  return collapseText(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * @param {string} href
 * @param {string} baseUrl
 * @returns {string | null}
 */
function resolveUrl(href, baseUrl) {
  try {
    return new URL(href, baseUrl).href;
  } catch {
    return null;
  }
}

/**
 * @param {string} url
 * @returns {string}
 */
function stripHash(url) {
  const hash = url.indexOf('#');
  return hash === -1 ? url : url.slice(0, hash);
}

/**
 * @typedef {{ position: number, id: string, name: string, slug: string, href: string,
 *   tocUrl: string, firstPage: number, lastPage: number }} IndexChapter
 */

/**
 * Parse index.htm into ordered chapter descriptors.
 * @param {string} html
 * @param {string} [indexUrl]
 * @returns {{ chapters: IndexChapter[] }}
 */
export function parseIndex(html, indexUrl = INDEX_URL) {
  /** @type {IndexChapter[]} */
  const chapters = [];
  let inAnchor = false;
  let isChapterAnchor = false;
  let anchorHref = '';
  let anchorText = '';
  /** @type {{ href: string, name: string, rest: string } | null} */
  let pending = null;

  const finishPending = () => {
    if (!pending) return;
    const match = /\(\s*(\d+)\s*[-\u2013]\s*(\d+)\s*\)/.exec(pending.rest);
    if (match) {
      const firstPage = Number(match[1]);
      const lastPage = Number(match[2]);
      const name = collapseText(pending.name);
      const slug = slugify(name);
      const tocUrl = resolveUrl(pending.href, indexUrl);
      if (name && slug && tocUrl && Number.isFinite(firstPage) && Number.isFinite(lastPage)) {
        chapters.push({
          position: chapters.length,
          id: slug,
          name,
          slug,
          href: pending.href,
          tocUrl,
          firstPage,
          lastPage,
        });
      }
      pending = null;
    } else if (pending.rest.length > 200) {
      pending = null;
    }
  };

  for (const token of tokenize(html)) {
    if (token.type === 'open' && token.name === 'a') {
      // A new anchor ends any previous chapter's chance to match a page range.
      finishPending();
      pending = null;
      inAnchor = true;
      anchorHref = token.attrs.href ?? '';
      anchorText = '';
      const lowerHref = anchorHref.toLowerCase();
      isChapterAnchor =
        /^kent[a-z]+\.htm$/i.test(lowerHref) &&
        !NAV_TOC_FILES.has(lowerHref) &&
        !/^kent\d+\.htm$/i.test(lowerHref);
    } else if (token.type === 'text') {
      if (inAnchor) anchorText += token.value;
      else if (pending) {
        pending.rest += token.value;
        finishPending();
      }
    } else if (token.type === 'close' && token.name === 'a') {
      if (inAnchor) {
        inAnchor = false;
        if (isChapterAnchor) {
          pending = { href: anchorHref, name: anchorText, rest: '' };
          finishPending();
        }
      }
    }
  }
  return { chapters };
}

/**
 * Select chapters by id, slug, name or TOC href; throws on unknown names.
 * @param {IndexChapter[]} chapters
 * @param {string[] | null | undefined} requested null/empty selects all chapters
 * @returns {IndexChapter[]}
 */
export function selectChapters(chapters, requested) {
  if (!requested || requested.length === 0) return [...chapters];
  const wanted = new Set(requested.map((value) => value.trim().toLowerCase()).filter(Boolean));
  const matched = chapters.filter(
    (chapter) =>
      wanted.has(chapter.id) ||
      wanted.has(chapter.slug) ||
      wanted.has(chapter.name.toLowerCase()) ||
      wanted.has(chapter.href.toLowerCase()),
  );
  const found = new Set();
  for (const chapter of matched) {
    found.add(chapter.id);
    found.add(chapter.name.toLowerCase());
    found.add(chapter.href.toLowerCase());
  }
  const missing = [...wanted].filter((value) => !found.has(value));
  if (missing.length) {
    throw new Error(
      `Unknown chapter(s): ${missing.join(', ')}. Valid ids: ${chapters.map((chapter) => chapter.id).join(', ')}`,
    );
  }
  return matched;
}

/**
 * Parse a chapter TOC page and list its linked page-file URLs (order preserved, deduped).
 * @param {string} html
 * @param {string} tocUrl
 * @returns {{ title: string, entries: { href: string, url: string, anchor: string | null }[], pageFiles: string[] }}
 */
export function parseChapterToc(html, tocUrl) {
  /** @type {{ href: string, url: string, anchor: string | null }[]} */
  const entries = [];
  /** @type {string[]} */
  const pageFiles = [];
  const seen = new Set();
  let title = '';
  let inTitle = false;

  for (const token of tokenize(html)) {
    if (token.type === 'open' && token.name === 'title') {
      inTitle = true;
    } else if (token.type === 'close' && token.name === 'title') {
      inTitle = false;
    } else if (token.type === 'text' && inTitle) {
      title += token.value;
    } else if (token.type === 'open' && token.name === 'a' && token.attrs.href) {
      const href = token.attrs.href;
      if (!/(?:^|\/)kent\d+\.htm(?:#[^/]+)?$/i.test(href)) continue;
      const resolved = resolveUrl(href, tocUrl);
      if (!resolved) continue;
      const parsed = new URL(resolved);
      const anchor = parsed.hash ? parsed.hash.slice(1) : null;
      const pageFile = stripHash(resolved);
      entries.push({ href, url: resolved, anchor });
      if (!seen.has(pageFile)) {
        seen.add(pageFile);
        pageFiles.push(pageFile);
      }
    }
  }
  return { title: collapseText(title), entries, pageFiles };
}

/**
 * @typedef {{ abbr: string, grade: 1 | 2 | 3 }} Remedy
 * @typedef {{ chapter: string, file: string | null, page: number | null, position: number | null,
 *   kind: string, snippet: string, detail: string }} ParseReportItem
 */

/**
 * @typedef {import('./html-lite.js').StyledRun} StyledRun
 * @param {StyledRun[]} runs
 * @returns {string}
 */
function runsToText(runs) {
  return runs.map((r) => r.text).join('');
}

/**
 * Split a block's styled runs into label runs and remedy runs.
 * The separator is the last colon outside parentheses/brackets, so labels that
 * contain a colon in the source (e.g. "afternoon: ...") stay intact and a
 * parenthetical cross-reference such as "slow (See Feeble: Thin Stream, Retarded)"
 * is kept as a label with no remedies.
 * @param {StyledRun[]} runs
 * @returns {{ hasColon: boolean, label: string, labelRuns: StyledRun[], remedyRuns: StyledRun[] }}
 */
function splitBlockRuns(runs) {
  let depth = 0;
  let separator = -1;
  let offset = 0;
  for (const run of runs) {
    for (let i = 0; i < run.text.length; i += 1) {
      const ch = run.text[i];
      if (ch === '(' || ch === '[') depth += 1;
      else if ((ch === ')' || ch === ']') && depth > 0) depth -= 1;
      else if (ch === ':' && depth === 0) separator = offset;
      offset += 1;
    }
  }
  if (separator === -1) {
    return {
      hasColon: false,
      label: collapseText(runsToText(runs)),
      labelRuns: runs,
      remedyRuns: [],
    };
  }
  /** @type {StyledRun[]} */
  const labelRuns = [];
  /** @type {StyledRun[]} */
  const remedyRuns = [];
  let cursor = 0;
  for (const run of runs) {
    const start = cursor;
    const end = cursor + run.text.length;
    if (end <= separator) {
      labelRuns.push(run);
    } else if (start > separator) {
      remedyRuns.push(run);
    } else {
      const before = run.text.slice(0, separator - start);
      const after = run.text.slice(separator - start + 1);
      if (before) labelRuns.push({ ...run, text: before });
      if (after) remedyRuns.push({ ...run, text: after });
    }
    cursor = end;
  }
  return { hasColon: true, label: collapseText(runsToText(labelRuns)), labelRuns, remedyRuns };
}

/**
 * Classify a remedy's style using the confirmed grade encoding.
 * @param {boolean} bold
 * @param {boolean} italic
 * @param {string} color
 * @returns {1 | 2 | 3 | null}
 */
export function gradeFromStyle(bold, italic, color) {
  const normalized = color === '000000' ? '' : color;
  if (!bold && !italic && normalized === '') return 1;
  if (!bold && italic && normalized === '0000ff') return 2;
  if (bold && !italic && normalized === 'ff0000') return 3;
  return null;
}

/**
 * Parse the part of a rubric after the colon into remedy tokens with grades.
 * Unclassifiable tokens are reported, never coerced.
 * @param {StyledRun[]} remedyRuns
 * @returns {{ remedies: Remedy[], issues: { kind: string, snippet: string, detail: string }[] }}
 */
export function parseRemedies(remedyRuns) {
  /** @type {Remedy[]} */
  const remedies = [];
  /** @type {{ kind: string, snippet: string, detail: string }[]} */
  const issues = [];
  /** @type {{ text: string, styles: Set<string>, bold: boolean, italic: boolean, color: string } | null} */
  let current = null;

  const finalize = () => {
    if (!current) return;
    const text = collapseText(current.text);
    const token = current;
    current = null;
    if (!text) return;
    if (token.styles.size !== 1) {
      issues.push({
        kind: 'mixed_remedy_style',
        snippet: text,
        detail: `remedy token has mixed styles: ${[...token.styles].join(' , ')}`,
      });
      return;
    }
    const grade = gradeFromStyle(token.bold, token.italic, token.color);
    if (grade === null) {
      issues.push({
        kind: 'unexpected_remedy_style',
        snippet: text,
        detail: `bold=${token.bold} italic=${token.italic} color=${token.color || '(none)'}`,
      });
      return;
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9.\-]*$/.test(text)) {
      issues.push({ kind: 'invalid_remedy_abbr', snippet: text, detail: 'unexpected characters in abbreviation' });
      return;
    }
    remedies.push({ abbr: text, grade });
  };

  for (const run of remedyRuns) {
    const parts = run.text.split(',');
    for (let i = 0; i < parts.length; i += 1) {
      if (i > 0) finalize();
      const part = parts[i];
      if (!part) continue;
      if (part.trim() !== '') {
        if (!current) {
          current = {
            text: '',
            styles: new Set(),
            bold: run.bold,
            italic: run.italic,
            color: run.color === '000000' ? '' : run.color,
          };
        }
        current.text += part;
        current.styles.add(`${run.bold ? 'b' : '-'}${run.italic ? 'i' : '-'}${run.color || '-'}`);
      } else if (current) {
        current.text += part;
      }
    }
  }
  finalize();
  return { remedies, issues };
}

/**
 * @param {import('./html-lite.js').Block} block
 * @returns {string}
 */
function blockPlain(block) {
  return collapseText(runsToText(block.runs));
}

/**
 * @param {import('./html-lite.js').Block} block
 * @returns {{ page: number } | null}
 */
function pageMarker(block) {
  const anchor = block.anchors.find((a) => a.name && /^P\d+$/i.test(a.name));
  if (!anchor || !anchor.name) return null;
  const page = Number.parseInt(anchor.name.slice(1), 10);
  if (!Number.isFinite(page)) return null;
  return { page };
}

/**
 * Parse one chapter from its page-file documents.
 * @param {{ chapter: IndexChapter, pageDocs: { url: string, html: string }[] }} options
 * @returns {{ chapter: { id: string, name: string, slug: string, sourceUrl: string, rubricCount: number },
 *   rubrics: any[], report: ParseReportItem[], pages: number[] }}
 */
export function parseChapterPages({ chapter, pageDocs }) {
  /** @type {ParseReportItem[]} */
  const report = [];
  const addReport = (/** @type {Partial<ParseReportItem> & { kind: string, snippet?: string, detail?: string }} */ item) => {
    report.push({
      chapter: item.chapter ?? chapter.id,
      file: item.file ?? null,
      page: item.page ?? null,
      position: item.position ?? null,
      kind: item.kind,
      snippet: item.snippet ?? '',
      detail: item.detail ?? '',
    });
  };

  const chapterNameLower = collapseText(chapter.name).toLowerCase();
  const chapterPathName = collapseText(chapter.name).toUpperCase();

  // Pre-scan page markers to order documents by their first page of this chapter.
  const allPageMarkers = new Set();
  const docsWithInfo = pageDocs.map((doc, docIndex) => {
    const blocks = toBlocks(doc.html);
    let firstTargetPage = Infinity;
    let baseDepth = null;
    for (const block of blocks) {
      const marker = pageMarker(block);
      if (!marker) continue;
      allPageMarkers.add(marker.page);
      const chapterLink = block.links.find((l) => l.href && !/kent\d+\.htm/i.test(l.href) && !/^index\.htm/i.test(l.href));
      const resolved = chapterLink?.href ? resolveUrl(chapterLink.href, doc.url) : null;
      if (resolved && stripHash(resolved) === stripHash(chapter.tocUrl)) {
        if (baseDepth === null) baseDepth = block.depth;
        if (marker.page < firstTargetPage) firstTargetPage = marker.page;
      }
    }
    return { doc, docIndex, blocks, firstTargetPage, baseDepth };
  });
  docsWithInfo.sort((a, b) => a.firstTargetPage - b.firstTargetPage || a.docIndex - b.docIndex);

  /** @type {{ page: number, sourceUrl: string, level: number, runs: StyledRun[], order: number }[]} */
  const events = [];
  const seenPageSource = new Map();
  let order = 0;

  for (const info of docsWithInfo) {
    const { doc, blocks } = info;
    if (info.firstTargetPage === Infinity) continue;
    const fileUrl = stripHash(doc.url);
    let active = false;
    let page = null;
    let baseDepth = info.baseDepth ?? 2;
    let headerPhase = false;
    let footerPhase = false;
    let pageSourceUrl = '';

    for (const block of blocks) {
      const marker = pageMarker(block);
      if (marker) {
        const chapterLink = block.links.find((l) => l.href && !/kent\d+\.htm/i.test(l.href) && !/^index\.htm/i.test(l.href));
        const resolved = chapterLink?.href ? resolveUrl(chapterLink.href, doc.url) : null;
        const isTarget =
          Boolean(resolved) &&
          stripHash(resolved) === stripHash(chapter.tocUrl) &&
          marker.page >= chapter.firstPage &&
          marker.page <= chapter.lastPage;
        active = isTarget;
        if (!active) continue;
        page = marker.page;
        baseDepth = block.depth;
        headerPhase = true;
        footerPhase = false;
        pageSourceUrl = `${fileUrl}#P${page}`;
        const previousSource = seenPageSource.get(page);
        if (previousSource) {
          addReport({
            kind: 'duplicate_page',
            page,
            file: fileUrl,
            position: events.length + 1,
            snippet: collapseText(runsToText(block.runs)).slice(0, 120),
            detail: `page ${page} already parsed from ${previousSource}; duplicate copy skipped`,
          });
          active = false;
          continue;
        }
        seenPageSource.set(page, pageSourceUrl);
        continue;
      }
      if (!active || page === null) continue;

      const plain = blockPlain(block);
      if (headerPhase) {
        if (/^-{3,}/.test(plain)) headerPhase = false;
        continue;
      }
      if (footerPhase) continue;

      if (!plain) continue;
      // Unanchored page footer at a file boundary, e.g. "NOSE p. 326".
      if (
        !block.anchors.some((a) => a.name && /^P\d+$/i.test(a.name)) &&
        block.depth <= baseDepth &&
        /^(?:.*\s)?p\.\s*\d+$/i.test(plain)
      ) {
        footerPhase = true;
        continue;
      }
      if (/^-{3,}/.test(plain) || /^[<>]{3,}$/.test(plain) || /^Copyright\b/i.test(plain) || /^KENT$/i.test(plain)) {
        continue;
      }
      // Chapter-title decoration line at the start of the chapter (e.g. "HEARING").
      if (
        events.length === 0 &&
        plain.toLowerCase() === chapterNameLower &&
        !plain.includes(':')
      ) {
        continue;
      }

      const level = Math.max(0, block.depth - baseDepth);
      events.push({ page, sourceUrl: pageSourceUrl, level, runs: block.runs, order: order++ });
    }
  }

  // Ensure page order, preserving block order within a page.
  events.sort((a, b) => a.page - b.page || a.order - b.order);
  events.forEach((event, index) => {
    event.position = index + 1;
  });

  /** @type {any[]} */
  const rubrics = [];
  /** @type {{ rawLevel: number, level: number, id: string, path: string[] }[]} */
  const stack = [];
  let lastPage = null;
  let seqOnPage = 0;

  for (const event of events) {
    if (event.page !== lastPage) {
      lastPage = event.page;
      seqOnPage = 0;
    }
    const { hasColon, label, remedyRuns } = splitBlockRuns(event.runs);
    if (!label) {
      addReport({
        kind: 'empty_rubric_label',
        page: event.page,
        file: stripHash(event.sourceUrl),
        position: event.position,
        snippet: collapseText(runsToText(event.runs)).slice(0, 120),
        detail: 'paragraph has no text before the colon',
      });
      continue;
    }

    // Pop rubrics whose source nesting has ended. Comparison uses the raw
    // source depth so malformed extra <dir> nesting does not re-parent siblings.
    while (stack.length && stack[stack.length - 1].rawLevel >= event.level) stack.pop();
    let parent = stack.length ? stack[stack.length - 1] : null;
    let level = event.level === 0 ? 0 : parent ? parent.level + 1 : 0;
    if (event.level > 0 && (!parent || event.level !== parent.rawLevel + 1)) {
      addReport({
        kind: 'depth_clamped',
        page: event.page,
        file: stripHash(event.sourceUrl),
        position: event.position,
        snippet: label.slice(0, 120),
        detail: `source depth ${event.level} clamped to ${level} to attach to the nearest parent (depth ${parent ? parent.level : 'none'})`,
      });
    }

    const { remedies, issues } = parseRemedies(remedyRuns);
    for (const issue of issues) {
      addReport({
        kind: issue.kind,
        page: event.page,
        file: stripHash(event.sourceUrl),
        position: event.position,
        snippet: issue.snippet.slice(0, 120),
        detail: issue.detail,
      });
    }
    if (hasColon && remedies.length === 0 && collapseText(runsToText(remedyRuns)) === '') {
      addReport({
        kind: 'empty_remedy_list',
        page: event.page,
        file: stripHash(event.sourceUrl),
        position: event.position,
        snippet: label.slice(0, 120),
        detail: 'colon present but no remedies follow',
      });
    }

    seqOnPage += 1;
    const id = `${chapter.id}-${event.page}-${String(seqOnPage).padStart(2, '0')}`;
    const path = parent ? [...parent.path, label] : [chapterPathName, label];
    const rubric = {
      id,
      chapterId: chapter.id,
      depth: level,
      path,
      text: label,
      page: event.page,
      sourceUrl: event.sourceUrl,
      parentId: parent ? parent.id : null,
      remedies,
    };
    rubrics.push(rubric);
    stack.push({ rawLevel: event.level, level, id, path });
  }

  for (let expectedPage = chapter.firstPage; expectedPage <= chapter.lastPage; expectedPage += 1) {
    if (!seenPageSource.has(expectedPage) && !allPageMarkers.has(expectedPage)) {
      addReport({
        kind: 'missing_page',
        page: expectedPage,
        detail: `no page marker for p. ${expectedPage} was found in the chapter TOC page files`,
      });
    }
  }

  report.sort(
    (a, b) =>
      (a.page ?? 0) - (b.page ?? 0) ||
      (a.position ?? 0) - (b.position ?? 0) ||
      a.kind.localeCompare(b.kind) ||
      a.snippet.localeCompare(b.snippet),
  );

  const pages = [...new Set(rubrics.map((r) => r.page))].sort((a, b) => a - b);
  return {
    chapter: {
      id: chapter.id,
      name: chapter.name,
      slug: chapter.slug,
      sourceUrl: chapter.tocUrl,
      rubricCount: rubrics.length,
    },
    rubrics,
    report,
    pages,
  };
}
