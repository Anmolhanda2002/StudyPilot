import { Types } from 'mongoose';
import { PERMISSIONS } from '../modules/roles/permissions.constants.js';
import { AppError } from './errors.js';
import type { AuthContext } from './express.js';
import { isPlatformScope } from './tenancy.js';

/**
 * Visibility rules for catalog content.
 *
 *  - Exam categories / examinations: `organization: null` rows are platform-wide and visible to
 *    everyone; org rows are visible to members of that org. Only super admins write platform rows.
 *  - Courses: students see `published` courses that are `public` or belong to their org. Staff with
 *    `catalog:manage` additionally see drafts in their own org. Super admins see everything.
 */

export function canManageCatalog(auth: AuthContext): boolean {
  return auth.permissions.has(PERMISSIONS.CATALOG_MANAGE);
}

export function canPublish(auth: AuthContext): boolean {
  return auth.permissions.has(PERMISSIONS.CATALOG_PUBLISH);
}

/** Read filter for rows that may be platform-wide (`organization: null`) or org-owned. */
export function sharedReadScope(auth: AuthContext): Record<string, unknown> {
  if (isPlatformScope(auth)) return {};
  return { organization: { $in: [null, auth.organizationId] } };
}

/** Read filter for courses. */
export function courseReadScope(auth: AuthContext): Record<string, unknown> {
  if (isPlatformScope(auth)) return {};
  const publicPublished = { status: 'published', visibility: 'public' };
  if (canManageCatalog(auth)) {
    return { $or: [publicPublished, { organization: auth.organizationId }] };
  }
  return { $or: [publicPublished, { status: 'published', organization: auth.organizationId }] };
}

/** True when the caller may see unpublished children (chapters, materials) of a course. */
export function canSeeDrafts(auth: AuthContext, courseOrg: Types.ObjectId): boolean {
  if (isPlatformScope(auth)) return true;
  return canManageCatalog(auth) && Boolean(auth.organizationId?.equals(courseOrg));
}

/**
 * The organization a new row belongs to. Super admins may create platform-wide rows (`null`)
 * when `allowPlatform`; everyone else always writes into their own organization.
 */
export function targetOrganization(
  auth: AuthContext,
  requested: string | null | undefined,
  allowPlatform: boolean,
): Types.ObjectId | null {
  if (isPlatformScope(auth)) {
    if (requested) return new Types.ObjectId(requested);
    if (allowPlatform) return null;
    if (!auth.organizationId) throw AppError.badRequest('organization is required');
    return auth.organizationId;
  }
  if (!auth.organizationId) throw AppError.forbidden('No organization assigned to this account');
  return auth.organizationId;
}

/** Write guard: non-super-admins may only modify rows owned by their organization. */
export function assertCanWrite(
  auth: AuthContext,
  organization: Types.ObjectId | null | undefined,
  resource = 'Resource',
): void {
  if (isPlatformScope(auth)) return;
  if (!organization) {
    throw AppError.forbidden('Platform-wide content can only be changed by a super admin');
  }
  if (!auth.organizationId?.equals(organization)) throw AppError.notFound(resource);
}

export function slugify(input: string): string {
  return (
    input
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 100) || 'item'
  );
}
