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
 * One `[component code, date]` per paper, in the course's REAL_PAPERS order. The code is the
 * Higher tier's where the tiers differ (both tiers always sit together) and the first
 * option's where a paper is sat as one of several options, all on the same day. A Final Mock
 * takes these dates instead of asking for them (`officialDates`). Replace the table for the
 * next series once its timetables are out: until then a Final Mock asks for its dates.
 */
export const EXAM_SERIES = 'June 2027';

export const EXAM_DATES: Record<string, [code: string, date: string][]> = {
  'AQA GCSE Biology': [['8461/1H', '2027-05-11'], ['8461/2H', '2027-06-10']],
  'AQA GCSE Chemistry': [['8462/1H', '2027-05-17'], ['8462/2H', '2027-06-15']],
  'AQA GCSE Physics': [['8463/1H', '2027-05-25'], ['8463/2H', '2027-06-18']],
  'AQA GCSE Combined Science: Trilogy (Biology)': [['8464/B/1H', '2027-05-11'], ['8464/B/2H', '2027-06-10']],
  'AQA GCSE Combined Science: Trilogy (Chemistry)': [['8464/C/1H', '2027-05-17'], ['8464/C/2H', '2027-06-15']],
  'AQA GCSE Combined Science: Trilogy (Physics)': [['8464/P/1H', '2027-05-25'], ['8464/P/2H', '2027-06-18']],
  'AQA GCSE Mathematics': [['8300/1H', '2027-05-14'], ['8300/2H', '2027-05-27'], ['8300/3H', '2027-06-14']],
  'AQA GCSE English Language': [['8700/1', '2027-05-24'], ['8700/2', '2027-06-08']],
  'AQA GCSE English Literature': [['8702/1', '2027-05-12'], ['8702/2', '2027-05-19']],
  'AQA GCSE History': [['8145/1A/A', '2027-05-20'], ['8145/2B/A', '2027-05-28']],
  'AQA GCSE Geography': [['8035/1', '2027-05-18'], ['8035/2', '2027-05-26'], ['8035/3', '2027-06-10']],
  'AQA GCSE Economics': [['8136/1', '2027-05-13'], ['8136/2', '2027-05-25']],
  'AQA GCSE Psychology': [['8182/1', '2027-05-10'], ['8182/2', '2027-05-17']],
  'AQA GCSE Business': [['8132/1', '2027-05-12'], ['8132/2', '2027-05-21']],
  'AQA GCSE Computer Science': [['8525/1A', '2027-05-10'], ['8525/2', '2027-05-19']],
  'AQA A-Level Biology': [['7402/1', '2027-06-07'], ['7402/2', '2027-06-14'], ['7402/3', '2027-06-18']],
  'AQA A-Level Chemistry': [['7405/1', '2027-05-28'], ['7405/2', '2027-06-10'], ['7405/3', '2027-06-17']],
  'AQA A-Level Physics': [['7408/1', '2027-05-21'], ['7408/2', '2027-05-27'], ['7408/3', '2027-06-08']],
  'AQA A-Level Mathematics': [['7357/1', '2027-05-26'], ['7357/2', '2027-06-09'], ['7357/3', '2027-06-16']],
  'AQA A-Level English Language': [['7702/1', '2027-05-10'], ['7702/2', '2027-05-17']],
  'AQA A-Level History': [['7042/1A', '2027-05-19'], ['7042/2A', '2027-05-26']],
  'AQA A-Level Geography': [['7037/1', '2027-05-11'], ['7037/2', '2027-05-20']],
  'AQA A-Level Economics': [['7136/1', '2027-05-10'], ['7136/2', '2027-05-17'], ['7136/3', '2027-06-07']],
  'AQA A-Level Business': [['7132/1', '2027-05-13'], ['7132/2', '2027-05-19'], ['7132/3', '2027-06-08']],
  'AQA A-Level Computer Science': [['7517/1A', '2027-06-07'], ['7517/2', '2027-06-15']],
  'AQA A-Level Psychology': [['7182/1', '2027-05-18'], ['7182/2', '2027-05-25'], ['7182/3', '2027-06-09']],
  'AQA A-Level English Literature A': [['7712/1', '2027-05-13'], ['7712/2A', '2027-05-20']],
  'AQA A-Level English Literature B': [['7717/1A', '2027-05-13'], ['7717/2A', '2027-05-20']],
  'Edexcel GCSE Mathematics': [['1MA1 1H', '2027-05-14'], ['1MA1 2H', '2027-05-27'], ['1MA1 3H', '2027-06-14']],
  'OCR GCSE Mathematics': [['J560/04', '2027-05-14'], ['J560/05', '2027-05-27'], ['J560/06', '2027-06-14']],
  'Edexcel A-Level Mathematics': [['9MA0 01', '2027-05-26'], ['9MA0 02', '2027-06-09'], ['9MA0 03', '2027-06-16']],
  'OCR A-Level Mathematics A': [['H240/01', '2027-05-26'], ['H240/02', '2027-06-09'], ['H240/03', '2027-06-16']],
  'OCR A-Level Mathematics B (MEI)': [['H640/01', '2027-05-26'], ['H640/02', '2027-06-09'], ['H640/03', '2027-06-16']],
  'Edexcel GCSE Biology': [['1BI0 1H', '2027-05-11'], ['1BI0 2H', '2027-06-10']],
  'Edexcel GCSE Chemistry': [['1CH0 1H', '2027-05-17'], ['1CH0 2H', '2027-06-15']],
  'Edexcel GCSE Physics': [['1PH0 1H', '2027-05-25'], ['1PH0 2H', '2027-06-18']],
  'Edexcel GCSE Combined Science (Biology)': [['1SC0 1BH', '2027-05-11'], ['1SC0 2BH', '2027-06-10']],
  'Edexcel GCSE Combined Science (Chemistry)': [['1SC0 1CH', '2027-05-17'], ['1SC0 2CH', '2027-06-15']],
  'Edexcel GCSE Combined Science (Physics)': [['1SC0 1PH', '2027-05-25'], ['1SC0 2PH', '2027-06-18']],
  'Edexcel GCSE Geography A': [['1GA0 01', '2027-05-18'], ['1GA0 02', '2027-05-26'], ['1GA0 03', '2027-06-10']],
  'Edexcel GCSE Geography B': [['1GB0 01', '2027-05-18'], ['1GB0 02', '2027-05-26'], ['1GB0 03', '2027-06-10']],
  'Edexcel GCSE Psychology': [['1PS0 01', '2027-05-10'], ['1PS0 02', '2027-05-17']],
  'Edexcel GCSE Business': [['1BS0 01', '2027-05-12'], ['1BS0 02', '2027-05-21']],
  'Edexcel GCSE Computer Science': [['1CP2 01', '2027-05-10'], ['1CP2 02', '2027-05-19']],
  'Edexcel GCSE History': [['1HI0 10-13', '2027-05-20'], ['1HI0 2A-2W', '2027-05-28'], ['1HI0 30-33', '2027-06-09']],
  'Edexcel GCSE English Literature': [['1ET0 01', '2027-05-12'], ['1ET0 02', '2027-05-19']],
  'Edexcel A-Level Biology A': [['9BN0 01', '2027-06-07'], ['9BN0 02', '2027-06-14'], ['9BN0 03', '2027-06-18']],
  'Edexcel A-Level Biology B': [['9BI0 01', '2027-06-07'], ['9BI0 02', '2027-06-14'], ['9BI0 03', '2027-06-18']],
  'Edexcel A-Level Chemistry': [['9CH0 01', '2027-05-28'], ['9CH0 02', '2027-06-10'], ['9CH0 03', '2027-06-17']],
  'Edexcel A-Level Physics': [['9PH0 01', '2027-05-21'], ['9PH0 02', '2027-05-27'], ['9PH0 03', '2027-06-08']],
  'Edexcel A-Level Geography': [['9GE0 01', '2027-05-11'], ['9GE0 02', '2027-05-20'], ['9GE0 03', '2027-06-10']],
  'Edexcel A-Level Economics A': [['9EC0 01', '2027-05-10'], ['9EC0 02', '2027-05-17'], ['9EC0 03', '2027-06-07']],
  'Edexcel A-Level Economics B': [['9EB0 01', '2027-05-10'], ['9EB0 02', '2027-05-17'], ['9EB0 03', '2027-06-07']],
  'Edexcel A-Level Psychology': [['9PS0 01', '2027-05-18'], ['9PS0 02', '2027-05-25'], ['9PS0 03', '2027-06-09']],
  'Edexcel A-Level Business': [['9BS0 01', '2027-05-13'], ['9BS0 02', '2027-05-19'], ['9BS0 03', '2027-06-08']],
  'Edexcel A-Level English Literature': [['9ET0 01', '2027-05-13'], ['9ET0 02', '2027-05-20'], ['9ET0 03', '2027-05-28']],
  'Edexcel A-Level History': [['9HI0 1A-1H', '2027-05-19'], ['9HI0 2A-2H', '2027-05-26'], ['9HI0 30-39', '2027-06-14']],
  'OCR GCSE Biology A (Gateway Science)': [['J247/03', '2027-05-11'], ['J247/04', '2027-06-10']],
  'OCR GCSE Chemistry A (Gateway Science)': [['J248/03', '2027-05-17'], ['J248/04', '2027-06-15']],
  'OCR GCSE Physics A (Gateway Science)': [['J249/03', '2027-05-25'], ['J249/04', '2027-06-18']],
  'OCR GCSE Biology B (Twenty First Century Science)': [['J257/03', '2027-05-11'], ['J257/04', '2027-06-10']],
  'OCR GCSE Chemistry B (Twenty First Century Science)': [['J258/03', '2027-05-17'], ['J258/04', '2027-06-15']],
  'OCR GCSE Physics B (Twenty First Century Science)': [['J259/03', '2027-05-25'], ['J259/04', '2027-06-18']],
  'OCR GCSE Combined Science A: Gateway Science (Biology)': [['J250/07', '2027-05-11'], ['J250/08', '2027-06-10']],
  'OCR GCSE Combined Science A: Gateway Science (Chemistry)': [['J250/09', '2027-05-17'], ['J250/10', '2027-06-15']],
  'OCR GCSE Combined Science A: Gateway Science (Physics)': [['J250/11', '2027-05-25'], ['J250/12', '2027-06-18']],
  'OCR GCSE Combined Science B: Twenty First Century Science (Biology)': [['J260/05', '2027-05-11'], ['J260/08', '2027-06-10']],
  'OCR GCSE Combined Science B: Twenty First Century Science (Chemistry)': [['J260/06', '2027-05-17'], ['J260/08', '2027-06-10']],
  'OCR GCSE Combined Science B: Twenty First Century Science (Physics)': [['J260/07', '2027-05-25'], ['J260/08', '2027-06-10']],
  'OCR GCSE Geography A': [['J383/01', '2027-05-18'], ['J383/02', '2027-05-26'], ['J383/03', '2027-06-10']],
  'OCR GCSE Geography B': [['J384/01', '2027-05-18'], ['J384/02', '2027-05-26'], ['J384/03', '2027-06-10']],
  'OCR GCSE Psychology': [['J203/01', '2027-05-10'], ['J203/02', '2027-05-17']],
  'OCR GCSE Business': [['J204/01', '2027-05-12'], ['J204/02', '2027-05-21']],
  'OCR GCSE Computer Science': [['J277/01', '2027-05-10'], ['J277/02', '2027-05-19']],
  'OCR GCSE English Literature': [['J352/01', '2027-05-12'], ['J352/02', '2027-05-19']],
  'OCR A-Level Biology A': [['H420/01', '2027-06-07'], ['H420/02', '2027-06-14'], ['H420/03', '2027-06-18']],
  'OCR A-Level Chemistry A': [['H432/01', '2027-05-28'], ['H432/02', '2027-06-10'], ['H432/03', '2027-06-17']],
  'OCR A-Level Chemistry B (Salters)': [['H433/01', '2027-05-28'], ['H433/02', '2027-06-10'], ['H433/03', '2027-06-17']],
  'OCR A-Level Physics A': [['H556/01', '2027-05-21'], ['H556/02', '2027-05-27'], ['H556/03', '2027-06-08']],
  'OCR A-Level Physics B (Advancing Physics)': [['H557/01', '2027-05-21'], ['H557/02', '2027-05-27'], ['H557/03', '2027-06-08']],
  'OCR A-Level Geography': [['H481/01', '2027-05-11'], ['H481/02', '2027-05-20'], ['H481/03', '2027-06-10']],
  'OCR A-Level Economics': [['H460/01', '2027-05-10'], ['H460/02', '2027-05-17'], ['H460/03', '2027-06-07']],
  'OCR A-Level Psychology': [['H567/01', '2027-05-18'], ['H567/02', '2027-05-25'], ['H567/03', '2027-06-09']],
  'OCR A-Level Business': [['H431/01', '2027-05-13'], ['H431/02', '2027-05-19'], ['H431/03', '2027-06-08']],
  'OCR A-Level Computer Science': [['H446/01', '2027-06-07'], ['H446/02', '2027-06-15']],
  'OCR A-Level Biology B (Advancing Biology)': [['H422/01', '2027-06-07'], ['H422/02', '2027-06-14'], ['H422/03', '2027-06-18']],
  'OCR GCSE History A (Explaining the Modern World)': [['J410/01-07', '2027-05-20'], ['J410/08-10', '2027-05-28'], ['J410/11-13', '2027-06-09']],
  'OCR GCSE History B (Schools History Project)': [['J411/11-19', '2027-05-28'], ['J411/21', '2027-05-20'], ['J411/31-39', '2027-06-09']],
  'OCR A-Level History': [['Y101-Y113', '2027-05-26'], ['Y201-Y224', '2027-06-14'], ['Y301-Y321', '2027-05-19']],
  'OCR A-Level English Literature': [['H472/01', '2027-05-13'], ['H472/02', '2027-05-20']],
};

/** A course's real exam dates, one per REAL_PAPERS paper, while its series is still to come:
 *  null once its first paper is before `today`, or for a course the table lacks. */
export function officialDates(specName: string, today: string): string[] | null {
  const papers = EXAM_DATES[specName];
  if (!papers || papers.some(([, date]) => date < today)) return null;
  return papers.map(([, date]) => date);
}
