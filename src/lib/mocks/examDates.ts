/**
 * The real exam date of every paper of every course with a full mock (realPapers.ts), for the
 * June 2027 series, read on 23 December 2026 from the boards' published timetables:
 *
 * - AQA, Exam timetable May/June 2027: GCSE, AQA Certificates, ELC and Projects (version 1.3)
 * - AQA, Exam timetable May/June 2027: AS, A-level, Applied General, Level 3 Certificates (version 1.2)
 * - Pearson Edexcel GCSE, Summer 2027 Examination Timetable (FINAL)
 * - Pearson Edexcel GCE, Summer 2027 Examination Timetable (FINAL)
 * - OCR, GCSE (9-1) and Cambridge Nationals Final Examination Timetable June 2027
 * - OCR, AS and A Level, FSMQ and Level 3 Certificate Core Maths Final Examination Timetable June 2027
 *
 * One `[component code, date, session]` per paper, in the course's REAL_PAPERS order. The code is the
 * Higher tier's where the tiers differ (both tiers always sit together) and the first
 * option's where a paper is sat as one of several options, all on the same day. They are
 * used, locked, in two places: a subject the student sits in this series (`exam_series` on
 * student_subjects) shows them on Subjects and counts down to them on the planner
 * (`timetabledPapers`), and a Final Mock takes them instead of asking (`officialDates`).
 * Replace the table for the next series once its timetables are out: until then those
 * students type their own dates, as before.
 *
 * A language's GCSE papers carry their real paper number as a fourth element, because its
 * Speaking paper (AQA's Paper 2, Edexcel's Paper 1) is not in REAL_PAPERS: it is examined by the
 * student's teacher in a window, with no date in the timetable, so it keeps the student's own.
 */
import type { SubjectPaper } from '@/lib/examPapers';

export const EXAM_SERIES = 'June 2027';
/** The series a student can say they sit a subject in: this table's, or the one after it. */
export const SERIES_OPTIONS = [EXAM_SERIES, 'June ' + (Number(EXAM_SERIES.slice(-4)) + 1)];

