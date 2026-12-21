/**
 * Test-only harness for driving App Router route handlers without a network.
 *
 * A route handler reaches the outside world through three seams: the Supabase
 * clients (`@/lib/supabase-server`, `@/lib/supabase-admin`), `fetch` (the AI
 * provider) and `after()`. A test file mocks those modules onto `harness` and
 * then calls the exported handler with a real `Request`:
 *
 *   vi.mock('@/lib/supabase-server', async () => (await import('@/lib/testing/routeHarness')).supabaseServerMock);
 *   vi.mock('@/lib/supabase-admin', async () => (await import('@/lib/testing/routeHarness')).supabaseAdminMock);
 *   vi.mock('next/server', async (importOriginal) =>
 *     (await import('@/lib/testing/routeHarness')).nextServerMock(await importOriginal()));
 *
 * The fake database answers every query with an empty result unless a test
 * installs a responder, and it reproduces the two Postgres rejections that most
 * often turn bad input into a 500: a non-UUID value in an id column (22P02) and
 * a NUL or lone surrogate in text or jsonb (22P05 / 22P02). Both were confirmed
 * against the production database before this harness was written.
 */
import { vi } from 'vitest';

export type FakeUser = { id: string; email?: string } | null;

export interface RecordedQuery {
  table: string;
  action: 'select' | 'insert' | 'update' | 'upsert' | 'delete';
  values?: unknown;
  filters: Array<[string, unknown[]]>;
  terminal: 'many' | 'single' | 'maybeSingle';
  /** `.select()` after a mutation: the written rows come back. */
  returning?: boolean;
}

export interface QueryResult {
  data: unknown;
  error: unknown;
  count?: number | null;
}

export type QueryResponder = (query: RecordedQuery) => QueryResult | undefined;
export type RpcResponder = (name: string, args: unknown) => QueryResult | undefined;
export type ModelResponder = (url: string, body: unknown) => Response | Promise<Response>;

const MUTATIONS = new Set(['insert', 'update', 'upsert', 'delete']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isIdColumn = (column: string) => column === 'id' || column.endsWith('_id');
// A high surrogate not followed by a low one, or a low one not preceded by a high one.
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/** What Postgres would refuse in a value headed for a text or jsonb column. */
function invalidTextIn(value: unknown, depth = 0): QueryResult['error'] | null {
  if (depth > 8 || value === null || value === undefined) return null;
  if (typeof value === 'string') {
    if (value.includes('\u0000')) return { code: '22P05', message: 'unsupported Unicode escape sequence' };
    if (LONE_SURROGATE.test(value)) return { code: '22P02', message: 'invalid input syntax for type json' };
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const error = invalidTextIn(item, depth + 1);
      if (error) return error;
    }
    return null;
  }
  if (typeof value === 'object') {
    for (const item of Object.values(value)) {
      const error = invalidTextIn(item, depth + 1);
      if (error) return error;
    }
  }
  return null;
}

/** A non-UUID string compared with, or written into, an id column. */
function invalidUuidIn(query: RecordedQuery): QueryResult['error'] | null {
  const bad = (value: unknown) => typeof value === 'string' && !UUID.test(value);
  const error = (value: unknown) => ({ code: '22P02', message: `invalid input syntax for type uuid: "${String(value).slice(0, 40)}"` });

  for (const [method, args] of query.filters) {
    const [column, value] = args;
    if (typeof column !== 'string' || !isIdColumn(column)) continue;
    if ((method === 'eq' || method === 'neq') && bad(value)) return error(value);
    if (method === 'in' && Array.isArray(value)) {
      const first = value.find(bad);
      if (first !== undefined) return error(first);
    }
  }

  const rows = Array.isArray(query.values) ? query.values : query.values ? [query.values] : [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    for (const [column, value] of Object.entries(row)) {
      if (isIdColumn(column) && bad(value)) return error(value);
    }
  }
  return null;
}

function defaultResult(query: RecordedQuery): QueryResult {
  // An insert that Postgres accepted hands back the rows it wrote, as `.select()` asks.
  if (query.returning && (query.action === 'insert' || query.action === 'upsert')) {
    const rows = (Array.isArray(query.values) ? query.values : [query.values]).map((row) => ({
      id: crypto.randomUUID(),
      ...(row && typeof row === 'object' ? row : {}),
    }));
    return { data: query.terminal === 'many' ? rows : (rows[0] ?? null), error: null, count: rows.length };
  }
  if (query.terminal === 'single') {
    return { data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } };
  }
  if (query.terminal === 'maybeSingle') return { data: null, error: null };
  return { data: query.action === 'select' ? [] : null, error: null, count: 0 };
}

