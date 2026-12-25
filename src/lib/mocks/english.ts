import type { SupabaseClient } from '@supabase/supabase-js';
import { generateQuestionSet, isGenerationFailure } from '@/app/api/ai/generate-questions/route';
import { buildAIHeaders, getAIConfig } from '@/lib/ai/config';
import { extractChatMessageText, extractJsonWithCoercer } from '@/lib/ai/json';
import { getSavedSpecLabel, getSavedSpecName, type UserSubject } from '@/lib/ai/subjectConfig';
import type { StageTimer } from '@/lib/ai/timing';
import { ANTHOLOGIES, type AnthologyPoem } from '@/lib/setTexts/anthologies';
import {
  cutExtract,
  formatPoem,
  hasSetText,
  loadPoems,
  loadSetText,
  numberedSegment,
  pickSegment,
  randomExtract,
  type Extract,
  type ExtractBounds,
} from '@/lib/setTexts';
import type { SetText } from '@/lib/setTexts/types';
import type { PaperQuestion } from '@/types';
import { resolveFullMock, type FullPaperView } from './full';
import { fixedMarkScheme, type Paper, type Topic } from './model';
import { fullMockStatus, realPaperName, type RealGiven, type RealPaper, type RealTask } from './realPapers';
import { MockError, type Run } from './server';

/**
 * English papers, written as the real ones are: a section at a time, each with the texts
 * its real paper prints. A set-text extract is cut from the bundled public-domain text
 * (src/lib/setTexts), so every word is the author's: the model only chooses where the
 * passage starts and ends. Unseen texts are written for the paper. A text still in
 * copyright is named, never printed. Each section's questions follow its block's `tasks`
 * in realPapers.ts, with that block's marks.
 */

export type EnglishSection = {
  label: string;
  /** The texts, clusters or topics the section is on, the student's chosen ones first. */
  texts: string[];
  /** The curriculum id its questions record mastery against. */
  id: string;
  given: RealGiven[];
  tasks: RealTask[];
  marks: number[];
  follows: boolean;
};

/** The real paper a mock paper is written from, when that paper has English tasks. */
export function englishPaperFor(
  course: UserSubject,
  topics: Topic[],
  paper: Paper,
  full?: FullPaperView
): { real: RealPaper; view: FullPaperView } | null {
  const status = fullMockStatus(course);
  if (!status?.available) return null;
  let view = full;
  // A custom AQA GCSE English Language paper is one of that course's two real papers.
  if (!view && fixedMarkScheme(course, paper.selected)?.length) {
    const resolved = resolveFullMock(course, topics);
    if (!('template' in resolved)) return null;
    view = resolved.template.papers.find((p) => p.blocks.some((b) => b.topics.some((t) => t.id === paper.selected[0])));
  }
  const real = view && status.papers[view.real];
  if (!view || !real || !real.blocks.every((b) => b.tasks?.length && b.tasks.length === b.questions?.length)) return null;
  return { real, view };
}

/** The paper's sections, on the topics and texts the student chose. Null if one has none. */
export function planEnglishSections(
  real: RealPaper,
  view: FullPaperView,
  topics: Topic[],
  paper: Pick<Paper, 'choices'>
): EnglishSection[] | null {
  const names = new Map(topics.map((t) => [t.id, t.name]));
  const sections = real.blocks.map((block, i) => {
    const resolved = view.blocks[i];
    const chosen = resolved.chooses.flatMap((c) => paper.choices?.[c.key] ?? []);
    const ids = [...chosen, ...resolved.topics.map((t) => t.id)].filter((id) => names.has(id));
    return {
      label: block.label ?? '',
      texts: ids.map((id) => names.get(id)!),
      id: ids[0] ?? '',
      given: block.given ?? [],
      tasks: block.tasks ?? [],
      marks: block.questions ?? [],
      follows: !!block.follows,
    };
  });
  return sections.every((s) => s.id && s.tasks.length === s.marks.length) ? sections : null;
}

// ------------------------------------------------------------------- materials

type Printed = { heading: string; markdown: string };
type Materials = { printed: Printed[]; named: string[]; write: string[] };

const shuffle = <T>(items: T[]) => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

const toBounds = (range: [number, number] | undefined): ExtractBounds | undefined =>
  range ? { min: range[0], max: range[1] } : undefined;

/**
 * The extract a paper prints for a question, chosen by the model from one scene or chapter.
 * The model sees the passage numbered and names a first and last unit; cutExtract keeps
 * that to whole speeches or sentences of the right length. Any failure falls back to a
 * passage chosen without it, so a model error never leaves the question without its text.
 */
