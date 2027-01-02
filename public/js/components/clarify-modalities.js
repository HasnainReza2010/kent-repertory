// @ts-check
/** Grouped, collapsible modality chips plus sub-rubric remedy detail for Clarify. */
import { el, isSafeExternalUrl } from '../dom.js';
import { t } from '../i18n.js';
import { formatCount } from '../format.js';
import { createStateCard } from './state-card.js';
import { createRemedyPreview } from './remedy-preview.js';
import { icon } from './icons.js';

const GROUP_PREVIEW = 6;
const GROUP_STEP = 12;

/**
 * @param {any} label
 * @param {string} lang
 * @param {string} fallback
 */
function pickLabel(label, lang, fallback) {
  if (label && typeof label === 'object') {
    if (typeof label[lang] === 'string' && label[lang]) return label[lang];
    if (typeof label.en === 'string' && label.en) return label.en;
    if (typeof label.bn === 'string' && label.bn) return label.bn;
  }
  return fallback;
}

/**
 * @param {{
 *   detail: any,
 *   lang: string,
 *   collapsedGroups: Set<string>,
 *   visibleCounts: Map<string, number>,
 *   selectedChildId: string | null,
 *   childState: any,
 *   basketIds: Set<string>,
 *   loadMoreState: any,
 *   onToggleGroup: (category: string) => void,
 *   onShowMoreGroup: (category: string, step: number) => void,
 *   onSelectChild: (id: string) => void,
 *   onCloseChild: () => void,
 *   onRetryChild: () => void,
 *   onOpenChildAsActive: (summary: any) => void,
 *   onAdd: (rubric: any) => void,
 *   onLoadMore: () => void,
 * }} options
 */
