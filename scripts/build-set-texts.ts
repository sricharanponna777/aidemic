/**
 * Builds the public-domain set texts that full English mocks print extracts from.
 *
 *   bun run scripts/build-set-texts.ts            # fetch (cached) and write src/lib/setTexts/texts/
 *   bun run scripts/build-set-texts.ts --refresh  # ignore the download cache
 *
 * Every text comes from Project Gutenberg's plain-text edition, with Gutenberg's header,
 * footer and licence removed: what is kept is the public-domain work alone. Plays are cut
 * into scenes and novels into chapters, so a mock can pick a passage the way an examiner
 * does. A poem is cut from its collection between its first and last lines, and the build
 * fails if either is not found, rather than ship a poem that starts or stops in the wrong
 * place. The JSON is committed, so building it again is only needed to add a text.
 *
 * Shakespeare's plays are all read from #100, the Complete Works, so one parser serves
 * every play. Boards print their extracts from their own editions (OCR names the Alexander
 * Text), so a line may differ from a student's copy in punctuation and, now and then, a word.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PlayText, PoemText, ProseText } from '../src/lib/setTexts/types';

const REFRESH = process.argv.includes('--refresh');
const CACHE_DIR = join(tmpdir(), 'aidemic-set-texts');
const OUT_DIR = join(import.meta.dir, '..', 'src', 'lib', 'setTexts', 'texts');

async function gutenberg(id: number): Promise<string> {
  mkdirSync(CACHE_DIR, { recursive: true });
  const path = join(CACHE_DIR, `pg${id}.txt`);
  if (!REFRESH && existsSync(path)) return readFileSync(path, 'utf8');
  const url = `https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} for ${url}`);
  const text = await response.text();
  writeFileSync(path, text);
  await new Promise((resolve) => setTimeout(resolve, 1000));
  return text;
}

/** The work between Gutenberg's START and END markers, with Windows line endings removed. */
function body(raw: string): string[] {
  const lines = raw.replace(/\r/g, '').replace(/^\uFEFF/, '').split('\n');
  const start = lines.findIndex((l) => /^\*\*\* ?START OF (THE|THIS) PROJECT GUTENBERG/i.test(l));
  const end = lines.findIndex((l) => /^\s*\*\*\* ?END OF (THE|THIS) PROJECT GUTENBERG/i.test(l));
  if (start < 0 || end < 0) throw new Error('Gutenberg markers not found');
  return lines.slice(start + 1, end).map((l) => l.trimEnd());
}

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
function roman(value: string) {
  let total = 0;
  for (let i = 0; i < value.length; i++) {
    const n = ROMAN[value[i]];
    const next = ROMAN[value[i + 1]] ?? 0;
    total += n < next ? -n : n;
  }
  return total;
}

// ----------------------------------------------------------------------- plays

const PLAYS: Record<string, string> = {
  Macbeth: 'THE TRAGEDY OF MACBETH',
  'Romeo and Juliet': 'THE TRAGEDY OF ROMEO AND JULIET',
  'The Tempest': 'THE TEMPEST',
  'The Merchant of Venice': 'THE MERCHANT OF VENICE',
  'Much Ado About Nothing': 'MUCH ADO ABOUT NOTHING',
  'Julius Caesar': 'THE TRAGEDY OF JULIUS CAESAR',
  'Twelfth Night': 'TWELFTH NIGHT; OR, WHAT YOU WILL',
  Othello: 'THE TRAGEDY OF OTHELLO, THE MOOR OF VENICE',
  'The Taming of the Shrew': 'THE TAMING OF THE SHREW',
  'Measure for Measure': 'MEASURE FOR MEASURE',
  "The Winter's Tale": 'THE WINTER’S TALE',
  'King Lear': 'THE TRAGEDY OF KING LEAR',
  Hamlet: 'THE TRAGEDY OF HAMLET, PRINCE OF DENMARK',
  'Richard III': 'KING RICHARD THE THIRD',
};

