import documents from '@/lib/curriculum/specSections.json';

/**
 * The boards' own section numbering, read from their specification PDFs. Server-only by weight.
 * `specification_sections` holds the same rows; scripts/generate-spec-sections.ts writes both.
 */

/** Each course's references, by lower-cased form. Absent where its document numbers nothing. */
const REFERENCES = new Map<string, Map<string, string>>();
for (const { courses, sections } of documents) {
  if (!sections.length) continue;
  for (const course of courses) {
    // A combined science document can restart its numbering for each science (Edexcel's does).
    const science = /\((Biology|Chemistry|Physics)\)$/.exec(course)?.[1];
    const own = sections.filter(([, , part]) => !part || !science || part === science);
    REFERENCES.set(course, new Map(own.map(([reference]) => [reference.toLowerCase(), reference])));
  }
}

/** Each course's specification code, as printed on its document. */
export const DOCUMENT_CODES = new Map(documents.flatMap((d) => d.courses.map((course) => [course, d.code] as const)));

/**
 * The course's section a reference names, or '' when its specification has no such section. A
 * detail below the last numbered level ("3.1.2(a)") becomes its section, and Edexcel's science
 * suffix may be left off ("1.13" for "1.13B"). undefined where the course has no numbering here,
 * so there is nothing to check against. It proves the section exists, not that it is the right one.
 */
export function findSection(course: string, reference: string): string | undefined {
  const known = REFERENCES.get(course);
  if (!known) return undefined;
  const wanted = reference.toLowerCase().replace(/[.)]+$/, '');
  const exact = known.get(wanted) ?? ['b', 'c', 'p'].map((suffix) => known.get(wanted + suffix)).find(Boolean);
  if (exact) return exact;
  const parent = wanted.replace(/[).(]*[a-z]+$/, '');
  return parent === wanted ? '' : findSection(course, parent);
}
