import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase-server';
import { getSessionUser } from '@/lib/sessionUser';
import { buildAIHeaders, getAIConfig, getMissingHostedKeyError } from '@/lib/ai/config';
import { getExamTypeLabel } from '@/lib/ai/qualifications';
import { extractChatMessageText, type ChatCompletionsResponseBody } from '@/lib/ai/json';
import { checkAiRateLimit } from '@/lib/ai/rateLimit';
import { cleanText } from '@/lib/ai/text';
import { readJsonObject } from '@/lib/requestBody';

type ChatRole = 'user' | 'assistant';

type StudyChatMessage = {
  role?: ChatRole;
  content?: string;
};

type StudyChatPayload = {
  concept?: string;
  subject?: string;
  examBoard?: string;
  examType?: string;
  mode?: 'notes';
  messages?: StudyChatMessage[];
};

const txt = (value: string, length: number) =>
  cleanText(value, length);

const normalizeMessages = (messages: unknown) =>
  (Array.isArray(messages) ? (messages as StudyChatMessage[]) : [])
    .filter((message) => !!message && (message.role === 'user' || message.role === 'assistant'))
    .map((message) => ({
      role: message.role as ChatRole,
      content: txt(message.content || '', 1400),
    }))
    .filter((message) => message.content)
    .slice(-10);

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: authData, error: authError } = await getSessionUser(supabase);
    if (authError || !authData.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const read = await readJsonObject(request);
    if (read.error) return read.error;
    const rawBody = read.body as StudyChatPayload;
    const payload = {
      concept: txt(rawBody.concept || '', 200),
      subject: txt(rawBody.subject || 'General', 80),
      examBoard: txt(rawBody.examBoard || 'general', 40),
      examType: txt(rawBody.examType || 'general', 40),
      mode: 'notes',
      messages: normalizeMessages(rawBody.messages),
    };

    const latestUserMessage = [...payload.messages].reverse().find((message) => message.role === 'user');
    if (!payload.concept) return NextResponse.json({ error: 'Topic is required.' }, { status: 400 });
    if (!latestUserMessage) return NextResponse.json({ error: 'Ask a question first.' }, { status: 400 });

    const { allowed } = await checkAiRateLimit(supabase, 'studyChat');
    if (!allowed) return NextResponse.json({ error: 'Daily AI usage limit reached. Try again tomorrow.' }, { status: 429 });

    const config = getAIConfig();
    const missingKeyError = getMissingHostedKeyError(config);
    if (missingKeyError) {
      return NextResponse.json({ error: missingKeyError }, { status: 500 });
    }

    const system = [
      'You are AIDemic Study Chat, a patient AI tutor.',
      'Help the student understand the current topic using concise explanations, examples, and gentle checks for understanding.',
      'Prefer clarity over length. Keep replies under 180 words unless the student asks for detail.',
      'If the student seems confused, explain from first principles and then give one quick practice check.',
      'Format every answer in clean GitHub-flavored Markdown. Use short headings only when helpful, bullet lists for steps or key points, **bold** for key terms, and `code` for literal terms. Do not use raw HTML.',
      'For math or science notation, use \\(...\\) for inline math and \\[...\\] for display math. Do not leave bare LaTeX in prose. Keep powers/subscripts bracketed, for example \\(\\binom{7}{4}a^{3}b^{4}\\).',
      `Topic: ${payload.concept}`,
      `Subject: ${payload.subject}`,
      payload.examBoard !== 'general' ? `Exam board: ${payload.examBoard.toUpperCase()}` : '',
      payload.examType !== 'general' ? `Qualification: ${getExamTypeLabel(payload.examType)}` : '',
      'Current study mode: study notes',
    ]
      .filter(Boolean)
      .join('\n');

    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAIHeaders(config),
      body: JSON.stringify({
        model: config.model,
        temperature: 0.35,
        messages: [
          { role: 'system', content: system },
          ...payload.messages,
        ],
      }),
    });

    if (!response.ok) {
      // The provider's own error text stays in the server log: it can name the model,
      // the account or the quota, none of which is the student's business.
      console.error('[study-chat] provider error', response.status, (await response.text()).slice(0, 600));
      return NextResponse.json({ error: 'AI chat failed. Please try again.' }, { status: 502 });
    }

    const body = (await response.json().catch(() => null)) as ChatCompletionsResponseBody | null;
    const reply = body ? txt(extractChatMessageText(body), 2400) : '';
    if (!reply) return NextResponse.json({ error: 'AI chat returned an empty reply.' }, { status: 502 });

    return NextResponse.json({ reply });
  } catch (err) {
    console.error('[study-chat] failed', err);
    return NextResponse.json({ error: 'Study chat failed. Please try again.' }, { status: 500 });
  }
}