function buildPlays(raw: string): Record<string, PlayText> {
  const lines = body(raw);
  // The Complete Works opens with a contents list; each title's second occurrence starts its play.
  const contentsStart = lines.findIndex((l) => l.trim() === 'Contents');
  const titles: string[] = [];
  for (let i = contentsStart + 1; i < lines.length && titles.length < 60; i++) {
    const t = lines[i].trim();
    if (t) titles.push(t);
    else if (titles.length && !lines[i + 1]?.trim()) break;
  }
  const starts = titles
    .map((title) => lines.findIndex((l, i) => i > contentsStart + titles.length && l.trim() === title))
    .filter((i) => i > 0)
    .sort((a, b) => a - b);
  const plays: Record<string, PlayText> = {};
  for (const [name, title] of Object.entries(PLAYS)) {
    const start = lines.findIndex((l, i) => i > contentsStart + titles.length && l.trim() === title);
    if (start < 0) throw new Error(`Play not found: ${title}`);
    const end = starts.find((s) => s > start) ?? lines.length;
    const segments: PlayText['segments'] = [];
    // The play opens with its own contents list, which has an ACT I of its own: the text
    // proper starts at the second. (The Taming of the Shrew's induction, before it, is left out.)
    const actOnes = lines.map((l, i) => (i > start && i < end && /^ACT I\.?$/.test(l.trim()) ? i : -1)).filter((i) => i >= 0);
    const from = actOnes[1] ?? actOnes[0] ?? start;
    let act = 0;
    // Between an act heading and its first scene (a chorus, a prologue) nothing is kept,
    // so it cannot run on into the end of the scene before.
    let open = false;
    for (let i = from; i < end; i++) {
      const line = lines[i];
      const actMatch = /^ACT ([IVX]+)\.?$/.exec(line.trim());
      if (actMatch) {
        act = roman(actMatch[1]);
        open = false;
        continue;
      }
      // Some headings are indented by a space (Hamlet) or in title case (Much Ado).
      const scene = /^\s?SCENE ([IVXL]+)\.\s*(.*)$/i.exec(line);
      if (scene) {
        segments.push({ label: `Act ${act} Scene ${roman(scene[1].toUpperCase())}`, setting: scene[2].trim(), lines: [] });
        open = true;
        continue;
      }
      const current = segments[segments.length - 1];
      if (!current || !open) continue;
      // One blank line between speeches; runs of blanks collapse.
      if (!line.trim()) {
        if (current.lines.length && current.lines[current.lines.length - 1] !== '') current.lines.push('');
        continue;
      }
      current.lines.push(line);
    }
    for (const s of segments) while (s.lines[s.lines.length - 1] === '') s.lines.pop();
    if (segments.length < 8) throw new Error(`${name}: only ${segments.length} scenes parsed`);
    plays[name] = { kind: 'play', title: name, author: 'William Shakespeare', segments };
  }
  return plays;
}

// ----------------------------------------------------------------------- novels

type NovelConfig = {
  id: number;
  author: string;
  /** A chapter heading line; capture group 1 is its number, if it has one. */
  heading: RegExp;
  label: (match: RegExpExecArray, index: number, book: number) => string;
  /** A line that starts a new book, so chapter numbers restart (The War of the Worlds). */
  book?: RegExp;
};

