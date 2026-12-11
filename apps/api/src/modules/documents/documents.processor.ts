import { createHash, randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { logger } from '../../core/logger.js';
import { registerProcessor } from '../../infra/queue.js';
import { storage } from '../../infra/storage.js';
import { getEmbeddingProvider } from '../ai-providers/embeddings.js';
import { notify } from '../notifications/notifications.service.js';
import { chunkPages } from './chunker.js';
import { DocumentChunkMetadataModel, DocumentModel } from './document.models.js';
import { ExtractionError, detectLanguage, extractText } from './extract.js';
import { getVectorStore, type VectorPoint } from './vector-store.js';

const EMBED_BATCH = 64;
const MAX_CHUNKS = 5000;

/**
 * Ingestion pipeline: storage → text extraction (OCR for images) → structure-aware chunking →
 * embeddings → vector store + chunk metadata. Idempotent: a retry first removes anything a
 * previous attempt wrote. Document text is treated purely as data here; it is never executed
 * or interpreted as instructions.
 */
export async function processDocument(documentId: string, attempt: number, maxAttempts: number): Promise<void> {
  const doc = await DocumentModel.findById(documentId);
  if (!doc || doc.status === 'deleted') return;

  doc.status = 'processing';
  doc.set('processing.startedAt', new Date());
  doc.set('processing.attempts', (doc.processing?.attempts ?? 0) + 1);
  doc.set('processing.error', null);
  await doc.save();

  const embedder = getEmbeddingProvider();
  const vectors = getVectorStore(embedder.dimensions);

  try {
    await Promise.all([vectors.deleteByDocument(documentId), DocumentChunkMetadataModel.deleteMany({ document: doc._id })]);

    const buffer = await storage.get(doc.storageKey);
    const extraction = await extractText(buffer, doc.mimeType);
    const chunks = chunkPages(extraction.pages, env.CHUNK_SIZE, env.CHUNK_OVERLAP).slice(0, MAX_CHUNKS);
    if (chunks.length === 0) throw new ExtractionError('No readable text was found in this document');

    for (let i = 0; i < chunks.length; i += EMBED_BATCH) {
      const batch = chunks.slice(i, i + EMBED_BATCH);
      const embeddings = await embedder.embed(
        batch.map((c) => (c.heading ? `${c.heading}\n${c.text}` : c.text)),
        'document',
      );
      const points: VectorPoint[] = batch.map((c, j) => ({
        id: randomUUID(),
        vector: embeddings[j]!,
        payload: {
          documentId,
          ownerId: String(doc.owner),
          organizationId: String(doc.organization),
          documentTitle: doc.title,
          chunkIndex: c.index,
          text: c.text,
          page: c.page,
          heading: c.heading,
        },
      }));
      await vectors.upsert(points);
      await DocumentChunkMetadataModel.insertMany(
        points.map((p, j) => ({
          document: doc._id,
          owner: doc.owner,
          organization: doc.organization,
          chunkIndex: batch[j]!.index,
          vectorId: p.id,
          pageStart: batch[j]!.page,
          pageEnd: batch[j]!.pageEnd,
          heading: batch[j]!.heading,
          charCount: batch[j]!.text.length,
          tokenCount: Math.ceil(batch[j]!.text.length / 4),
          contentHash: createHash('sha256').update(batch[j]!.text).digest('hex'),
          preview: batch[j]!.text.slice(0, 280),
        })),
      );
    }

    doc.status = 'completed';
    doc.chunkCount = chunks.length;
    doc.pageCount = extraction.pageCount;
    doc.ocrApplied = extraction.ocrApplied;
    doc.language = detectLanguage(extraction.pages.map((p) => p.text).join(' '));
    doc.set('processing.completedAt', new Date());
    doc.set('embedding', {
      provider: embedder.name,
      model: embedder.model,
      dimensions: embedder.dimensions,
      collection: vectors.driver === 'qdrant' ? env.QDRANT_COLLECTION : 'mongo',
    });
    await doc.save();

    await notify({
      user: doc.owner,
      organization: doc.organization,
      type: 'document_processed',
      title: 'Document ready',
      body: `"${doc.title}" is processed and ready for the AI tutor, quizzes and flashcards.`,
      data: { route: `/documents/${documentId}` },
    });
  } catch (err) {
    const permanent = err instanceof ExtractionError;
    const final = permanent || attempt >= maxAttempts;
    logger.warn({ err, documentId, attempt, final }, 'Document processing failed');
    if (!final) {
      doc.status = 'pending';
      await doc.save();
      throw err; // let the queue retry
    }
    doc.status = 'failed';
    doc.set(
      'processing.error',
      permanent ? (err as Error).message : 'Processing failed after several attempts. Try reprocessing later.',
    );
    await doc.save();
    await vectors.deleteByDocument(documentId).catch(() => undefined);
    await notify({
      user: doc.owner,
      organization: doc.organization,
      type: 'document_failed',
      title: 'Document processing failed',
      body: `"${doc.title}": ${doc.processing?.error ?? 'processing failed'}`,
      data: { route: `/documents/${documentId}` },
    });
  }
}

registerProcessor('document.process', async ({ documentId }, ctx) => {
  await processDocument(documentId, ctx.attempt, ctx.maxAttempts);
});
