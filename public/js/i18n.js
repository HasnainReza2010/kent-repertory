// @ts-check
/**
 * All user-facing UI copy lives here. Rubric text, remedy abbreviations and
 * chapter names from the repertory stay in their source English.
 */

export const LANGUAGES = ['bn', 'en'];

export const STRINGS = {
  bn: {
    'app.title': 'কেন্ট রেপার্টরি — Kent Repertory',
    'skip.link': 'মূল বিষয়বস্তুতে যান',
    'brand.tagline': 'বাংলা–ইংরেজি রেপার্টরাইজেশন',
    'header.languageLabel': 'ভাষা নির্বাচন',
    'header.langBn': 'বাংলা',
    'header.langEn': 'EN',
    'header.themeToDark': 'ডার্ক থিম চালু করুন',
    'header.themeToLight': 'লাইট থিম চালু করুন',
    'nav.label': 'প্রধান ট্যাব',
    'nav.search': 'খুঁজুন',
    'nav.clarify': 'স্পষ্ট করুন',
    'nav.matrix': 'কেস ম্যাট্রিক্স',
    'nav.matrixWithCount': 'কেস ম্যাট্রিক্স, {count}টি রুব্রিক',
    'disclaimer.label': 'ক্লিনিক্যাল ডিসক্লেইমার',
    'disclaimer.text':
      'র‍্যাংকিং ও স্কোর শুধুমাত্র রেপার্টরির সোর্স গ্রেড ও নির্ধারিত লজিকের ওপর ভিত্তি করে তৈরি। এটি চিকিৎসা পরামর্শ, রোগনির্ণয় বা প্রেসক্রিপশনের বিকল্প নয়।',
    'disclaimer.collapse': 'ছোট করুন',
    'disclaimer.expand': 'পড়ুন',
    'search.heading': 'লক্ষণ খুঁজুন',
    'search.intro': 'বাংলা বা ইংরেজিতে লক্ষণ লিখে রুব্রিক খুঁজুন।',
    'search.inputLabel': 'লক্ষণ লিখুন',
    'search.placeholder': 'যেমন: মাথা ব্যথা, রাতে কাশি, headache',
    'search.submit': 'খুঁজুন',
    'search.searching': 'খোঁজা হচ্ছে…',
    'quick.label': 'দ্রুত খোঁজ:',
    'filters.heading': 'অনুসন্ধান ফিল্টার',
    'filters.chapter': 'চ্যাপ্টার',
    'filters.allChapters': 'সব চ্যাপ্টার',
    'filters.chaptersLoading': 'চ্যাপ্টার লোড হচ্ছে…',
    'filters.chaptersError': 'চ্যাপ্টার তালিকা লোড হয়নি।',
    'filters.retry': 'আবার চেষ্টা করুন',
    'filters.limit': 'ফলাফলের সীমা',
    'filters.limitOption': '{count}টি',
    'filters.summary': '{chapter} · {limit}টি ফলাফল',
    'translation.heading': 'অনূদিত পদ',
    'translation.empty': 'খোঁজার পর এখানে অনূদিত ইংরেজি পদ দেখা যাবে।',
    'translation.unmatched': 'অনুবাদ হয়নি:',
    'legend.heading': 'গ্রেড সংকেত',
    'legend.toggle': 'গ্রেড সংকেত দেখান',
    'legend.grade1': 'গ্রেড 1 — সাধারণ',
    'legend.grade2': 'গ্রেড 2 — ইটালিক নীল',
    'legend.grade3': 'গ্রেড 3 — বোল্ড লাল',
    'results.regionLabel': 'অনুসন্ধান ফলাফল',
    'results.count': '{count}টি রুব্রিক মিলেছে',
    'results.query': 'খোঁজা হয়েছে: “{query}”',
    'results.initialTitle': 'লক্ষণ লিখে খুঁজুন',
    'results.initialText':
      'উপরের ঘরে বাংলা, ইংরেজি বা মিশ্র ভাষায় লক্ষণ লিখুন, অথবা দ্রুত খোঁজের একটি চিপ বেছে নিন।',
    'results.emptyTitle': 'কোনো রুব্রিক মেলেনি',
    'results.emptyText':
      'অন্য শব্দ ব্যবহার করুন, বানান বদলে দেখুন, অথবা চ্যাপ্টার ফিল্টার “সব চ্যাপ্টার” করুন।',
    'results.errorTitle': 'খোঁজা ব্যর্থ হয়েছে',
    'results.errorText':
      'সার্ভারে সংযোগ করা যায়নি বা উত্তর আসেনি। একটু পরে আবার চেষ্টা করুন।',
    'results.retry': 'আবার চেষ্টা করুন',
    'results.loadMore': 'আরও দেখান',
    'results.loadMoreCount': 'আরও {count}টি দেখান',
    'results.maxReached':
      'প্রথম ১০০টি ফলাফল দেখানো হয়েছে। আরও নির্দিষ্ট করতে চ্যাপ্টার ফিল্টার ব্যবহার করুন।',
    'results.page': 'পৃষ্ঠা {page}',
    'results.depth': 'গভীরতা {depth}',
    'results.source': 'উৎস দেখুন',
    'results.sourceUnavailable': 'উৎস লিংক নেই',
    'results.remedies': 'রেমিডি',
    'results.remedyCount': '{count}টি',
    'results.gradeSummary': 'G3: {g3} · G2: {g2} · G1: {g1}',
    'results.showMoreRemedies': 'আরও {count}টি রেমিডি দেখান',
    'results.orderLabel': 'রেমিডির ক্রম',
    'results.orderByGrade': 'গ্রেড অনুযায়ী',
    'results.orderSource': 'সোর্স ক্রম',
    'results.noRemedies': 'এই রুব্রিকে কোনো রেমিডি নেই।',
    'results.add': '+ কেসে যোগ করুন',
    'results.added': 'কেসে যোগ হয়েছে',
    'results.clarify': 'স্পষ্ট করুন',
    'results.matchAria': '{percent}% মিল',
    'results.pathAria': 'রুব্রিক পথ',
    'remedy.gradeSuffix': 'গ্রেড {grade}',
    'clarify.heading': 'রুব্রিক স্পষ্ট করুন',
    'clarify.intro': 'নির্বাচিত রুব্রিকের মোডালিটি ও রোগীকে জিজ্ঞাসার প্রশ্ন এখানে দেখা যাবে।',
    'clarify.emptyTitle': 'কোনো রুব্রিক নির্বাচিত হয়নি',
    'clarify.emptyText': 'Search ট্যাব থেকে কোনো রুব্রিকের “স্পষ্ট করুন” বাটনে চাপুন।',
    'clarify.back': 'Search-এ ফিরুন',
    'clarify.selectedLabel': 'নির্বাচিত রুব্রিক',
    'clarify.phaseTitle': 'মোডালিটি ও প্রশ্ন পরবর্তী ফেজে',
    'clarify.phaseNote':
      'এই ট্যাবে মোডালিটি চিপ ও প্রশ্নমালা পরবর্তী ফেজে (Phase 5) যুক্ত হবে।',
    'matrix.heading': 'কেস ম্যাট্রিক্স',
    'matrix.intro': 'নির্বাচিত রুব্রিকগুলোর গ্রেডভিত্তিক হোমিওপ্যাথিক ম্যাট্রিক্স।',
    'matrix.placeholderTitle': 'কেস ম্যাট্রিক্স পরবর্তী ফেজে যুক্ত হবে',
    'matrix.placeholderText':
      'কেসে {count}টি রুব্রিক যোগ করা আছে। র‍্যাংকিং, কভারেজ ও CSV এক্সপোর্ট Phase 4-এ যুক্ত হবে।',
    'matrix.emptyText': 'কেসে এখনো কোনো রুব্রিক নেই। Search ট্যাব থেকে রুব্রিক যোগ করুন।',
    'matrix.goSearch': 'Search ট্যাবে যান',
    'announce.added': '“{text}” কেসে যোগ হয়েছে। মোট {count}টি রুব্রিক।',
    'footer.source':
      'সোর্স: J.T. Kent, Repertory of the Homoeopathic Materia Medica (homeoint.org)',
    quickQueries: ['মাথা ব্যথা', 'রাতে কাশি', 'গলা ব্যথা', 'অনিদ্রা', 'জ্বর'],
  },
  en: {
    'app.title': 'Kent Repertory — Bangla & English repertorization',
    'skip.link': 'Skip to main content',
    'brand.tagline': 'Bangla–English repertorization',
    'header.languageLabel': 'Choose language',
    'header.langBn': 'বাংলা',
    'header.langEn': 'EN',
    'header.themeToDark': 'Switch to dark theme',
    'header.themeToLight': 'Switch to light theme',
    'nav.label': 'Main tabs',
    'nav.search': 'Search',
    'nav.clarify': 'Clarify',
    'nav.matrix': 'Case Matrix',
    'nav.matrixWithCount': 'Case Matrix, basket: {count}',
    'disclaimer.label': 'Clinical disclaimer',
    'disclaimer.text':
      "Rankings and scores are computed only from the repertory's source grades and the stated scoring logic. They are a reference aid, not medical advice, a diagnosis or a prescription.",
    'disclaimer.collapse': 'Hide',
    'disclaimer.expand': 'Read',
    'search.heading': 'Find a symptom',
    'search.intro': 'Type a symptom in Bangla or English to find rubrics.',
    'search.inputLabel': 'Enter a symptom',
    'search.placeholder': 'e.g. headache, রাতে কাশি, মাথা ব্যথা',
    'search.submit': 'Search',
    'search.searching': 'Searching…',
    'quick.label': 'Quick search:',
    'filters.heading': 'Search filters',
    'filters.chapter': 'Chapter',
    'filters.allChapters': 'All chapters',
    'filters.chaptersLoading': 'Loading chapters…',
    'filters.chaptersError': 'Could not load the chapter list.',
    'filters.retry': 'Retry',
    'filters.limit': 'Results limit',
    'filters.limitOption': '{count}',
    'filters.summary': '{chapter} · {limit} results',
    'translation.heading': 'Translated terms',
    'translation.empty': 'English search terms appear here after a search.',
    'translation.unmatched': 'Could not translate:',
    'legend.heading': 'Grade key',
    'legend.toggle': 'Show grade key',
    'legend.grade1': 'Grade 1 — plain',
    'legend.grade2': 'Grade 2 — italic blue',
    'legend.grade3': 'Grade 3 — bold red',
    'results.regionLabel': 'Search results',
    'results.count': 'Rubrics matched: {count}',
    'results.query': 'Searched for: “{query}”',
    'results.initialTitle': 'Search for a symptom',
    'results.initialText':
      'Type a symptom in Bangla, English or a mix in the box above, or pick a quick-search chip.',
    'results.emptyTitle': 'No rubrics found',
    'results.emptyText':
      'Try different words, another spelling, or set the chapter filter to “All chapters”.',
    'results.errorTitle': 'Search failed',
    'results.errorText': 'Could not reach the server or get a response. Please try again in a moment.',
    'results.retry': 'Retry',
    'results.loadMore': 'Load more',
    'results.loadMoreCount': 'Show {count} more',
    'results.maxReached':
      'Showing the first 100 results. Use the chapter filter to narrow the search.',
    'results.page': 'Page {page}',
    'results.depth': 'Depth {depth}',
    'results.source': 'View source',
    'results.sourceUnavailable': 'No source link',
    'results.remedies': 'Remedies',
    'results.remedyCount': '{count}',
    'results.gradeSummary': 'G3: {g3} · G2: {g2} · G1: {g1}',
    'results.showMoreRemedies': 'Show {count} more remedies',
    'results.orderLabel': 'Remedy order',
    'results.orderByGrade': 'By grade',
    'results.orderSource': 'Source order',
    'results.noRemedies': 'No remedies listed for this rubric.',
    'results.add': '+ Add to Case',
    'results.added': 'Added to case',
    'results.clarify': 'Clarify',
    'results.matchAria': '{percent}% match',
    'results.pathAria': 'Rubric path',
    'remedy.gradeSuffix': 'grade {grade}',
    'clarify.heading': 'Clarify a rubric',
    'clarify.intro': 'Modalities and patient questions for the selected rubric will appear here.',
    'clarify.emptyTitle': 'No rubric selected',
    'clarify.emptyText': 'Choose “Clarify” on a rubric in the Search tab.',
    'clarify.back': 'Back to Search',
    'clarify.selectedLabel': 'Selected rubric',
    'clarify.phaseTitle': 'Modalities and questions arrive soon',
    'clarify.phaseNote': 'Modality chips and questions will arrive in Phase 5.',
    'matrix.heading': 'Case Matrix',
    'matrix.intro': 'Grade-weighted homeopathic matrix for the selected rubrics.',
    'matrix.placeholderTitle': 'Case Matrix arrives in the next phase',
    'matrix.placeholderText':
      'Rubrics in the case basket: {count}. Rankings, coverage and CSV export will arrive in Phase 4.',
    'matrix.emptyText': 'No rubrics in the case yet. Add rubrics from the Search tab.',
    'matrix.goSearch': 'Go to Search',
    'announce.added': '“{text}” added to the case. Basket: {count}.',
    'footer.source':
      'Source: J.T. Kent, Repertory of the Homoeopathic Materia Medica (homeoint.org)',
    quickQueries: ['headache', 'cough', 'sore throat', 'sleeplessness', 'fever'],
  },
};

