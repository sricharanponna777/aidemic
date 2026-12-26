import { describe, expect, it } from 'vitest';
import documents from './specSections.json';
import { DOCUMENT_CODES, findSection } from './specSections';
import { specifications } from '@/lib/ai/subjectConfig';
import { EXAM_DATES } from '@/lib/mocks/examDates';

describe('board specification sections', () => {
  it('has a document for every GCSE and A-Level course, under the code its exams use', () => {
    const courses = ['aqa', 'edexcel', 'ocr'].flatMap((board) =>
      ['gcse', 'a-level'].flatMap((level) => Object.values(specifications[board]?.[level] ?? {}).flat().map((e) => e.name))
    );
    expect(courses.length).toBeGreaterThan(100);
    expect(courses.filter((name) => !DOCUMENT_CODES.has(name))).toEqual([]);
    const timetabled = Object.entries(EXAM_DATES).filter(([name]) => name !== 'OCR A-Level History');
    for (const [name, papers] of timetabled) expect([name, DOCUMENT_CODES.get(name)]).toEqual([name, papers[0][0].split(/[ /]/)[0]]);
  });

  it('lists each section once, with the link and version it came from', () => {
    for (const { code, url, version, sections } of documents) {
      expect(url).toMatch(/^https:\/\/.+\.pdf$/i);
      expect(version).toMatch(/^(Version|Issue) \d/);
      const keys = sections.map(([reference, , part]) => `${part ?? ''}|${reference}`);
      expect([code, new Set(keys).size]).toEqual([code, keys.length]);
    }
  });

  it('finds the section a reference names', () => {
    expect(findSection('AQA GCSE Biology', '4.1.1.5')).toBe('4.1.1.5');
    expect(findSection('AQA GCSE Biology', '4.1.1.5(a)')).toBe('4.1.1.5');
    expect(findSection('AQA GCSE Biology', '4.1.1.99')).toBe('');
    expect(findSection('OCR A-Level Mathematics A', '1.02B')).toBe('1.02b');
    expect(findSection('OCR A-Level Mathematics A', '1.02b(ii)')).toBe('1.02b');
    expect(findSection('Edexcel GCSE Biology', '1.13')).toBe('1.13B');
    // Edexcel numbers each science of Combined Science from 1; chemistry's topic 1 runs longest.
    expect(findSection('Edexcel GCSE Combined Science (Chemistry)', '1.50')).toBe('1.50');
    expect(findSection('Edexcel GCSE Combined Science (Biology)', '1.50')).toBe('');
    expect(findSection('JEE Main Physics', '1.1')).toBeUndefined();
  });
});
