import { Schema, model, type InferSchemaType } from 'mongoose';
import { ALL_PERMISSIONS, ROLE_KEYS } from './permissions.constants.js';

const roleSchema = new Schema(
  {
    key: { type: String, enum: ROLE_KEYS, required: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 300 },
    permissions: [{ type: String, enum: ALL_PERMISSIONS }],
    // System roles cannot be deleted; their permissions can be tuned (except super_admin).
    isSystem: { type: Boolean, default: true },
  },
  { timestamps: true },
);
roleSchema.index({ key: 1 }, { unique: true });

export type Role = InferSchemaType<typeof roleSchema>;
export const RoleModel = model('Role', roleSchema);
