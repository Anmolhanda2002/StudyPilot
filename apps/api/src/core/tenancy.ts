import { Types } from 'mongoose';
import { AppError } from './errors.js';
import type { AuthContext } from './express.js';

/** True when the caller operates across every organization (super admins only). */
export function isPlatformScope(auth: AuthContext): boolean {
  return auth.role === 'super_admin';
}

/**
 * Mongo filter fragment that restricts a query to the caller's organization.
 * Every staff-facing list/read query on tenant data must include it.
 */
export function orgScope(auth: AuthContext): { organization?: Types.ObjectId } {
  if (isPlatformScope(auth)) return {};
  if (!auth.organizationId) throw AppError.forbidden('No organization assigned to this account');
  return { organization: auth.organizationId };
}

export function toObjectId(id: string, resource = 'Resource'): Types.ObjectId {
  // Unknown or malformed ids are reported as "not found" so callers cannot probe id formats.
  if (!Types.ObjectId.isValid(id)) throw AppError.notFound(resource);
  return new Types.ObjectId(id);
}