const NOVELS: Record<string, NovelConfig> = {
  'A Christmas Carol': {
    id: 46,
    author: 'Charles Dickens',
    heading: /^STAVE ([IVX]+):\s+(.+)$/,
    label: (m) => `Stave ${roman(m[1])}`,
  },
  'Dr Jekyll and Mr Hyde': {
    id: 43,
    author: 'Robert Louis Stevenson',
    heading: /^([A-Z][A-Z .’'’]{8,})$/,
    label: (m) => titleCase(m[1]),
  },
  'Great Expectations': {
    id: 1400,
    author: 'Charles Dickens',
    heading: /^Chapter ([IVXL]+)\.$/,
    label: (m) => `Chapter ${roman(m[1])}`,
  },
  'Jane Eyre': {
    id: 1260,
    author: 'Charlotte Brontë',
    heading: /^CHAPTER ([IVXL]+)(?:—CONCLUSION)?$/,
    label: (m) => `Chapter ${roman(m[1])}`,
  },
  Frankenstein: {
    id: 42324,
    author: 'Mary Shelley',
    heading: /^(CHAPTER|LETTER) ([IVXL]+)\.$/,
    label: (m) => `${m[1] === 'LETTER' ? 'Letter' : 'Chapter'} ${roman(m[2])}`,
  },
  'Pride and Prejudice': {
    id: 42671,
    author: 'Jane Austen',
    // Its three volumes restart their numbering; modern editions number the chapters 1-61.
    heading: /^CHAPTER ([IVXL]+)\.$/,
    label: (_m, index) => `Chapter ${index + 1}`,
  },
  'The Sign of Four': {
    id: 2097,
    author: 'Arthur Conan Doyle',
    heading: /^Chapter ([IVXL]+)$/,
    label: (m) => `Chapter ${roman(m[1])}`,
  },
  'Silas Marner': {
    id: 550,
    author: 'George Eliot',
    heading: /^(CHAPTER ([IVXL]+)\.|CONCLUSION)$/,
    label: (m) => (m[2] ? `Chapter ${roman(m[2])}` : 'Conclusion'),
  },
  'The War of the Worlds': {
    id: 36,
    author: 'H. G. Wells',
    heading: /^([IVX]+)\.$/,
    book: /^BOOK (ONE|TWO)$/,
    label: (m, _i, book) => `Book ${book}, Chapter ${roman(m[1])}`,
  },
};

const SMALL = new Set(['of', 'the', 'at', 'a', 'an', 'and', 'in', 'to', 'for', 'was', 'on']);
const titleCase = (s: string) =>
  s
    .toLowerCase()
    .split(' ')
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.replace(/^(\p{L})/u, (c) => c.toUpperCase())))
    .join(' ')
    .replace(/\bDr\. /g, 'Dr ')
    .replace(/\bMr\. /g, 'Mr ');

