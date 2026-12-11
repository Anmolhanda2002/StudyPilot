import type { Types } from 'mongoose';
import type { Permission, RoleKey } from '../modules/roles/permissions.constants.js';

export interface AuthContext {
  userId: Types.ObjectId;
  role: RoleKey;
  organizationId: Types.ObjectId | null;
  permissions: ReadonlySet<Permission>;
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      id: string;
      auth?: AuthContext;
      validated: {
        body?: unknown;
        query?: unknown;
        params?: unknown;
      };
    }
  }
}

export {};
