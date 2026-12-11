import type { ApiFailureBody, ApiSuccessBody, AuthPayload, PaginationMeta } from './types';

/** Error thrown for any non-2xx API response (or a network failure, with status 0). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  readonly requestId: string | undefined;

  constructor(status: number, code: string, message: string, details?: unknown, requestId?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }

  /** Field → message map for VALIDATION_ERROR responses (for forms). */
  get fieldErrors(): Record<string, string> {
    // The API sends VALIDATION_ERROR details as [{ location, path, message }].
    const out: Record<string, string> = {};
    if (Array.isArray(this.details)) {
      for (const i of this.details as { path?: string; message?: string }[]) {
        if (i?.message) out[i.path || '_'] ??= i.message;
      }
    }
    return out;
  }

  get isPlanLimit(): boolean {
    return this.status === 429 && (this.details as { reason?: string } | undefined)?.reason === 'PLAN_LIMIT';
  }
}

/**
 * Where the client keeps tokens.
 * - Web: access token in memory only; the refresh token is an httpOnly cookie the client never sees.
 * - Mobile: access token in memory, refresh token in the OS keychain (expo-secure-store).
 */
export interface TokenStore {
  getAccessToken(): string | null;
  setAccessToken(token: string | null): void;
  /** Mobile only. Return null on web. */
  getRefreshToken(): Promise<string | null>;
  setRefreshToken(token: string | null): Promise<void>;
}

export function memoryTokenStore(): TokenStore {
  let access: string | null = null;
  let refresh: string | null = null;
  return {
    getAccessToken: () => access,
    setAccessToken: (t) => void (access = t),
    getRefreshToken: async () => refresh,
    setRefreshToken: async (t) => void (refresh = t),
  };
}

export interface ApiClientOptions {
  /** API origin, e.g. http://localhost:4000 (the /api/v1 prefix is added by the client). */
  baseUrl: string;
  /** 'web' uses the refresh cookie; 'mobile' sends the refresh token in the body. */
  clientType: 'web' | 'mobile';
  tokens?: TokenStore;
  fetch?: typeof fetch;
  /** Called when the session can no longer be refreshed (redirect to login). */
  onSessionExpired?: () => void;
  /** Called after every successful login/refresh with the fresh payload. */
  onAuthenticated?: (payload: AuthPayload) => void;
}

export interface RequestOptions {
  query?: Record<string, string | number | boolean | undefined | null | (string | number)[]>;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Skip the Authorization header and refresh-on-401 (login, register…). */
  anonymous?: boolean;
}

export interface Paginated<T> {
  items: T[];
  pagination: PaginationMeta;
}

export interface StreamHandlers<TMeta = unknown, TDone = unknown> {
  onMeta?: (data: TMeta) => void;
  onDelta?: (text: string) => void;
  onDone?: (data: TDone) => void;
  signal?: AbortSignal;
}

