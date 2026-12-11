import { describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiError, memoryTokenStore, parseSseFrame } from '../src/client';

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

const user = { id: 'u1', name: 'A', email: 'a@b.co', role: 'student' };

describe('ApiClient', () => {
  it('unwraps envelopes, builds queries and sends auth + client headers', async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => json(200, { success: true, message: 'ok', data: { x: 1 } }));
    const tokens = memoryTokenStore();
    tokens.setAccessToken('AT');
    const api = new ApiClient({ baseUrl: 'http://api/', clientType: 'web', tokens, fetch: fetch as unknown as typeof globalThis.fetch });
    expect(await api.get('/courses', { page: 2, search: '', tags: ['a', 'b'] })).toEqual({ x: 1 });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('http://api/api/v1/courses?page=2&tags=a&tags=b');
    const h = init.headers as Headers;
    expect(h.get('authorization')).toBe('Bearer AT');
    expect(h.get('x-client-type')).toBe('web');
    expect(init.credentials).toBe('include');
  });

  it('turns error envelopes into ApiError with field errors', async () => {
    const fetch = vi.fn(async () =>
      json(422, {
        success: false,
        message: 'Request validation failed',
        error: { code: 'VALIDATION_ERROR', requestId: 'r1', details: [{ location: 'body', path: 'email', message: 'Invalid email' }] },
      }),
    );
    const api = new ApiClient({ baseUrl: 'http://api', clientType: 'web', fetch: fetch as unknown as typeof globalThis.fetch });
    const err = await api.post('/auth/register', {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).fieldErrors).toEqual({ email: 'Invalid email' });
    expect((err as ApiError).requestId).toBe('r1');
  });

  it('refreshes once for concurrent 401s (refresh tokens rotate) and retries', async () => {
    let refreshCalls = 0;
    const fetch = vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith('/auth/refresh')) {
        refreshCalls++;
        expect(JSON.parse(String(init.body))).toEqual({ refreshToken: 'RT1' });
        await new Promise((r) => setTimeout(r, 10));
        return json(200, { success: true, message: '', data: { user, accessToken: 'AT2', accessTokenExpiresIn: 900, refreshToken: 'RT2' } });
      }
      const auth = (init.headers as Headers).get('authorization');
      return auth === 'Bearer AT2'
        ? json(200, { success: true, message: '', data: 'ok' })
        : json(401, { success: false, message: 'expired', error: { code: 'UNAUTHORIZED' } });
    });
    const tokens = memoryTokenStore();
    tokens.setAccessToken('AT1');
    await tokens.setRefreshToken('RT1');
    const api = new ApiClient({ baseUrl: 'http://api', clientType: 'mobile', tokens, fetch: fetch as unknown as typeof globalThis.fetch });
    const results = await Promise.all([api.get('/a'), api.get('/b'), api.get('/c')]);
    expect(results).toEqual(['ok', 'ok', 'ok']);
    expect(refreshCalls).toBe(1);
    expect(await tokens.getRefreshToken()).toBe('RT2');
  });

  it('expires the session when refresh fails', async () => {
    const onSessionExpired = vi.fn();
    const fetch = vi.fn(async () => json(401, { success: false, message: 'no', error: { code: 'UNAUTHORIZED' } }));
    const api = new ApiClient({ baseUrl: 'http://api', clientType: 'web', fetch: fetch as unknown as typeof globalThis.fetch, onSessionExpired });
    await expect(api.get('/x')).rejects.toMatchObject({ status: 401 });
    expect(onSessionExpired).toHaveBeenCalledOnce();
  });

  it('consumes SSE streams', async () => {
    const frames = ['event: meta\ndata: {"conversation":"c1"}\n\n', 'event: delta\ndata: {"text":"Hel"}\n\n: ping\n\n', 'event: delta\ndata: {"text":"lo"}\n\nevent: done\ndata: {"id":"m1"}\n\n'];
    const body = new ReadableStream({
      start(c) {
        frames.forEach((f) => c.enqueue(new TextEncoder().encode(f)));
        c.close();
      },
    });
    const fetch = vi.fn(async () => new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    const api = new ApiClient({ baseUrl: 'http://api', clientType: 'web', fetch: fetch as unknown as typeof globalThis.fetch });
    let text = '';
    const meta = vi.fn();
    const done = await api.stream('/tutor/conversations/c1/messages', { content: 'hi' }, { onDelta: (t) => (text += t), onMeta: meta });
    expect(text).toBe('Hello');
    expect(meta).toHaveBeenCalledWith({ conversation: 'c1' });
    expect(done).toEqual({ id: 'm1' });
  });

  it('parses SSE frames', () => {
    expect(parseSseFrame('event: x\ndata: 1')).toEqual({ event: 'x', data: 1 });
    expect(parseSseFrame(': comment')).toBeNull();
  });
});
