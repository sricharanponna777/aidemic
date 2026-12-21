export const MAX_AI_ERROR_TEXT = 2400;

export const isDataAnalysisObjective = (learningObjective: string) =>
  /graphs,\s*tables,\s*and\s*data\s*sets/i.test(learningObjective);

const CHART_PLOTTING_SUBJECTS = new Set([
  'mathematics',
  'biology',
  'chemistry',
  'physics',
  'combined science (biology)',
  'combined science (chemistry)',
  'combined science (physics)',
]);

const CHART_PLOTTING_KEYWORDS =
  /\b(pie\s*charts?|bar\s*charts?|line\s*graphs?|scatter\s*graphs?|scatter(?:plot)?s?|correlations?|lines?\s+of\s+best\s*fit|curves?\s+of\s+best\s*fit|histograms?|frequency\s+polygons?|stem[\s-]and[\s-]leaf(?:\s*diagrams?|\s*plots?)?|box\s*plots?|box[\s-]and[\s-]whiskers?|cumulative\s+frequenc(?:y|ies)|data\s+representations?|drawing\s+graphs?|constructing\s+graphs?)\b/i;

export const isChartPlottingTopic = (subject: string, topic: string, subtopic: string, learningObjective: string) => {
  if (!CHART_PLOTTING_SUBJECTS.has(subject.toLowerCase())) return false;
  return CHART_PLOTTING_KEYWORDS.test(`${topic} ${subtopic} ${learningObjective}`);
};

// Interactive "complete the unfinished diagram" gating — Biology/Chemistry/Physics only,
// unlocked by the seeded diagram_completion learning objective or by topic/subtopic wording
// that clearly implies a labelled/structural diagram (a cell, apparatus, a circuit, a cycle,
// a food web, an energy-transfer chain).
const DIAGRAM_SUBJECTS = new Set([
  'biology',
  'chemistry',
  'physics',
  'combined science (biology)',
  'combined science (chemistry)',
  'combined science (physics)',
]);

const DIAGRAM_KEYWORDS =
  /\b(diagram|label(?:led|ling)?|structure|apparatus|circuit|ray\b|food\s*(?:web|chain)|life\s*cycle|the\s+\w+\s+cycle|carbon\s+cycle|water\s+cycle|nitrogen\s+cycle|pathway|flow\s*chart|energy\s+transfer|classification|dot[\s-]and[\s-]cross|ionic\s+bond(?:ing)?|covalent\s+bond(?:ing)?|electron\s+shell|atomic\s+structure|ray\s+diagram|lens|mirror|refraction|reflection|distillation|titration|electrolysis|chromatography|filtration|nephron|palisade|epithelial|wave(?:length|s)?|transverse|longitudinal|amplitude|electromagnetic|spectrum|heart|circulatory|digestive|organ|series\s+circuit|parallel\s+circuit)\b/i;

export const isDiagramCompletionObjective = (learningObjective: string) =>
  /(complete|label)[\s\S]*diagram|unfinished\s+diagram/i.test(learningObjective);

export const isDiagramCompletionTopic = (subject: string, topic: string, subtopic: string, learningObjective: string) => {
  if (!DIAGRAM_SUBJECTS.has(subject.toLowerCase())) return false;
  return isDiagramCompletionObjective(learningObjective) || DIAGRAM_KEYWORDS.test(`${topic} ${subtopic} ${learningObjective}`);
};

// What Postgres refuses in text and jsonb: a NUL byte, or a UTF-16 surrogate without its pair.
const UNSTORABLE = /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/**
 * Trims, collapses runs of spaces and tabs, and cuts to `length` characters.
 * Request bodies are untrusted JSON, so a value that is not a string becomes ''
 * (and is then rejected as missing) instead of throwing a TypeError -- a 500.
 */
export const txt = (value: unknown, length: number) => {
  if (typeof value !== 'string') return '';
  const cut = value
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(UNSTORABLE, '')
    .trim()
    .slice(0, length);
  // Never end on the first half of a surrogate pair: jsonb would refuse the row.
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
};