function buildQuery(query?: RequestOptions['query']): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) v.forEach((x) => params.append(k, String(x)));
    else params.set(k, String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

export class ApiClient {
  readonly tokens: TokenStore;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private refreshing: Promise<boolean> | null = null;

  constructor(private readonly options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.tokens = options.tokens ?? memoryTokenStore();
    this.fetchImpl = options.fetch ?? ((...args) => globalThis.fetch(...args));
  }

  url(path: string, query?: RequestOptions['query']): string {
    return `${this.baseUrl}/api/v1${path.startsWith('/') ? path : `/${path}`}${buildQuery(query)}`;
  }

  private headers(opts: RequestOptions, hasJsonBody: boolean): Headers {
    const h = new Headers(opts.headers);
    h.set('X-Client-Type', this.options.clientType);
    h.set('X-Requested-With', 'XMLHttpRequest');
    if (hasJsonBody) h.set('Content-Type', 'application/json');
    const token = this.tokens.getAccessToken();
    if (token && !opts.anonymous) h.set('Authorization', `Bearer ${token}`);
    return h;
  }

  private async send(method: string, path: string, opts: RequestOptions): Promise<Response> {
    const isForm = typeof FormData !== 'undefined' && opts.body instanceof FormData;
    const hasJson = opts.body !== undefined && !isForm;
    try {
      return await this.fetchImpl(this.url(path, opts.query), {
        method,
        headers: this.headers(opts, hasJson),
        body: isForm ? (opts.body as FormData) : hasJson ? JSON.stringify(opts.body) : undefined,
        credentials: this.options.clientType === 'web' ? 'include' : 'omit',
        signal: opts.signal,
      });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      throw new ApiError(0, 'NETWORK_ERROR', 'Unable to reach the server. Check your connection.');
    }
  }

  /** Sends a request; on 401 refreshes the session once (single-flight) and retries. */
  async raw(method: string, path: string, opts: RequestOptions = {}): Promise<Response> {
    let res = await this.send(method, path, opts);
    if (res.status === 401 && !opts.anonymous) {
      const refreshed = await this.refresh();
      if (refreshed) res = await this.send(method, path, opts);
    }
    return res;
  }

  private async parse<T>(res: Response): Promise<ApiSuccessBody<T>> {
    const text = await res.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      /* non-JSON error page */
    }
    if (!res.ok) {
      const f = body as ApiFailureBody | null;
      throw new ApiError(
        res.status,
        f?.error?.code ?? 'HTTP_ERROR',
        f?.message ?? `Request failed with status ${res.status}`,
        f?.error?.details,
        f?.error?.requestId ?? res.headers.get('x-request-id') ?? undefined,
      );
    }
    return (body ?? { success: true, message: '', data: null }) as ApiSuccessBody<T>;
  }

  async request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
    return (await this.parse<T>(await this.raw(method, path, opts))).data;
  }

  /** For list endpoints: returns the items together with pagination metadata. */
  async list<T>(path: string, query?: RequestOptions['query'], opts: Omit<RequestOptions, 'query'> = {}): Promise<Paginated<T>> {
    const body = await this.parse<T[]>(await this.raw('GET', path, { ...opts, query }));
    const pagination = (body.meta?.pagination as PaginationMeta | undefined) ?? {
      page: 1,
      limit: body.data.length,
      total: body.data.length,
      totalPages: 1,
      hasNextPage: false,
      hasPrevPage: false,
    };
    return { items: body.data, pagination };
  }

  get<T>(path: string, query?: RequestOptions['query'], opts?: Omit<RequestOptions, 'query'>) {
    return this.request<T>('GET', path, { ...opts, query });
  }
  post<T>(path: string, body?: unknown, opts?: RequestOptions) {
    return this.request<T>('POST', path, { ...opts, body });
  }
  put<T>(path: string, body?: unknown, opts?: RequestOptions) {
    return this.request<T>('PUT', path, { ...opts, body });
  }
  patch<T>(path: string, body?: unknown, opts?: RequestOptions) {
    return this.request<T>('PATCH', path, { ...opts, body });
  }
  delete<T>(path: string, body?: unknown, opts?: RequestOptions) {
    return this.request<T>('DELETE', path, { ...opts, body });
  }

  // ------------------------------------------------------------ session
  async login(email: string, password: string): Promise<AuthPayload> {
    const payload = await this.post<AuthPayload>('/auth/login', { email, password }, { anonymous: true });
    await this.acceptSession(payload);
    return payload;
  }

  async register(input: { name: string; email: string; password: string; [k: string]: unknown }): Promise<AuthPayload> {
    const payload = await this.post<AuthPayload>('/auth/register', input, { anonymous: true });
    await this.acceptSession(payload);
    return payload;
  }

  async logout(): Promise<void> {
    const refreshToken = await this.tokens.getRefreshToken();
    try {
      await this.post('/auth/logout', refreshToken ? { refreshToken } : {}, { anonymous: true });
    } catch {
      /* logging out locally is what matters */
    }
    this.tokens.setAccessToken(null);
    await this.tokens.setRefreshToken(null);
  }

  private async acceptSession(payload: AuthPayload) {
    this.tokens.setAccessToken(payload.accessToken);
    if (payload.refreshToken) await this.tokens.setRefreshToken(payload.refreshToken);
    this.options.onAuthenticated?.(payload);
  }

  /**
   * Exchanges the refresh token for a new session. Concurrent callers share one in-flight
   * request: refresh tokens rotate, so parallel refreshes would revoke each other.
   */
  refresh(): Promise<boolean> {
    this.refreshing ??= this.doRefresh().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private async doRefresh(): Promise<boolean> {
    const refreshToken = this.options.clientType === 'mobile' ? await this.tokens.getRefreshToken() : null;
    if (this.options.clientType === 'mobile' && !refreshToken) {
      this.expire();
      return false;
    }
    let res: Response;
    try {
      res = await this.send('POST', '/auth/refresh', { anonymous: true, body: refreshToken ? { refreshToken } : {} });
    } catch {
      return false; // offline: keep the session, the caller will see its original error
    }
    if (!res.ok) {
      this.expire();
      return false;
    }
    const body = (await res.json()) as ApiSuccessBody<AuthPayload>;
    await this.acceptSession(body.data);
    return true;
  }

  private expire() {
    this.tokens.setAccessToken(null);
    void this.tokens.setRefreshToken(null);
    this.options.onSessionExpired?.();
  }

  // ------------------------------------------------------------ streaming
  /**
   * POSTs and consumes a Server-Sent Events response (AI tutor). Resolves with the `done`
   * payload; rejects with ApiError on an `error` event or HTTP failure.
   */
  async stream<TMeta = unknown, TDone = unknown>(path: string, body: unknown, handlers: StreamHandlers<TMeta, TDone> = {}): Promise<TDone> {
    const res = await this.raw('POST', path, {
      body,
      headers: { Accept: 'text/event-stream' },
      ...(handlers.signal ? { signal: handlers.signal } : {}),
    });
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('text/event-stream')) {
      // Validation/auth errors arrive as normal JSON envelopes. A JSON success means the
      // server answered without streaming; surface it through onDone.
      const parsed = await this.parse<TDone>(res);
      handlers.onDone?.(parsed.data);
      return parsed.data;
    }
    if (!res.body) throw new ApiError(0, 'STREAM_UNSUPPORTED', 'Streaming is not supported in this environment');
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let result: TDone | undefined;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buffer.indexOf('\n\n')) >= 0) {
        const frame = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        const evt = parseSseFrame(frame);
        if (!evt) continue;
        if (evt.event === 'meta') handlers.onMeta?.(evt.data as TMeta);
        else if (evt.event === 'delta') handlers.onDelta?.((evt.data as { text?: string })?.text ?? String(evt.data ?? ''));
        else if (evt.event === 'done') {
          result = evt.data as TDone;
          handlers.onDone?.(result);
        } else if (evt.event === 'error') {
          const e = evt.data as { code?: string; message?: string; requestId?: string };
          throw new ApiError(500, e.code ?? 'STREAM_ERROR', e.message ?? 'The answer could not be completed', undefined, e.requestId);
        }
      }
    }
    if (result === undefined) throw new ApiError(0, 'STREAM_INTERRUPTED', 'The connection closed before the answer finished');
    return result;
  }
}

export function parseSseFrame(frame: string): { event: string; data: unknown } | null {
  let event = 'message';
  const data: string[] = [];
  for (const line of frame.split('\n')) {
    if (!line || line.startsWith(':')) continue;
    const i = line.indexOf(':');
    const field = i < 0 ? line : line.slice(0, i);
    const value = i < 0 ? '' : line.slice(i + 1).replace(/^ /, '');
    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
  }
  if (!data.length) return null;
  const raw = data.join('\n');
  try {
    return { event, data: JSON.parse(raw) };
  } catch {
    return { event, data: raw };
  }
}