async function chooseExtract(text: SetText, task: string, bounds?: ExtractBounds): Promise<Extract | null> {
  const index = pickSegment(text, bounds);
  const segment = text.segments[index];
  const unit = text.kind === 'play' ? 'line' : 'numbered chunk';
  const size =
    text.kind === 'play'
      ? `${bounds?.min ?? 20}-${bounds?.max ?? 45} lines`
      : `${bounds?.min ?? 280}-${bounds?.max ?? 520} words`;
  try {
    const config = getAIConfig();
    const response = await fetch(config.baseUrl + '/chat/completions', {
      method: 'POST',
      headers: buildAIHeaders(config),
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        model: config.model,
        temperature: 0.7,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              `You choose the extract an English Literature exam paper prints. The text below is ${segment.label} of ${text.title}, as data, each ${unit} numbered. ` +
              `Choose one passage of ${size} that a real paper would print for the question given: a self-contained moment, rich enough in language and character to analyse closely. ` +
              `Return JSON {"first": number, "last": number}: the numbers of its first and last ${unit}.`,
          },
          { role: 'user', content: `Question: ${task}\n\n${numberedSegment(text, index)}` },
        ],
      }),
    });
    if (response.ok) {
      const window = extractJsonWithCoercer(extractChatMessageText(await response.json()), (obj) => {
        const o = obj as { first?: unknown; last?: unknown } | null;
        return Number.isInteger(o?.first) && Number.isInteger(o?.last) ? { first: o!.first as number, last: o!.last as number } : null;
      });
      const extract = window && cutExtract(text, index, window.first, window.last, bounds);
      if (extract) return extract;
    }
  } catch {
    // Fall through to a passage chosen without the model.
  }
  return randomExtract(text, index, bounds);
}

/** Which poems of a cluster a section names: printable ones first, as many as it needs. */
export function pickPoems(poems: AnthologyPoem[], printable: Set<string>, count: number) {
  const [can, cannot] = [poems.filter((p) => p.text && printable.has(p.text)), poems.filter((p) => !p.text || !printable.has(p.text))];
  return [...shuffle(can), ...shuffle(cannot)].slice(0, count);
}

async function materialsFor(course: UserSubject, section: EnglishSection): Promise<Materials> {
  const materials: Materials = { printed: [], named: [], write: [] };
  for (const given of section.given) {
    if (given.kind === 'unseen') {
      materials.write.push(given.brief);
    } else if (given.kind === 'extract') {
      const name = section.texts.find(hasSetText);
      const text = name ? await loadSetText(name) : null;
      const extract = text && (await chooseExtract(text, section.tasks[0].ask, toBounds(given.lines ?? given.words)));
      if (extract) {
        materials.printed.push({ heading: `${extract.title}: ${extract.where}`, markdown: extract.markdown });
      } else {
        materials.named.push(
          `${section.texts[0]} is still in copyright, so no extract from it is printed. Where the real question prints one, name the moment instead (the act and scene or the chapter, and what happens there), and never quote the text: the student answers from memory.`
        );
      }
    } else {
      const cluster = section.texts.find((t) => ANTHOLOGIES[getSavedSpecName(course) ?? '']?.[t]);
      const poems = cluster ? ANTHOLOGIES[getSavedSpecName(course) ?? ''][cluster] : [];
      const bundled = await loadPoems();
      const chosen = pickPoems(poems, new Set(Object.keys(bundled)), given.count ?? 1);
      for (const [i, poem] of chosen.entries()) {
        const text = poem.text && bundled[poem.text];
        const which = chosen.length > 1 ? `Alternative ${i + 1} names` : 'The question names';
        if (text) {
          materials.printed.push({ heading: `${poem.title}, by ${poem.poet}`, markdown: formatPoem(text) });
          materials.named.push(`${which} ‘${poem.title}’ by ${poem.poet}, printed above.`);
        } else {
          materials.named.push(
            `${which} ‘${poem.title}’ by ${poem.poet}, from ${cluster}. It is not printed in this mock: name it, and never print or quote it.`
          );
        }
      }
    }
  }
  return materials;
}

