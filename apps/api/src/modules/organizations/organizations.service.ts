import type { Types } from 'mongoose';
import { AppError } from '../../core/errors.js';
import type { AuthContext } from '../../core/express.js';
import { buildPaginationMeta, type PaginationMeta } from '../../core/response.js';
import { escapeRegex, toSkip } from '../../core/pagination.js';
import { isPlatformScope, toObjectId } from '../../core/tenancy.js';
import { OrganizationModel } from './organization.model.js';
import type {
  CreateOrganizationInput,
  ListOrganizationsQuery,
  UpdateOrganizationInput,
} from './organizations.validators.js';

const DEFAULT_ORG = { name: 'AI Study Platform', slug: 'default' };

/** Idempotently creates the default organization that self-registered students join. */
export async function ensureDefaultOrganization(): Promise<Types.ObjectId> {
  const org = await OrganizationModel.findOneAndUpdate(
    { isDefault: true },
    { $setOnInsert: { ...DEFAULT_ORG, isDefault: true, status: 'active' } },
    { upsert: true, new: true, projection: { _id: 1 } },
  ).lean();
  return org._id;
}

export async function getDefaultOrganization() {
  const org = await OrganizationModel.findOne({ isDefault: true }).lean();
  if (!org) throw AppError.unavailable('Platform is not initialised (default organization missing)');
  return org;
}

export async function listOrganizations(
  auth: AuthContext,
  query: ListOrganizationsQuery,
): Promise<{ items: unknown[]; meta: PaginationMeta }> {
  const filter: Record<string, unknown> = {};
  if (!isPlatformScope(auth)) filter._id = auth.organizationId;
  if (query.status) filter.status = query.status;
  if (query.search) filter.name = { $regex: escapeRegex(query.search), $options: 'i' };

  const [items, total] = await Promise.all([
    OrganizationModel.find(filter, { __v: 0 })
      .sort({ createdAt: -1 })
      .skip(toSkip(query))
      .limit(query.limit)
      .lean(),
    OrganizationModel.countDocuments(filter),
  ]);
  return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
}

export async function getOrganization(auth: AuthContext, id: string) {
  const orgId = toObjectId(id, 'Organization');
  if (!isPlatformScope(auth) && !auth.organizationId?.equals(orgId)) {
    throw AppError.notFound('Organization');
  }
  const org = await OrganizationModel.findById(orgId, { __v: 0 }).lean();
  if (!org) throw AppError.notFound('Organization');
  return org;
}

export async function createOrganization(auth: AuthContext, input: CreateOrganizationInput) {
  const org = await OrganizationModel.create({ ...input, createdBy: auth.userId });
  return org.toObject({ versionKey: false });
}

export async function updateOrganization(id: string, input: UpdateOrganizationInput) {
  const org = await OrganizationModel.findById(toObjectId(id, 'Organization'));
  if (!org) throw AppError.notFound('Organization');
  if (org.isDefault && input.status === 'suspended') {
    throw AppError.badRequest('The default organization cannot be suspended');
  }
  if (input.name !== undefined) org.name = input.name;
  if (input.status !== undefined) org.status = input.status;
  if (input.contactEmail !== undefined) org.contactEmail = input.contactEmail;
  if (input.settings?.allowSelfRegistration !== undefined) {
    org.set('settings.allowSelfRegistration', input.settings.allowSelfRegistration);
  }
  if (input.settings?.defaultLanguage !== undefined) {
    org.set('settings.defaultLanguage', input.settings.defaultLanguage);
  }
  await org.save();
  return org.toObject({ versionKey: false });
}
