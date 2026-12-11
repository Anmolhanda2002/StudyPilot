import { createHash, randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import { canManageCatalog } from '../../core/catalog-scope.js';
import { AppError } from '../../core/errors.js';
import type { AuthContext } from '../../core/express.js';
import { logger } from '../../core/logger.js';
import { escapeRegex, toSkip } from '../../core/pagination.js';
import { buildPaginationMeta } from '../../core/response.js';
import { isPlatformScope, toObjectId } from '../../core/tenancy.js';
import { enqueue } from '../../infra/queue.js';
import { storage } from '../../infra/storage.js';
import { getEmbeddingProvider } from '../ai-providers/embeddings.js';
import { CourseModel } from '../courses/course.models.js';
import { assertCanUpload } from '../subscriptions/usage.service.js';
import { DocumentChunkMetadataModel, DocumentModel } from './document.models.js';
import type {
  ListDocumentsQuery,
  SearchDocumentsInput,
  UpdateDocumentInput,
  UploadFields,
} from './documents.validators.js';
import { sniffMimeType } from './extract.js';
import { getVectorStore, type VectorHit } from './vector-store.js';

export interface UploadedFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}

/** Documents a user may read: their own, plus shared (organization/course) documents in their org. */
export function readableFilter(auth: AuthContext): Record<string, unknown> {
  if (isPlatformScope(auth)) return {};
  return {
    $or: [
      { owner: auth.userId },
      { organization: auth.organizationId, visibility: { $in: ['organization', 'course'] } },
    ],
  };
}

