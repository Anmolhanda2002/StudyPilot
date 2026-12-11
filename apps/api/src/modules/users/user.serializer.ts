import type { Types } from 'mongoose';
import type { Permission, RoleKey } from '../roles/permissions.constants.js';
import type { User } from './user.model.js';

type UserLike = Partial<User> & { _id: Types.ObjectId; createdAt?: Date; updatedAt?: Date };

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: RoleKey;
  organization: string | null;
  status: string;
  phone: string | null;
  avatarUrl: string | null;
  preferredLanguage: string;
  timezone: string;
  examGoals: string[];
  onboardingCompleted: boolean;
  learningStats: User['learningStats'] | null;
  emailVerified: boolean;
  lastLoginAt: Date | null;
  createdAt: Date | null;
  permissions?: Permission[];
}

/**
 * The only shape in which a user leaves the API. Uses an explicit allow-list so new
 * sensitive fields added to the model are never exposed by accident.
 */
export function toPublicUser(user: UserLike, permissions?: Iterable<Permission>): PublicUser {
  const result: PublicUser = {
    id: String(user._id),
    name: user.name ?? '',
    email: user.email ?? '',
    role: (user.role ?? 'student') as RoleKey,
    organization: user.organization ? String(user.organization) : null,
    status: user.status ?? 'active',
    phone: user.phone ?? null,
    avatarUrl: user.avatarUrl ?? null,
    preferredLanguage: user.preferredLanguage ?? 'en',
    timezone: user.timezone ?? 'Asia/Kolkata',
    examGoals: (user.examGoals ?? []).map(String),
    onboardingCompleted: user.onboardingCompleted ?? false,
    learningStats: user.learningStats ?? null,
    emailVerified: Boolean(user.emailVerifiedAt),
    lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt ?? null,
  };
  if (permissions) result.permissions = [...permissions].sort();
  return result;
}
