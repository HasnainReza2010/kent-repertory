// @ts-check
/**
 * html-lite — a tiny, tolerant HTML tokenizer and paragraph/formatting block builder.
 *
 * Only what the legacy Kent's Repertory pages need: no DOM, no dependencies.
 * Formatting state (bold / italic / font colour) and <dir> nesting are tracked
 * across malformed, overlapping tags so remedy grades and rubric depth survive
 * the source's tag soup.
 */

/** Common HTML named entities (case-sensitive, as in HTML4). */
const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
  iexcl: '¡', cent: '¢', pound: '£', curren: '¤', yen: '¥', brvbar: '¦', sect: '§', uml: '¨',
  copy: '©', ordf: 'ª', laquo: '«', not: '¬', shy: '\u00ad', reg: '®', macr: '¯', deg: '°',
  plusmn: '±', sup2: '²', sup3: '³', acute: '´', micro: 'µ', para: '¶', middot: '·', cedil: '¸',
  sup1: '¹', ordm: 'º', raquo: '»', frac14: '¼', frac12: '½', frac34: '¾', iquest: '¿',
  Agrave: 'À', Aacute: 'Á', Acirc: 'Â', Atilde: 'Ã', Auml: 'Ä', Aring: 'Å', AElig: 'Æ', Ccedil: 'Ç',
  Egrave: 'È', Eacute: 'É', Ecirc: 'Ê', Euml: 'Ë', Igrave: 'Ì', Iacute: 'Í', Icirc: 'Î', Iuml: 'Ï',
  ETH: 'Ð', Ntilde: 'Ñ', Ograve: 'Ò', Oacute: 'Ó', Ocirc: 'Ô', Otilde: 'Õ', Ouml: 'Ö', times: '×',
  Oslash: 'Ø', Ugrave: 'Ù', Uacute: 'Ú', Ucirc: 'Û', Uuml: 'Ü', Yacute: 'Ý', THORN: 'Þ', szlig: 'ß',
  agrave: 'à', aacute: 'á', acirc: 'â', atilde: 'ã', auml: 'ä', aring: 'å', aelig: 'æ', ccedil: 'ç',
  egrave: 'è', eacute: 'é', ecirc: 'ê', euml: 'ë', igrave: 'ì', iacute: 'í', icirc: 'î', iuml: 'ï',
  eth: 'ð', ntilde: 'ñ', ograve: 'ò', oacute: 'ó', ocirc: 'ô', otilde: 'õ', ouml: 'ö', divide: '÷',
  oslash: 'ø', ugrave: 'ù', uacute: 'ú', ucirc: 'û', uuml: 'ü', yacute: 'ý', thorn: 'þ', yuml: 'ÿ',
  OElig: 'Œ', oelig: 'œ', Scaron: 'Š', scaron: 'š', Yuml: 'Ÿ', fnof: 'ƒ', circ: 'ˆ', tilde: '˜',
  ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009', zwnj: '\u200c', zwj: '\u200d', lrm: '\u200e', rlm: '\u200f',
  ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„',
  dagger: '†', Dagger: '‡', bull: '•', hellip: '…', permil: '‰', prime: '′', Prime: '″',
  lsaquo: '‹', rsaquo: '›', oline: '‾', frasl: '⁄', euro: '€', trade: '™',
  larr: '←', uarr: '↑', rarr: '→', darr: '↓', harr: '↔', minus: '−', lowast: '∗',
  radic: '√', infin: '∞', asymp: '≈', ne: '≠', equiv: '≡', le: '≤', ge: '≥',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ',
  iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', omicron: 'ο', pi: 'π', rho: 'ρ',
  sigma: 'σ', sigmaf: 'ς', tau: 'τ', upsilon: 'υ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
};

/** HTML5 numeric character reference replacements for 0x80..0x9F (windows-1252). */
const CP1252_NUMERIC = {
  0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ',
  0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž', 0x91: '‘', 0x92: '’', 0x93: '“',
  0x94: '”', 0x95: '•', 0x96: '–', 0x97: '—', 0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›',
  0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ',
};

const NAMED_COLORS = {
  red: 'ff0000',
  blue: '0000ff',
  black: '000000',
  white: 'ffffff',
  green: '008000',
};

/**
 * Decode HTML character references (numeric decimal/hex and known named entities).
 * Unknown references are left untouched so validation can flag them.
 * @param {string} text
 * @returns {string}
 */
