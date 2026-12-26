import { getSavedSpecName, type UserSubject } from '@/lib/ai/subjectConfig';
import { leaves, linkTopics, MAX_QUESTIONS, spreadMarks, union, type Choice, type Paper, type Topic } from './model';
import { choicesOf, fullMockStatus, NOT_SAT, realPaperName, type RealListen } from './realPapers';
import { EXAM_SERIES, officialDates } from './examDates';

/**
 * Full mocks: a course's real papers (realPapers.ts) resolved onto its seeded syllabus.
 *
 * The server is the only thing that builds a full mock's papers. The student sends nothing
 * but a title and, for an option block, which topics they studied; marks, time and the
 * topics in scope all come from the table. A choice is made once, when the mock is
 * created, and generation re-derives each paper from it, so a syllabus that changes
 * underneath an old mock is refused rather than silently reinterpreted.
 */

export type FullChoiceView = { key: string; label: string; count: number; options: Choice[] };
export type FullBlockView = {
  label: string;
  marks: number;
  topics: Choice[];
  chooses: FullChoiceView[];
  questions?: number[];
  /** How the block's questions are set (a language paper's translation or writing task). */
  note?: string;
  /** A language listening section: its questions come with recordings. */
  listen?: RealListen;
};
export type FullPaperView = {
  real: number;
  name: string;
  title: string;
  marks: number;
  minutes: number;
  blocks: FullBlockView[];
  note?: string;
  /** The real exam's date (examDates.ts), while its series is still to come. */
  date?: string;
};
export type FullTemplate = {
  papers: FullPaperView[];
  /** Real papers a mock cannot sit, such as a language's Speaking, named for the setup to explain. */
  notSat?: { name: string; title: string }[];
};
export type Slot = {
  id: string;
  topic: string;
  focus: string;
  marks: number;
  /** The marks it gives to each assessment objective, AO1 first (src/lib/ai/objectives.ts). */
  objectives?: number[];
  /** A full paper's block format (FullBlockView), on every slot of the block. */
  note?: string;
  listen?: RealListen;
};

const key = (name: string) => name.trim().toLowerCase();

/**
 * The course's real papers on its syllabus, or why there is no full mock for it. With the
 * real exam dates known, each paper carries its date and the papers come in date order,
 * since a mock's papers are sat in order (OCR GCSE History B sits Paper 2 first). A subject
 * the student sits in a later series gets no dates: a final mock is for this one, so one
 * with no series chosen takes them too.
 */
export function resolveFullMock(
  course: UserSubject,
  topics: Topic[],
  today = new Date().toISOString().slice(0, 10)
): { template: FullTemplate } | { reason: string; missing?: string[] } {
  const status = fullMockStatus(course);
  if (!status) return { reason: 'Full mocks are not available for this course.' };
  if (!status.available) return { reason: status.reason };
  const byName = new Map(topics.map((t) => [key(t.name), t]));
  const missing: string[] = [];
  const resolve = (names: string[], required: boolean) =>
    names.flatMap((name) => {
      const topic = byName.get(key(name));
      if (!topic && required) missing.push(name);
      return topic ? [{ id: topic.id, name: topic.name }] : [];
    });
  const papers = status.papers.map((real, index) => ({
    real: index,
    name: realPaperName(real, course),
    title: real.title ?? '',
    marks: real.marks,
    minutes: real.minutes,
    note: real.note,
    blocks: real.blocks.map((block) => ({
      label: block.label ?? '',
      marks: block.marks,
      topics: resolve(block.topics ?? [], true),
      chooses: choicesOf(block).map(({ key, label, count, options }) => {
        // An option the syllabus lacks is simply not offered; too few left to choose from is fatal.
        const resolved = resolve(options, false);
        if (resolved.length < count) missing.push(label);
        return { key, label, count, options: resolved };
      }),
      questions: block.questions,
      ...(block.note ? { note: block.note } : {}),
      ...(block.listen ? { listen: block.listen } : {}),
    })),
  }));
  if (missing.length)
    return { reason: "This course's syllabus is missing part of its real papers, so a full mock cannot be built.", missing };
  const later = course.exam_series && course.exam_series !== EXAM_SERIES;
  const dates = later ? null : officialDates(getSavedSpecName(course), today);
  const notSat = NOT_SAT[getSavedSpecName(course) ?? ''];
  const extra = notSat ? { notSat } : {};
  if (!dates) return { template: { papers, ...extra } };
  // Stable, so papers sat on the same day keep their order.
  const dated = papers.map((paper, i) => ({ ...paper, date: dates[i] }));
  return { template: { papers: dated.sort((a, b) => a.date.localeCompare(b.date)), ...extra } };
}

/** A paper's name as the mock shows it: "Paper 1: Non-calculator". */
const paperName = (view: FullPaperView) => (view.title ? view.name + ': ' + view.title : view.name).slice(0, 80);

