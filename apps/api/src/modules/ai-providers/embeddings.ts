import { createHash } from 'node:crypto';
import { env } from '../../config/env.js';
import { fetchJson } from './http.js';

export interface EmbeddingProvider {
  readonly name: string;
  readonly model: string;
  readonly dimensions: number;
  /** `query` vs `document` lets providers that distinguish the two optimise retrieval. */
  embed(texts: string[], kind: 'document' | 'query'): Promise<number[][]>;
}

export function normalize(v: number[]): number[] {
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / norm);
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length && i < b.length; i += 1) dot += a[i]! * b[i]!;
  return dot; // vectors are L2-normalised
}

const STOPWORDS = new Set(
  'a an and are as at be by for from has have in is it its of on or that the this to was were will with what which who how why when where do does'.split(' '),
);

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

/**
 * Offline embedding: feature-hashed unigrams + bigrams (TF, sublinear) into a fixed-size vector.
 * It is lexical rather than semantic, but deterministic, dependency-free and good enough for
 * development, tests and air-gapped installs. Use Gemini or Ollama embeddings in production.
 */
class LocalHashEmbedding implements EmbeddingProvider {
  readonly name = 'local';
  readonly model = 'hash-ngram-v1';
  readonly dimensions = 512;

  private bucket(token: string): [number, number] {
    const h = createHash('md5').update(token).digest();
    return [h.readUInt32LE(0) % this.dimensions, h[4]! & 1 ? 1 : -1];
  }

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((text) => {
      const v = new Array<number>(this.dimensions).fill(0);
      const tokens = tokenize(text);
      const counts = new Map<string, number>();
      tokens.forEach((t, i) => {
        counts.set(t, (counts.get(t) ?? 0) + 1);
        if (i > 0) counts.set(`${tokens[i - 1]}_${t}`, (counts.get(`${tokens[i - 1]}_${t}`) ?? 0) + 0.5);
      });
      for (const [token, c] of counts) {
        const [idx, sign] = this.bucket(token);
        v[idx]! += sign * (1 + Math.log(c));
      }
      return normalize(v);
    });
  }
}

class GeminiEmbedding implements EmbeddingProvider {
  readonly name = 'gemini';
  readonly model = env.EMBEDDING_MODEL ?? 'gemini-embedding-001';
  readonly dimensions = 768;

  async embed(texts: string[], kind: 'document' | 'query'): Promise<number[][]> {
    const out: number[][] = [];
    for (let i = 0; i < texts.length; i += 100) {
      const batch = texts.slice(i, i + 100);
      const res = await fetchJson<{ embeddings: { values: number[] }[] }>(
        `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:batchEmbedContents`,
        {
          headers: { 'x-goog-api-key': env.GEMINI_API_KEY! },
          body: {
            requests: batch.map((text) => ({
              model: `models/${this.model}`,
              content: { parts: [{ text }] },
              taskType: kind === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT',
              outputDimensionality: this.dimensions,
            })),
          },
        },
      );
      out.push(...res.embeddings.map((e) => normalize(e.values)));
    }
    return out;
  }
}

class OllamaEmbedding implements EmbeddingProvider {
  readonly name = 'ollama';
  readonly model = env.EMBEDDING_MODEL ?? 'nomic-embed-text';
  readonly dimensions = 768;

  async embed(texts: string[]): Promise<number[][]> {
    const res = await fetchJson<{ embeddings: number[][] }>(`${env.OLLAMA_BASE_URL}/api/embed`, {
      body: { model: this.model, input: texts },
    });
    return res.embeddings.map(normalize);
  }
}

let provider: EmbeddingProvider | null = null;
export function getEmbeddingProvider(): EmbeddingProvider {
  provider ??=
    env.EMBEDDING_PROVIDER === 'gemini'
      ? new GeminiEmbedding()
      : env.EMBEDDING_PROVIDER === 'ollama'
        ? new OllamaEmbedding()
        : new LocalHashEmbedding();
  return provider;
}