export function decodeEntities(text) {
  if (!text.includes('&')) return text;
  return text.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]+);/g, (whole, body) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X';
      const code = hex ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return whole;
      if (CP1252_NUMERIC[code] !== undefined) return CP1252_NUMERIC[code];
      try {
        return String.fromCodePoint(code);
      } catch {
        return whole;
      }
    }
    return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, body) ? NAMED_ENTITIES[body] : whole;
  });
}

/**
 * Decode raw HTML bytes using the charset declared in <meta> (legacy source is windows-1252).
 * @param {Uint8Array | ArrayBuffer} input
 * @returns {string}
 */
export function decodeHtmlBytes(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const prefix = new TextDecoder('latin1').decode(bytes.subarray(0, 2048));
  const match = /charset\s*=\s*["']?\s*([a-z0-9_-]+)/i.exec(prefix);
  let label = match ? match[1].toLowerCase() : 'windows-1252';
  if (label === 'iso-8859-1' || label === 'latin1' || label === 'cp1252') label = 'windows-1252';
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/**
 * @param {string} raw
 * @returns {Record<string, string>}
 */
function parseAttributes(raw) {
  /** @type {Record<string, string>} */
  const attrs = {};
  let i = 0;
  while (i < raw.length) {
    while (i < raw.length && /[\s/]/.test(raw[i])) i += 1;
    if (i >= raw.length) break;
    const nameStart = i;
    while (i < raw.length && !/[\s=/>]/.test(raw[i])) i += 1;
    const name = raw.slice(nameStart, i).toLowerCase();
    while (i < raw.length && /\s/.test(raw[i])) i += 1;
    let value = '';
    if (raw[i] === '=') {
      i += 1;
      while (i < raw.length && /\s/.test(raw[i])) i += 1;
      if (raw[i] === '"' || raw[i] === "'") {
        const quote = raw[i];
        i += 1;
        const valueStart = i;
        while (i < raw.length && raw[i] !== quote) i += 1;
        value = raw.slice(valueStart, i);
        if (raw[i] === quote) i += 1;
      } else {
        const valueStart = i;
        while (i < raw.length && !/[\s>]/.test(raw[i])) i += 1;
        value = raw.slice(valueStart, i);
      }
    }
    if (name) attrs[name] = decodeEntities(value);
  }
  return attrs;
}

/**
 * @typedef {{ type: 'open', name: string, attrs: Record<string, string>, selfClosing: boolean }
 *   | { type: 'close', name: string }
 *   | { type: 'text', value: string }} Token
 */

/**
 * Tokenize HTML into open/close/text tokens. Tolerates unclosed and malformed tags.
 * @param {string} html
 * @returns {Token[]}
 */
export function tokenize(html) {
  /** @type {Token[]} */
  const tokens = [];
  let pos = 0;
  const pushText = (/** @type {string} */ raw) => {
    if (!raw) return;
    const value = decodeEntities(raw);
    if (value) tokens.push({ type: 'text', value });
  };

  while (pos < html.length) {
    const lt = html.indexOf('<', pos);
    if (lt === -1) {
      pushText(html.slice(pos));
      break;
    }
    if (lt > pos) pushText(html.slice(pos, lt));

    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      pos = end === -1 ? html.length : end + 3;
      continue;
    }
    if (html.startsWith('<!', lt) || html.startsWith('<?', lt)) {
      const end = html.indexOf('>', lt + 2);
      pos = end === -1 ? html.length : end + 1;
      continue;
    }

    const closeMatch = /^<\/\s*([a-zA-Z][a-zA-Z0-9:-]*)\s*>/.exec(html.slice(lt, lt + 200));
    if (closeMatch) {
      tokens.push({ type: 'close', name: closeMatch[1].toLowerCase() });
      pos = lt + closeMatch[0].length;
      continue;
    }

    const openMatch = /^<([a-zA-Z][a-zA-Z0-9:-]*)/.exec(html.slice(lt, lt + 100));
    if (!openMatch) {
      pushText('<');
      pos = lt + 1;
      continue;
    }

    // Find the closing '>' of this tag, skipping quoted attribute values.
    let quote = '';
    let end = -1;
    for (let i = lt + openMatch[0].length; i < html.length; i += 1) {
      const ch = html[i];
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        end = i;
        break;
      }
    }
    if (end === -1) {
      pushText(html.slice(lt));
      break;
    }

    const name = openMatch[1].toLowerCase();
    const inner = html.slice(lt + openMatch[0].length, end);
    const selfClosing = /\/\s*$/.test(inner);
    const attrs = parseAttributes(selfClosing ? inner.replace(/\/\s*$/, '') : inner);
    tokens.push({ type: 'open', name, attrs, selfClosing });
    pos = end + 1;

    // Skip raw text inside script/style.
    if ((name === 'script' || name === 'style') && !selfClosing) {
      const rest = html.slice(pos);
      const rawEnd = new RegExp(`</\\s*${name}\\s*>`, 'i').exec(rest);
      pos = rawEnd ? pos + rawEnd.index + rawEnd[0].length : html.length;
    }
  }
  return tokens;
}

