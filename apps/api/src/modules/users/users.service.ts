import type { Request } from 'express';
import { Types } from 'mongoose';
import { AppError } from '../../core/errors.js';
import type { AuthContext } from '../../core/express.js';
import { escapeRegex, parseSort, toSkip } from '../../core/pagination.js';
import { buildPaginationMeta } from '../../core/response.js';
import { isPlatformScope, orgScope, toObjectId } from '../../core/tenancy.js';
import { recordAudit } from '../audit-logs/audit.service.js';
import { revokeAllSessions } from '../auth/auth.service.js';
import { hashPassword } from '../auth/password.service.js';
import { resolveActiveExaminations } from '../examinations/examinations.service.js';
import { OrganizationModel } from '../organizations/organization.model.js';
import {
  PERMISSIONS,
  PRIVILEGED_ROLES,
  ROLE_RANK,
  type RoleKey,
} from '../roles/permissions.constants.js';
import { getRolePermissions } from '../roles/roles.service.js';
import { SubscriptionModel } from '../subscriptions/subscription.models.js';
import { UserModel, type UserDocument } from './user.model.js';
import { toPublicUser } from './user.serializer.js';
import {
  USER_SORT_FIELDS,
  type CreateUserInput,
  type ListUsersQuery,
  type UpdateProfileInput,
  type UpdateUserInput,
} from './users.validators.js';

/** Staff may only manage users strictly below their own rank (super admins manage everyone). */
function assertCanManage(auth: AuthContext, target: Pick<UserDocument, '_id' | 'role'>): void {
  if (auth.userId.equals(target._id)) {
    throw AppError.forbidden('Use the profile endpoints to change your own account');
  }
  if (isPlatformScope(auth)) return;
  if (ROLE_RANK[target.role as RoleKey] >= ROLE_RANK[auth.role]) {
    throw AppError.forbidden('You cannot manage a user with an equal or higher role');
  }
}

function assertCanAssignRole(auth: AuthContext, role: RoleKey): void {
  if (PRIVILEGED_ROLES.includes(role) && !auth.permissions.has(PERMISSIONS.USERS_ASSIGN_ADMIN)) {
    throw AppError.forbidden(`You are not allowed to grant the ${role} role`);
  }
  if (!isPlatformScope(auth) && ROLE_RANK[role] >= ROLE_RANK[auth.role]) {
    throw AppError.forbidden('You cannot grant a role equal to or higher than your own');
  }
}

async function loadScopedUser(auth: AuthContext, id: string): Promise<UserDocument> {
  const user = await UserModel.findOne({ _id: toObjectId(id, 'User'), ...orgScope(auth) });
  // Users outside the caller's organization are reported as missing (no cross-tenant probing).
  if (!user) throw AppError.notFound('User');
  return user;
}

async function resolveInstructors(
  ids: string[] | undefined,
  organization: Types.ObjectId,
): Promise<Types.ObjectId[] | undefined> {
  if (ids === undefined) return undefined;
  const unique = [...new Set(ids)].map((id) => new Types.ObjectId(id));
  const count = await UserModel.countDocuments({
    _id: { $in: unique },
    organization,
    role: { $in: ['instructor', 'admin'] },
  });
  if (count !== unique.length) {
    throw AppError.validation([
      { path: 'assignedInstructors', message: 'Every assigned instructor must be staff in the same organization' },
    ]);
  }
  return unique;
}

export async function listUsers(auth: AuthContext, query: ListUsersQuery) {
  const filter: Record<string, unknown> = { ...orgScope(auth) };
  if (isPlatformScope(auth) && query.organization) {
    filter.organization = new Types.ObjectId(query.organization);
  }
  if (query.role) filter.role = query.role;
  if (query.status) filter.status = query.status;
  if (query.search) {
    const rx = { $regex: escapeRegex(query.search), $options: 'i' };
    filter.$or = [{ name: rx }, { email: rx }];
  }

  const sort = parseSort(query.sort, USER_SORT_FIELDS, { createdAt: -1 });
  const [items, total] = await Promise.all([
    UserModel.find(filter).sort(sort).skip(toSkip(query)).limit(query.limit).lean(),
    UserModel.countDocuments(filter),
  ]);
  return {
    items: items.map((u) => toPublicUser(u)),
    meta: buildPaginationMeta(query.page, query.limit, total),
  };
}

export async function getUser(auth: AuthContext, id: string) {
  const user = await loadScopedUser(auth, id);
  return toPublicUser(user.toObject());
}

