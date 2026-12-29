// @ts-check
/** Shared empty / error / placeholder state card. */
import { el } from '../dom.js';
import { icon } from './icons.js';

/**
 * @param {{ iconName?: string, title: string, text?: string, actions?: Node[], compact?: boolean }} options
 */
export function createStateCard({ iconName = 'info', title, text = '', actions = [], compact = false }) {
  return el(
    'div',
    { class: compact ? 'state-card compact' : 'state-card' },
    el('div', { class: 'state-icon' }, icon(iconName)),
    el('h3', { class: 'state-title', text: title }),
    text ? el('p', { class: 'state-text', text }) : null,
    actions.length ? el('div', { class: 'state-actions' }, actions) : null,
  );
}