export function createModalitiesSection(options) {
  const {
    detail,
    lang,
    collapsedGroups,
    visibleCounts,
    selectedChildId,
    childState,
    basketIds,
    loadMoreState,
    onToggleGroup,
    onShowMoreGroup,
    onSelectChild,
    onCloseChild,
    onRetryChild,
    onOpenChildAsActive,
    onAdd,
    onLoadMore,
  } = options;

  const children = detail?.children ?? { items: [], total: 0, limit: 0, offset: 0, hasMore: false };
  const items = Array.isArray(children.items) ? children.items : [];
  const total = Number.isFinite(children.total) ? children.total : items.length;
  const section = el(
    'section',
    { class: 'clarify-section clarify-modalities', 'aria-labelledby': 'clarify-modalities-heading' },
    el('h3', { id: 'clarify-modalities-heading', text: t(lang, 'clarify.modalitiesHeading') }),
    el('p', { class: 'clarify-section-intro', text: t(lang, 'clarify.modalitiesIntro') }),
  );

  if (items.length === 0) {
    section.append(
      createStateCard({
        iconName: 'inbox',
        title: t(lang, 'clarify.noModalitiesTitle'),
        text: t(lang, 'clarify.noModalitiesText'),
        compact: true,
      }),
    );
    return section;
  }

  section.append(
    el('p', {
      class: 'clarify-modalities-count',
      'aria-live': 'polite',
      text: t(lang, 'clarify.modalitiesCount', {
        shown: formatCount(items.length),
        total: formatCount(total),
      }),
    }),
  );

  const labels = new Map();
  if (Array.isArray(detail.categories)) {
    for (const category of detail.categories) {
      if (category && typeof category.id === 'string') labels.set(category.id, category.label);
    }
  }

  /** @type {Map<string, { id: string, label: string, items: any[], remedyTotal: number }>} */
  const groups = new Map();
  for (const item of items) {
    const category = typeof item.category === 'string' && item.category ? item.category : 'other';
    if (!groups.has(category)) {
      groups.set(category, {
        id: category,
        label: pickLabel(labels.get(category), lang, category),
        items: [],
        remedyTotal: 0,
      });
    }
    const group = groups.get(category);
    group.items.push(item);
    group.remedyTotal += Number(item.remedyCount) || 0;
  }
  const orderedGroups = [...groups.values()].sort(
    (a, b) =>
      b.remedyTotal - a.remedyTotal ||
      b.items.length - a.items.length ||
      (a.label < b.label ? -1 : a.label > b.label ? 1 : 0),
  );

  for (const group of orderedGroups) {
    const collapsed = collapsedGroups.has(group.id);
    const bodyId = `clarify-group-${group.id}`;
    const headId = `${bodyId}-head`;
    const toggleButton = el(
      'button',
      {
        type: 'button',
        class: 'modality-group-toggle',
        'aria-expanded': collapsed ? 'false' : 'true',
        'aria-controls': bodyId,
        'aria-label': t(lang, 'clarify.groupAria', {
          label: group.label,
          count: formatCount(group.items.length),
        }),
        onClick: () => onToggleGroup(group.id),
      },
      el('span', { class: 'modality-group-title', text: group.label }),
      el('span', { class: 'modality-group-meta' },
        el('span', { class: 'modality-group-count', text: t(lang, 'clarify.groupCount', { count: formatCount(group.items.length) }) }),
        icon('chevronDown', 'modality-group-chevron'),
      ),
    );

    const visibleCount = visibleCounts.get(group.id) ?? GROUP_PREVIEW;
    const visibleItems = group.items.slice(0, visibleCount);
    const chips = el('div', { class: 'modality-chips', role: 'group', 'aria-labelledby': headId });
    for (const item of visibleItems) {
      const showGloss = lang === 'bn' && typeof item.bn === 'string' && item.bn;
      const labelText = showGloss ? item.bn : item.text;
      const selected = selectedChildId === item.id;
      const chip = el(
        'button',
        {
          type: 'button',
          class: 'modality-chip',
          'aria-pressed': selected ? 'true' : 'false',
          'aria-label': t(lang, 'clarify.modalityAria', {
            text: item.text,
            count: formatCount(item.remedyCount),
          }),
          title: item.text,
          onClick: () => onSelectChild(item.id),
        },
        el('span', { class: 'modality-chip-label', lang: showGloss ? 'bn' : 'en', text: labelText }),
        showGloss && item.bn !== item.text
          ? el('span', { class: 'modality-chip-en', lang: 'en', text: item.text })
          : null,
        el('span', { class: 'modality-chip-count', text: formatCount(item.remedyCount) }),
      );
      chips.append(chip);
    }
    const body = el('div', { class: 'modality-group-body', id: bodyId, 'aria-labelledby': headId, hidden: collapsed }, chips);

    const remaining = group.items.length - visibleItems.length;
    if (remaining > 0) {
      body.append(
        el('button', {
          type: 'button',
          class: 'btn-link group-more',
          text: t(lang, 'clarify.showMore', { count: formatCount(Math.min(GROUP_STEP, remaining)) }),
          onClick: () => onShowMoreGroup(group.id, GROUP_STEP),
        }),
      );
    }
    section.append(
      el(
        'div',
        { class: 'modality-group' },
        el('div', { id: headId }, toggleButton),
        body,
      ),
    );
  }

  if (children.hasMore) {
    const loadingMore = loadMoreState?.status === 'loading';
    const remaining = Math.max(0, total - items.length);
    const row = el('div', { class: 'clarify-load-more' });
    if (loadMoreState?.status === 'error') {
      row.append(el('p', { class: 'field-status error', text: t(lang, 'clarify.loadMoreError') }));
    }
    row.append(
      el(
        'button',
        {
          type: 'button',
          class: 'btn btn-secondary',
          disabled: loadingMore,
          onClick: onLoadMore,
        },
        icon(loadingMore ? 'retry' : 'plus'),
        loadingMore
          ? t(lang, 'clarify.loadingMore')
          : t(lang, 'clarify.loadMoreChildren', { count: formatCount(remaining) }),
      ),
    );
    section.append(row);
  }

  if (selectedChildId) {
    const summary = items.find((item) => item.id === selectedChildId) ?? null;
    section.append(buildChildDetail({
      summary,
      childState,
      lang,
      basketIds,
      onCloseChild,
      onRetryChild,
      onOpenChildAsActive,
      onAdd,
    }));
  }

  return section;
}

/**
 * @param {{
 *   summary: any,
 *   childState: any,
 *   lang: string,
 *   basketIds: Set<string>,
 *   onCloseChild: () => void,
 *   onRetryChild: () => void,
 *   onOpenChildAsActive: (summary: any) => void,
 *   onAdd: (rubric: any) => void,
 * }} options
 */
