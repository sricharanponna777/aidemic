/** Private bucket: handwriting is personal data, and often a child's. */
export const PAPER_SCANS_BUCKET = 'paper-scans';

/** Long enough to review a paper in one sitting, short enough to be worthless if leaked. */
export const SIGNED_URL_TTL_SECONDS = 60 * 30;

/** Room for the longest mock: a 100-mark science paper prints on about 16 pages with its
 *  answer lines, and a custom mock of 210 marks on more than 30. */
export const MAX_PAPER_PAGES = 40;

/** Where a printed paper is opened: a mock's sheet under Mocks, any other paper under Smart
 *  Practice, so the sidebar and breadcrumb stay on the section the paper belongs to. */
export function paperPath(paperId: string, isMock: boolean): string {
  return (isMock ? '/dashboard/mocks/paper/' : '/dashboard/ai-questions/paper/') + paperId;
}

/** Ruled lines printed under a written question of 0 to 6 marks. */
const SHORT_ANSWER_LINES = [0, 2, 3, 6, 10, 12, 16];

/** Ruled lines printed under a written question. Past 6 marks each mark adds at least four
 *  more, and slightly more than the mark before it: 8 marks get 24, 20 get 77, 40 get 181. */
export const answerLineCount = (marks: number) => {
  const extra = marks - 6;
  return extra <= 0 ? SHORT_ANSWER_LINES[marks] : Math.round(16 + 4 * extra + 0.025 * extra * extra);
};
