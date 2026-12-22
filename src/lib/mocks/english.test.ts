import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSavedSpecEntry, type UserSubject } from '@/lib/ai/subjectConfig';
import { loadSetText } from '@/lib/setTexts';
import { generateMock } from './generate';
import { buildFullPaper, resolveFullMock } from './full';
import { AQA_ENGLISH_LANGUAGE_PAPERS, newPaper, type Topic } from './model';
import { pickPoems } from './english';

const queries = {
  select: () => queries,
  eq: () => queries,
  order: () => queries,
  limit: () => queries,
  ilike: () => queries,
  data: [],
};
const client = {
  from: () => queries,
  rpc: async () => ({ data: [{ allowed: true, current_count: 1 }] }),
} as unknown as SupabaseClient;

const course = (subject: string, spec_name: string, exam_board = 'aqa'): UserSubject =>
  ({ id: 'c', subject, exam_board, exam_type: 'gcse', spec_name }) as UserSubject;
/** A literature course's syllabus as courseTopics builds it: one topic per spec option. */
const optionTopics = (c: UserSubject): Topic[] =>
  (getSavedSpecEntry(c)?.options ?? []).map((name) => ({ id: 'spec/' + name, name, children: [] }));

type Call = { kind: 'window' | 'section'; system: string; user: string };
/** The provider: chooses lines 5-30 of any passage, and answers every section in its own format. */
function provider(window = '{"first": 5, "last": 30}') {
  vi.stubEnv('AI_BASE_URL', 'https://openrouter.ai/api/v1');
  vi.stubEnv('AI_API_KEY', 'test-key');
  vi.stubEnv('AI_MODEL', 'test-model');
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url, init) => {
      const { messages } = JSON.parse(init.body);
      const [system, user] = [String(messages[0].content), String(messages[1].content)];
      if (system.startsWith('You choose the extract')) {
        calls.push({ kind: 'window', system, user });
        return Response.json({ choices: [{ message: { content: window } }] });
      }
      calls.push({ kind: 'section', system, user });
      const plan = [...user.matchAll(/^(\d+)\. .+? \[(\d+) marks\]$/gm)];
      const questions = plan.map((match, i) => ({
        questionType: 'open',
        question: `Question ${i + 1} of this section, on the texts above.`,
        marks: Number(match[2]),
        commandWord: 'Explore',
        markScheme: ['Level 4: a critical, exploratory response.'],
        modelAnswer: 'A plan of a top-band answer.',
        skillsAssessed: ['AO2'],
      }));
      const sourceMaterial = user.includes('WRITE INTO sourceMaterial')
        ? '### Source A: The Lighthouse Keeper\n\n' + 'An original passage written for this paper. '.repeat(20)
        : '';
      return Response.json({ choices: [{ message: { content: JSON.stringify({ questions, sourceMaterial }) } }] });
    })
  );
  return calls;
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('English mock papers', () => {
  it('prints the real set-text extracts and writes each section to its real questions', async () => {
    const calls = provider();
    const literature = course('english literature', 'AQA GCSE English Literature');
    const topics = optionTopics(literature);
    const resolved = resolveFullMock(literature, topics);
    if (!('template' in resolved)) throw new Error(resolved.reason);
    const view = resolved.template.papers[0];
    const paper = buildFullPaper(view, topics, { shakespeare: ['spec/Macbeth'], novel: ['spec/A Christmas Carol'] })!;
    expect(paper).not.toBeNull();
    const run = await generateMock(client, 'student', literature, topics, paper, view);

    expect(run.questions.map((q) => [q.curriculumId, q.marks, q.questionType])).toEqual([
      ['spec/Macbeth', 34, 'open'],
      ['spec/A Christmas Carol', 30, 'open'],
    ]);
    // The model chose where each extract starts and ends, and wrote each section once.
    expect(calls.filter((c) => c.kind === 'window')).toHaveLength(2);
    const sections = calls.filter((c) => c.kind === 'section');
    expect(sections).toHaveLength(2);
    for (const section of sections) {
      expect(section.user).toContain('PRINTED ON THE PAPER');
      expect(section.user).toContain('Leave sourceMaterial as an empty string.');
      expect(section.user).not.toContain('Each question must be self-contained');
      // The real paper's own format replaces the practice set's length limits.
      expect(section.system).toContain('the plan of a top-band answer');
    }

    // Every printed line is Shakespeare's own, from the scene the heading names.
    const macbeth = await loadSetText('Macbeth');
    const heading = run.source.match(/### Macbeth: (Act \d+ Scene \d+)/);
    expect(heading).not.toBeNull();
    const scene = macbeth!.segments.find((s) => s.label === heading![1])! as { lines: string[] };
    const printed = run.source.split('### Macbeth: ' + heading![1])[1].split('\n## ')[0].split('### ')[0];
    const own = new Set(scene.lines.map((l) => l.trim()));
    const lines = printed.split('\n').map((l) => l.trim()).filter((l) => l && !/^\*\*.+\*\*$/.test(l) && !/^_.*_$|^\[_.*_\]$/.test(l));
    expect(lines.length).toBeGreaterThanOrEqual(15);
    for (const line of lines) expect(own.has(line), line).toBe(true);
    expect(run.source).toContain('## Section B · The 19th-century novel');
    expect(run.source).toMatch(/### A Christmas Carol: Stave/);
  });

  it('still prints an extract when the model’s choice is unusable', async () => {
    const calls = provider('not json');
    const literature = course('english literature', 'AQA GCSE English Literature');
    const topics = optionTopics(literature);
    const resolved = resolveFullMock(literature, topics);
    if (!('template' in resolved)) throw new Error(resolved.reason);
    const view = resolved.template.papers[0];
    const paper = buildFullPaper(view, topics, { shakespeare: ['spec/Romeo and Juliet'], novel: ['spec/Jane Eyre'] })!;
    const run = await generateMock(client, 'student', literature, topics, paper, view);
    expect(calls.filter((c) => c.kind === 'window')).toHaveLength(2);
    expect(run.source).toMatch(/### Romeo and Juliet: Act \d+ Scene \d+\n\n\S/);
    expect(run.source).toMatch(/### Jane Eyre: Chapter \d+/);
  });

  it('names a set text still in copyright instead of printing it', async () => {
    const calls = provider();
    const ocr = course('english literature', 'OCR GCSE English Literature', 'ocr');
    const topics = optionTopics(ocr);
    const resolved = resolveFullMock(ocr, topics);
    if (!('template' in resolved)) throw new Error(resolved.reason);
    const view = resolved.template.papers[0];
    const paper = buildFullPaper(view, topics, { modern: ['spec/An Inspector Calls'], novel: ['spec/Great Expectations'] })!;
    const run = await generateMock(client, 'student', ocr, topics, paper, view);
    expect(run.questions.map((q) => q.marks)).toEqual([20, 20, 40]);
    const modern = calls.find((c) => c.kind === 'section' && c.user.includes('An Inspector Calls'))!;
    expect(modern.user).toContain('An Inspector Calls is still in copyright');
    // Its unseen same-genre extract is written for the paper.
    expect(modern.user).toContain('WRITE INTO sourceMaterial');
    expect(run.source).not.toMatch(/### An Inspector Calls:/);
    expect(run.source).toMatch(/### Great Expectations: Chapter \d+/);
  });

  it('writes AQA English Language’s writing task after, and on, its sources', async () => {
    const calls = provider();
    const language = course('english language', 'AQA GCSE English Language');
    const paper = { ...newPaper(1, language), selected: ['aqa-2'] };
    const run = await generateMock(client, 'student', language, AQA_ENGLISH_LANGUAGE_PAPERS, paper);
    expect(run.questions.map((q) => q.marks)).toEqual([4, 8, 12, 16, 40]);
    const [reading, writing] = calls.filter((c) => c.kind === 'section');
    expect(reading.user).toContain('WRITE INTO sourceMaterial');
    expect(writing.user).toContain('EARLIER ON THIS PAPER');
    expect(writing.user).toContain('The Lighthouse Keeper');
    // The old fixed English Language format, with its four one-mark MCQs, is not used.
    expect(reading.system).not.toContain('Generate exactly 5 questions');
    expect(run.source).toContain('## Section A · Reading');
    expect(run.source).toContain('### Source A: The Lighthouse Keeper');
  });
});

describe('anthology poems', () => {
  it('names a poem it can print before one it cannot', () => {
    const poems = [
      { title: 'Remains', poet: 'Simon Armitage' },
      { title: 'Ozymandias', poet: 'Percy Bysshe Shelley', text: 'Ozymandias' },
      { title: 'Not bundled', poet: 'X', text: 'Missing' },
    ];
    expect(pickPoems(poems, new Set(['Ozymandias']), 1).map((p) => p.title)).toEqual(['Ozymandias']);
    expect(pickPoems(poems, new Set(['Ozymandias']), 3)[0].title).toBe('Ozymandias');
    expect(pickPoems(poems, new Set(), 2)).toHaveLength(2);
  });
});
