import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { PlayText, PoemText, ProseText, SetText } from './types';

/**
 * The set texts a full English mock prints extracts from: public-domain plays and novels,
 * built from Project Gutenberg by scripts/build-set-texts.ts into ./texts. Keyed by the
 * name a course lists the text under (its option in specifications.json). A set text that
 * is not here, because it is still in copyright, is named on the paper and never printed.
 *
 * The files are read from disk, not imported: they come to 6 MB, and importing JSON makes
 * TypeScript infer a type for every line of it. next.config.ts traces them into the mocks
 * route, the only server code that generates a paper.
 */
export const SET_TEXT_FILES: Record<string, string> = {
  Macbeth: 'macbeth',
  'Romeo and Juliet': 'romeo-and-juliet',
  'The Tempest': 'the-tempest',
  'The Merchant of Venice': 'the-merchant-of-venice',
  'Much Ado About Nothing': 'much-ado-about-nothing',
  'Julius Caesar': 'julius-caesar',
  'Twelfth Night': 'twelfth-night',
  Othello: 'othello',
  'The Taming of the Shrew': 'the-taming-of-the-shrew',
  'Measure for Measure': 'measure-for-measure',
  "The Winter's Tale": 'the-winters-tale',
  'King Lear': 'king-lear',
  Hamlet: 'hamlet',
  'Richard III': 'richard-iii',
  'A Christmas Carol': 'a-christmas-carol',
  'Dr Jekyll and Mr Hyde': 'dr-jekyll-and-mr-hyde',
  'Great Expectations': 'great-expectations',
  'Jane Eyre': 'jane-eyre',
  Frankenstein: 'frankenstein',
  'Pride and Prejudice': 'pride-and-prejudice',
  'The Sign of Four': 'the-sign-of-four',
  'Silas Marner': 'silas-marner',
  'The War of the Worlds': 'the-war-of-the-worlds',
};

export const TEXTS_DIR = join(process.cwd(), 'src', 'lib', 'setTexts', 'texts');

export const hasSetText = (name: string) => name in SET_TEXT_FILES;

export async function loadSetText(name: string): Promise<SetText | null> {
  const file = SET_TEXT_FILES[name];
  if (!file) return null;
  return JSON.parse(await readFile(join(TEXTS_DIR, file + '.json'), 'utf8')) as SetText;
}

let poems: Promise<Record<string, PoemText>> | null = null;
/** The public-domain anthology poems, by title. Read once per server instance. */
export function loadPoems(): Promise<Record<string, PoemText>> {
  poems ??= readFile(join(TEXTS_DIR, 'poems.json'), 'utf8').then((s) => JSON.parse(s) as Record<string, PoemText>);
  return poems;
}

// ------------------------------------------------------------------- extracts

/** How long a printed extract may be: verse or script lines for a play, words for prose. */
export type ExtractBounds = { min: number; max: number };
export const PLAY_LINES: ExtractBounds = { min: 20, max: 45 };
export const PROSE_WORDS: ExtractBounds = { min: 280, max: 520 };
const boundsFor = (text: SetText) => (text.kind === 'play' ? PLAY_LINES : PROSE_WORDS);

/** The extract a paper prints, and where in the text it comes from. */
export type Extract = { title: string; author: string; where: string; markdown: string };

