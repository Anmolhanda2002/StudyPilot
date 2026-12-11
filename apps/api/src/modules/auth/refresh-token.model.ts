import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

/**
 * One row per issued refresh token. The raw token is never stored, only an HMAC of it.
 *
 * Rotation: every refresh consumes the presented token (`usedAt`) and issues a new one in the
 * same `familyId`. Presenting an already-used token means it was stolen or replayed, so the
 * whole family (the login session) is revoked.
 */
const refreshTokenSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    tokenHash: { type: String, required: true },
    familyId: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    revokedReason: {
      type: String,
      enum: ['logout', 'logout_all', 'reuse_detected', 'password_changed', 'admin', 'disabled', null],
      default: null,
    },
    client: { type: String, enum: ['web', 'mobile', 'unknown'], default: 'unknown' },
    userAgent: { type: String, maxlength: 512 },
    ip: { type: String, maxlength: 64 },
  },
  { timestamps: true },
);

refreshTokenSchema.index({ tokenHash: 1 }, { unique: true });
refreshTokenSchema.index({ familyId: 1 });
refreshTokenSchema.index({ user: 1, revokedAt: 1 });
// MongoDB removes expired tokens automatically.
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type RefreshToken = InferSchemaType<typeof refreshTokenSchema>;
export type RefreshTokenDocument = HydratedDocument<RefreshToken>;
export const RefreshTokenModel = model('RefreshToken', refreshTokenSchema);