/** A paragraph's sentences, grouped into chunks of at most `limit` words. */
export function chunk(paragraph: string, limit = 120): string[] {
  const sentences = paragraph.split(/(?<=[.!?]['"’”)_]*)\s+(?=['"‘“(_]*[A-Z])/);
  const chunks: string[] = [];
  let current: string[] = [];
  let words = 0;
  for (const sentence of sentences) {
    const n = sentence.split(/\s+/).length;
    if (current.length && words + n > limit) {
      chunks.push(current.join(' '));
      current = [];
      words = 0;
    }
    current.push(sentence);
    words += n;
  }
  if (current.length) chunks.push(current.join(' '));
  return chunks;
}

function paragraphsOf(lines: string[]): string[] {
  const paragraphs: string[] = [];
  let current: string[] = [];
  const flush = () => {
    if (current.length) paragraphs.push(current.join(' ').replace(/\s+/g, ' ').trim());
    current = [];
  };
  let inIllustration = false;
  for (const line of lines) {
    const t = line.trim();
    if (/^\[Illustration/i.test(t)) inIllustration = true;
    if (inIllustration) {
      if (t.endsWith(']')) inIllustration = false;
      continue;
    }
    if (!t) flush();
    else current.push(t);
  }
  flush();
  // The novel stops at THE END; after it come the printer's colophon and transcriber's notes.
  const end = paragraphs.findIndex((p) => /^(THE END\.?|FINIS\.?|\[?Transcriber['’]s note)/i.test(p));
  // Gutenberg's scene-break rules and asterisms are not part of the text.
  return (end < 0 ? paragraphs : paragraphs.slice(0, end)).filter((p) => !/^[*\s.]+$/.test(p));
}

function buildNovel(name: string, config: NovelConfig, raw: string): ProseText {
  const lines = body(raw);
  const headings: { at: number; label: string }[] = [];
  let book = 0;
  for (let i = 0; i < lines.length; i++) {
    if (config.book?.test(lines[i])) book++;
    const m = config.heading.exec(lines[i]);
    if (!m) continue;
    // A contents entry is followed by another entry, not by the chapter's text.
    let text = 0;
    for (let j = i + 1; j < lines.length && j < i + 40 && !config.heading.test(lines[j]); j++) text += lines[j].length;
    if (text < 600) continue;
    headings.push({ at: i, label: config.label(m, headings.length, book) });
  }
  if (headings.length < 5) throw new Error(`${name}: only ${headings.length} chapters parsed`);
  const segments: ProseText['segments'] = headings.map((h, index) => {
    const end = headings[index + 1]?.at ?? lines.length;
    let paragraphs = paragraphsOf(lines.slice(h.at + 1, end));
    let label = h.label;
    // A chapter title on the line under the number ("Chapter I" / "The Science of Deduction").
    if (paragraphs[0] && paragraphs[0].length < 70 && !/[.!?,;:]["”’]?$/.test(paragraphs[0]) && paragraphs[0] !== paragraphs[0].toLowerCase()) {
      label += ': ' + titleCase(paragraphs[0].replace(/\.$/, ''));
      paragraphs = paragraphs.slice(1);
    }
    return { label, paragraphs: paragraphs.map((p) => chunk(p)) };
  });
  return { kind: 'prose', title: name, author: config.author, segments };
}

// ----------------------------------------------------------------------- poems

type PoemConfig = {
  poet: string;
  id: number;
  /** The poem's first line, as the collection prints it, matched whole. */
  first: string;
  /** Its last line. The last occurrence within 160 lines counts, for a refrain ("But nothing happens."). */
  last: string;
  /** Printer's slips to correct, [from, to]. */
  fixes?: [string, string][];
};

/**
 * The public-domain poems of the GCSE anthology clusters, printed when an exam names one.
 * Keyed by the poem's title as the boards print it. Poems still in copyright are named on a
 * mock and never printed, so they are not here.
 */
export const POEMS: Record<string, PoemConfig> = {
  Ozymandias: {
    poet: 'Percy Bysshe Shelley',
    id: 4800,
    first: 'I met a traveller from an antique land',
    last: 'The lone and level sands stretch far away.',
  },
  'Love’s Philosophy': {
    poet: 'Percy Bysshe Shelley',
    id: 4800,
    first: 'The fountains mingle with the river',
    last: 'If thou kiss not me?',
  },
  'England in 1819': {
    poet: 'Percy Bysshe Shelley',
    id: 4800,
    first: 'An old, mad, blind, despised, and dying king,—',
    last: 'Burst, to illumine our tempestuous day.',
  },
  London: {
    poet: 'William Blake',
    id: 1934,
    first: 'I wander through each chartered street,',
    last: 'And blights with plagues the marriage hearse.',
  },
  'A Poison Tree': {
    poet: 'William Blake',
    id: 1934,
    first: 'I was angry with my friend:',
    last: 'My foe outstretched beneath the tree.',
  },
  'When We Two Parted': {
    poet: 'Lord Byron',
    id: 21811,
    first: 'When we two parted',
    last: 'With silence and tears.',
  },
  'She Walks in Beauty': {
    poet: 'Lord Byron',
    id: 21811,
    first: 'She walks in Beauty, like the night',
    last: 'A heart whose love is innocent!',
  },
  'The Destruction of Sennacherib': {
    poet: 'Lord Byron',
    id: 21811,
    first: 'The Assyrian came down like the wolf on the fold,',
    last: 'Hath melted like snow in the glance of the Lord!',
  },
  'My Last Duchess': {
    poet: 'Robert Browning',
    id: 28041,
    first: "That's my last Duchess painted on the wall,",
    last: 'Which Claus of Innsbruck cast in bronze for me!',
  },
  'The Charge of the Light Brigade': {
    poet: 'Alfred, Lord Tennyson',
    id: 56913,
    first: 'Half a league, half a league,',
    last: 'Noble six hundred!',
  },
  Exposure: {
    poet: 'Wilfred Owen',
    id: 1034,
    first: 'Our brains ache, in the merciless iced east winds that knife us . . .',
    last: 'But nothing happens.',
  },
  'The Prelude': {
    poet: 'William Wordsworth',
    id: 12383,
    first: 'One summer evening (led by her) I found',
    last: 'By day, and were a trouble to my dreams.',
  },
  'Lines Written in Early Spring': {
    poet: 'William Wordsworth',
    id: 9622,
    first: 'I heard a thousand blended notes,',
    last: 'What man has made of man?',
  },
  'A Complaint': {
    poet: 'William Wordsworth',
    id: 8824,
    first: 'There is a change--and I am poor;',
    last: "Of my fond Heart, hath made me poor.",
  },
  'Sonnet 29': {
    poet: 'Elizabeth Barrett Browning',
    id: 2002,
    first: 'I think of thee!—my thoughts do twine and bud',
    last: 'I do not think of thee—I am too near thee.',
  },
  'Sonnet 43': {
    poet: 'Elizabeth Barrett Browning',
    id: 2002,
    first: 'How do I love thee?  Let me count the ways.',
    last: 'I shall but love thee better after death.',
  },
  'Neutral Tones': {
    poet: 'Thomas Hardy',
    id: 3167,
    first: 'WE stood by a pond that winter day,',
    last: 'And a pond edged with grayish leaves.',
  },
  'The Man He Killed': {
    poet: 'Thomas Hardy',
    id: 2997,
    first: '“HAD he and I but met',
    last: 'Or help to half-a-crown.”',
  },
  'Cousin Kate': {
    poet: 'Christina Rossetti',
    id: 16950,
    first: 'I was a cottage maiden',
    last: 'To wear his coronet.',
  },
  'The Farmer’s Bride': {
    poet: 'Charlotte Mew',
    id: 71305,
    first: 'Three Summers since I chose a maid,',
    last: 'The brown of her--her eyes, her hair, her hair!',
  },
  'Shall Earth no more inspire thee': {
    poet: 'Emily Brontë',
    id: 1019,
    first: 'Shall earth no more inspire thee,',
    last: 'Return--and dwell with me.',
  },
  'La Belle Dame sans Merci': {
    poet: 'John Keats',
    id: 23684,
    first: 'Oh what can ail thee Knight at arms',
    last: 'And no birds sing. . ..',
    fixes: [['And no birds sing. . ..', 'And no birds sing.']],
  },
};

const norm = (s: string) =>
  s
    .replace(/[’']/g, "'")
    .replace(/\s+_?\d+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/** A poem's printed line: editors' numbering and note markers removed, Gutenberg's ASCII dashes restored. */
const cleanLine = (line: string, first: boolean) => {
  let out = line
    .replace(/\s+_?\d+$/, '') // line numbers in the margin: "_5", "355"
    .replace(/\s?\[(?:[a-z]{1,3}|\d+)\]/g, '') // editors' note markers: "[e]", "[287]"
    .replace(/--/g, '—')
    .trim();
  // A first word printed in capitals ("WE stood", "HAD he") is a printer's convention.
  if (first) out = out.replace(/^(\W*)([A-Z])([A-Z]+)\b/, (_m, pre, a, rest) => pre + a + rest.toLowerCase());
  return out;
};

function buildPoem(name: string, config: PoemConfig, raw: string): PoemText {
  const lines = body(raw);
  const start = lines.findIndex((l) => norm(l) === norm(config.first));
  if (start < 0) throw new Error(`${name}: first line not found`);
  let end = -1;
  for (let i = start; i < Math.min(lines.length, start + 160); i++) if (norm(lines[i]) === norm(config.last)) end = i;
  if (end < 0) throw new Error(`${name}: last line not found`);
  const text: string[] = [];
  for (const line of lines.slice(start, end + 1)) {
    // Stanza numbers ("1.", "II.", Owen's "I") are the editor's, not the poet's.
    if (/^\s*([IVX]+|\d+)\.?$/.test(cleanLine(line, false))) continue;
    if (!line.trim()) {
      if (text.length && text[text.length - 1] !== '') text.push('');
      continue;
    }
    let printed = cleanLine(line, text.length === 0);
    for (const [from, to] of config.fixes ?? []) if (printed === from) printed = to;
    text.push(printed);
  }
  return { kind: 'poem', title: name, author: config.poet, lines: text };
}

// ----------------------------------------------------------------------- main

export const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const write = (name: string, value: unknown) => {
    const path = join(OUT_DIR, slug(name) + '.json');
    writeFileSync(path, JSON.stringify(value) + '\n');
    return path;
  };
  for (const [name, play] of Object.entries(buildPlays(await gutenberg(100)))) {
    write(name, play);
    console.log(`${name}: ${play.segments.length} scenes`);
  }
  for (const [name, config] of Object.entries(NOVELS)) {
    const novel = buildNovel(name, config, await gutenberg(config.id));
    write(name, novel);
    console.log(`${name}: ${novel.segments.length} chapters`);
  }
  const poems: Record<string, PoemText> = {};
  for (const [name, config] of Object.entries(POEMS)) poems[name] = buildPoem(name, config, await gutenberg(config.id));
  if (Object.keys(poems).length) {
    writeFileSync(join(OUT_DIR, 'poems.json'), JSON.stringify(poems) + '\n');
    console.log(`${Object.keys(poems).length} poems`);
  }
}

if (import.meta.main) await main();
