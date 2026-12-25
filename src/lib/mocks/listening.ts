import { buildAIHeaders, getAIConfig, getTTSConfig } from '@/lib/ai/config';
import { buildCourseSection, promptSection } from '@/lib/ai/courseContext';
import { extractChatMessageText, extractJsonWithCoercer } from '@/lib/ai/json';
import { courseFacts, describeQuestion, METADATA_FIELDS, METADATA_RULES } from '@/lib/ai/describeQuestion';
import { cleanText } from '@/lib/ai/text';
import { getSavedSpecLabel, type UserSubject } from '@/lib/ai/subjectConfig';
import { mapWithConcurrency, pcmToWav, silence, synthesizeSpeech, type TTSConfig } from '@/lib/ai/tts';
import { languageOf } from '@/lib/curriculum/languages';
import { createAdminClient } from '@/lib/supabase-admin';
import type { Slot } from './full';
import type { RealListen } from './realPapers';
import { MockError, type Run } from './server';

/**
 * A language paper's listening section. A real paper plays a recording for each question;
 * here the model writes each recording's script with its question, text to speech reads the
 * script aloud, and the recording is stored in the private `mock-audio` bucket
 * (`<user_id>/<run_id>/<question_index>.wav`). The script is the question's `transcript`:
 * the marker reads it, and it reaches the student only after marking, since it holds the
 * answers. /api/mocks/audio serves the recording.
 *
 * A dictation is one question: its sentences in one recording, each read in full and then in
 * short sections and in full again (AQA, `chunked`), or three times (Edexcel).
 */

export const AUDIO_BUCKET = 'mock-audio';
const TTS_CONCURRENCY = 8;
/** A dictation sentence's section, as AQA reads them: a few words at a time. */
const SECTION_WORDS = 3;

type Turn = { speaker: 'A' | 'B'; text: string };
type Item = { turns: Turn[]; question: string; markScheme: string[]; modelAnswer: string; commandWord: string; skills: string[]; said: Record<string, unknown> };
type Sentence = { text: string; gap: string };
type Question = Run['questions'][number];

const words = (text: string) => text.split(/\s+/).filter(Boolean);

// ---------------------------------------------------------------------- writing

