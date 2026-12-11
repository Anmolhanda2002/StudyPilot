import { env } from '../../config/env.js';
import { fetchJson, fetchRaw, readNdjson, readSse } from './http.js';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface GenerateRequest {
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  /** Ask the model for a single JSON object. */
  json?: boolean;
  signal?: AbortSignal;
}

export interface Usage {
  promptTokens: number;
  completionTokens: number;
}

export interface GenerateResult {
  text: string;
  usage: Usage;
}

export interface LLMProvider {
  readonly name: string;
  readonly model: string;
  generate(req: GenerateRequest): Promise<GenerateResult>;
  /** Yields text deltas; returns final usage. */
  stream(req: GenerateRequest): AsyncGenerator<string, Usage>;
}

const estimateTokens = (s: string) => Math.ceil(s.length / 4);

// ------------------------------------------------------------------ Gemini
class GeminiProvider implements LLMProvider {
  readonly name = 'gemini';
  readonly model = env.GEMINI_MODEL;
  private readonly base = 'https://generativelanguage.googleapis.com/v1beta/models';

  private body(req: GenerateRequest) {
    const system = req.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    return {
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents: req.messages
        .filter((m) => m.role !== 'system')
        .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      generationConfig: {
        temperature: req.temperature ?? 0.4,
        maxOutputTokens: req.maxTokens ?? 2048,
        ...(req.json ? { responseMimeType: 'application/json' } : {}),
      },
    };
  }

  private headers() {
    return { 'x-goog-api-key': env.GEMINI_API_KEY! };
  }

  async generate(req: GenerateRequest): Promise<GenerateResult> {
    const res = await fetchJson<GeminiResponse>(`${this.base}/${this.model}:generateContent`, {
      headers: this.headers(),
      body: this.body(req),
      ...(req.signal ? { signal: req.signal } : {}),
    });
    return { text: geminiText(res), usage: geminiUsage(res) };
  }