export function createRouteHarness() {
  const state = {
    user: null as FakeUser,
    queries: [] as RecordedQuery[],
    rpcs: [] as Array<{ name: string; args: unknown }>,
    modelCalls: [] as Array<{ url: string; body: unknown }>,
    afterQueue: [] as Array<() => unknown>,
    respond: (() => undefined) as QueryResponder,
    respondRpc: (() => undefined) as RpcResponder,
    model: (() => new Response(JSON.stringify({ error: 'no model configured in this test' }), { status: 500 })) as ModelResponder,
  };

  const builder = (table: string) => {
    const query: RecordedQuery = { table, action: 'select', filters: [], terminal: 'many' };
    const settle = (): QueryResult => {
      state.queries.push(query);
      const pgError = invalidUuidIn(query) ?? (MUTATIONS.has(query.action) ? invalidTextIn(query.values) : null);
      if (pgError) return { data: null, error: pgError };
      return state.respond(query) ?? defaultResult(query);
    };
    const proxy: object = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === 'then') {
            return (resolve: (value: QueryResult) => unknown, reject: (reason: unknown) => unknown) =>
              Promise.resolve().then(settle).then(resolve, reject);
          }
          if (typeof prop === 'symbol') return undefined;
          return (...args: unknown[]) => {
            if (MUTATIONS.has(prop)) {
              query.action = prop as RecordedQuery['action'];
              query.values = args[0];
            } else if (prop === 'single' || prop === 'maybeSingle') {
              query.terminal = prop;
            } else if (prop === 'select') {
              if (MUTATIONS.has(query.action)) query.returning = true;
            } else {
              query.filters.push([prop, args]);
            }
            return proxy;
          };
        },
      }
    );
    return proxy;
  };

  const rpc = (name: string, args?: unknown) => {
    state.rpcs.push({ name, args });
    const settle = (): QueryResult =>
      state.respondRpc(name, args) ??
      (name === 'increment_ai_usage' ? { data: [{ allowed: true, current_count: 1 }], error: null } : { data: null, error: null });
    const thenable = {
      then: (resolve: (value: QueryResult) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve().then(settle).then(resolve, reject),
      single: () => thenable,
      maybeSingle: () => thenable,
    };
    return thenable;
  };

  const storageBucket = () => ({
    upload: async () => ({ data: { path: 'harness/object' }, error: null }),
    remove: async () => ({ data: [], error: null }),
    download: async () => ({ data: null, error: { message: 'Object not found' } }),
    list: async () => ({ data: [], error: null }),
    createSignedUrl: async () => ({ data: { signedUrl: 'https://storage.harness.test/signed' }, error: null }),
    getPublicUrl: () => ({ data: { publicUrl: 'https://storage.harness.test/public' } }),
  });

  const client = {
    auth: {
      getUser: async () =>
        state.user
          ? { data: { user: state.user }, error: null }
          : { data: { user: null }, error: { message: 'Auth session missing!', status: 400 } },
      getClaims: async () =>
        state.user
          ? { data: { claims: { sub: state.user.id, email: state.user.email ?? null } }, error: null }
          : { data: null, error: { message: 'Auth session missing!' } },
      setSession: async () => ({ data: { session: null, user: null }, error: { message: 'Invalid Refresh Token: Refresh Token Not Found' } }),
      signOut: async () => ({ error: null }),
      admin: {
        generateLink: async () => ({ data: null, error: { message: 'User not found' } }),
      },
    },
    from: builder,
    rpc,
    storage: { from: storageBucket },
  };

  const fetchStub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    let body: unknown = init?.body;
    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        // Leave non-JSON bodies as they are.
      }
    }
    state.modelCalls.push({ url, body });
    return state.model(url, body);
  });

  const reset = () => {
    state.user = null;
    state.queries = [];
    state.rpcs = [];
    state.modelCalls = [];
    state.afterQueue = [];
    state.respond = () => undefined;
    state.respondRpc = () => undefined;
    state.model = () => new Response(JSON.stringify({ error: 'no model configured in this test' }), { status: 500 });
    fetchStub.mockClear();
  };

  return { state, client, fetchStub, reset };
}

export const harness = createRouteHarness();

export const supabaseServerMock = { createClient: async () => harness.client };
export const supabaseAdminMock = { createAdminClient: () => harness.client, tryCreateAdminClient: () => harness.client };
export const nextServerMock = <T extends object>(actual: T) => ({
  ...actual,
  after: (task: unknown) => {
    harness.state.afterQueue.push(typeof task === 'function' ? (task as () => unknown) : () => task);
  },
});

/** A model reply in the shape of the OpenAI Responses API. */
export const responsesReply = (text: string, extra: Record<string, unknown> = {}) =>
  new Response(JSON.stringify({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }], output_text: text, ...extra }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

/** A model reply in the shape of Chat Completions. */
export const chatReply = (content: string | null, finishReason = 'stop') =>
  new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content }, finish_reason: finishReason }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

export interface RouteResult {
  status: number;
  json: unknown;
  text: string;
  threw?: string;
}

/**
 * Calls a handler the way Next does. A handler that throws becomes the 500 Next
 * would send, with the message kept so a test can say why.
 */
export async function invoke(
  handler: (request: Request, context?: { params: Promise<Record<string, string>> }) => Promise<Response> | Response,
  request: Request,
  params?: Record<string, string>
): Promise<RouteResult> {
  try {
    const response = await handler(request, params ? { params: Promise.resolve(params) } : undefined);
    const text = await response.text();
    let json: unknown = text;
    try {
      json = JSON.parse(text);
    } catch {
      // Not JSON; keep the text.
    }
    return { status: response.status, json, text };
  } catch (error) {
    return { status: 500, json: null, text: '', threw: error instanceof Error ? `${error.name}: ${error.message}` : String(error) };
  }
}

/** A request with a raw body (a string is sent as-is, anything else as JSON). */
export async function makeRequest(
  path: string,
  { method = 'POST', body, headers = {} }: { method?: string; body?: unknown; headers?: Record<string, string> } = {}
): Promise<Request> {
  const { NextRequest } = await import('next/server');
  const init: { method: string; headers: Record<string, string>; body?: string } = {
    method,
    headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', ...headers },
  };
  if (body !== undefined && method !== 'GET' && method !== 'HEAD') init.body = typeof body === 'string' ? body : JSON.stringify(body);
  return new NextRequest(new URL(path, 'http://localhost:3000'), init);
}
