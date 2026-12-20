/** Check the common generation/marking request envelope before metering AI calls.
 * Nested question, transcript and answer structures are normalised by their handlers. */
export async function readExamBody(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (!text || text.length > 2_000_000) return null;
  let value: unknown;
  try {
    value = JSON.parse(text, (_, v: unknown) => {
      if (typeof v === 'string' && (v.includes('\0') || /[\uD800-\uDFFF]/u.test(v))) throw new Error('Invalid text');
      return v;
    });
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  const fields = [
    'subject', 'examType', 'examBoard', 'specification', 'topic', 'subtopic', 'learningObjective',
    'prompt', 'paper', 'figureUrl', 'sourceMaterial', 'assignmentId', 'paperId', 'mockId', 'mockPaperId', 'runId',
  ];
  if (fields.some((key) => body[key] != null && typeof body[key] !== 'string')) return null;
  return body;
}