const isSpeaker = (line: string) => /^[A-Z][A-Z’'. ,&-]*[A-Z]\.$/.test(line.trim()) && line === line.trimStart();
const isDirection = (line: string) => line.startsWith(' ') || /^\s*\[_.*_\]\s*$/.test(line);
const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** A play's printable lines in a scene, by index: everything but the blanks between speeches. */
function playUnits(segment: PlayText['segments'][number]) {
  return segment.lines.flatMap((line, at) => (line.trim() ? [{ at, line }] : []));
}

/** A chapter's chunks in order, each knowing its paragraph. */
function proseUnits(segment: ProseText['segments'][number]) {
  return segment.paragraphs.flatMap((chunks, paragraph) => chunks.map((text) => ({ paragraph, text })));
}

/**
 * The passages an examiner could print, weighted by length so a longer scene or chapter
 * (where more happens) is chosen more often, and never one too short to fill an extract.
 */
export function pickSegment(
  text: SetText,
  bounds: ExtractBounds = boundsFor(text),
  random: () => number = Math.random
): number {
  const sizes = text.segments.map((segment) =>
    text.kind === 'play'
      ? playUnits(segment as PlayText['segments'][number]).length
      : proseUnits(segment as ProseText['segments'][number]).reduce((sum, u) => sum + words(u.text), 0)
  );
  const least = text.kind === 'play' ? bounds.min + 10 : bounds.max;
  const weights = sizes.map((size) => (size >= least ? size : 0));
  const total = weights.reduce((a, b) => a + b, 0);
  if (!total) return sizes.indexOf(Math.max(...sizes));
  let roll = random() * total;
  for (let i = 0; i < weights.length; i++) if ((roll -= weights[i]) < 0) return i;
  return weights.length - 1;
}

/** The segment with a number on every unit, for a model to choose a passage from. */
export function numberedSegment(text: SetText, index: number): string {
  const segment = text.segments[index];
  if (text.kind === 'play') {
    return playUnits(segment as PlayText['segments'][number])
      .map((u, i) => `${i + 1}| ${u.line.trim()}`)
      .join('\n');
  }
  return proseUnits(segment as ProseText['segments'][number])
    .map((u, i) => `[${i + 1}] ${u.text}`)
    .join('\n');
}

/** How many units a segment has: printed lines of a scene, or chunks of a chapter. */
export function unitCount(text: SetText, index: number) {
  const segment = text.segments[index];
  return text.kind === 'play'
    ? playUnits(segment as PlayText['segments'][number]).length
    : proseUnits(segment as ProseText['segments'][number]).length;
}

/**
 * Units `first`..`last` (1-based, inclusive) of a segment, moved to the nearest passage that
 * is whole and the right length. A play's extract begins with a speaker's name, so it never
 * opens mid-speech without saying who is speaking, and ends at the end of a speech when one
 * ends within reach. Prose keeps whole sentences, which chunks already are. Returns null
 * only when the segment is too short to hold an extract at all.
 */
export function cutExtract(
  text: SetText,
  index: number,
  first: number,
  last: number,
  bounds: ExtractBounds = boundsFor(text)
): Extract | null {
  const segment = text.segments[index];
  if (!segment) return null;
  const where = segment.label;
  if (text.kind === 'play') {
    const scene = segment as PlayText['segments'][number];
    const units = playUnits(scene);
    if (units.length < bounds.min) return null;
    let from = Math.min(Math.max(1, Math.floor(first)), units.length) - 1;
    while (from > 0 && !isSpeaker(units[from].line)) from--;
    let to = Math.min(Math.max(from + bounds.min - 1, Math.floor(last) - 1), from + bounds.max - 1, units.length - 1);
    if (to - from + 1 < bounds.min) from = Math.max(0, to - bounds.max + 1);
    while (from > 0 && !isSpeaker(units[from].line)) from--;
    to = Math.min(to, from + bounds.max - 1);
    // End where a speech ends (the next unit names a speaker), if one does within reach.
    for (let end = to; end >= from + bounds.min - 1; end--) {
      if (end === units.length - 1 || isSpeaker(units[end + 1].line)) {
        to = end;
        break;
      }
    }
    return {
      title: text.title,
      author: text.author,
      where,
      markdown: formatScript(scene.lines.slice(units[from].at, units[to].at + 1)),
    };
  }
  const chapter = segment as ProseText['segments'][number];
  const units = proseUnits(chapter);
  const total = units.reduce((sum, u) => sum + words(u.text), 0);
  if (total < bounds.min) return null;
  const from = Math.min(Math.max(1, Math.floor(first)), units.length) - 1;
  let to = Math.min(Math.max(from, Math.floor(last) - 1), units.length - 1);
  const span = (a: number, b: number) => units.slice(a, b + 1).reduce((sum, u) => sum + words(u.text), 0);
  let start = from;
  while (to < units.length - 1 && span(start, to) < bounds.min) to++;
  while (start > 0 && span(start, to) < bounds.min) start--;
  while (to > start && span(start, to) > bounds.max) to--;
  return { title: text.title, author: text.author, where, markdown: formatProse(units.slice(start, to + 1)) };
}

/** A passage chosen without a model: the right length, starting on a speech or a paragraph. */
export function randomExtract(
  text: SetText,
  index: number,
  bounds: ExtractBounds = boundsFor(text),
  random: () => number = Math.random
): Extract | null {
  const count = unitCount(text, index);
  const start = 1 + Math.floor(random() * Math.max(1, count * 0.7));
  // Ask for the middle of the range; cutExtract moves the ends onto whole speeches or sentences.
  const span = text.kind === 'play' ? Math.round((bounds.min + bounds.max) / 2) : 4;
  return cutExtract(text, index, start, start + span - 1, bounds);
}

/**
 * A play's lines as the paper prints them: each speaker's name in capitals on its own line,
 * stage directions in italics, and speeches apart. Single line breaks are kept by the
 * renderer, so verse keeps its lines.
 */
export function formatScript(lines: string[]): string {
  const out: string[] = [];
  for (const line of lines) {
    if (!line.trim()) {
      if (out.length && out[out.length - 1] !== '') out.push('');
    } else if (isSpeaker(line)) {
      if (out.length && out[out.length - 1] !== '') out.push('');
      out.push('**' + line.trim().replace(/\.$/, '') + '**');
    } else if (isDirection(line)) {
      const d = line.trim();
      out.push(/^\[_.*_\]$/.test(d) ? d : '_' + d.replace(/_/g, '') + '_');
    } else out.push(line.trim());
  }
  return out.join('\n').trim();
}

/** Chunks of prose back into their paragraphs. */
function formatProse(units: { paragraph: number; text: string }[]): string {
  const paragraphs: string[][] = [];
  let last = -1;
  for (const u of units) {
    if (u.paragraph !== last) paragraphs.push([]);
    paragraphs[paragraphs.length - 1].push(u.text);
    last = u.paragraph;
  }
  return paragraphs.map((p) => p.join(' ')).join('\n\n');
}

/** A poem as the paper prints it, stanzas apart. */
export const formatPoem = (poem: PoemText) => poem.lines.join('\n');