// Only a real tag is stripped: a known element name, then nothing but well-formed attributes.
// `<[^>]*>` used to eat everything between a less-than and the next greater-than, so
// "x < 3 and y > 2" reached the marker as "x  2".
const HTML_ELEMENT_NAMES = [
  'a', 'abbr', 'article', 'aside', 'audio', 'b', 'big', 'blockquote', 'body', 'br', 'button', 'canvas', 'caption',
  'center', 'code', 'col', 'dd', 'del', 'details', 'div', 'dl', 'dt', 'em', 'embed', 'figcaption', 'figure', 'font',
  'footer', 'form', 'h[1-6]', 'head', 'header', 'hr', 'html', 'i', 'iframe', 'img', 'input', 'ins', 'kbd', 'label',
  'li', 'link', 'main', 'mark', 'math', 'meta', 'nav', 'noscript', 'object', 'ol', 'option', 'p', 'pre', 'q', 's',
  'script', 'section', 'select', 'small', 'source', 'span', 'strike', 'strong', 'style', 'sub', 'summary', 'sup',
  'svg', 'table', 'tbody', 'td', 'textarea', 'tfoot', 'th', 'thead', 'title', 'tr', 'tt', 'u', 'ul', 'video',
].join('|');
const HTML_ATTRIBUTE = String.raw`\s+[A-Za-z_:][-\w:.]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'<>=]+))?`;
const HTML_TAG = new RegExp(String.raw`<\/?(?:${HTML_ELEMENT_NAMES})(?:${HTML_ATTRIBUTE})*\s*\/?>`, 'gi');

/**
 * Removes every block from `open` through the first `close` after it, case-insensitively.
 * With `untilTagEnd`, the block body starts after the first '>' following `open`, as in
 * `<script …>…</script>`. One forward pass: the lazy regexes this replaces re-scanned to the
 * end of the input from every unclosed opening, so a megabyte of "<!--" took minutes.
 */
function stripBlocks(value: string, open: string, close: string, untilTagEnd: boolean): string {
  const openRe = new RegExp(open, 'gi');
  const closeRe = new RegExp(close, 'gi');
  let out = '';
  let from = 0;
  for (;;) {
    openRe.lastIndex = from;
    const start = openRe.exec(value);
    if (!start) break;
    let bodyStart = start.index + start[0].length;
    if (untilTagEnd) {
      const tagEnd = value.indexOf('>', bodyStart);
      if (tagEnd < 0) break;
      bodyStart = tagEnd + 1;
    }
    closeRe.lastIndex = bodyStart;
    const end = closeRe.exec(value);
    // No close after this opening means none after any later one either: nothing more to strip.
    if (!end) break;
    out += value.slice(from, start.index);
    from = end.index + end[0].length;
  }
  return out + value.slice(from);
}

export const safe = (value: unknown) =>
  typeof value !== 'string'
    ? ''
    : stripBlocks(stripBlocks(stripBlocks(value, '<script', '</script>', true), '<style', '</style>', true), '<!--', '-->', false)
    .replace(/\son\w+\s*=\s*"[^"]*"/gi, '')
    .replace(/\son\w+\s*=\s*'[^']*'/gi, '')
    .replace(/javascript:/gi, '')
    .replace(HTML_TAG, '');

export const cleanText = (value: unknown, length: number) => txt(safe(value), length);

export const dedupe = (items: string[]) => {
  const out: string[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    const key = item.toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }

  return out;
};

export const sanitizeFigureUrl = (raw: string) => {
  const candidate = txt(raw, 900);
  if (!candidate) return '';

  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : '';
  } catch {
    return '';
  }
};

export const extractFigureUrls = (text: string) => {
  const urls: string[] = [];
  const markdownMatches = text.matchAll(/!\[[^\]]*]\((https?:\/\/[^\s)]+)\)/gi);

  for (const match of markdownMatches) {
    const url = sanitizeFigureUrl(match[1] || '');
    if (url) urls.push(url);
  }

  const htmlMatches = text.matchAll(/<img[^>]+src=["'](https?:\/\/[^"']+)["'][^>]*>/gi);
  for (const match of htmlMatches) {
    const url = sanitizeFigureUrl(match[1] || '');
    if (url) urls.push(url);
  }

  const bareMatches = text.matchAll(/\bhttps?:\/\/[^\s<>"')]+/gi);
  for (const match of bareMatches) {
    const candidate = match[0] || '';
    if (!/\.(png|jpe?g|webp|gif|svg)(\?|#|$)/i.test(candidate)) continue;
    const url = sanitizeFigureUrl(candidate);
    if (url) urls.push(url);
  }

  return dedupe(urls).slice(0, 8);
};