export const EXAM_DATES: Record<string, [code: string, date: string, session: 'am' | 'pm', paper?: number][]> = {
  'AQA GCSE Biology': [['8461/1H', '2027-05-11', 'am'], ['8461/2H', '2027-06-10', 'am']],
  'AQA GCSE Chemistry': [['8462/1H', '2027-05-17', 'am'], ['8462/2H', '2027-06-15', 'am']],
  'AQA GCSE Physics': [['8463/1H', '2027-05-25', 'am'], ['8463/2H', '2027-06-18', 'am']],
  'AQA GCSE Combined Science: Trilogy (Biology)': [['8464/B/1H', '2027-05-11', 'am'], ['8464/B/2H', '2027-06-10', 'am']],
  'AQA GCSE Combined Science: Trilogy (Chemistry)': [['8464/C/1H', '2027-05-17', 'am'], ['8464/C/2H', '2027-06-15', 'am']],
  'AQA GCSE Combined Science: Trilogy (Physics)': [['8464/P/1H', '2027-05-25', 'am'], ['8464/P/2H', '2027-06-18', 'am']],
  'AQA GCSE Mathematics': [['8300/1H', '2027-05-14', 'am'], ['8300/2H', '2027-05-27', 'am'], ['8300/3H', '2027-06-14', 'am']],
  'AQA GCSE English Language': [['8700/1', '2027-05-24', 'am'], ['8700/2', '2027-06-08', 'am']],
  'AQA GCSE English Literature': [['8702/1', '2027-05-12', 'am'], ['8702/2', '2027-05-19', 'am']],
  'AQA GCSE History': [['8145/1A/A', '2027-05-20', 'am'], ['8145/2B/A', '2027-05-28', 'am']],
  'AQA GCSE Geography': [['8035/1', '2027-05-18', 'am'], ['8035/2', '2027-05-26', 'pm'], ['8035/3', '2027-06-10', 'pm']],
  'AQA GCSE Economics': [['8136/1', '2027-05-13', 'pm'], ['8136/2', '2027-05-25', 'pm']],
  'AQA GCSE Psychology': [['8182/1', '2027-05-10', 'pm'], ['8182/2', '2027-05-17', 'pm']],
  'AQA GCSE Business': [['8132/1', '2027-05-12', 'pm'], ['8132/2', '2027-05-21', 'pm']],
  'AQA GCSE Computer Science': [['8525/1A', '2027-05-10', 'am'], ['8525/2', '2027-05-19', 'pm']],
  'AQA A-Level Biology': [['7402/1', '2027-06-07', 'pm'], ['7402/2', '2027-06-14', 'pm'], ['7402/3', '2027-06-18', 'am']],
  'AQA A-Level Chemistry': [['7405/1', '2027-05-28', 'am'], ['7405/2', '2027-06-10', 'am'], ['7405/3', '2027-06-17', 'am']],
  'AQA A-Level Physics': [['7408/1', '2027-05-21', 'am'], ['7408/2', '2027-05-27', 'pm'], ['7408/3', '2027-06-08', 'am']],
  'AQA A-Level Mathematics': [['7357/1', '2027-05-26', 'pm'], ['7357/2', '2027-06-09', 'pm'], ['7357/3', '2027-06-16', 'pm']],
  'AQA A-Level English Language': [['7702/1', '2027-05-10', 'am'], ['7702/2', '2027-05-17', 'am']],
  'AQA A-Level History': [['7042/1A', '2027-05-19', 'pm'], ['7042/2A', '2027-05-26', 'am']],
  'AQA A-Level Geography': [['7037/1', '2027-05-11', 'am'], ['7037/2', '2027-05-20', 'pm']],
  'AQA A-Level Economics': [['7136/1', '2027-05-10', 'am'], ['7136/2', '2027-05-17', 'pm'], ['7136/3', '2027-06-07', 'am']],
  'AQA A-Level Business': [['7132/1', '2027-05-13', 'pm'], ['7132/2', '2027-05-19', 'am'], ['7132/3', '2027-06-08', 'pm']],
  'AQA A-Level Computer Science': [['7517/1A', '2027-06-07', 'pm'], ['7517/2', '2027-06-15', 'am']],
  'AQA A-Level Psychology': [['7182/1', '2027-05-18', 'am'], ['7182/2', '2027-05-25', 'am'], ['7182/3', '2027-06-09', 'am']],
  'AQA A-Level English Literature A': [['7712/1', '2027-05-13', 'am'], ['7712/2A', '2027-05-20', 'am']],
  'AQA A-Level English Literature B': [['7717/1A', '2027-05-13', 'am'], ['7717/2A', '2027-05-20', 'am']],
  'Edexcel GCSE Mathematics': [['1MA1 1H', '2027-05-14', 'am'], ['1MA1 2H', '2027-05-27', 'am'], ['1MA1 3H', '2027-06-14', 'am']],
  'OCR GCSE Mathematics': [['J560/04', '2027-05-14', 'am'], ['J560/05', '2027-05-27', 'am'], ['J560/06', '2027-06-14', 'am']],
  'Edexcel A-Level Mathematics': [['9MA0 01', '2027-05-26', 'pm'], ['9MA0 02', '2027-06-09', 'pm'], ['9MA0 03', '2027-06-16', 'pm']],
  'OCR A-Level Mathematics A': [['H240/01', '2027-05-26', 'pm'], ['H240/02', '2027-06-09', 'pm'], ['H240/03', '2027-06-16', 'pm']],
  'OCR A-Level Mathematics B (MEI)': [['H640/01', '2027-05-26', 'pm'], ['H640/02', '2027-06-09', 'pm'], ['H640/03', '2027-06-16', 'pm']],
  'Edexcel GCSE Biology': [['1BI0 1H', '2027-05-11', 'am'], ['1BI0 2H', '2027-06-10', 'am']],
  'Edexcel GCSE Chemistry': [['1CH0 1H', '2027-05-17', 'am'], ['1CH0 2H', '2027-06-15', 'am']],
  'Edexcel GCSE Physics': [['1PH0 1H', '2027-05-25', 'am'], ['1PH0 2H', '2027-06-18', 'am']],
  'Edexcel GCSE Combined Science (Biology)': [['1SC0 1BH', '2027-05-11', 'am'], ['1SC0 2BH', '2027-06-10', 'am']],
  'Edexcel GCSE Combined Science (Chemistry)': [['1SC0 1CH', '2027-05-17', 'am'], ['1SC0 2CH', '2027-06-15', 'am']],
  'Edexcel GCSE Combined Science (Physics)': [['1SC0 1PH', '2027-05-25', 'am'], ['1SC0 2PH', '2027-06-18', 'am']],
  'Edexcel GCSE Geography A': [['1GA0 01', '2027-05-18', 'am'], ['1GA0 02', '2027-05-26', 'pm'], ['1GA0 03', '2027-06-10', 'pm']],
  'Edexcel GCSE Geography B': [['1GB0 01', '2027-05-18', 'am'], ['1GB0 02', '2027-05-26', 'pm'], ['1GB0 03', '2027-06-10', 'pm']],
  'Edexcel GCSE Psychology': [['1PS0 01', '2027-05-10', 'pm'], ['1PS0 02', '2027-05-17', 'pm']],
  'Edexcel GCSE Business': [['1BS0 01', '2027-05-12', 'pm'], ['1BS0 02', '2027-05-21', 'pm']],
  'Edexcel GCSE Computer Science': [['1CP2 01', '2027-05-10', 'am'], ['1CP2 02', '2027-05-19', 'pm']],
  'Edexcel GCSE History': [['1HI0 10-13', '2027-05-20', 'am'], ['1HI0 2A-2W', '2027-05-28', 'am'], ['1HI0 30-33', '2027-06-09', 'pm']],
  'Edexcel GCSE English Literature': [['1ET0 01', '2027-05-12', 'am'], ['1ET0 02', '2027-05-19', 'am']],
  'Edexcel A-Level Biology A': [['9BN0 01', '2027-06-07', 'pm'], ['9BN0 02', '2027-06-14', 'pm'], ['9BN0 03', '2027-06-18', 'am']],
  'Edexcel A-Level Biology B': [['9BI0 01', '2027-06-07', 'pm'], ['9BI0 02', '2027-06-14', 'pm'], ['9BI0 03', '2027-06-18', 'am']],
  'Edexcel A-Level Chemistry': [['9CH0 01', '2027-05-28', 'am'], ['9CH0 02', '2027-06-10', 'am'], ['9CH0 03', '2027-06-17', 'am']],
  'Edexcel A-Level Physics': [['9PH0 01', '2027-05-21', 'am'], ['9PH0 02', '2027-05-27', 'pm'], ['9PH0 03', '2027-06-08', 'am']],
  'Edexcel A-Level Geography': [['9GE0 01', '2027-05-11', 'am'], ['9GE0 02', '2027-05-20', 'pm'], ['9GE0 03', '2027-06-10', 'pm']],
  'Edexcel A-Level Economics A': [['9EC0 01', '2027-05-10', 'am'], ['9EC0 02', '2027-05-17', 'pm'], ['9EC0 03', '2027-06-07', 'am']],
  'Edexcel A-Level Economics B': [['9EB0 01', '2027-05-10', 'am'], ['9EB0 02', '2027-05-17', 'pm'], ['9EB0 03', '2027-06-07', 'am']],
  'Edexcel A-Level Psychology': [['9PS0 01', '2027-05-18', 'am'], ['9PS0 02', '2027-05-25', 'am'], ['9PS0 03', '2027-06-09', 'am']],
  'Edexcel A-Level Business': [['9BS0 01', '2027-05-13', 'pm'], ['9BS0 02', '2027-05-19', 'am'], ['9BS0 03', '2027-06-08', 'pm']],
  'Edexcel A-Level English Literature': [['9ET0 01', '2027-05-13', 'am'], ['9ET0 02', '2027-05-20', 'am'], ['9ET0 03', '2027-05-28', 'am']],
  'Edexcel A-Level History': [['9HI0 1A-1H', '2027-05-19', 'pm'], ['9HI0 2A-2H', '2027-05-26', 'am'], ['9HI0 30-39', '2027-06-14', 'am']],
  'OCR GCSE Biology A (Gateway Science)': [['J247/03', '2027-05-11', 'am'], ['J247/04', '2027-06-10', 'am']],
  'OCR GCSE Chemistry A (Gateway Science)': [['J248/03', '2027-05-17', 'am'], ['J248/04', '2027-06-15', 'am']],
  'OCR GCSE Physics A (Gateway Science)': [['J249/03', '2027-05-25', 'am'], ['J249/04', '2027-06-18', 'am']],
  'OCR GCSE Biology B (Twenty First Century Science)': [['J257/03', '2027-05-11', 'am'], ['J257/04', '2027-06-10', 'am']],
  'OCR GCSE Chemistry B (Twenty First Century Science)': [['J258/03', '2027-05-17', 'am'], ['J258/04', '2027-06-15', 'am']],
  'OCR GCSE Physics B (Twenty First Century Science)': [['J259/03', '2027-05-25', 'am'], ['J259/04', '2027-06-18', 'am']],
  'OCR GCSE Combined Science A: Gateway Science (Biology)': [['J250/07', '2027-05-11', 'am'], ['J250/08', '2027-06-10', 'am']],
  'OCR GCSE Combined Science A: Gateway Science (Chemistry)': [['J250/09', '2027-05-17', 'am'], ['J250/10', '2027-06-15', 'am']],
  'OCR GCSE Combined Science A: Gateway Science (Physics)': [['J250/11', '2027-05-25', 'am'], ['J250/12', '2027-06-18', 'am']],
  'OCR GCSE Combined Science B: Twenty First Century Science (Biology)': [['J260/05', '2027-05-11', 'am'], ['J260/08', '2027-06-10', 'am']],
  'OCR GCSE Combined Science B: Twenty First Century Science (Chemistry)': [['J260/06', '2027-05-17', 'am'], ['J260/08', '2027-06-10', 'am']],
  'OCR GCSE Combined Science B: Twenty First Century Science (Physics)': [['J260/07', '2027-05-25', 'am'], ['J260/08', '2027-06-10', 'am']],
  'OCR GCSE Geography A': [['J383/01', '2027-05-18', 'am'], ['J383/02', '2027-05-26', 'pm'], ['J383/03', '2027-06-10', 'pm']],
  'OCR GCSE Geography B': [['J384/01', '2027-05-18', 'am'], ['J384/02', '2027-05-26', 'pm'], ['J384/03', '2027-06-10', 'pm']],
  'OCR GCSE Psychology': [['J203/01', '2027-05-10', 'pm'], ['J203/02', '2027-05-17', 'pm']],
  'OCR GCSE Business': [['J204/01', '2027-05-12', 'pm'], ['J204/02', '2027-05-21', 'pm']],
  'OCR GCSE Computer Science': [['J277/01', '2027-05-10', 'am'], ['J277/02', '2027-05-19', 'pm']],
  'OCR GCSE English Literature': [['J352/01', '2027-05-12', 'am'], ['J352/02', '2027-05-19', 'am']],
  'OCR A-Level Biology A': [['H420/01', '2027-06-07', 'pm'], ['H420/02', '2027-06-14', 'pm'], ['H420/03', '2027-06-18', 'am']],
  'OCR A-Level Chemistry A': [['H432/01', '2027-05-28', 'am'], ['H432/02', '2027-06-10', 'am'], ['H432/03', '2027-06-17', 'am']],
  'OCR A-Level Chemistry B (Salters)': [['H433/01', '2027-05-28', 'am'], ['H433/02', '2027-06-10', 'am'], ['H433/03', '2027-06-17', 'am']],
  'OCR A-Level Physics A': [['H556/01', '2027-05-21', 'am'], ['H556/02', '2027-05-27', 'pm'], ['H556/03', '2027-06-08', 'am']],
  'OCR A-Level Physics B (Advancing Physics)': [['H557/01', '2027-05-21', 'am'], ['H557/02', '2027-05-27', 'pm'], ['H557/03', '2027-06-08', 'am']],
  'OCR A-Level Geography': [['H481/01', '2027-05-11', 'am'], ['H481/02', '2027-05-20', 'pm'], ['H481/03', '2027-06-10', 'pm']],
  'OCR A-Level Economics': [['H460/01', '2027-05-10', 'am'], ['H460/02', '2027-05-17', 'pm'], ['H460/03', '2027-06-07', 'am']],
  'OCR A-Level Psychology': [['H567/01', '2027-05-18', 'am'], ['H567/02', '2027-05-25', 'am'], ['H567/03', '2027-06-09', 'am']],
  'OCR A-Level Business': [['H431/01', '2027-05-13', 'pm'], ['H431/02', '2027-05-19', 'am'], ['H431/03', '2027-06-08', 'pm']],
  'OCR A-Level Computer Science': [['H446/01', '2027-06-07', 'pm'], ['H446/02', '2027-06-15', 'am']],
  'OCR A-Level Biology B (Advancing Biology)': [['H422/01', '2027-06-07', 'pm'], ['H422/02', '2027-06-14', 'pm'], ['H422/03', '2027-06-18', 'am']],
  'OCR GCSE History A (Explaining the Modern World)': [['J410/01-07', '2027-05-20', 'am'], ['J410/08-10', '2027-05-28', 'am'], ['J410/11-13', '2027-06-09', 'pm']],
  'OCR GCSE History B (Schools History Project)': [['J411/11-19', '2027-05-28', 'am'], ['J411/21', '2027-05-20', 'am'], ['J411/31-39', '2027-06-09', 'pm']],
  'OCR A-Level History': [['Y101-Y113', '2027-05-26', 'am'], ['Y201-Y224', '2027-06-14', 'am'], ['Y301-Y321', '2027-05-19', 'pm']],
  'OCR A-Level English Literature': [['H472/01', '2027-05-13', 'am'], ['H472/02', '2027-05-20', 'am']],
  'AQA GCSE French': [['8652/LH', '2027-05-26', 'am', 1], ['8652/RH', '2027-05-26', 'am', 3], ['8652/WH', '2027-06-08', 'pm', 4]],
  'AQA GCSE German': [['8662/LH', '2027-05-10', 'pm', 1], ['8662/RH', '2027-05-10', 'pm', 3], ['8662/WH', '2027-05-18', 'pm', 4]],
  'AQA GCSE Spanish': [['8692/LH', '2027-06-09', 'am', 1], ['8692/RH', '2027-06-09', 'am', 3], ['8692/WH', '2027-06-16', 'pm', 4]],
  'Edexcel GCSE French': [['1FR1 2H', '2027-05-26', 'am', 2], ['1FR1 3H', '2027-06-08', 'pm', 3], ['1FR1 4H', '2027-06-14', 'pm', 4]],
  'Edexcel GCSE German': [['1GN1 2H', '2027-05-10', 'pm', 2], ['1GN1 3H', '2027-05-18', 'pm', 3], ['1GN1 4H', '2027-05-20', 'pm', 4]],
  'Edexcel GCSE Spanish': [['1SP1 2H', '2027-06-09', 'am', 2], ['1SP1 3H', '2027-06-16', 'pm', 3], ['1SP1 4H', '2027-06-17', 'pm', 4]],
  'AQA A-Level French': [['7652/1', '2027-06-07', 'am'], ['7652/2', '2027-06-15', 'am']],
  'AQA A-Level German': [['7662/1', '2027-05-19', 'am'], ['7662/2', '2027-05-26', 'am']],
  'AQA A-Level Spanish': [['7692/1', '2027-05-27', 'am'], ['7692/2', '2027-06-08', 'pm']],
  'Edexcel A-Level French': [['9FR0 01', '2027-06-07', 'am'], ['9FR0 02', '2027-06-15', 'am']],
  'Edexcel A-Level German': [['9GN0 01', '2027-05-19', 'am'], ['9GN0 02', '2027-05-26', 'am']],
  'Edexcel A-Level Spanish': [['9SP0 01', '2027-05-27', 'am'], ['9SP0 02', '2027-06-08', 'pm']],
};

/** A subject's papers by paper number, with their real dates and sessions, when the student
 *  sits it in this table's series; null otherwise, so the student's own dates apply. */
export function timetabledPapers(specName: string, sitting: string | null | undefined): SubjectPaper[] | null {
  if (!EXAM_DATES[specName] || sitting !== EXAM_SERIES) return null;
  return coursePapers(specName);
}

/** Every paper of a course in this table's series, whoever sits it: the planner's calendar
 *  shows the whole timetable. */
export function coursePapers(specName: string): (SubjectPaper & { examDate: string })[] {
  return (EXAM_DATES[specName] ?? []).map(([, date, session, paper], i) => ({
    paperNumber: paper ?? i + 1,
    examDate: date,
    session: session === 'am' ? 'morning' : 'afternoon',
  }));
}

/** A course's real exam dates for a Final Mock, one per REAL_PAPERS paper, while its series is
 *  still to come: null once its first paper is before `today`, or for a course the table lacks. */
export function officialDates(specName: string, today: string): string[] | null {
  const papers = EXAM_DATES[specName];
  if (!papers || papers.some(([, date]) => date < today)) return null;
  return papers.map(([, date]) => date);
}
