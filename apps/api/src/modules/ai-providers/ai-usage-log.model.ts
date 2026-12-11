import { Schema, model, type InferSchemaType } from 'mongoose';

/** One row per LLM / embedding call. Never stores prompts, completions or document text. */
const aiUsageLogSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', default: null },
    feature: {
      type: String,
      enum: [
        'tutor',
        'quiz',
        'flashcards',
        'summary',
        'planner',
        'explanation',
        'recommendation',
        'embedding',
        'document_analysis',
      ],
      required: true,
    },
    provider: { type: String, required: true, maxlength: 40 },
    model: { type: String, required: true, maxlength: 120 },
    operation: { type: String, enum: ['text', 'structured', 'stream', 'embedding'], required: true },
    status: { type: String, enum: ['success', 'error'], required: true },
    // True when this call was served by a fallback after the primary provider failed.
    isFallback: { type: Boolean, default: false },
    promptTokens: { type: Number, min: 0, default: 0 },
    completionTokens: { type: Number, min: 0, default: 0 },
    totalTokens: { type: Number, min: 0, default: 0 },
    estimatedCostUsd: { type: Number, min: 0, default: 0 },
    latencyMs: { type: Number, min: 0, default: 0 },
    errorCode: { type: String, maxlength: 60, default: null },
    requestId: { type: String, maxlength: 64, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
aiUsageLogSchema.index({ organization: 1, createdAt: -1 });
aiUsageLogSchema.index({ user: 1, createdAt: -1 });
aiUsageLogSchema.index({ provider: 1, model: 1, createdAt: -1 });
aiUsageLogSchema.index({ feature: 1, createdAt: -1 });

export type AIUsageLog = InferSchemaType<typeof aiUsageLogSchema>;
export const AIUsageLogModel = model('AIUsageLog', aiUsageLogSchema);
