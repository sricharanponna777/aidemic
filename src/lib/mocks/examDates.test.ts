import { describe, expect, it } from 'vitest';
import type { UserSubject } from '@/lib/ai/subjectConfig';
import { getMajorTopicsForSubject } from '@/lib/ai/majorTopics';
import { EXAM_DATES, officialDates } from './examDates';
import { resolveFullMock } from './full';
import { scheduleDate } from './model';
import { REAL_PAPERS } from './realPapers';

describe('real exam dates', () => {
  it('dates every paper of every course with a full mock, and nothing else', () => {
    expect(Object.keys(EXAM_DATES).sort()).toEqual(Object.keys(REAL_PAPERS).sort());
    for (const [name, papers] of Object.entries(REAL_PAPERS)) expect(EXAM_DATES[name], name).toHaveLength(papers.length);
  });

  it('falls on a weekday of the June 2027 common timetable', () => {
    for (const [name, papers] of Object.entries(EXAM_DATES))
      for (const [code, date] of papers) {
        const label = `${name} ${code}`;
        expect(scheduleDate(date), label).toBe(date);
        // JCQ key dates: the first exam is on 10 May and the last on 22 June.
        expect(date >= '2027-05-10' && date <= '2027-06-22', label).toBe(true);
        expect([0, 6], label).not.toContain(new Date(date + 'T00:00:00Z').getUTCDay());
      }
  });

  it('is used only while the series is still to come', () => {
    expect(officialDates('AQA GCSE Biology', '2026-12-23')).toEqual(['2027-05-11', '2027-06-10']);
    expect(officialDates('AQA GCSE Biology', '2027-05-11')).toEqual(['2027-05-11', '2027-06-10']);
    expect(officialDates('AQA GCSE Biology', '2027-05-12')).toBeNull();
    expect(officialDates('Not a course', '2026-12-23')).toBeNull();
  });

  it('puts a full mock’s papers in exam-date order, since they are sat in order', () => {
    const course = {
      id: 'c',
      subject: 'history',
      exam_board: 'ocr',
      exam_type: 'gcse',
      spec_name: 'OCR GCSE History B (Schools History Project)',
    } as UserSubject;
    const topics = getMajorTopicsForSubject(course).map((name) => ({
      id: name,
      name,
      children: [{ id: name + '/0', name: 'Part' }],
    }));
    const before = resolveFullMock(course, topics, '2026-12-23');
    if (!('template' in before)) throw new Error(before.reason);
    // History Around Us (Paper 2) is sat on 20 May, before Paper 1 on 28 May.
    expect(before.template.papers.map((p) => [p.real, p.date])).toEqual([
      [1, '2027-05-20'],
      [0, '2027-05-28'],
      [2, '2027-06-09'],
    ]);
    const after = resolveFullMock(course, topics, '2027-07-01');
    if (!('template' in after)) throw new Error(after.reason);
    expect(after.template.papers.map((p) => [p.real, p.date])).toEqual([
      [0, undefined],
      [1, undefined],
      [2, undefined],
    ]);
  });
});