/**
 * @param {string} raw
 * @returns {string} normalized lowercase hex colour, named colour, '' or unknown raw value
 */
function normalizeColor(raw) {
  const value = (raw || '').trim().toLowerCase();
  if (!value) return '';
  if (Object.prototype.hasOwnProperty.call(NAMED_COLORS, value)) {
    return NAMED_COLORS[/** @type {keyof NAMED_COLORS} */ (value)];
  }
  const hex = value.replace(/^#/, '');
  if (/^[0-9a-f]{6}$/.test(hex)) return hex;
  if (/^[0-9a-f]{3}$/.test(hex)) return [...hex].map((c) => c + c).join('');
  return value;
}

/**
 * @typedef {{ text: string, bold: boolean, italic: boolean, color: string }} StyledRun
 * @typedef {{ href: string | null, name: string | null, text: string }} LinkRef
 * @typedef {{ depth: number, runs: StyledRun[], anchors: LinkRef[], links: LinkRef[] }} Block
 */

/**
 * Build paragraph blocks with <dir> depth, styled text runs, anchors and links.
 * Formatting (b/i/font) persists across <p> and <dir> boundaries, matching browsers.
 * @param {string | Token[]} input
 * @returns {Block[]}
 */
export function toBlocks(input) {
  const tokens = typeof input === 'string' ? tokenize(input) : input;
  /** @type {Block[]} */
  const blocks = [];
  let inHead = false;
  let depth = 0;
  let bold = 0;
  let italic = 0;
  /** @type {string[]} */
  const colors = [];
  /** @type {Block | null} */
  let block = null;
  /** @type {LinkRef | null} */
  let activeLink = null;

  const currentStyle = () => ({
    bold: bold > 0,
    italic: italic > 0,
    color: colors.length ? colors[colors.length - 1] : '',
  });

  const ensureBlock = () => {
    if (!block) block = { depth, runs: [], anchors: [], links: [] };
    return block;
  };

  const flush = () => {
    if (!block) return;
    const hasText = block.runs.some((r) => r.text.trim() !== '');
    if (hasText || block.anchors.length || block.links.length) blocks.push(block);
    block = null;
    activeLink = null;
  };

  for (const token of tokens) {
    if (token.type === 'open') {
      const tag = token.name;
      if (tag === 'head') {
        inHead = true;
        continue;
      }
      if (inHead) continue;
      if (tag === 'p') {
        flush();
        ensureBlock();
      } else if (tag === 'dir') {
        flush();
        depth += 1;
      } else if (tag === 'b' || tag === 'strong') {
        bold += 1;
      } else if (tag === 'i' || tag === 'em') {
        italic += 1;
      } else if (tag === 'font') {
        colors.push(normalizeColor(token.attrs.color ?? ''));
      } else if (tag === 'a') {
        const b = ensureBlock();
        const ref = { href: token.attrs.href ?? null, name: token.attrs.name ?? null, text: '' };
        if (ref.href) b.links.push(ref);
        if (ref.name) b.anchors.push(ref);
        activeLink = ref;
      } else if (tag === 'br') {
        ensureBlock().runs.push({ text: '\n', ...currentStyle() });
      }
    } else if (token.type === 'close') {
      const tag = token.name;
      if (tag === 'head') {
        inHead = false;
        continue;
      }
      if (inHead) continue;
      if (tag === 'p') {
        flush();
      } else if (tag === 'dir') {
        flush();
        depth = Math.max(0, depth - 1);
      } else if (tag === 'b' || tag === 'strong') {
        bold = Math.max(0, bold - 1);
      } else if (tag === 'i' || tag === 'em') {
        italic = Math.max(0, italic - 1);
      } else if (tag === 'font') {
        colors.pop();
      } else if (tag === 'a') {
        activeLink = null;
      }
    } else {
      if (inHead) continue;
      const b = ensureBlock();
      b.runs.push({ text: token.value, ...currentStyle() });
      if (activeLink) activeLink.text += token.value;
    }
  }
  flush();
  return blocks;
}
