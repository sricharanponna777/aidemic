import { readdir } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  cutExtract,
  formatScript,
  loadPoems,
  loadSetText,
  pickSegment,
  PLAY_LINES,
  PROSE_WORDS,
  randomExtract,
  SET_TEXT_FILES,
  TEXTS_DIR,
} from './index';
import { ANTHOLOGIES } from './anthologies';

/** A seeded stand-in for Math.random, so a failure names the extract it failed on. */
const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const printedLines = (markdown: string) => markdown.split('\n').filter((line) => line.trim()).length;
const words = (markdown: string) => markdown.split(/\s+/).filter(Boolean).length;

describe('bundled set texts', () => {
  it('lists every bundled file, and every listed text is bundled', async () => {
    const files = (await readdir(TEXTS_DIR)).filter((f) => f !== 'poems.json').map((f) => f.replace(/\.json$/, ''));
    expect(files.sort()).toEqual(Object.values(SET_TEXT_FILES).sort());
  });

  it('cuts an extract of the right length, of whole speeches or sentences, from any passage of any text', async () => {
    for (const name of Object.keys(SET_TEXT_FILES)) {
      const text = (await loadSetText(name))!;
      expect(text.segments.length, name).toBeGreaterThanOrEqual(5);
      const random = seeded(name.length * 7919);
      for (let trial = 0; trial < 6; trial++) {
        const index = pickSegment(text, undefined, random);
        const extract = randomExtract(text, index, undefined, random);
        const where = `${name}, ${text.segments[index].label}`;
        expect(extract, where).not.toBeNull();
        expect(extract!.where).toBe(text.segments[index].label);
        if (text.kind === 'play') {
          expect(printedLines(extract!.markdown), where).toBeGreaterThanOrEqual(PLAY_LINES.min);
          expect(printedLines(extract!.markdown), where).toBeLessThanOrEqual(PLAY_LINES.max);
        } else {
          expect(words(extract!.markdown), where).toBeLessThanOrEqual(PROSE_WORDS.max);
          expect(words(extract!.markdown), where).toBeGreaterThanOrEqual(150);
          // Whole sentences: it ends on a full stop, a question or an exclamation, perhaps inside quotes.
          expect(extract!.markdown.trim(), where).toMatch(/[.!?;:—_]['’"”)_]*$/);
        }
        // The bundle carries no margin line numbers or footnote markers.
        expect(extract!.markdown, where).not.toMatch(/\s\d{1,4}$/m);
      }
    }
  });

  it('opens a play extract on a speaker, wherever the chosen passage starts', async () => {
    const macbeth = (await loadSetText('Macbeth'))!;
    const scene = macbeth.segments.findIndex((s) => s.label === 'Act 1 Scene 7');
    // Line 6 is in the middle of Macbeth's soliloquy, so the extract moves back to his name.
    const extract = cutExtract(macbeth, scene, 6, 30)!;
    expect(extract.markdown.split('\n')[0]).toBe('**MACBETH**');
    expect(extract.markdown).toContain('If it were done when ’tis done, then ’twere well');
    expect(extract.title).toBe('Macbeth');
    // A passage chosen past the end of the scene still comes back whole.
    expect(cutExtract(macbeth, scene, 9999, 99999)).not.toBeNull();
  });

  it('keeps a prose extract to its bounds when a block asks for a shorter one', async () => {
    const carol = (await loadSetText('A Christmas Carol'))!;
    const extract = cutExtract(carol, 0, 1, 2, { min: 200, max: 300 })!;
    expect(words(extract.markdown)).toBeLessThanOrEqual(300);
    expect(extract.markdown).toMatch(/^MARLEY was dead: to begin with\./);
  });

  it('prints a script with its speakers and stage directions apart', () => {
    expect(formatScript([' Enter Macbeth.', '', 'MACBETH.', 'Is this a dagger which I see before me,', 'The handle toward my hand?', ' [_Exit._]'])).toBe(
      '_Enter Macbeth._\n\n**MACBETH**\nIs this a dagger which I see before me,\nThe handle toward my hand?\n[_Exit._]'
    );
  });
});

describe('anthology poems', () => {
  it('bundles every poem it says it prints, whole and without editors’ marks', async () => {
    const poems = await loadPoems();
    const named = Object.values(ANTHOLOGIES).flatMap((clusters) =>
      Object.values(clusters).flatMap((list) => list.flatMap((p) => (p.text ? [p.text] : [])))
    );
    expect(named.length).toBeGreaterThan(20);
    for (const key of named) expect(poems[key], key).toBeDefined();
    for (const [key, poem] of Object.entries(poems)) {
      expect(poem.lines.filter((l) => l.trim()).length, key).toBeGreaterThanOrEqual(8);
      for (const line of poem.lines) expect(line, key).not.toMatch(/\s\d+$|\[\w{1,3}\]|^\s*([IVX]+|\d+)\.?\s*$/);
    }
  });

  it('lists fifteen poems for every GCSE cluster', () => {
    for (const [course, clusters] of Object.entries(ANTHOLOGIES))
      for (const [cluster, poems] of Object.entries(clusters))
        expect(poems.length, `${course} ${cluster}`).toBe(course.includes('A-Level') ? 20 : 15);
  });
});
