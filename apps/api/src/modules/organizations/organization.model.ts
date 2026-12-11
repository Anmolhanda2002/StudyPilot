import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { softDeletePlugin } from '../../db/soft-delete.plugin.js';

/**
 * Tenant boundary. Every user belongs to exactly one organization; self-registered students
 * join the platform's default organization. Admins and instructors only ever see data inside
 * their own organization.
 */
const organizationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      maxlength: 64,
    },
    status: { type: String, enum: ['active', 'suspended'], default: 'active', index: true },
    isDefault: { type: Boolean, default: false },
    contactEmail: { type: String, lowercase: true, trim: true },
    settings: {
      allowSelfRegistration: { type: Boolean, default: true },
      defaultLanguage: { type: String, default: 'en' },
    },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

organizationSchema.index({ slug: 1 }, { unique: true });
// Only one default organization may exist.
organizationSchema.index(
  { isDefault: 1 },
  { unique: true, partialFilterExpression: { isDefault: true } },
);
organizationSchema.plugin(softDeletePlugin);

export type Organization = InferSchemaType<typeof organizationSchema>;
export type OrganizationDocument = HydratedDocument<Organization>;
export const OrganizationModel = model('Organization', organizationSchema);
