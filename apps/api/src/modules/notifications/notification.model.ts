import { Schema, model, type InferSchemaType } from 'mongoose';

const notificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    type: {
      type: String,
      enum: [
        'document_processed',
        'document_failed',
        'quiz_ready',
        'exam_result',
        'flashcard_reminder',
        'study_session_reminder',
        'announcement',
        'subscription',
        'system',
      ],
      required: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    body: { type: String, trim: true, maxlength: 2000 },
    // Deep-link payload for web/mobile (e.g. { route: '/documents/123' }). No secrets.
    data: { type: Schema.Types.Mixed, default: {} },
    channels: [{ type: String, enum: ['in_app', 'push', 'email'] }],
    readAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    expiresAt: { type: Date, default: () => new Date(Date.now() + 180 * 24 * 3600 * 1000) },
  },
  { timestamps: true },
);
notificationSchema.index({ user: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type Notification = InferSchemaType<typeof notificationSchema>;
export const NotificationModel = model('Notification', notificationSchema);
