import { Schema, model, type InferSchemaType } from 'mongoose';
import { ALL_PERMISSIONS } from './permissions.constants.js';

/** Persisted copy of the permission catalogue, so admin UIs can list and describe permissions. */
const permissionSchema = new Schema(
  {
    key: { type: String, enum: ALL_PERMISSIONS, required: true },
    group: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);
permissionSchema.index({ key: 1 }, { unique: true });

export type PermissionRecord = InferSchemaType<typeof permissionSchema>;
export const PermissionModel = model('Permission', permissionSchema);
