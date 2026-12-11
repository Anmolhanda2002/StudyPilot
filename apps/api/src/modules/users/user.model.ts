import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { softDeletePlugin } from '../../db/soft-delete.plugin.js';
import { ROLE_KEYS } from '../roles/permissions.constants.js';

export const USER_STATUSES = ['active', 'disabled', 'pending'] as const;
export const SUPPORTED_LANGUAGES = ['en', 'hi', 'pa'] as const;

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    },
    // Never selected by default; services must ask for it explicitly with .select('+passwordHash').
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLE_KEYS, required: true, default: 'student' },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    status: { type: String, enum: USER_STATUSES, default: 'active' },

    phone: { type: String, trim: true, maxlength: 20 },
    avatarUrl: { type: String, trim: true, maxlength: 2048 },
    preferredLanguage: { type: String, enum: SUPPORTED_LANGUAGES, default: 'en' },
    timezone: { type: String, default: 'Asia/Kolkata', maxlength: 64 },
    examGoals: [{ type: Schema.Types.ObjectId, ref: 'Examination' }],
    // Instructors this student is assigned to (used for "monitor assigned students").
    assignedInstructors: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    onboardingCompleted: { type: Boolean, default: false },

    learningStats: {
      currentStreak: { type: Number, default: 0, min: 0 },
      longestStreak: { type: Number, default: 0, min: 0 },
      lastStudyDate: { type: Date, default: null },
      totalStudyMinutes: { type: Number, default: 0, min: 0 },
      dailyGoalMinutes: { type: Number, default: 60, min: 0, max: 1440 },
    },

    emailVerifiedAt: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: null },
    // Incremented to invalidate every outstanding access token for this user at once.
    tokenVersion: { type: Number, default: 0 },
    failedLoginAttempts: { type: Number, default: 0, select: false },
    lockUntil: { type: Date, default: null, select: false },
    passwordReset: {
      type: new Schema(
        { tokenHash: { type: String, required: true }, expiresAt: { type: Date, required: true } },
        { _id: false },
      ),
      default: null,
      select: false,
    },
    emailVerification: {
      type: new Schema(
        { tokenHash: { type: String, required: true }, expiresAt: { type: Date, required: true } },
        { _id: false },
      ),
      default: null,
      select: false,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.passwordHash;
        delete ret.passwordReset;
        delete ret.emailVerification;
        delete ret.failedLoginAttempts;
        delete ret.lockUntil;
        delete ret.tokenVersion;
        delete ret.__v;
        return ret;
      },
    },
  },
);

// Soft-deleted users have their email anonymised, so a plain unique index is safe.
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ organization: 1, role: 1, createdAt: -1 });
userSchema.index({ organization: 1, status: 1 });
userSchema.index({ assignedInstructors: 1 });
userSchema.index({ 'passwordReset.tokenHash': 1 }, { sparse: true });
userSchema.index({ 'emailVerification.tokenHash': 1 }, { sparse: true });
userSchema.plugin(softDeletePlugin);

export type User = InferSchemaType<typeof userSchema>;
export type UserDocument = HydratedDocument<User>;
export const UserModel = model('User', userSchema);
