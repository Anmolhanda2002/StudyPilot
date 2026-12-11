import { Schema, Types, model } from 'mongoose';
import { env } from '../../config/env.js';
import { logger } from '../../core/logger.js';
import { cosine } from '../ai-providers/embeddings.js';
import { fetchJson } from '../ai-providers/http.js';

export interface ChunkPayload {
  documentId: string;
  ownerId: string;
  organizationId: string;
  documentTitle: string;
  chunkIndex: number;
  text: string;
  page: number | null;
  heading: string | null;
}

export interface VectorPoint {
  id: string;
  vector: number[];
  payload: ChunkPayload;
}

export interface VectorHit {
  id: string;
  score: number;
  payload: ChunkPayload;
}

/**
 * Vector store. Authorization happens before a search: callers resolve the set of documents
 * the user may read from MongoDB and pass them as `documentIds`, which every driver applies as a
 * hard filter inside the query. A search without document ids returns nothing.
 */
export interface VectorStore {
  readonly driver: string;
  upsert(points: VectorPoint[]): Promise<void>;
  search(vector: number[], documentIds: string[], limit: number): Promise<VectorHit[]>;
  deleteByDocument(documentId: string): Promise<void>;
  /** Chunks of one document in reading order (summaries, quiz/flashcard generation). */
  listChunks(documentId: string, limit: number): Promise<ChunkPayload[]>;
}

// ------------------------------------------------------------------ MongoDB driver
const vectorChunkSchema = new Schema(
  {
    _id: { type: String, required: true },
    document: { type: Schema.Types.ObjectId, ref: 'Document', required: true },
    owner: { type: Schema.Types.ObjectId, required: true },
    organization: { type: Schema.Types.ObjectId, required: true },
    documentTitle: { type: String, maxlength: 255 },
    chunkIndex: { type: Number, required: true },
    text: { type: String, required: true },
    page: { type: Number, default: null },
    heading: { type: String, default: null },
    vector: { type: [Number], required: true },
  },
  { timestamps: false, versionKey: false },
);
vectorChunkSchema.index({ document: 1, chunkIndex: 1 });
export const VectorChunkModel = model('VectorChunk', vectorChunkSchema);

/**
 * Exact (brute-force) cosine search over the authorised documents' chunks. Bounded by the
 * document filter, so it is fine for personal libraries; switch to Qdrant for large corpora.
 */
class MongoVectorStore implements VectorStore {
  readonly driver = 'mongo';
  private static readonly MAX_SCAN = 20_000;

  async upsert(points: VectorPoint[]): Promise<void> {
    if (points.length === 0) return;
    await VectorChunkModel.bulkWrite(
      points.map((p) => ({
        replaceOne: {
          filter: { _id: p.id },
          replacement: {
            _id: p.id,
            document: new Types.ObjectId(p.payload.documentId),
            owner: new Types.ObjectId(p.payload.ownerId),
            organization: new Types.ObjectId(p.payload.organizationId),
            documentTitle: p.payload.documentTitle,
            chunkIndex: p.payload.chunkIndex,
            text: p.payload.text,
            page: p.payload.page,
            heading: p.payload.heading,
            vector: p.vector,
          },
          upsert: true,
        },
      })),
    );
  }