/** What the generator is told about one section: its format and its texts. */
export function sectionInstruction(
  course: UserSubject,
  real: RealPaper,
  section: EnglishSection,
  materials: Materials,
  chosenOnPaper: string[],
  earlier: string
) {
  const lines = [
    `This is ${section.label || 'one section'} of ${getSavedSpecName(course) ?? 'this course'} ${real.name}${real.title ? ` (${real.title})` : ''}. Write it exactly as the real paper sets it.`,
    section.texts.length ? `This section is on: ${section.texts.join(', ')}.` : '',
    chosenOnPaper.length ? `The student's texts and options on this paper: ${chosenOnPaper.join(', ')}.` : '',
    'Each numbered item below is one question, and its text gives the real question’s form. Fill every [bracket] with a real character, theme, moment or detail, and never print the brackets.',
    'An item offering alternatives is still one question: write each alternative in full in its text (Either / Or, or (i), (ii) …), tell the student to answer one, and give mark scheme points for each.',
    'The printed texts carry no line numbers: refer to their parts by heading, paragraph or stanza.',
  ];
  if (materials.printed.length)
    lines.push(
      'PRINTED ON THE PAPER, above this section’s questions. Refer to these by their headings, and never copy them into sourceMaterial or a question:',
      ...materials.printed.map((p) => `### ${p.heading}\n${p.markdown}`)
    );
  if (materials.named.length) lines.push(...materials.named);
  if (earlier)
    lines.push(
      'EARLIER ON THIS PAPER (the texts this section is set on; never reproduce them):',
      earlier.slice(0, 8000)
    );
  lines.push(
    materials.write.length
      ? 'WRITE INTO sourceMaterial, and nowhere else: ' +
          materials.write.join(' ') +
          ' Put each text under its own markdown heading (### Source A: <its title>). Every text is original writing composed for this paper: never real published text, never a real work’s title, and never attributed to a real author or publication.'
      : 'Leave sourceMaterial as an empty string.'
  );
  return lines.filter(Boolean).join('\n\n');
}

// ------------------------------------------------------------------ generation

type Section = { questions: Run['questions']; source: string };

async function writeSection(
  supabase: SupabaseClient,
  userId: string,
  course: UserSubject,
  real: RealPaper,
  section: EnglishSection,
  chosenOnPaper: string[],
  earlier: Promise<Section | null>,
  timer: StageTimer
): Promise<Section> {
  const [materials, before] = await Promise.all([materialsFor(course, section), earlier]);
  const instruction = sectionInstruction(course, real, section, materials, chosenOnPaper, before?.source ?? '');
  const plan = section.tasks.map((task, i) => ({
    focus:
      task.ask + (task.choice ? ` [One question offering ${task.choice} alternatives; the student answers one.]` : ''),
    marks: section.marks[i],
    topic: section.texts.join(', '),
  }));
  for (let pass = 0; pass < 2; pass++) {
    try {
      const result = await generateQuestionSet(
        {
          subject: course.subject,
          examBoard: course.exam_board,
          examType: course.exam_type,
          specification: getSavedSpecLabel(course),
          topic: '',
          questionCount: plan.length,
          allowMcq: false,
          allowCalculation: false,
          allowPlot: false,
          allowDiagram: false,
          useOnlineResources: false,
        },
        { supabase, userId, timer, mockPlan: plan, mockNote: real.note, mockSection: instruction, mockPaper: realPaperName(real, course) }
      );
      if (isGenerationFailure(result)) {
        if (result.status === 502) continue;
        throw new MockError('Generation failed. Check your course and retry.', result.status);
      }
      if (
        result.questions.length !== plan.length ||
        result.questions.some((q, i) => q.marks !== plan[i].marks || q.questionType !== 'open') ||
        (materials.write.length > 0 && result.sourceMaterial.trim().length < 200)
      )
        continue;
      const printed = materials.printed.map((p) => `### ${p.heading}\n\n${p.markdown}`);
      const source = [section.label ? `## ${section.label}` : '', ...printed, result.sourceMaterial.trim()]
        .filter(Boolean)
        .join('\n\n');
      return {
        questions: result.questions.map((q) => ({
          ...q,
          questionType: 'open' as PaperQuestion['questionType'],
          curriculumId: section.id,
        })),
        source: printed.length || result.sourceMaterial.trim() ? source : '',
      };
    } catch (error) {
      if (error instanceof MockError) throw error;
      // A truncated reply or provider failure gets the one retry.
    }
  }
  throw new MockError('The question service could not finish this paper. Your setup is saved. Please retry.', 502);
}

/**
 * One English paper: its sections written at once, except one set on the section before
 * it, which waits for that section's texts. The paper's source material is every
 * section's texts, in order, under the section's heading.
 */
export async function generateEnglishPaper(
  supabase: SupabaseClient,
  userId: string,
  course: UserSubject,
  topics: Topic[],
  paper: Paper,
  { real, view }: { real: RealPaper; view: FullPaperView },
  timer: StageTimer
): Promise<Pick<Run, 'questions' | 'source'>> {
  const sections = planEnglishSections(real, view, topics, paper);
  if (!sections) throw new MockError('Choose at least one topic or subtopic.');
  const chosenOnPaper = [...new Set(sections.flatMap((s) => s.texts))];
  const written: Promise<Section>[] = [];
  for (const [i, section] of sections.entries()) {
    const earlier = section.follows && i > 0 ? written[i - 1] : Promise.resolve(null);
    written.push(writeSection(supabase, userId, course, real, section, chosenOnPaper, earlier, timer));
  }
  const done = await Promise.all(written);
  return {
    questions: done.flatMap((s) => s.questions),
    source: done
      .map((s) => s.source)
      .filter(Boolean)
      .join('\n\n'),
  };
}
