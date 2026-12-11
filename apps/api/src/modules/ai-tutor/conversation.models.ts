import { Schema, model, type InferSchemaType } from 'mongoose';
import { softDeletePlugin } from '../../db/soft-delete.plugin.js';

const conversationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    title: { type: String, trim: true, maxlength: 200, default: 'New conversation' },
    // general: free chat. documents: grounded on `documents`. course: grounded on course material.
    mode: { type: String, enum: ['general', 'documents', 'course'], default: 'general' },
    documents: [{ type: Schema.Types.ObjectId, ref: 'Document' }],
    course: { type: Schema.Types.ObjectId, ref: 'Course', default: null },
    language: { type: String, enum: ['en', 'hi', 'pa'], default: 'en' },
    explanationStyle: {
      type: String,
      enum: ['default', 'beginner', 'simple_english'],
      default: 'default',
    },
    messageCount: { type: Number, default: 0, min: 0 },
    lastMessageAt: { type: Date, default: null },
    // Rolling summary of older turns, so long chats fit the model's context window.
    memorySummary: { type: String, maxlength: 8000, default: null },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true },
);
conversationSchema.index({ user: 1, isArchived: 1, lastMessageAt: -1 });
conversationSchema.plugin(softDeletePlugin);

const citationSchema = new Schema(
  {
    document: { type: Schema.Types.ObjectId, ref: 'Document', required: true },
    documentTitle: { type: String, maxlength: 255 },
    chunkId: { type: String, required: true },
    page: { type: Number, default: null },
    excerpt: { type: String, maxlength: 1000 },
    score: { type: Number },
  },
  { _id: false },
);

const messageSchema = new Schema(
  {
    conversation: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true, maxlength: 50_000 },
    citations: [citationSchema],
    // Set when the assistant could not ground its answer in the provided sources.
    groundingStatus: {
      type: String,
      enum: ['grounded', 'not_found', 'not_applicable'],
      default: 'not_applicable',
    },
    status: { type: String, enum: ['complete', 'streaming', 'failed'], default: 'complete' },
    // For regenerated answers: the user message this reply answers.
    replyTo: { type: Schema.Types.ObjectId, ref: 'Message', default: null },
    provider: { type: String, default: null },
    model: { type: String, default: null },
    usage: {
      promptTokens: { type: Number, default: 0 },
      completionTokens: { type: Number, default: 0 },
    },
    feedback: { type: String, enum: ['up', 'down', null], default: null },
  },
  { timestamps: true },
);
messageSchema.index({ conversation: 1, createdAt: 1 });
messageSchema.index({ user: 1, createdAt: -1 });

export type Conversation = InferSchemaType<typeof conversationSchema>;
export type Message = InferSchemaType<typeof messageSchema>;
export const ConversationModel = model('Conversation', conversationSchema);
export const MessageModel = model('Message', messageSchema);
