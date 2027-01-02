// @ts-check
/** Active rubric header for the Clarify tab. */
import { el, isSafeExternalUrl } from '../dom.js';
import { chapterLabel, t } from '../i18n.js';
import { icon } from './icons.js';

/**
 * @param {{
 *   rubric: any,
 *   chapter: any,
 *   parent: any,
 *   lang: string,
 *   onClear: () => void,
 *   onOpenParent?: (parent: any) => void,
 * }} options
 */
export function createActiveRubric({ rubric, chapter, parent, lang, onClear, onOpenParent }) {
  const text = typeof rubric?.text === 'string' ? rubric.text : '';
  const path = Array.isArray(rubric?.path)
    ? rubric.path.filter((part) => typeof part === 'string')
    : [];
  let ancestors = path;
  if (path.length && path[path.length - 1].toLowerCase() === text.toLowerCase()) {
    ancestors = path.slice(0, -1);
  }

  const pathNode = ancestors.length
    ? el(
        'p',
        { class: 'rubric-path', 'aria-label': t(lang, 'clarify.pathLabel') },
        ancestors.flatMap((part, index) => [
          index > 0 ? el('span', { class: 'path-sep', 'aria-hidden': 'true', text: '›' }) : null,
          el('span', { lang: 'en', text: part }),
        ]),
      )
    : null;

  const chapterId = typeof chapter?.id === 'string' ? chapter.id : String(rubric?.chapterId ?? '');
  const chapterName = typeof chapter?.name === 'string' ? chapter.name : chapterId;
  const chapterText = chapterId
    ? chapterLabel(lang, chapterId, chapterName)
    : String(chapterName ?? '');

  const clearButton = el(
    'button',
    {
      type: 'button',
      class: 'clarify-clear-btn',
      'aria-label': t(lang, 'clarify.clear'),
      title: t(lang, 'clarify.clear'),
      onClick: onClear,
    },
    icon('close'),
  );

  const source = isSafeExternalUrl(rubric?.sourceUrl)
    ? el(
        'a',
        {
          class: 'source-link',
          href: rubric.sourceUrl,
          target: '_blank',
          rel: 'noopener noreferrer',
          referrerpolicy: 'no-referrer',
        },
        t(lang, 'results.source'),
        icon('externalLink'),
      )
    : el('span', { class: 'muted', text: t(lang, 'results.sourceUnavailable') });

  const meta = el(
    'div',
    { class: 'card-meta' },
    chapterText
      ? el(
          'span',
          { class: 'meta-item' },
          icon('bookOpen'),
          t(lang, 'clarify.chapter', { chapter: chapterText }),
        )
      : null,
    rubric?.page !== null && rubric?.page !== undefined
      ? el('span', { class: 'meta-item' }, icon('page'), t(lang, 'results.page', { page: rubric.page }))
      : null,
    rubric?.depth !== undefined
      ? el('span', { class: 'meta-item' }, icon('layers'), t(lang, 'results.depth', { depth: rubric.depth }))
      : null,
    source,
  );

  const parentButton =
    parent && typeof parent.id === 'string' && typeof onOpenParent === 'function'
      ? el(
          'button',
          {
            type: 'button',
            class: 'btn-link clarify-parent-btn',
            onClick: () => onOpenParent(parent),
          },
          t(lang, 'clarify.parent', { text: parent.text ?? parent.id }),
        )
      : null;

  return el(
    'section',
    { class: 'selected-rubric clarify-active', 'aria-label': t(lang, 'clarify.selectedLabel') },
    el(
      'div',
      { class: 'clarify-active-head' },
      el('p', { class: 'term-summary-empty', text: t(lang, 'clarify.selectedLabel') }),
      clearButton,
    ),
    pathNode,
    el('h3', { class: 'rubric-text', lang: 'en', text }),
    meta,
    parentButton,
  );
}
