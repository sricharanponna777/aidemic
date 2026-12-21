/** Academic years as "2026/27". A UK school year starts on 1 September. */

export const academicYearStarting = (startYear: number) =>
  `${startYear}/${String((startYear + 1) % 100).padStart(2, '0')}`;

/** An unparseable date falls back to today rather than producing "NaN/NaN". */
const validDate = (date: Date) => (Number.isNaN(date.getTime()) ? new Date() : date);

/** The academic year `date` falls in: September onwards belongs to the year starting then. */
export const currentAcademicYear = (date: Date = new Date()) => {
  const d = validDate(date);
  return academicYearStarting(d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1);
};

/** Last year, this year and next year, oldest first, worked out from `date`. */
export const academicYearOptions = (date: Date = new Date()) => {
  const d = validDate(date);
  const start = d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1;
  return [start - 1, start, start + 1].map(academicYearStarting);
};