/** One paper of a full mock, or null if a choice is missing or not one of its options. */
export function buildFullPaper(view: FullPaperView, topics: Topic[], raw: unknown): Paper | null {
  const choices = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const byId = new Map(topics.map((t) => [t.id, t]));
  const chosen: Record<string, string[]> = {};
  const content: string[] = [];
  for (const block of view.blocks) {
    content.push(...block.topics.map((t) => t.id));
    for (const { key, count, options } of block.chooses) {
      // Nothing to choose when the syllabus offers exactly as many options as are sat.
      const picked = options.length === count ? options.map((o) => o.id) : choices[key];
      if (
        !Array.isArray(picked) ||
        picked.length !== count ||
        new Set(picked).size !== count ||
        picked.some((id) => !options.some((o) => o.id === id)) ||
        // One option cannot answer two of a paper's sections (a language's text and its "film or second text").
        picked.some((id) => Object.values(chosen).some((ids) => ids.includes(id)))
      )
        return null;
      chosen[key] = picked as string[];
      content.push(...(picked as string[]));
    }
  }
  const selected = content.flatMap((id) => {
    const topic = byId.get(id);
    return topic ? leaves(topic).map((c) => c.id) : [];
  });
  return {
    id: crypto.randomUUID(),
    name: paperName(view),
    minutes: view.minutes,
    totalMarks: view.marks,
    selected: union([], selected),
    real: view.real,
    choices: chosen,
    ...(view.date ? { date: view.date } : {}),
  };
}

/** Every paper of a full mock, or null if any choice is invalid. */
export function buildFullPapers(template: FullTemplate, topics: Topic[], choices: unknown) {
  const papers = template.papers.map((view) => buildFullPaper(view, topics, choices));
  return papers.every((p): p is Paper => p !== null) ? papers : null;
}

/** Whether a stored paper is still what its real paper and choices build today. The name is
 *  not compared: retitling a paper in the table must not lock students out of their mocks. */
export function sameFullPaper(stored: Paper, rebuilt: Paper) {
  return (
    stored.minutes === rebuilt.minutes &&
    stored.totalMarks === rebuilt.totalMarks &&
    stored.selected.length === rebuilt.selected.length &&
    rebuilt.selected.every((id) => stored.selected.includes(id))
  );
}

/**
 * The question plan for one full paper. Each block keeps its real marks: fixed question
 * marks where the paper fixes them, and otherwise its share of the MAX_QUESTIONS budget,
 * never below two marks a question on average, spread short to long. Within a block,
 * questions visit each topic in turn, a long question may link two of the block's topics
 * (linkTopics), and `shuffle` reorders each topic's subtopics so a regenerated paper
 * samples different ones, as a real paper does from one year to the next.
 */
export function planFullPaper(
  view: FullPaperView,
  topics: Topic[],
  paper: Pick<Paper, 'choices'>,
  shuffle: <T>(items: T[]) => T[] = (items) => items
): Slot[] {
  const byId = new Map(topics.map((t) => [t.id, t]));
  const blocks = view.blocks.map((block) => {
    const ids = [...block.topics.map((t) => t.id), ...block.chooses.flatMap((c) => paper.choices?.[c.key] ?? [])];
    const groups = ids.flatMap((id) => {
      const topic = byId.get(id);
      if (!topic) return [];
      return [
        shuffle(
          leaves(topic).map((c) => ({
            id: c.id,
            topic: topic.name,
            focus: c.id === topic.id ? topic.name : topic.name + ' — ' + c.name,
          }))
        ),
      ];
    });
    const order: Omit<Slot, 'marks'>[] = [];
    for (let depth = 0; groups.some((g) => g[depth]); depth++)
      for (const group of groups) if (group[depth]) order.push(group[depth]);
    return { block, order };
  });
  if (blocks.some(({ order }) => !order.length)) return [];
  const fixedCount = view.blocks.reduce((sum, b) => sum + (b.questions?.length ?? 0), 0);
  const open = view.blocks.filter((b) => !b.questions);
  const openMarks = open.reduce((sum, b) => sum + b.marks, 0);
  const budget = MAX_QUESTIONS - fixedCount;
  return blocks.flatMap(({ block, order }) => {
    const format = { ...(block.note ? { note: block.note } : {}), ...(block.listen ? { listen: block.listen } : {}) };
    if (block.questions) return block.questions.map((m, i) => ({ ...order[i % order.length], marks: m, ...format }));
    const marks = spreadMarks(
      block.marks,
      Math.min(
        Math.max(1, Math.floor((budget * block.marks) / openMarks)),
        Math.max(1, Math.floor(block.marks / 2)),
        Math.max(order.length, Math.ceil(block.marks / 4))
      )
    );
    return linkTopics(
      marks.map((m, i) => ({ ...order[i % order.length], marks: m })),
      order
    );
  });
}
