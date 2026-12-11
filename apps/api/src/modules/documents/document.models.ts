import { Schema, model, type InferSchemaType } from 'mongoose';
import { softDeletePlugin } from '../../db/soft-delete.plugin.js';

export const DOCUMENT_STATUSES = [
  'uploaded',
  'pending',
  'processing',
  'completed',
  'failed',
  'deleted',
] as const;

export const SUPPORTED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/markdown',
  'text/csv',
  'image/png',
  'image/jpeg',
] as const;

/**
 * Uploaded file metadata. The binary lives in object storage (`storageKey`); extracted text
 * lives in the vector database as chunk payloads. MongoDB only keeps lightweight metadata.
 */
const documentSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    // private: owner only. organization: published by staff for org members. course: course members.
    visibility: { type: String, enum: ['private', 'organization', 'course'], default: 'private' },
    course: { type: Schema.Types.ObjectId, ref: 'Course', default: null },
    title: { type: String, required: true, trim: true, maxlength: 255 },
    originalName: { type: String, required: true, maxlength: 255 },
    mimeType: { type: String, enum: SUPPORTED_DOCUMENT_MIME_TYPES, required: true },
    sizeBytes: { type: Number, required: true, min: 1 },
    storageKey: { type: String, required: true, maxlength: 512 },
    checksumSha256: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    status: { type: String, enum: DOCUMENT_STATUSES, default: 'uploaded' },
    processing: {
      attempts: { type: Number, default: 0 },
      startedAt: { type: Date, default: null },
      completedAt: { type: Date, default: null },
      error: { type: String, maxlength: 1000, default: null },
      jobId: { type: String, default: null },
    },
    pageCount: { type: Number, min: 0, default: null },
    chunkCount: { type: Number, min: 0, default: 0 },
    language: { type: String, maxlength: 10, default: null },
    ocrApplied: { type: Boolean, default: false },
    embedding: {
      provider: { type: String, default: null },
      model: { type: String, default: null },
      dimensions: { type: Number, default: null },
      collection: { type: String, default: null },
    },
    aiSummary: { type: String, maxlength: 20_000, default: null },
  },
  { timestamps: true },
);
documentSchema.index({ owner: 1, status: 1, createdAt: -1 });
documentSchema.index({ organization: 1, visibility: 1 });
documentSchema.index({ course: 1, visibility: 1 });
documentSchema.index({ owner: 1, checksumSha256: 1 });
documentSchema.plugin(softDeletePlugin);

/**
 * Per-chunk bookkeeping that links a vector point back to its source. Only a short preview is
 * stored here; the full chunk text is held in the vector store payload.
 */
const documentChunkMetadataSchema = new Schema(
  {
    document: { type: Schema.Types.ObjectId, ref: 'Document', required: true },
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    chunkIndex: { type: Number, required: true, min: 0 },
    vectorId: { type: String, required: true },
    pageStart: { type: Number, min: 1, default: null },
    pageEnd: { type: Number, min: 1, default: null },
    heading: { type: String, maxlength: 300, default: null },
    charCount: { type: Number, required: true, min: 0 },
    tokenCount: { type: Number, min: 0, default: null },
    contentHash: { type: String, required: true },
    preview: { type: String, maxlength: 300 },
  },
  { timestamps: true },
);
documentChunkMetadataSchema.index({ document: 1, chunkIndex: 1 }, { unique: true });
documentChunkMetadataSchema.index({ vectorId: 1 }, { unique: true });
documentChunkMetadataSchema.index({ owner: 1 });

export type DocumentRecord = InferSchemaType<typeof documentSchema>;
export type DocumentChunkMetadata = InferSchemaType<typeof documentChunkMetadataSchema>;
export const DocumentModel = model('Document', documentSchema);
export const DocumentChunkMetadataModel = model('DocumentChunkMetadata', documentChunkMetadataSchema);
