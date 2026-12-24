import type { Mock } from '@/lib/mocks/model';

export class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

export async function request<T>(path: string, body?: object): Promise<T> {
  const res = await fetch(
    path,
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { cache: 'no-store' }
  );
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new RequestError(data?.error || 'Request failed. Please retry.', res.status);
  return data;
}
export const readMock = (id: string) => request<Mock>('/api/mocks?id=' + encodeURIComponent(id));
export const send = (body: object) => request<Mock>('/api/mocks', body);
export const message = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Please retry.';
