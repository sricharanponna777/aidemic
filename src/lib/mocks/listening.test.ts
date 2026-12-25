import { describe, expect, it } from 'vitest';
import { coerceItems, coerceSentences, dictationQuestion, gapped, sections } from './listening';

const item = {
  turns: [
    { speaker: 'A', text: 'Salut Lucie, tu as passé un bon week-end ?' },
    { speaker: 'B', text: 'Oui, samedi je suis allée au cinéma avec mon frère, et dimanche j’ai fait mes devoirs.' },
  ],
  question: 'You hear Lucie talking about her weekend. What did she do on Saturday, and with whom? (2 marks)',
  markScheme: ['Went to the cinema', 'With her brother'],
  modelAnswer: 'She went to the cinema with her brother.',
  commandWord: 'What',
  skillsAssessed: ['Listening for detail'],
};

describe('listening sections', () => {
  it('keeps a recording the marker can mark against, and refuses one it cannot', () => {
    const [kept] = coerceItems({ items: [item] }, 1)!;
    expect(kept.turns.map((t) => t.speaker)).toEqual(['A', 'B']);
    expect(kept.markScheme).toHaveLength(2);
    expect(coerceItems({ items: [{ ...item, difficulty: 'Hard' }] }, 1)?.[0].said).toMatchObject({ difficulty: 'Hard' });
    expect(coerceItems({ items: [item] }, 2)).toBeNull();
    expect(coerceItems({ items: [{ ...item, markScheme: [] }] }, 1)).toBeNull();
    expect(coerceItems({ items: [{ ...item, turns: [{ speaker: 'A', text: 'Bonjour.' }] }] }, 1)).toBeNull();
    // An unknown speaker is the first voice, never a dropped line.
    expect(coerceItems({ items: [{ ...item, turns: [{ ...item.turns[1], speaker: 'C' }] }] }, 1)?.[0].turns[0].speaker).toBe('A');
  });

  it('prints a dictation’s gap where its word was, and only a word the sentence has', () => {
    expect(gapped({ text: 'Je vais au parc.', gap: 'vais' })).toBe('Je ________ au parc.');
    expect(gapped({ text: 'Il fait beau.', gap: 'beau' })).toBe('Il fait ________.');
    const raw = { sentences: [{ text: 'Je vais au parc.', gap: 'vais' }, { text: 'Nous mangeons une pomme.' }] };
    expect(coerceSentences(raw, 2, 1)).toEqual([
      { text: 'Je vais au parc.', gap: 'vais' },
      { text: 'Nous mangeons une pomme.', gap: '' },
    ]);
    expect(coerceSentences({ sentences: [{ text: 'Je vais au parc.', gap: 'cinéma' }, raw.sentences[1]] }, 2, 1)).toBeNull();
    expect(coerceSentences(raw, 3, 1)).toBeNull();
  });

  it('reads a sentence in short sections, never leaving one word on its own', () => {
    expect(sections('Je vais au cinéma avec mes amis')).toEqual(['Je vais au', 'cinéma avec mes amis']);
    expect(sections('Ich spiele gern Fußball mit Freunden')).toEqual(['Ich spiele gern', 'Fußball mit Freunden']);
    expect(sections('Hola')).toEqual(['Hola']);
  });

  it('sets a dictation as its board does, with the sentences as the answer', () => {
    const sentences = [
      { text: 'Je vais au parc.', gap: 'vais' },
      { text: 'Nous mangeons une pomme.', gap: '' },
    ];
    const aqa = dictationQuestion('French', sentences, { sentences: 2, chunked: true }, 8);
    expect(aqa.question).toContain('in short sections');
    expect(aqa.transcript).toBe('1. Je vais au parc.\n2. Nous mangeons une pomme.');
    expect(aqa.markScheme.slice(0, 2)).toEqual(['1. Je vais au parc.', '2. Nous mangeons une pomme.']);
    const edexcel = dictationQuestion('French', sentences, { sentences: 2, gaps: 1 }, 10);
    expect(edexcel.question).toContain('three times');
    expect(edexcel.question).toContain('1. Je ________ au parc.');
    expect(edexcel.question).toContain('2. (the whole sentence)');
    expect(edexcel.markScheme.slice(0, 2)).toEqual(['1. vais', '2. Nous mangeons une pomme.']);
  });
});
