import { describe, expect, it } from 'vitest';
import { labelledSubtopics, matchWeakSpot, placeSubtopic, type SpecTopic } from './weakSpot';

const topics: SpecTopic[] = [
  {
    name: 'Cell biology',
    subtopics: [
      { id: 'cells', name: 'Cell structure' },
      { id: 'transport', name: 'Transport in cells (diffusion, osmosis, active transport)' },
    ],
  },
  {
    name: 'Bioenergetics',
    subtopics: [
      { id: 'photo', name: 'Photosynthesis' },
      { id: 'resp', name: 'Respiration' },
    ],
  },
];

describe('placing a weak spot on the curriculum', () => {
  it('takes a tag that is already a subtopic or topic name as it is', () => {
    expect(matchWeakSpot(topics, 'photosynthesis', [])).toEqual({ topic: 'Bioenergetics', subtopic: 'Photosynthesis' });
    expect(matchWeakSpot(topics, 'Cell Biology', [])).toEqual({ topic: 'Cell biology', subtopic: null });
  });

  it("files a tag under the subtopic the student's own marked questions landed on", () => {
    const evidence = [
      { subtopicId: 'resp', text: 'Osmosis and ion movement' },
      { subtopicId: 'transport', text: 'osmosis and ion movement.' },
      { subtopicId: 'transport', text: 'Osmosis and ion movement' },
      { subtopicId: 'photo', text: 'Limiting factors' },
    ];
    expect(matchWeakSpot(topics, 'Osmosis and ion movement', evidence)).toEqual({
      topic: 'Cell biology',
      subtopic: 'Transport in cells (diffusion, osmosis, active transport)',
    });
    // A tie goes to the most recent, which comes first.
    expect(matchWeakSpot(topics, 'Osmosis and ion movement', evidence.slice(0, 2))?.subtopic).toBe('Respiration');
    // Evidence on a subtopic outside this specification is not a place in it.
    expect(matchWeakSpot(topics, 'Osmosis and ion movement', [{ subtopicId: 'elsewhere', text: 'Osmosis and ion movement' }])).toBeNull();
  });

  it('falls back to shared words, and gives up rather than guessing', () => {
    expect(matchWeakSpot(topics, 'Aerobic respiration in muscles', [])).toEqual({
      topic: 'Bioenergetics',
      subtopic: 'Respiration',
    });
    expect(matchWeakSpot(topics, 'Showing working in calculations', [])).toBeNull();
    expect(matchWeakSpot(topics, '  ', [])).toBeNull();
  });

  it('labels each candidate with its topic and places an id back onto real names', () => {
    expect(labelledSubtopics(topics)[2]).toEqual({ id: 'photo', name: 'Bioenergetics — Photosynthesis' });
    expect(placeSubtopic(topics, 'cells')).toEqual({ topic: 'Cell biology', subtopic: 'Cell structure' });
    expect(placeSubtopic(topics, 'missing')).toBeNull();
  });
});