async function ask(system: string, user: string): Promise<unknown> {
  const config = getAIConfig();
  const response = await fetch(config.baseUrl + '/chat/completions', {
    method: 'POST',
    headers: buildAIHeaders(config),
    signal: AbortSignal.timeout(150000),
    body: JSON.stringify({
      model: config.model,
      temperature: 0.7,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });
  if (!response.ok) throw new Error('Listening generation failed: ' + response.status);
  return extractJsonWithCoercer(extractChatMessageText(await response.json()), (obj) => obj);
}

const list = (value: unknown, max: number, length: number) =>
  (Array.isArray(value) ? value : []).map((v) => cleanText(v, length)).filter(Boolean).slice(0, max);

/** The model's items, or null if any is unusable: every item needs a script it can be marked against. */
export function coerceItems(raw: unknown, count: number): Item[] | null {
  const items = (raw as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || items.length !== count) return null;
  const out = items.map((value): Item | null => {
    const item = (value ?? {}) as Record<string, unknown>;
    const turns = (Array.isArray(item.turns) ? item.turns : [])
      .map((t) => {
        const turn = (t ?? {}) as Record<string, unknown>;
        return { speaker: turn.speaker === 'B' ? 'B' : 'A', text: cleanText(turn.text, 1500) } as Turn;
      })
      .filter((t) => t.text)
      .slice(0, 10);
    const question = cleanText(item.question, 2600);
    const markScheme = list(item.markScheme, 10, 320);
    const script = turns.map((t) => t.text).join(' ');
    if (!turns.length || words(script).length < 12 || !question || !markScheme.length) return null;
    return {
      turns,
      question,
      markScheme,
      modelAnswer: cleanText(item.modelAnswer, 1400),
      commandWord: cleanText(item.commandWord, 80),
      skills: list(item.skillsAssessed, 6, 80),
      said: Object.fromEntries(METADATA_FIELDS.map((field) => [field, item[field]])),
    };
  });
  return out.every((item): item is Item => item !== null) ? out : null;
}

/** The dictation's sentences, or null unless there are exactly `count`, each with its gap word where one is printed. */
export function coerceSentences(raw: unknown, count: number, gaps: number): Sentence[] | null {
  const sentences = (raw as { sentences?: unknown } | null)?.sentences;
  if (!Array.isArray(sentences) || sentences.length !== count) return null;
  const out = sentences.map((value, i) => {
    const sentence = (value ?? {}) as Record<string, unknown>;
    const text = cleanText(sentence.text, 300);
    const gap = i < gaps ? cleanText(sentence.gap, 40) : '';
    // A gap word must be one whole word of its sentence, so the printed line can blank it out.
    const ok = text && words(text).length >= 3 && (i >= gaps || (gap && !/\s/.test(gap) && gapIndex(text, gap) >= 0));
    return ok ? { text, gap } : null;
  });
  return out.every((s): s is Sentence => s !== null) ? out : null;
}

const bare = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}'’-]/gu, '');
const gapIndex = (text: string, gap: string) => words(text).findIndex((w) => bare(w) === bare(gap));

/** The sentence as the paper prints it, its gap word replaced by a line. */
export function gapped(sentence: Sentence) {
  const parts = words(sentence.text);
  const i = gapIndex(sentence.text, sentence.gap);
  return parts.map((w, j) => (j === i ? w.replace(/[\p{L}\p{N}'’-]+/u, '________') : w)).join(' ');
}

/** A sentence in the short sections AQA reads it in. */
export function sections(text: string): string[] {
  const parts = words(text);
  const out: string[] = [];
  for (let i = 0; i < parts.length; i += SECTION_WORDS) out.push(parts.slice(i, i + SECTION_WORDS).join(' '));
  // A last section of one word reads oddly on its own: join it to the one before.
  if (out.length > 1 && words(out[out.length - 1]).length === 1) out.splice(-2, 2, out.slice(-2).join(' '));
  return out;
}

function system(course: UserSubject, language: string, rules: string[]) {
  return [
    `You write the listening section of a ${getSavedSpecLabel(course) || language} exam paper: the recordings and the questions on them, as the real paper sets them.`,
    promptSection('OUTPUT', ['Return only one JSON object, exactly as described below. No prose or code fences.']),
    buildCourseSection(
      { subject: course.subject, examBoard: course.exam_board, examType: course.exam_type, specification: getSavedSpecLabel(course) },
      'generate'
    ),
    promptSection('RECORDINGS', [
      `- Each recording is read aloud by text to speech, so write it as natural spoken ${language}: no stage directions, sound effects, headings or speaker names inside the text, and every number written as it is spoken.`,
      `- Use one or two speakers, "A" and "B", and split the script into turns by speaker.`,
      `- Use only vocabulary and grammar at this course's level, every accent written correctly.`,
      ...rules,
    ]),
  ].join('\n\n');
}

async function writeItems(course: UserSubject, language: string, batch: Slot[], note: string): Promise<Item[]> {
  const plan = batch.map((slot, i) => `${i + 1}. ${slot.focus} [${slot.marks} marks]`).join('\n');
  const rules = [
    '- Each item is one question with its own recording. Its text is what the paper prints: a one-line introduction to who is speaking, then the question, with any parts or options (letters printed in the question).',
    '- The question must be answerable only from the recording, worth exactly its marks, and its mark scheme lists the accepted answers and acceptable alternatives, one marking point per mark.',
    '- Return {"items": [{"turns": [{"speaker": "A", "text": "..."}], "question": string, "markScheme": [string], "modelAnswer": string, "commandWord": string, "skillsAssessed": [string], ' +
      METADATA_FIELDS.map((field) => `"${field}": string`).join(', ') +
      '}]}, one item per numbered line, in order.',
    ...METADATA_RULES,
  ];
  for (let pass = 0; pass < 2; pass++) {
    try {
      const raw = await ask(system(course, language, rules), `${note}\n\nWrite these questions, on these parts of the syllabus:\n${plan}`);
      const items = coerceItems(raw, batch.length);
      if (items) return items;
    } catch {
      // A truncated reply or provider failure gets the one retry.
    }
  }
  throw new MockError('The question service could not write this listening section. Your setup is saved. Please retry.', 502);
}

async function writeSentences(course: UserSubject, language: string, slot: Slot, dictation: NonNullable<RealListen['dictation']>) {
  const gaps = dictation.gaps ?? 0;
  const rules = [
    `- This is a dictation: ${dictation.sentences} short, separate ${language} sentences on ${slot.focus}, which the student writes down as they hear them.${dictation.minWords ? ` At least ${dictation.minWords} words in all.` : ''}`,
    '- Use common words whose spelling follows the sound-spelling rules this level teaches, and vary the sounds across the sentences.',
    gaps
      ? `- The first ${gaps} sentences are printed with one word missing, which the student writes in: give that word as "gap", one whole word of the sentence. The rest have no gap.`
      : '',
    `- Return {"sentences": [{"text": string${gaps ? ', "gap": string' : ''}}]}.`,
  ].filter(Boolean);
  for (let pass = 0; pass < 2; pass++) {
    try {
      const sentences = coerceSentences(await ask(system(course, language, rules), 'Write the dictation.'), dictation.sentences, gaps);
      if (sentences) return sentences;
    } catch {
      // As above.
    }
  }
  throw new MockError('The question service could not write this dictation. Your setup is saved. Please retry.', 502);
}

/** The printed question and its mark scheme for a dictation. */
export function dictationQuestion(language: string, sentences: Sentence[], dictation: NonNullable<RealListen['dictation']>, marks: number) {
  const n = sentences.length;
  const gaps = dictation.gaps ?? 0;
  const how = dictation.chunked ? 'once in full, then in short sections, then in full again' : 'three times';
  const question = gaps
    ? [
        `You will hear ${n} short sentences in ${language}, each read ${how}.`,
        `For sentences 1-${gaps}, write the missing word. For sentences ${gaps + 1}-${n}, write the whole sentence, in ${language}.`,
        '',
        // A line of underscores alone would render as a rule, so a whole sentence is only numbered.
        ...sentences.map((s, i) => `${i + 1}. ${i < gaps ? gapped(s) : '(the whole sentence)'}`),
      ].join('\n')
    : `You will hear ${n} short sentences in ${language}, each read ${how}. Write down exactly what you hear, in ${language}. Number your sentences 1-${n}.`;
  const transcript = sentences.map((s, i) => `${i + 1}. ${s.text}`).join('\n');
  const answers = sentences.map((s, i) => `${i + 1}. ${i < gaps ? s.gap : s.text}`);
  return {
    question,
    transcript,
    markScheme: [
      ...answers,
      `${marks} marks for the dictation as a whole: credit the words written correctly, or spelt so that each is clearly the word heard by ${language}'s sound-spelling rules. A word not in the recording earns nothing.`,
    ],
    modelAnswer: answers.join('\n'),
  };
}

// ---------------------------------------------------------------------- reading

const VOICE_GAP = 0.6;

async function speakItem(item: Item, tts: TTSConfig) {
  const voice = (speaker: Turn['speaker']) => (speaker === 'B' ? tts.secondaryVoice : tts.voice);
  const turns = await mapWithConcurrency(item.turns, TTS_CONCURRENCY, (turn) => synthesizeSpeech(turn.text, tts, voice(turn.speaker)));
  return Buffer.concat([silence(0.5), ...turns.flatMap((pcm) => [pcm, silence(VOICE_GAP)])]);
}

async function speakDictation(sentences: Sentence[], chunked: boolean, tts: TTSConfig) {
  const parts = await mapWithConcurrency(sentences, TTS_CONCURRENCY, async (sentence) => {
    const full = await synthesizeSpeech(sentence.text, tts, tts.voice);
    const pieces = chunked ? await mapWithConcurrency(sections(sentence.text), 4, (s) => synthesizeSpeech(s, tts, tts.voice)) : [full, full];
    // The student writes as they listen: long pauses after each section and each sentence.
    return Buffer.concat([full, silence(2), ...pieces.flatMap((pcm) => [pcm, silence(chunked ? 2.5 : 2)]), ...(chunked ? [full] : []), silence(4)]);
  });
  return Buffer.concat([silence(0.5), ...parts]);
}

// ----------------------------------------------------------------------- section

const transcriptOf = (item: Item) => {
  const two = new Set(item.turns.map((t) => t.speaker)).size > 1;
  return item.turns.map((t) => (two ? `${t.speaker === 'A' ? 'Speaker 1' : 'Speaker 2'}: ` : '') + t.text).join('\n\n');
};

async function store(path: string, pcm: Buffer) {
  const { error } = await createAdminClient()
    .storage.from(AUDIO_BUCKET)
    .upload(path, pcmToWav(pcm), { contentType: 'audio/wav', upsert: true });
  if (error) throw new MockError('Could not save the listening recordings. Please retry.', 502);
}

/**
 * One listening section of a paper: its slots, written with their recordings. `first` is the
 * section's first question's index on the paper, which names each recording's file.
 */
export async function writeListening(
  userId: string,
  runId: string,
  course: UserSubject,
  slots: Slot[],
  first: number,
  note: string,
  /** The real paper it is a section of, for the questions' metadata. */
  paper?: string
): Promise<Question[]> {
  const listen = slots[0]?.listen ?? {};
  const language = languageOf(course.subject) ?? 'the language';
  const tts = getTTSConfig();
  if (!tts.apiKey) throw new MockError('Listening papers need text to speech, which is not configured.', 503);
  const path = (i: number) => `${userId}/${runId}/${first + i}.wav`;
  const facts = courseFacts({
    subject: course.subject,
    examBoard: course.exam_board,
    examType: course.exam_type,
    specification: getSavedSpecLabel(course),
  });
  const describe = (slot: Slot, said: Record<string, unknown>, skillsAssessed: string[] = []) =>
    describeQuestion(facts, { questionType: 'open', marks: slot.marks, listening: true, skillsAssessed }, said, { topic: slot.topic, paper });
  const common = { questionType: 'open' as const, isCalculation: false, options: [], correctOption: '' as const, sourceTitle: '', sourceUrl: '' };

  if (listen.dictation) {
    const slot = slots[0];
    const sentences = await writeSentences(course, language, slot, listen.dictation);
    const { question, transcript, markScheme, modelAnswer } = dictationQuestion(language, sentences, listen.dictation, slot.marks);
    await store(path(0), await speakDictation(sentences, !!listen.dictation.chunked, tts));
    return [
      {
        ...common,
        question,
        marks: slot.marks,
        commandWord: 'Write down',
        markScheme,
        modelAnswer,
        skillsAssessed: ['Dictation', 'Sound-spelling'],
        transcript,
        audio: path(0),
        // The recording repeats each sentence itself, as the real one does.
        plays: 1,
        curriculumId: slot.id,
        metadata: describe(slot, { skill: 'Dictation' }),
      },
    ];
  }

  const batches = Array.from({ length: Math.ceil(slots.length / 5) }, (_, i) => slots.slice(i * 5, i * 5 + 5));
  const written = (await Promise.all(batches.map((batch) => writeItems(course, language, batch, note)))).flat();
  const audio = await mapWithConcurrency(written, 3, (item) => speakItem(item, tts));
  await Promise.all(audio.map((pcm, i) => store(path(i), pcm)));
  return written.map((item, i) => ({
    ...common,
    question: item.question,
    marks: slots[i].marks,
    commandWord: item.commandWord || 'Answer',
    markScheme: item.markScheme,
    modelAnswer: item.modelAnswer || item.markScheme.join('; '),
    skillsAssessed: item.skills.length ? item.skills : ['Listening comprehension'],
    transcript: transcriptOf(item),
    audio: path(i),
    ...(listen.plays ? { plays: listen.plays } : {}),
    curriculumId: slots[i].id,
    metadata: describe(slots[i], item.said, item.skills),
  }));
}

/** Best-effort removal of a replaced run's recordings: nothing points at them any more. */
export async function removeRunAudio(userId: string, run: Pick<Run, 'id' | 'questions'>) {
  const paths = run.questions.flatMap((q) => (q.audio?.startsWith(`${userId}/${run.id}/`) ? [q.audio] : []));
  if (!paths.length) return;
  try {
    await createAdminClient().storage.from(AUDIO_BUCKET).remove(paths);
  } catch (error) {
    console.error('[mocks] could not remove replaced recordings', error);
  }
}