export async function createUser(auth: AuthContext, input: CreateUserInput, req: Request) {
  assertCanAssignRole(auth, input.role);

  let organization = auth.organizationId;
  if (input.organization) {
    const requested = new Types.ObjectId(input.organization);
    if (!isPlatformScope(auth) && !requested.equals(auth.organizationId ?? undefined)) {
      throw AppError.forbidden('You can only create users in your own organization');
    }
    if (!(await OrganizationModel.exists({ _id: requested, status: 'active' }))) {
      throw AppError.validation([{ path: 'organization', message: 'Organization does not exist' }]);
    }
    organization = requested;
  }
  if (!organization) throw AppError.forbidden('No organization assigned to this account');

  if (await UserModel.exists({ email: input.email }).setOptions({ withDeleted: true })) {
    throw AppError.conflict('An account with this email already exists');
  }

  const user = await UserModel.create({
    name: input.name,
    email: input.email,
    passwordHash: await hashPassword(input.password),
    role: input.role,
    organization,
    assignedInstructors: (await resolveInstructors(input.assignedInstructors, organization)) ?? [],
    createdBy: auth.userId,
  });

  if (input.role === 'student') {
    await SubscriptionModel.create({
      user: user._id,
      organization,
      plan: 'free',
      status: 'active',
      currentPeriodStart: new Date(),
    });
  }

  await recordAudit({
    action: 'users.create',
    organization,
    resourceType: 'User',
    resourceId: user._id,
    metadata: { role: input.role },
    req,
  });
  return toPublicUser(user.toObject());
}

export async function updateUser(
  auth: AuthContext,
  id: string,
  input: UpdateUserInput,
  req: Request,
) {
  const user = await loadScopedUser(auth, id);
  assertCanManage(auth, user);
  if (input.role) assertCanAssignRole(auth, input.role);

  const changes: Record<string, unknown> = {};
  if (input.name !== undefined) user.name = input.name;
  if (input.role !== undefined && input.role !== user.role) {
    changes.role = { from: user.role, to: input.role };
    user.role = input.role;
  }
  const deactivated = input.status !== undefined && input.status !== 'active' && user.status === 'active';
  if (input.status !== undefined && input.status !== user.status) {
    changes.status = { from: user.status, to: input.status };
    user.status = input.status;
  }
  const instructors = await resolveInstructors(input.assignedInstructors, user.organization);
  if (instructors) user.assignedInstructors = instructors;

  await user.save();
  if (deactivated) await revokeAllSessions(user._id, 'disabled');

  await recordAudit({
    action: 'users.update',
    organization: user.organization,
    resourceType: 'User',
    resourceId: user._id,
    metadata: changes,
    req,
  });
  return toPublicUser(user.toObject());
}

export async function deleteUser(auth: AuthContext, id: string, req: Request): Promise<void> {
  const user = await loadScopedUser(auth, id);
  assertCanManage(auth, user);

  // Soft delete + anonymise: keeps referential integrity for attempts/analytics while
  // releasing the email address and removing personal data.
  await UserModel.updateOne(
    { _id: user._id },
    {
      $set: {
        deletedAt: new Date(),
        status: 'disabled',
        email: `deleted+${String(user._id)}@deleted.invalid`,
        name: 'Deleted user',
        phone: null,
        avatarUrl: null,
      },
    },
  );
  await revokeAllSessions(user._id, 'admin');
  await recordAudit({
    action: 'users.delete',
    organization: user.organization,
    resourceType: 'User',
    resourceId: user._id,
    req,
  });
}

export async function updateProfile(userId: Types.ObjectId, input: UpdateProfileInput) {
  const set: Record<string, unknown> = {};
  if (input.name !== undefined) set.name = input.name;
  if (input.phone !== undefined) set.phone = input.phone;
  if (input.avatarUrl !== undefined) set.avatarUrl = input.avatarUrl;
  if (input.preferredLanguage !== undefined) set.preferredLanguage = input.preferredLanguage;
  if (input.timezone !== undefined) set.timezone = input.timezone;
  if (input.onboardingCompleted !== undefined) set.onboardingCompleted = input.onboardingCompleted;
  if (input.dailyGoalMinutes !== undefined) {
    set['learningStats.dailyGoalMinutes'] = input.dailyGoalMinutes;
  }
  if (input.examGoals !== undefined) set.examGoals = await resolveActiveExaminations(input.examGoals);

  const user = await UserModel.findByIdAndUpdate(userId, { $set: set }, { new: true, runValidators: true }).lean();
  if (!user) throw AppError.notFound('User');
  return toPublicUser(user, await getRolePermissions(user.role as RoleKey));
}
