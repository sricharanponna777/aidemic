import { describe, expect, it } from 'vitest';
import type { UserSubject } from '@/lib/ai/subjectConfig';
import { getMajorTopicsForSubject } from '@/lib/ai/majorTopics';
import { coursePapers, EXAM_DATES, EXAM_SERIES, officialDates, SERIES_OPTIONS, timetabledPapers } from './examDates';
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

  it('dates a subject\'s papers only when the student sits this series', () => {
    expect(timetabledPapers('OCR A-Level History', EXAM_SERIES)).toEqual([
      { paperNumber: 1, examDate: '2027-05-26', session: 'morning' },
      { paperNumber: 2, examDate: '2027-06-14', session: 'morning' },
      { paperNumber: 3, examDate: '2027-05-19', session: 'afternoon' },
    ]);
    expect(timetabledPapers('OCR A-Level History', 'June 2028')).toBeNull();
    expect(timetabledPapers('OCR A-Level History', null)).toBeNull();
    expect(timetabledPapers('Not a course', EXAM_SERIES)).toBeNull();
    // What the Subjects page offers is what student_subjects.exam_series accepts.
    expect(SERIES_OPTIONS).toEqual(['June 2027', 'June 2028']);
    for (const series of SERIES_OPTIONS) expect(series).toMatch(/^June 20[0-9]{2}$/);
  });

  it('lists a course\'s papers under their real paper numbers', () => {
    // A language's Speaking paper has no date, so its number is skipped.
    expect(coursePapers('AQA GCSE French').map((p) => p.paperNumber)).toEqual([1, 3, 4]);
    expect(coursePapers('Not a course')).toEqual([]);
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
    // A student who sits it in a later series is asked for dates, in paper order.
    const later = resolveFullMock({ ...course, exam_series: 'June 2028' }, topics, '2026-12-23');
    if (!('template' in later)) throw new Error(later.reason);
    expect(later.template.papers.map((p) => p.date)).toEqual([undefined, undefined, undefined]);
    const after = resolveFullMock(course, topics, '2027-07-01');
    if (!('template' in after)) throw new Error(after.reason);
    expect(after.template.papers.map((p) => [p.real, p.date])).toEqual([
      [0, undefined],
      [1, undefined],
      [2, undefined],
    ]);
  });
});