function buildChildDetail({
  summary,
  childState,
  lang,
  basketIds,
  onCloseChild,
  onRetryChild,
  onOpenChildAsActive,
  onAdd,
}) {
  const title = typeof summary?.text === 'string' ? summary.text : '';
  const closeButton = el(
    'button',
    {
      type: 'button',
      class: 'clarify-detail-close',
      'aria-label': t(lang, 'clarify.closeDetail'),
      title: t(lang, 'clarify.closeDetail'),
      onClick: onCloseChild,
    },
    icon('close'),
  );
  const path = Array.isArray(summary?.path) ? summary.path.filter((part) => typeof part === 'string') : [];
  const header = el(
    'div',
    { class: 'child-detail-head' },
    el(
      'div',
      { class: 'child-detail-titles' },
      el('p', { class: 'term-summary-empty', text: t(lang, 'clarify.childDetailLabel') }),
      el('h4', { class: 'child-detail-title', lang: 'en', text: title }),
      summary?.bn ? el('p', { class: 'child-detail-gloss', lang: 'bn', text: summary.bn }) : null,
    ),
    closeButton,
  );
  const section = el(
    'section',
    { class: 'child-detail', 'aria-label': t(lang, 'clarify.childDetailLabel') },
    header,
    path.length ? el('p', { class: 'child-detail-path', lang: 'en', text: path.join(' › ') }) : null,
  );

  if (childState?.status === 'loading' || childState?.status === 'idle') {
    section.append(el('p', { class: 'field-status', text: t(lang, 'clarify.childLoading') }));
    return section;
  }

  if (childState?.status === 'error') {
    section.append(
      createStateCard({
        iconName: 'alertCircle',
        title: t(lang, 'clarify.childErrorTitle'),
        text: t(lang, 'clarify.childErrorText'),
        actions: [
          el('button', { type: 'button', class: 'btn btn-secondary', onClick: onRetryChild }, icon('retry'), t(lang, 'clarify.retry')),
        ],
        compact: true,
      }),
    );
    return section;
  }

  const rubric = childState?.detail?.rubric ?? null;
  if (!rubric) {
    section.append(
      createStateCard({
        iconName: 'alertCircle',
        title: t(lang, 'clarify.childErrorTitle'),
        text: t(lang, 'clarify.childErrorText'),
        actions: [
          el('button', { type: 'button', class: 'btn btn-secondary', onClick: onRetryChild }, icon('retry'), t(lang, 'clarify.retry')),
        ],
        compact: true,
      }),
    );
    return section;
  }

  const meta = el(
    'div',
    { class: 'card-meta child-detail-meta' },
    rubric.page !== null && rubric.page !== undefined
      ? el('span', { class: 'meta-item' }, icon('page'), t(lang, 'results.page', { page: rubric.page }))
      : null,
    isSafeExternalUrl(rubric.sourceUrl)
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
      : null,
  );

  const added = basketIds instanceof Set && basketIds.has(String(rubric.id));
  const addButton = el(
    'button',
    {
      type: 'button',
      class: 'btn btn-primary add-btn',
      disabled: added,
      onClick: () => onAdd(rubric),
    },
    icon(added ? 'check' : 'plus'),
    t(lang, added ? 'results.added' : 'results.add'),
  );

  const childCount = Number.isFinite(summary?.childCount)
    ? summary.childCount
    : Number.isFinite(rubric?.childCount)
      ? rubric.childCount
      : 0;
  const actions = el('div', { class: 'clarify-detail-actions' }, addButton);
  if (childCount > 0 && summary) {
    actions.append(
      el(
        'button',
        {
          type: 'button',
          class: 'btn btn-secondary',
          onClick: () => onOpenChildAsActive(summary),
        },
        icon('layers'),
        t(lang, 'clarify.openChildren', { count: formatCount(childCount) }),
      ),
    );
  } else {
    actions.append(el('p', { class: 'field-status', text: t(lang, 'clarify.noChildren') }));
  }

  section.append(meta, createRemedyPreview({ remedies: rubric.remedies, lang }), actions);
  return section;
}
