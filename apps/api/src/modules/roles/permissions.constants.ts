/**
 * Canonical permission catalogue.
 *
 * Permissions are `<resource>:<action>` strings. Role → permission assignments are stored in
 * MongoDB (so super admins can adjust them), but the catalogue itself lives in code: a
 * permission that no route checks is meaningless, so adding one is a code change.
 *
 * Scope rules (enforced in services, not here):
 *   - `super_admin` is platform-wide.
 *   - `admin` / `instructor` are limited to their own organization.
 *   - `*:own` permissions only ever touch resources owned by the caller.
 */
export const PERMISSIONS = {
  // Identity & access
  USERS_READ: 'users:read',
  USERS_MANAGE: 'users:manage',
  USERS_ASSIGN_ADMIN: 'users:assign-admin',
  ROLES_READ: 'roles:read',
  ROLES_MANAGE: 'roles:manage',
  ORGANIZATIONS_READ: 'organizations:read',
  ORGANIZATIONS_MANAGE: 'organizations:manage',
  AUDIT_LOGS_READ: 'audit-logs:read',

  // Catalogue (exams, courses, subjects, chapters, study material)
  CATALOG_READ: 'catalog:read',
  CATALOG_MANAGE: 'catalog:manage',
  CATALOG_PUBLISH: 'catalog:publish',

  // Questions & assessments
  QUESTIONS_READ: 'questions:read',
  QUESTIONS_MANAGE: 'questions:manage',
  QUESTIONS_REVIEW: 'questions:review',
  MOCK_EXAMS_MANAGE: 'mock-exams:manage',
  EXAMS_ATTEMPT: 'exams:attempt',

  // Personal learning workspace
  DOCUMENTS_OWN: 'documents:own',
  AI_USE: 'ai:use',
  FLASHCARDS_OWN: 'flashcards:own',
  STUDY_PLANS_OWN: 'study-plans:own',

  // Oversight
  STUDENTS_READ: 'students:read',
  ANALYTICS_ORG: 'analytics:org',
  ANALYTICS_PLATFORM: 'analytics:platform',
  AI_CONFIGURE: 'ai:configure',
  AI_USAGE_READ: 'ai-usage:read',
  SUBSCRIPTIONS_MANAGE: 'subscriptions:manage',
  SETTINGS_MANAGE: 'settings:manage',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
export const ALL_PERMISSIONS = Object.values(PERMISSIONS) as [Permission, ...Permission[]];

export const PERMISSION_DESCRIPTIONS: Record<Permission, { group: string; description: string }> = {
  'users:read': { group: 'Identity', description: 'View user accounts' },
  'users:manage': { group: 'Identity', description: 'Create, update, disable and delete users' },
  'users:assign-admin': { group: 'Identity', description: 'Grant or revoke admin-level roles' },
  'roles:read': { group: 'Identity', description: 'View roles and permissions' },
  'roles:manage': { group: 'Identity', description: 'Change the permissions attached to roles' },
  'organizations:read': { group: 'Identity', description: 'View organizations' },
  'organizations:manage': { group: 'Identity', description: 'Create and manage organizations' },
  'audit-logs:read': { group: 'Identity', description: 'View audit logs' },
  'catalog:read': { group: 'Catalog', description: 'Browse exams, courses and study material' },
  'catalog:manage': { group: 'Catalog', description: 'Create and edit exams, courses and material' },
  'catalog:publish': { group: 'Catalog', description: 'Publish or unpublish catalog content' },
  'questions:read': { group: 'Assessment', description: 'View question banks' },
  'questions:manage': { group: 'Assessment', description: 'Create and edit questions' },
  'questions:review': { group: 'Assessment', description: 'Approve AI-generated questions' },
  'mock-exams:manage': { group: 'Assessment', description: 'Create and schedule mock exams' },
  'exams:attempt': { group: 'Assessment', description: 'Attempt quizzes and mock exams' },
  'documents:own': { group: 'Workspace', description: 'Upload and manage personal documents' },
  'ai:use': { group: 'Workspace', description: 'Use the AI tutor and generators' },
  'flashcards:own': { group: 'Workspace', description: 'Create and review personal flashcards' },
  'study-plans:own': { group: 'Workspace', description: 'Create and manage personal study plans' },
  'students:read': { group: 'Oversight', description: 'View student progress' },
  'analytics:org': { group: 'Oversight', description: 'View organization analytics' },
  'analytics:platform': { group: 'Oversight', description: 'View platform-wide analytics' },
  'ai:configure': { group: 'Platform', description: 'Configure AI providers and models' },
  'ai-usage:read': { group: 'Platform', description: 'View AI usage and cost reports' },
  'subscriptions:manage': { group: 'Platform', description: 'Manage plans and subscriptions' },
  'settings:manage': { group: 'Platform', description: 'Change platform settings' },
};

export const ROLE_KEYS = ['super_admin', 'admin', 'instructor', 'student'] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

/** Roles that may only be granted by someone holding `users:assign-admin`. */
export const PRIVILEGED_ROLES: readonly RoleKey[] = ['super_admin', 'admin'];

/** Role hierarchy used to stop users from managing peers or superiors. */
export const ROLE_RANK: Record<RoleKey, number> = {
  super_admin: 100,
  admin: 50,
  instructor: 20,
  student: 10,
};

const P = PERMISSIONS;

const STUDENT: Permission[] = [
  P.CATALOG_READ,
  P.EXAMS_ATTEMPT,
  P.DOCUMENTS_OWN,
  P.AI_USE,
  P.FLASHCARDS_OWN,
  P.STUDY_PLANS_OWN,
];

const INSTRUCTOR: Permission[] = [
  ...STUDENT,
  P.CATALOG_MANAGE,
  P.QUESTIONS_READ,
  P.QUESTIONS_MANAGE,
  P.QUESTIONS_REVIEW,
  P.MOCK_EXAMS_MANAGE,
  P.STUDENTS_READ,
  P.ANALYTICS_ORG,
];

const ADMIN: Permission[] = [
  ...INSTRUCTOR,
  P.CATALOG_PUBLISH,
  P.USERS_READ,
  P.USERS_MANAGE,
  P.ROLES_READ,
  P.ORGANIZATIONS_READ,
  P.AUDIT_LOGS_READ,
  P.AI_USAGE_READ,
];

/** Defaults written by the seeder. Super admins may change them later via the roles API. */
export const DEFAULT_ROLE_DEFINITIONS: Record<
  RoleKey,
  { name: string; description: string; permissions: Permission[] }
> = {
  super_admin: {
    name: 'Super Admin',
    description: 'Full platform access across all organizations',
    permissions: [...ALL_PERMISSIONS],
  },
  admin: {
    name: 'Admin',
    description: 'Manages users, content and analytics within an organization',
    permissions: [...new Set(ADMIN)],
  },
  instructor: {
    name: 'Instructor',
    description: 'Creates courses, questions and mock exams; monitors assigned students',
    permissions: [...new Set(INSTRUCTOR)],
  },
  student: {
    name: 'Student',
    description: 'Learns, practises and uses AI study tools',
    permissions: STUDENT,
  },
};
