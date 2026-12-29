// @ts-check
/**
 * Safe DOM construction helpers. Data only ever becomes text nodes or
 * attributes; markup is never parsed from strings.
 */

export const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * @param {Node} parent
 * @param {unknown[]} children
 */
function appendChildren(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false || child === true) continue;
    if (child instanceof Node) {
      parent.appendChild(child);
    } else {
      parent.appendChild(document.createTextNode(String(child)));
    }
  }
}

/**
 * @param {Record<string, any>} node
 * @param {Record<string, any>} props
 */
function applyProps(node, props) {
  if (!props) return;
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined) continue;
    if (key === 'class') {
      // SVGElement.className is a readonly SVGAnimatedString; use the attribute.
      if (node.namespaceURI === SVG_NS) node.setAttribute('class', String(value));
      else node.className = String(value);
    } else if (key === 'dataset') {
      Object.assign(node.dataset, value);
    } else if (key === 'text') {
      node.textContent = String(value);
    } else if (key === 'value') {
      node.value = String(value);
    } else if (key === 'checked' || key === 'disabled' || key === 'hidden' || key === 'selected' || key === 'required') {
      node[key] = Boolean(value);
    } else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value === false && !key.startsWith('aria-') && !key.startsWith('data-')) {
      // Omit non-ARIA false attributes.
    } else if (value === true && !key.startsWith('aria-') && !key.startsWith('data-')) {
      node.setAttribute(key, '');
    } else {
      node.setAttribute(key, String(value));
    }
  }
}

/**
 * Create an HTML element.
 * @param {string} tag
 * @param {Record<string, any>} [props]
 * @param {...any} children
 * @returns {HTMLElement}
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  applyProps(node, props);
  appendChildren(node, children);
  return node;
}

/**
 * Create an SVG element (namespace-aware for inline icons).
 * @param {string} tag
 * @param {Record<string, any>} [props]
 * @param {...any} children
 * @returns {SVGElement}
 */
export function svgEl(tag, props = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  applyProps(node, props);
  appendChildren(node, children);
  return /** @type {SVGElement} */ (node);
}

/**
 * Replace a container's children safely.
 * @param {Node} container
 * @param {...any} children
 */
export function replaceChildren(container, ...children) {
  container.replaceChildren();
  appendChildren(container, children);
}

/**
 * @param {string} url
 * @returns {boolean} true only for absolute http/https URLs.
 */
export function isSafeExternalUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
