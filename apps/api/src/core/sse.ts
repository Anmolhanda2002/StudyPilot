import type { Request, Response } from 'express';
import { AppError } from './errors.js';
import { logger } from './logger.js';

export function wantsStream(req: Request, bodyFlag?: boolean): boolean {
  return bodyFlag === true || (req.get('accept') ?? '').includes('text/event-stream');
}

export interface SseChannel {
  send(event: string, data: unknown): void;
  close(): void;
  /** Aborted when the client disconnects. */
  signal: AbortSignal;
}

/** Opens a Server-Sent Events response. Heartbeats keep proxies from closing idle streams. */
export function openSse(req: Request, res: Response): SseChannel {
  const controller = new AbortController();
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 15_000);
  let closed = false;
  // `res` (not `req`) closes when the client goes away; req 'close' also fires once the body is read.
  res.on('close', () => {
    clearInterval(heartbeat);
    if (!closed) controller.abort();
    closed = true;
  });
  return {
    signal: controller.signal,
    send(event, data) {
      if (closed) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    close() {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      res.end();
    },
  };
}

/** Runs `fn` inside an SSE channel, converting thrown errors into an `error` event. */
export async function runSse(req: Request, res: Response, fn: (sse: SseChannel) => Promise<unknown>): Promise<void> {
  const sse = openSse(req, res);
  try {
    const result = await fn(sse);
    sse.send('done', result);
  } catch (err) {
    const appErr = err instanceof AppError ? err : null;
    if (!appErr) logger.error({ err, requestId: req.id }, 'Streaming request failed');
    sse.send('error', {
      code: appErr?.code ?? 'INTERNAL_ERROR',
      message: appErr?.message ?? 'An unexpected error occurred',
      requestId: String(req.id),
    });
  } finally {
    sse.close();
  }
}