function safeFileName(name: string): string {
  // Keep a readable name for display/download; strip path components and control characters.
  const base = name.split(/[\\/]/).pop() ?? 'file';
  // eslint-disable-next-line no-control-regex -- stripping control characters is the point
  return base.replace(/[\u0000-\u001f\u007f"<>|:*?]/g, '_').slice(0, 255) || 'file';
}

async function assertSharingAllowed(auth: AuthContext, visibility: string | undefined, course: string | null | undefined) {
  if (!visibility || visibility === 'private') return null;
  if (!canManageCatalog(auth)) throw AppError.forbidden('Only staff can share documents with an organization or course');
  if (visibility === 'course') {
    if (!course) throw AppError.validation([{ path: 'course', message: 'course is required for course visibility' }]);
    const exists = await CourseModel.exists({
      _id: new Types.ObjectId(course),
      ...(isPlatformScope(auth) ? {} : { organization: auth.organizationId }),
    });
    if (!exists) throw AppError.validation([{ path: 'course', message: 'Course does not exist in your organization' }]);
    return new Types.ObjectId(course);
  }
  return null;
}

export async function uploadDocument(auth: AuthContext, file: UploadedFile | undefined, input: UploadFields) {
  if (!file || file.size === 0) throw AppError.validation([{ path: 'file', message: 'A non-empty file is required' }]);
  if (!auth.organizationId) throw AppError.forbidden('No organization assigned to this account');

  const originalName = safeFileName(file.originalname);
  const mimeType = sniffMimeType(file.buffer, originalName);
  if (!mimeType) {
    throw AppError.validation([
      { path: 'file', message: 'Unsupported or mismatched file type. Allowed: PDF, DOCX, TXT, MD, CSV, PNG, JPEG.' },
    ]);
  }
  await assertCanUpload(auth, file.size);
  const course = await assertSharingAllowed(auth, input.visibility, input.course);

  const checksum = createHash('sha256').update(file.buffer).digest('hex');
  const duplicate = await DocumentModel.findOne({ owner: auth.userId, checksumSha256: checksum }, { _id: 1, title: 1 }).lean();
  if (duplicate) {
    throw new AppError(409, 'CONFLICT', `You already uploaded this file as "${duplicate.title}"`, {
      documentId: String(duplicate._id),
    });
  }

  const storageKey = `documents/${String(auth.organizationId)}/${String(auth.userId)}/${randomUUID()}`;
  await storage.put(storageKey, file.buffer, mimeType);

  const doc = await DocumentModel.create({
    owner: auth.userId,
    organization: auth.organizationId,
    visibility: input.visibility ?? 'private',
    course,
    title: input.title ?? originalName.replace(/\.[^.]+$/, ''),
    originalName,
    mimeType,
    sizeBytes: file.size,
    storageKey,
    checksumSha256: checksum,
    status: 'pending',
  });
  const jobId = await enqueue('document.process', { documentId: String(doc._id) }, { attempts: 3 });
  doc.set('processing.jobId', jobId);
  await doc.save();
  return toView(doc);
}

export async function listDocuments(auth: AuthContext, query: ListDocumentsQuery) {
  const and: Record<string, unknown>[] = [];
  if (query.scope === 'mine') and.push({ owner: auth.userId });
  else if (query.scope === 'shared') {
    and.push({ owner: { $ne: auth.userId } }, readableFilter(auth));
  } else and.push(readableFilter(auth));
  if (query.status) and.push({ status: query.status });
  if (query.course) and.push({ course: new Types.ObjectId(query.course) });
  if (query.search) and.push({ title: { $regex: escapeRegex(query.search), $options: 'i' } });
  const filter = { $and: and };
  const [items, total] = await Promise.all([
    DocumentModel.find(filter, { storageKey: 0, checksumSha256: 0, __v: 0 })
      .sort({ createdAt: -1 })
      .skip(toSkip(query))
      .limit(query.limit)
      .lean(),
    DocumentModel.countDocuments(filter),
  ]);
  return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
}

export async function loadReadableDocument(auth: AuthContext, id: string) {
  const doc = await DocumentModel.findOne({ $and: [{ _id: toObjectId(id, 'Document') }, readableFilter(auth)] });
  if (!doc) throw AppError.notFound('Document');
  return doc;
}

async function loadWritableDocument(auth: AuthContext, id: string) {
  const doc = await loadReadableDocument(auth, id);
  const isOwner = doc.owner.equals(auth.userId);
  const isOrgStaff = canManageCatalog(auth) && (isPlatformScope(auth) || auth.organizationId?.equals(doc.organization));
  if (!isOwner && !isOrgStaff) throw AppError.forbidden('Only the owner can change this document');
  return doc;
}

function toView(doc: InstanceType<typeof DocumentModel>) {
  const o = doc.toObject({ versionKey: false }) as Record<string, unknown>;
  delete o.storageKey;
  return o;
}

export async function getDocument(auth: AuthContext, id: string) {
  return toView(await loadReadableDocument(auth, id));
}

export async function updateDocument(auth: AuthContext, id: string, input: UpdateDocumentInput) {
  const doc = await loadWritableDocument(auth, id);
  if (input.visibility !== undefined || input.course !== undefined) {
    const visibility = input.visibility ?? doc.visibility;
    const course = await assertSharingAllowed(
      auth,
      visibility,
      input.course === undefined ? (doc.course ? String(doc.course) : null) : input.course,
    );
    doc.visibility = visibility;
    doc.course = course;
  }
  if (input.title) doc.title = input.title;
  await doc.save();
  return toView(doc);
}

export async function downloadDocument(auth: AuthContext, id: string) {
  const doc = await loadReadableDocument(auth, id);
  return { buffer: await storage.get(doc.storageKey), mimeType: doc.mimeType, fileName: doc.originalName };
}

export async function deleteDocument(auth: AuthContext, id: string) {
  const doc = await loadWritableDocument(auth, id);
  doc.status = 'deleted';
  doc.set({ deletedAt: new Date() });
  await doc.save();
  // Content is removed immediately; the metadata row stays (soft-deleted) for usage accounting.
  await Promise.all([
    getVectorStore(getEmbeddingProvider().dimensions).deleteByDocument(String(doc._id)),
    DocumentChunkMetadataModel.deleteMany({ document: doc._id }),
    storage.delete(doc.storageKey),
  ]).catch((err: unknown) => logger.error({ err, documentId: String(doc._id) }, 'Failed to purge document content'));
  return doc;
}

export async function reprocessDocument(auth: AuthContext, id: string) {
  const doc = await loadWritableDocument(auth, id);
  if (doc.status === 'processing' || doc.status === 'pending') {
    throw AppError.conflict('This document is already being processed');
  }
  doc.status = 'pending';
  doc.set('processing.error', null);
  const jobId = await enqueue('document.process', { documentId: String(doc._id) }, { attempts: 3 });
  doc.set('processing.jobId', jobId);
  await doc.save();
  return toView(doc);
}

export async function listChunks(auth: AuthContext, id: string, page: number, limit: number) {
  const doc = await loadReadableDocument(auth, id);
  const filter = { document: doc._id };
  const [items, total] = await Promise.all([
    DocumentChunkMetadataModel.find(filter, { __v: 0 }).sort({ chunkIndex: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    DocumentChunkMetadataModel.countDocuments(filter),
  ]);
  return { items, meta: buildPaginationMeta(page, limit, total) };
}

// ---------------------------------------------------------------- retrieval

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  page: number | null;
  heading: string | null;
  text: string;
  score: number;
}

/** Minimum similarity for a chunk to count as relevant (lexical local embeddings score lower). */
function minScore(): number {
  return getEmbeddingProvider().name === 'local' ? 0.12 : 0.35;
}

/**
 * Resolves which completed documents the caller may search. Requested ids the caller cannot read
 * are silently dropped (never an oracle for other users' documents).
 */
export async function resolveSearchableDocuments(
  auth: AuthContext,
  opts: { documentIds?: string[]; course?: string },
): Promise<string[]> {
  const and: Record<string, unknown>[] = [readableFilter(auth), { status: 'completed' }];
  if (opts.documentIds?.length) and.push({ _id: { $in: opts.documentIds.map((d) => new Types.ObjectId(d)) } });
  else if (opts.course) and.push({ course: new Types.ObjectId(opts.course) });
  else and.push({ owner: auth.userId });
  const docs = await DocumentModel.find({ $and: and }, { _id: 1 }).limit(200).lean();
  return docs.map((d) => String(d._id));
}

export async function retrieve(
  auth: AuthContext,
  query: string,
  opts: { documentIds?: string[]; course?: string; limit?: number },
): Promise<RetrievedChunk[]> {
  const ids = await resolveSearchableDocuments(auth, opts);
  if (ids.length === 0) return [];
  const embedder = getEmbeddingProvider();
  const [vector] = await embedder.embed([query], 'query');
  const hits: VectorHit[] = await getVectorStore(embedder.dimensions).search(vector!, ids, opts.limit ?? 6);
  const threshold = minScore();
  return hits
    .filter((h) => h.score >= threshold)
    .map((h) => ({
      chunkId: h.id,
      documentId: h.payload.documentId,
      documentTitle: h.payload.documentTitle,
      page: h.payload.page,
      heading: h.payload.heading,
      text: h.payload.text,
      score: Math.round(h.score * 1000) / 1000,
    }));
}

export async function searchDocuments(auth: AuthContext, input: SearchDocumentsInput) {
  return retrieve(auth, input.query, {
    ...(input.documentIds ? { documentIds: input.documentIds } : {}),
    ...(input.course ? { course: input.course } : {}),
    limit: input.limit,
  });
}

/** Text of a document in reading order, capped, for summary/quiz/flashcard generation. */
export async function getDocumentText(auth: AuthContext, id: string, maxChars = 24_000) {
  const doc = await loadReadableDocument(auth, id);
  if (doc.status !== 'completed') throw AppError.conflict('This document has not finished processing yet');
  const chunks = await getVectorStore(getEmbeddingProvider().dimensions).listChunks(String(doc._id), 400);
  let text = '';
  const used: typeof chunks = [];
  for (const c of chunks) {
    if (text.length + c.text.length > maxChars) break;
    text += `${c.text}\n\n`;
    used.push(c);
  }
  return { doc, text: text.trim(), chunks: used };
}
