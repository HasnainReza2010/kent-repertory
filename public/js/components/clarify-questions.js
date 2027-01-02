// @ts-check
/** Rule-based clinician questions for the Clarify tab. */
import { el } from '../dom.js';
import { t } from '../i18n.js';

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
 * @param {any} text
 * @param {string} lang
 */
function pickText(text, lang) {
  if (typeof text === 'string') return text;
  if (!text || typeof text !== 'object') return '';
  if (typeof text[lang] === 'string' && text[lang]) return text[lang];
  if (typeof text.en === 'string' && text.en) return text.en;
  if (typeof text.bn === 'string' && text.bn) return text.bn;
  return '';
}

/**
 * @param {{ questions: any, lang: string }} options
 */
export function createQuestionsSection({ questions, lang }) {
  const items = Array.isArray(questions?.items) ? questions.items : [];
  const generic = Array.isArray(questions?.generic) ? questions.generic : [];
  const section = el(
    'section',
    {
      class: 'clarify-section clarify-questions',
      'aria-label': t(lang, 'clarify.questionsAria'),
      'aria-labelledby': 'clarify-questions-heading',
    },
    el('h3', { id: 'clarify-questions-heading', text: t(lang, 'clarify.questionsHeading') }),
    el('p', { class: 'clarify-section-intro', text: t(lang, 'clarify.questionsIntro') }),
  );

  if (items.length === 0) {
    section.append(el('p', { class: 'field-status', text: t(lang, 'clarify.noCategoryQuestions') }));
  } else {
    const list = el('div', { class: 'questions-list' });
    for (const item of items) {
      const label = pickLabel(item.label, lang, String(item.id ?? ''));
      const text = pickText(item.text, lang);
      list.append(
        el(
          'article',
          { class: 'question-card' },
          el('span', { class: 'question-category', text: label }),
          el('p', { class: 'question-text', lang, text }),
        ),
      );
    }
    section.append(list);
  }

  if (generic.length) {
    section.append(el('h4', { class: 'generic-questions-heading', text: t(lang, 'clarify.genericQuestions') }));
    const list = el('ul', { class: 'generic-questions' });
    for (const item of generic) {
      const text = pickText(item.text, lang);
      if (!text) continue;
      list.append(el('li', { class: 'generic-question', lang, text }));
    }
    section.append(list);
  }

  return section;
}