  async *stream(req: GenerateRequest): AsyncGenerator<string, Usage> {
    const res = await fetchRaw(`${this.base}/${this.model}:streamGenerateContent?alt=sse`, {
      headers: this.headers(),
      body: this.body(req),
      ...(req.signal ? { signal: req.signal } : {}),
    });
    let usage: Usage = { promptTokens: 0, completionTokens: 0 };
    for await (const data of readSse(res)) {
      const chunk = JSON.parse(data) as GeminiResponse;
      const text = geminiText(chunk);
      if (text) yield text;
      if (chunk.usageMetadata) usage = geminiUsage(chunk);
    }
    return usage;
  }
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}
const geminiText = (r: GeminiResponse) => (r.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
const geminiUsage = (r: GeminiResponse): Usage => ({
  promptTokens: r.usageMetadata?.promptTokenCount ?? 0,
  completionTokens: r.usageMetadata?.candidatesTokenCount ?? 0,
});

// ------------------------------------------------------------------ Groq (OpenAI-compatible)
interface OpenAIResponse {
  choices?: { message?: { content?: string }; delta?: { content?: string } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  x_groq?: { usage?: { prompt_tokens?: number; completion_tokens?: number } };
}

class GroqProvider implements LLMProvider {
  readonly name = 'groq';
  readonly model = env.GROQ_MODEL;
  private readonly url = 'https://api.groq.com/openai/v1/chat/completions';

  private body(req: GenerateRequest, stream: boolean) {
    return {
      model: this.model,
      messages: req.messages,
      temperature: req.temperature ?? 0.4,
      max_tokens: req.maxTokens ?? 2048,
      stream,
      ...(req.json ? { response_format: { type: 'json_object' } } : {}),
    };
  }

  async generate(req: GenerateRequest): Promise<GenerateResult> {
    const res = await fetchJson<OpenAIResponse>(this.url, {
      headers: { authorization: `Bearer ${env.GROQ_API_KEY}` },
      body: this.body(req, false),
      ...(req.signal ? { signal: req.signal } : {}),
    });
    return {
      text: res.choices?.[0]?.message?.content ?? '',
      usage: { promptTokens: res.usage?.prompt_tokens ?? 0, completionTokens: res.usage?.completion_tokens ?? 0 },
    };
  }

  async *stream(req: GenerateRequest): AsyncGenerator<string, Usage> {
    const res = await fetchRaw(this.url, {
      headers: { authorization: `Bearer ${env.GROQ_API_KEY}` },
      body: this.body(req, true),
      ...(req.signal ? { signal: req.signal } : {}),
    });
    let usage: Usage = { promptTokens: 0, completionTokens: 0 };
    for await (const data of readSse(res)) {
      if (data === '[DONE]') break;
      const chunk = JSON.parse(data) as OpenAIResponse;
      const text = chunk.choices?.[0]?.delta?.content;
      if (text) yield text;
      const u = chunk.x_groq?.usage ?? chunk.usage;
      if (u) usage = { promptTokens: u.prompt_tokens ?? 0, completionTokens: u.completion_tokens ?? 0 };
    }
    return usage;
  }
}

// ------------------------------------------------------------------ Ollama
interface OllamaChunk {
  message?: { content?: string };
  prompt_eval_count?: number;
  eval_count?: number;
  done?: boolean;
}

class OllamaProvider implements LLMProvider {
  readonly name = 'ollama';
  readonly model = env.OLLAMA_MODEL;

  private body(req: GenerateRequest, stream: boolean) {
    return {
      model: this.model,
      messages: req.messages,
      stream,
      ...(req.json ? { format: 'json' } : {}),
      options: { temperature: req.temperature ?? 0.4, num_predict: req.maxTokens ?? 2048 },
    };
  }

  async generate(req: GenerateRequest): Promise<GenerateResult> {
    const res = await fetchJson<OllamaChunk>(`${env.OLLAMA_BASE_URL}/api/chat`, {
      body: this.body(req, false),
      ...(req.signal ? { signal: req.signal } : {}),
    });
    return {
      text: res.message?.content ?? '',
      usage: { promptTokens: res.prompt_eval_count ?? 0, completionTokens: res.eval_count ?? 0 },
    };
  }

  async *stream(req: GenerateRequest): AsyncGenerator<string, Usage> {
    const res = await fetchRaw(`${env.OLLAMA_BASE_URL}/api/chat`, {
      body: this.body(req, true),
      ...(req.signal ? { signal: req.signal } : {}),
    });
    let usage: Usage = { promptTokens: 0, completionTokens: 0 };
    for await (const chunk of readNdjson<OllamaChunk>(res)) {
      if (chunk.message?.content) yield chunk.message.content;
      if (chunk.done) usage = { promptTokens: chunk.prompt_eval_count ?? 0, completionTokens: chunk.eval_count ?? 0 };
    }
    return usage;
  }
}

// ------------------------------------------------------------------ Dev (offline, deterministic)
/**
 * Used only when no real provider is configured and AI_DEV_FALLBACK is on (never in production).
 * It does not "think": callers pass a deterministic `devFallback` that builds a plausible answer
 * from the retrieved sources, so every feature stays usable and testable offline.
 */
export class DevProvider implements LLMProvider {
  readonly name = 'dev';
  readonly model = 'offline-extractive-v1';
  constructor(private readonly fallback: () => string) {}

  async generate(req: GenerateRequest): Promise<GenerateResult> {
    const text = this.fallback();
    return { text, usage: { promptTokens: estimateTokens(req.messages.map((m) => m.content).join('')), completionTokens: estimateTokens(text) } };
  }

  async *stream(req: GenerateRequest): AsyncGenerator<string, Usage> {
    const text = this.fallback();
    for (const piece of text.match(/\S+\s*/g) ?? []) yield piece;
    return { promptTokens: estimateTokens(req.messages.map((m) => m.content).join('')), completionTokens: estimateTokens(text) };
  }
}

const factories: Record<string, () => LLMProvider | null> = {
  gemini: () => (env.GEMINI_API_KEY ? new GeminiProvider() : null),
  groq: () => (env.GROQ_API_KEY ? new GroqProvider() : null),
  ollama: () => (env.OLLAMA_BASE_URL ? new OllamaProvider() : null),
};

let configured: LLMProvider[] | null = null;
/** Configured providers in priority order (AI_PROVIDERS), skipping those without credentials. */
export function getConfiguredProviders(): LLMProvider[] {
  configured ??= env.AI_PROVIDERS.map((name) => factories[name]?.() ?? null).filter((p): p is LLMProvider => p !== null);
  return configured;
}

/** Test hook: inject fake providers. */
export function setProvidersForTesting(providers: LLMProvider[] | null): void {
  configured = providers;
}

/** Approximate USD per 1M tokens (input, output), for cost dashboards only. */
export const PRICE_PER_MTOK: Record<string, [number, number]> = {
  gemini: [0.3, 2.5],
  groq: [0.59, 0.79],
  ollama: [0, 0],
  dev: [0, 0],
};
