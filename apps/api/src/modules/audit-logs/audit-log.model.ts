import { Schema, model, type InferSchemaType } from 'mongoose';

/** Append-only security and administration trail. Never stores secrets or document content. */
const auditLogSchema = new Schema(
  {
    actor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    actorRole: { type: String, default: null },
    actorEmail: { type: String, default: null },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', default: null },
    action: { type: String, required: true, maxlength: 100 },
    resourceType: { type: String, maxlength: 60, default: null },
    resourceId: { type: String, maxlength: 64, default: null },
    status: { type: String, enum: ['success', 'failure'], default: 'success' },
    ip: { type: String, maxlength: 64 },
    userAgent: { type: String, maxlength: 512 },
    requestId: { type: String, maxlength: 64 },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditLogSchema.index({ organization: 1, createdAt: -1 });
auditLogSchema.index({ actor: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ resourceType: 1, resourceId: 1 });

export type AuditLog = InferSchemaType<typeof auditLogSchema>;
export const AuditLogModel = model('AuditLog', auditLogSchema);
