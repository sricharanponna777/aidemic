/**
 * Public-domain set texts, built by scripts/build-set-texts.ts from Project Gutenberg.
 *
 * A play keeps its lines as Gutenberg prints them: a speaker's name alone on a line ending in
 * a full stop ("LADY MACBETH."), a stage direction indented by a space or in `[_..._]`, and
 * '' between speeches. A novel's paragraphs are split into chunks of whole sentences, so an
 * extract can start or stop inside a long Victorian paragraph without cutting a sentence.
 */
export type PlayText = {
  kind: 'play';
  title: string;
  author: string;
  segments: { label: string; setting: string; lines: string[] }[];
};
export type ProseText = {
  kind: 'prose';
  title: string;
  author: string;
  segments: { label: string; paragraphs: string[][] }[];
};
export type PoemText = { kind: 'poem'; title: string; author: string; lines: string[] };
export type SetText = PlayText | ProseText;
