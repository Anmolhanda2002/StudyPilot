import type { Types } from 'mongoose';
import type { ZodType } from 'zod';
import { env } from '../../config/env.js';
import { AppError } from '../../core/errors.js';
import { logger } from '../../core/logger.js';
import { AIUsageLogModel } from './ai-usage-log.model.js';
import { ProviderError } from './http.js';
import {
  DevProvider,
  PRICE_PER_MTOK,
  getConfiguredProviders,
  type ChatMessage,
  type LLMProvider,
  type Usage,
} from './llm.js';

export type AIFeature =
  | 'tutor'
  | 'quiz'
  | 'flashcards'
  | 'summary'
  | 'planner'
  | 'explanation'
  | 'recommendation'
  | 'embedding'
  | 'document_analysis';

export interface AICallContext {
  feature: AIFeature;
  userId?: Types.ObjectId | null;
  organizationId?: Types.ObjectId | null;
  requestId?: string;
}

export interface AICallResult<T> {
  data: T;
  provider: string;
  model: string;
  usage: Usage;
}

function providerChain(devFallback: () => string): LLMProvider[] {
  const providers = getConfiguredProviders();
  if (providers.length > 0) return providers;
  if (env.AI_DEV_FALLBACK) return [new DevProvider(devFallback)];
  throw AppError.unavailable('AI features are not configured on this server');
}

async function logUsage(
  ctx: AICallContext,
  provider: LLMProvider,
  operation: 'text' | 'structured' | 'stream',
  status: 'success' | 'error',
  usage: Usage,
  startedAt: number,
  isFallback: boolean,
  errorCode?: string,
) {
  const [inPrice, outPrice] = PRICE_PER_MTOK[provider.name] ?? [0, 0];
  try {
    await AIUsageLogModel.create({
      user: ctx.userId ?? null,
      organization: ctx.organizationId ?? null,
      feature: ctx.feature,
      provider: provider.name,
      model: provider.model,
      operation,
      status,
      isFallback,
      promptTokens: usage.promptTokens,
      completionTokens: usage.completionTokens,
      totalTokens: usage.promptTokens + usage.completionTokens,
      estimatedCostUsd: (usage.promptTokens * inPrice + usage.completionTokens * outPrice) / 1_000_000,
      latencyMs: Date.now() - startedAt,
      errorCode: errorCode ?? null,
      requestId: ctx.requestId ?? null,
    });
  } catch (err) {
    logger.error({ err }, 'Failed to write AI usage log');
  }
}

const ZERO: Usage = { promptTokens: 0, completionTokens: 0 };
const errCode = (err: unknown) => (err instanceof ProviderError ? err.code : 'UNKNOWN');

/** Plain text generation with provider fallback. */
export async function generateText(
  ctx: AICallContext,
  messages: ChatMessage[],
  opts: { temperature?: number; maxTokens?: number; devFallback: () => string },
): Promise<AICallResult<string>> {
  const chain = providerChain(opts.devFallback);
  let lastError: unknown;
  for (const [i, provider] of chain.entries()) {
    const started = Date.now();
    try {
      const res = await provider.generate({ messages, temperature: opts.temperature, maxTokens: opts.maxTokens });
      await logUsage(ctx, provider, 'text', 'success', res.usage, started, i > 0);
      return { data: res.text.trim(), provider: provider.name, model: provider.model, usage: res.usage };
    } catch (err) {
      lastError = err;
      logger.warn({ err: (err as Error).message, provider: provider.name }, 'AI provider failed; trying next');
      await logUsage(ctx, provider, 'text', 'error', ZERO, started, i > 0, errCode(err));
    }
  }
  logger.error({ err: lastError }, 'All AI providers failed');
  throw AppError.unavailable('The AI service is temporarily unavailable. Please try again.');
}

/** Extracts the first JSON object/array from a model reply (handles ```json fences and prose). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = (fenced?.[1] ?? text).trim();
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.search(/[[{]/);
    const end = Math.max(candidate.lastIndexOf('}'), candidate.lastIndexOf(']'));
    if (start >= 0 && end > start) return JSON.parse(candidate.slice(start, end + 1));
    throw new Error('No JSON found in model output');
  }
}

/**
 * Structured generation: asks for JSON, validates it with a Zod schema, retries once with the
 * validation errors (self-repair), then falls back to the next provider. Model output is never
 * trusted: whatever comes back must pass the schema before any caller sees it.
 */
