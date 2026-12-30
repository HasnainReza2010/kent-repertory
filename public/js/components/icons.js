// @ts-check
/** Inline SVG icon set (no external icon library). */
import { svgEl } from '../dom.js';

const ICONS = {
  search: ['M21 21l-4.35-4.35', 'M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Z'],
  chevronDown: ['m6 9 6 6 6-6'],
  externalLink: ['M14 4h6v6', 'M20 4l-9 9', 'M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5'],
  page: ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z', 'M14 3v5h5', 'M8 13h8', 'M8 17h6'],
  layers: ['m12 3 9 5-9 5-9-5 9-5Z', 'm3 13 9 5 9-5', 'm3 18 9 5 9-5'],
  check: ['m5 12 4 4L19 6'],
  plus: ['M12 5v14', 'M5 12h14'],
  info: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z', 'M12 11v5', 'M12 8h.01'],
  alertCircle: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z', 'M12 8v5', 'M12 16h.01'],
  bookOpen: [
    'M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2Z',
    'M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7Z',
  ],
  retry: ['M20 11a8 8 0 1 0-2.3 5.7', 'M20 4v7h-7'],
  filter: ['M4 6h16', 'M7 12h10', 'M10 18h4'],
  translate: ['M4 5h8', 'M8 3v2', 'M5 5c0 4 3 7 7 8', 'M11 5c0 3-2 6-7 8', 'M13 20l4-10 4 10', 'M14.5 17h5'],
  sparkle: ['M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3Z', 'M19 15l.7 1.6L21 17.3l-1.3.7L19 19.6l-.7-1.6L17 17.3l1.3-.7Z'],
  table: ['M4 5h16v14H4z', 'M4 10h16', 'M9 10v9'],
  inbox: ['M4 4h16v16H4z', 'M4 14h5l1 2h4l1-2h5'],
  crown: ['M3 8l4.5 4L12 5l4.5 7L21 8l-2 10H5L3 8Z'],
  close: ['M6 6l12 12', 'M18 6 6 18'],
  download: ['M12 3v12', 'm7 10 5 5 5-5', 'M4 21h16'],
  trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 14h10l1-14', 'M10 11v6', 'M14 11v6'],
};

/**
 * @param {keyof typeof ICONS | string} name
 * @param {string} [className]
 * @returns {SVGElement}
 */
export function icon(name, className = '') {
  const paths = ICONS[name] ?? ICONS.info;
  const node = svgEl('svg', {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.8',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    focusable: 'false',
    class: className,
  });
  for (const d of paths) node.appendChild(svgEl('path', { d }));
  return node;
}
