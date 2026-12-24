import { buildAIHeaders, getTTSConfig } from '@/lib/ai/config';

/**
 * Text to speech, shared by podcasts and language mocks' Listening papers.
 *
 * The provider returns raw headerless PCM (16-bit signed, mono, 24 kHz), which browsers can't
 * play directly, so callers join the PCM of each turn and wrap the whole in a WAV header.
 */
export const PCM_SAMPLE_RATE = 24000;
const PCM_CHANNELS = 1;
const PCM_BIT_DEPTH = 16;

export type TTSConfig = ReturnType<typeof getTTSConfig>;

export async function synthesizeSpeech(text: string, ttsConfig: TTSConfig, voice: string): Promise<Buffer> {
  const response = await fetch(`${ttsConfig.baseUrl}/audio/speech`, {
    method: 'POST',
    headers: buildAIHeaders(ttsConfig),
    body: JSON.stringify({
      model: ttsConfig.model,
      input: text,
      voice,
      response_format: 'pcm',
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error((err as { error?: { message?: string } }).error?.message ?? `TTS provider error ${response.status}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

/** `seconds` of silent PCM, for the pauses between turns and sentences. */
export function silence(seconds: number): Buffer {
  const blockAlign = PCM_CHANNELS * (PCM_BIT_DEPTH / 8);
  return Buffer.alloc(Math.round(seconds * PCM_SAMPLE_RATE) * blockAlign);
}

export function pcmToWav(pcmData: Buffer): Buffer {
  const blockAlign = PCM_CHANNELS * (PCM_BIT_DEPTH / 8);
  const byteRate = PCM_SAMPLE_RATE * blockAlign;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(PCM_CHANNELS, 22);
  header.writeUInt32LE(PCM_SAMPLE_RATE, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(PCM_BIT_DEPTH, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcmData.length, 40);

  return Buffer.concat([header, pcmData]);
}

/** Runs `fn` over `items` with at most `limit` calls in flight, keeping the input order. */
export async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