/** Bangla chapter labels for the chapter filter (source English stays in cards). */
export const CHAPTER_NAMES_BN = {
  mind: 'মন',
  vertigo: 'মাথা ঘোরা',
  head: 'মাথা',
  eye: 'চোখ',
  vision: 'দৃষ্টি',
  ear: 'কান',
  hearing: 'শ্রবণ',
  nose: 'নাক',
  face: 'মুখমণ্ডল',
  mouth: 'মুখ',
  teeth: 'দাঁত',
  throat: 'গলা',
  'external-throat': 'বাহ্যিক গলা',
  stomach: 'পাকস্থলী',
  abdomen: 'উদর',
  rectum: 'মলদ্বার',
  stool: 'পায়খানা',
  'urinary-organs': 'মূত্রতন্ত্র',
  bladder: 'মূত্রথলি',
  kidneys: 'কিডনি',
  'prostate-gland': 'প্রোস্টেট গ্রন্থি',
  urethra: 'মূত্রনালি',
  urine: 'প্রস্রাব',
  'genitalia-male': 'পুরুষ জননাঙ্গ',
  'genitalia-female': 'নারী জননাঙ্গ',
  'larynx-and-trachea': 'স্বরযন্ত্র ও ট্রাকিয়া',
  respiration: 'শ্বাসপ্রশ্বাস',
  cough: 'কাশি',
  expectoration: 'কফ',
  chest: 'বুক',
  back: 'পিঠ',
  extremities: 'হাত-পা',
  sleep: 'ঘুম',
  chill: 'শীত',
  fever: 'জ্বর',
  perspiration: 'ঘাম',
  skin: 'ত্বক',
  generalities: 'সাধারণ',
};

/**
 * @param {string} lang
 * @param {string} key
 * @param {Record<string, string | number>} [params]
 * @returns {string}
 */
export function t(lang, key, params = {}) {
  const table = STRINGS[lang] ?? STRINGS.bn;
  const template = table[key] ?? STRINGS.bn[key] ?? key;
  if (typeof template !== 'string') return String(template);
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
  );
}

/** @param {string} lang */
export function quickQueries(lang) {
  return (STRINGS[lang] ?? STRINGS.bn).quickQueries;
}

/**
 * @param {string} lang
 * @param {string} chapterId
 * @param {string} fallback English source name from the manifest.
 * @returns {string}
 */
export function chapterLabel(lang, chapterId, fallback) {
  if (lang === 'en') return fallback;
  const bn = CHAPTER_NAMES_BN[chapterId];
  return bn ? `${bn} — ${fallback}` : fallback;
}