export async function generateStructured<T>(
  ctx: AICallContext,
  messages: ChatMessage[],
  schema: ZodType<T>,
  opts: { temperature?: number; maxTokens?: number; devFallback: () => T },
): Promise<AICallResult<T>> {
  const chain = providerChain(() => JSON.stringify(opts.devFallback()));
  let lastError: unknown;
  for (const [i, provider] of chain.entries()) {
    let convo = messages;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const started = Date.now();
      try {
        const res = await provider.generate({
          messages: convo,
          temperature: opts.temperature ?? 0.3,
          maxTokens: opts.maxTokens ?? 4096,
          json: true,
        });
        const text = res.text;
        const parsed = schema.safeParse(extractJson(text));
        if (parsed.success) {
          await logUsage(ctx, provider, 'structured', 'success', res.usage, started, i > 0);
          return { data: parsed.data, provider: provider.name, model: provider.model, usage: res.usage };
        }
        await logUsage(ctx, provider, 'structured', 'error', res.usage, started, i > 0, 'SCHEMA_MISMATCH');
        lastError = new Error('Output failed schema validation');
        const issues = parsed.error.issues.slice(0, 8).map((x) => `${x.path.join('.')}: ${x.message}`).join('; ');
        convo = [
          ...messages,
          { role: 'assistant', content: text.slice(0, 8000) },
          { role: 'user', content: `Your JSON did not match the required schema (${issues}). Reply with corrected JSON only.` },
        ];
      } catch (err) {
        lastError = err;
        if (err instanceof ProviderError) {
          await logUsage(ctx, provider, 'structured', 'error', ZERO, started, i > 0, err.code);
          break; // provider problem: go to the next provider
        }
        // JSON parse failure: one repair attempt with the same provider.
        await logUsage(ctx, provider, 'structured', 'error', ZERO, started, i > 0, 'INVALID_JSON');
        convo = [...messages, { role: 'user', content: 'Reply with a single valid JSON object only, no prose.' }];
      }
    }
  }
  logger.error({ err: lastError }, 'Structured generation failed on all providers');
  throw AppError.unavailable('The AI service could not produce a valid result. Please try again.');
}

export interface StreamHandle {
  /** Text deltas. Errors before the first token transparently fall back to the next provider. */
  deltas: AsyncGenerator<string>;
  /** Resolves after the stream ends with the provider that served it. */
  done: Promise<{ provider: string; model: string; usage: Usage }>;
}

export function streamText(
  ctx: AICallContext,
  messages: ChatMessage[],
  opts: { temperature?: number; maxTokens?: number; devFallback: () => string; signal?: AbortSignal },
): StreamHandle {
  let resolveDone!: (v: { provider: string; model: string; usage: Usage }) => void;
  let rejectDone!: (e: unknown) => void;
  const done = new Promise<{ provider: string; model: string; usage: Usage }>((res, rej) => {
    resolveDone = res;
    rejectDone = rej;
  });
  done.catch(() => undefined);

  async function* run(): AsyncGenerator<string> {
    const chain = providerChain(opts.devFallback);
    let lastError: unknown;
    for (const [i, provider] of chain.entries()) {
      const started = Date.now();
      let emitted = false;
      try {
        const gen = provider.stream({
          messages,
          temperature: opts.temperature,
          maxTokens: opts.maxTokens,
          ...(opts.signal ? { signal: opts.signal } : {}),
        });
        let step = await gen.next();
        while (!step.done) {
          emitted = true;
          yield step.value;
          step = await gen.next();
        }
        await logUsage(ctx, provider, 'stream', 'success', step.value, started, i > 0);
        resolveDone({ provider: provider.name, model: provider.model, usage: step.value });
        return;
      } catch (err) {
        lastError = err;
        await logUsage(ctx, provider, 'stream', 'error', ZERO, started, i > 0, errCode(err));
        if (emitted) break; // cannot switch providers mid-answer
      }
    }
    const error = AppError.unavailable('The AI service is temporarily unavailable. Please try again.');
    logger.error({ err: lastError }, 'Streaming failed');
    rejectDone(error);
    throw error;
  }

  return { deltas: run(), done };
}
