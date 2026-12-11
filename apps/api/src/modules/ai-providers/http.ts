import { env } from '../../config/env.js';

/** Error from an upstream AI provider. `retryable` drives fallback to the next provider. */
export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly retryable: boolean,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

function classify(status: number): { code: string; retryable: boolean } {
  if (status === 429) return { code: 'RATE_LIMITED', retryable: true };
  if (status === 401 || status === 403) return { code: 'AUTH_FAILED', retryable: true };
  if (status >= 500) return { code: 'UPSTREAM_ERROR', retryable: true };
  if (status === 400 || status === 422) return { code: 'BAD_REQUEST', retryable: true };
  return { code: `HTTP_${status}`, retryable: true };
}

export interface FetchOptions {
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
  method?: string;
  signal?: AbortSignal;
}

/** POST JSON with a timeout. Never includes request bodies (prompts) in thrown errors. */
export async function fetchRaw(url: string, opts: FetchOptions = {}): Promise<Response> {
  const timeout = AbortSignal.timeout(opts.timeoutMs ?? env.AI_TIMEOUT_MS);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? 'POST',
      headers: { 'content-type': 'application/json', ...opts.headers },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal,
    });
  } catch (err) {
    const name = (err as Error).name;
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new ProviderError('Provider request timed out', 'TIMEOUT', true);
    }
    throw new ProviderError('Provider is unreachable', 'NETWORK_ERROR', true);
  }
  if (!res.ok) {
    const { code, retryable } = classify(res.status);
    // Read (and discard) a bounded slice of the error body for logs; it never reaches clients.
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    throw new ProviderError(`Provider returned ${res.status}: ${detail}`, code, retryable, res.status);
  }
  return res;
}

export async function fetchJson<T>(url: string, opts: FetchOptions = {}): Promise<T> {
  const res = await fetchRaw(url, opts);
  return (await res.json()) as T;
}

/** Parses a text/event-stream body into `data:` payloads. */
export async function* readSse(res: Response): AsyncGenerator<string> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (line.startsWith('data:')) yield line.slice(5).trim();
    }
  }
  if (buffer.trim().startsWith('data:')) yield buffer.trim().slice(5).trim();
}

/** Parses newline-delimited JSON (Ollama streaming). */
export async function* readNdjson<T>(res: Response): AsyncGenerator<T> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (line) yield JSON.parse(line) as T;
    }
  }
  if (buffer.trim()) yield JSON.parse(buffer) as T;
}