  async search(vector: number[], documentIds: string[], limit: number): Promise<VectorHit[]> {
    if (documentIds.length === 0) return [];
    const rows = await VectorChunkModel.find({ document: { $in: documentIds } })
      .limit(MongoVectorStore.MAX_SCAN)
      .lean();
    return rows
      .map((r) => ({ id: r._id, score: cosine(vector, r.vector), payload: toPayload(r) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  async deleteByDocument(documentId: string): Promise<void> {
    await VectorChunkModel.deleteMany({ document: documentId });
  }

  async listChunks(documentId: string, limit: number): Promise<ChunkPayload[]> {
    const rows = await VectorChunkModel.find({ document: documentId }, { vector: 0 })
      .sort({ chunkIndex: 1 })
      .limit(limit)
      .lean();
    return rows.map(toPayload);
  }
}

function toPayload(r: {
  document: unknown;
  owner: unknown;
  organization: unknown;
  documentTitle?: string | null;
  chunkIndex: number;
  text: string;
  page?: number | null;
  heading?: string | null;
}): ChunkPayload {
  return {
    documentId: String(r.document),
    ownerId: String(r.owner),
    organizationId: String(r.organization),
    documentTitle: r.documentTitle ?? '',
    chunkIndex: r.chunkIndex,
    text: r.text,
    page: r.page ?? null,
    heading: r.heading ?? null,
  };
}

// ------------------------------------------------------------------ Qdrant driver
class QdrantVectorStore implements VectorStore {
  readonly driver = 'qdrant';
  private ready: Promise<void> | null = null;
  private readonly base = env.QDRANT_URL!.replace(/\/$/, '');
  private readonly collection = env.QDRANT_COLLECTION;

  constructor(private readonly dimensions: number) {}

  private headers(): Record<string, string> {
    return env.QDRANT_API_KEY ? { 'api-key': env.QDRANT_API_KEY } : {};
  }

  private call<T>(path: string, method: string, body?: unknown): Promise<T> {
    return fetchJson<T>(`${this.base}${path}`, { method, body, headers: this.headers(), timeoutMs: 30_000 });
  }

  private ensureCollection(): Promise<void> {
    this.ready ??= (async () => {
      try {
        await this.call(`/collections/${this.collection}`, 'GET');
      } catch {
        logger.info({ collection: this.collection }, 'Creating Qdrant collection');
        await this.call(`/collections/${this.collection}`, 'PUT', {
          vectors: { size: this.dimensions, distance: 'Cosine' },
        });
        await this.call(`/collections/${this.collection}/index`, 'PUT', {
          field_name: 'documentId',
          field_schema: 'keyword',
        });
      }
    })().catch((err: unknown) => {
      this.ready = null;
      throw err;
    });
    return this.ready;
  }

  async upsert(points: VectorPoint[]): Promise<void> {
    if (points.length === 0) return;
    await this.ensureCollection();
    for (let i = 0; i < points.length; i += 128) {
      await this.call(`/collections/${this.collection}/points?wait=true`, 'PUT', {
        points: points.slice(i, i + 128).map((p) => ({ id: p.id, vector: p.vector, payload: p.payload })),
      });
    }
  }

  async search(vector: number[], documentIds: string[], limit: number): Promise<VectorHit[]> {
    if (documentIds.length === 0) return [];
    await this.ensureCollection();
    const res = await this.call<{ result: { id: string; score: number; payload: ChunkPayload }[] }>(
      `/collections/${this.collection}/points/search`,
      'POST',
      {
        vector,
        limit,
        with_payload: true,
        filter: { must: [{ key: 'documentId', match: { any: documentIds } }] },
      },
    );
    return res.result.map((r) => ({ id: String(r.id), score: r.score, payload: r.payload }));
  }

  async deleteByDocument(documentId: string): Promise<void> {
    await this.ensureCollection();
    await this.call(`/collections/${this.collection}/points/delete?wait=true`, 'POST', {
      filter: { must: [{ key: 'documentId', match: { value: documentId } }] },
    });
  }

  async listChunks(documentId: string, limit: number): Promise<ChunkPayload[]> {
    await this.ensureCollection();
    const res = await this.call<{ result: { points: { payload: ChunkPayload }[] } }>(
      `/collections/${this.collection}/points/scroll`,
      'POST',
      {
        limit,
        with_payload: true,
        with_vector: false,
        filter: { must: [{ key: 'documentId', match: { value: documentId } }] },
      },
    );
    return res.result.points.map((p) => p.payload).sort((a, b) => a.chunkIndex - b.chunkIndex);
  }
}

let store: VectorStore | null = null;
export function getVectorStore(dimensions: number): VectorStore {
  store ??= env.VECTOR_STORE === 'qdrant' ? new QdrantVectorStore(dimensions) : new MongoVectorStore();
  return store;
}
