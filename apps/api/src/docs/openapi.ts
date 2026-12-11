import {
  OpenAPIRegistry,
  OpenApiGeneratorV31,
  extendZodWithOpenApi,
  type RouteConfig,
} from '@asteasolutions/zod-to-openapi';
import { z, type ZodType } from 'zod';
import { idParamsSchema } from '../core/validators.js';
import { listAuditLogsQuerySchema } from '../modules/audit-logs/audit-logs.validators.js';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '../modules/auth/auth.validators.js';
import {
  createOrganizationSchema,
  listOrganizationsQuerySchema,
  updateOrganizationSchema,
} from '../modules/organizations/organizations.validators.js';
import { ALL_PERMISSIONS, ROLE_KEYS } from '../modules/roles/permissions.constants.js';
import {
  roleKeyParamsSchema,
  updateRolePermissionsSchema,
} from '../modules/roles/roles.validators.js';
import {
  createUserSchema,
  listUsersQuerySchema,
  updateProfileSchema,
  updateUserSchema,
} from '../modules/users/users.validators.js';
import { moduleRoutes } from './openapi-modules.js';

/**
 * The OpenAPI document is generated from the same Zod schemas the routes validate with,
 * so documentation and validation cannot drift apart.
 */
extendZodWithOpenApi(z);
const registry = new OpenAPIRegistry();

registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
});

const paginationMeta = z.object({
  pagination: z.object({
    page: z.number(),
    limit: z.number(),
    total: z.number(),
    totalPages: z.number(),
    hasNextPage: z.boolean(),
    hasPrevPage: z.boolean(),
  }),
});

const errorEnvelope = z.object({
  success: z.literal(false),
  message: z.string(),
  error: z.object({
    code: z.string(),
    details: z.unknown().optional(),
    requestId: z.string().optional(),
  }),
});

function envelope(data: ZodType, meta?: ZodType) {
  return z.object({
    success: z.literal(true),
    message: z.string(),
    data,
    ...(meta ? { meta } : {}),
  });
}

const publicUser = registry.register(
  'User',
  z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    role: z.enum(ROLE_KEYS),
    organization: z.string().nullable(),
    status: z.enum(['active', 'disabled', 'pending']),
    phone: z.string().nullable(),
    avatarUrl: z.string().nullable(),
    preferredLanguage: z.string(),
    timezone: z.string(),
    examGoals: z.array(z.string()),
    onboardingCompleted: z.boolean(),
    emailVerified: z.boolean(),
    lastLoginAt: z.string().nullable(),
    createdAt: z.string().nullable(),
    permissions: z.array(z.enum(ALL_PERMISSIONS)).optional(),
  }),
);

const authPayload = z.object({
  user: publicUser,
  accessToken: z.string(),
  accessTokenExpiresIn: z.number().describe('Seconds until the access token expires'),
  refreshToken: z
    .string()
    .optional()
    .describe('Only returned to mobile clients (X-Client-Type: mobile). Web clients get an httpOnly cookie.'),
  refreshTokenExpiresAt: z.string().optional(),
});

const organization = registry.register(
  'Organization',
  z.object({
    _id: z.string(),
    name: z.string(),
    slug: z.string(),
    status: z.enum(['active', 'suspended']),
    isDefault: z.boolean(),
    contactEmail: z.string().optional(),
    settings: z.object({ allowSelfRegistration: z.boolean(), defaultLanguage: z.string() }),
    createdAt: z.string(),
    updatedAt: z.string(),
  }),
);

const role = registry.register(
  'Role',
  z.object({
    _id: z.string(),
    key: z.enum(ROLE_KEYS),
    name: z.string(),
    description: z.string().optional(),
    permissions: z.array(z.enum(ALL_PERMISSIONS)),
    isSystem: z.boolean(),
  }),
);

const auditLog = registry.register(
  'AuditLog',
  z.object({
    _id: z.string(),
    action: z.string(),
    status: z.enum(['success', 'failure']),
    actor: z.string().nullable(),
    actorRole: z.string().nullable(),
    organization: z.string().nullable(),
    resourceType: z.string().nullable(),
    resourceId: z.string().nullable(),
    metadata: z.record(z.string(), z.unknown()),
    ip: z.string().optional(),
    requestId: z.string().optional(),
    createdAt: z.string(),
  }),
);

const json = (schema: ZodType) => ({ content: { 'application/json': { schema } } });
const ok = (description: string, schema: ZodType) => ({ description, ...json(schema) });
const err = (description: string) => ({ description, ...json(errorEnvelope) });
const standardErrors = {
  401: err('Missing, invalid or expired access token'),
  403: err('Authenticated but not permitted'),
  422: err('Validation failed'),
  429: err('Rate limited'),
};
const secured = { security: [{ bearerAuth: [] }] };
const clientTypeHeader = z.object({
  'x-client-type': z.enum(['web', 'mobile']).optional().describe('Use "mobile" to receive the refresh token in the body'),
});

function path(config: RouteConfig) {
  registry.registerPath(config);
}

// ---------- Auth ----------
path({
  method: 'post',
  path: '/api/v1/auth/register',
  tags: ['Auth'],
  summary: 'Register a student account',
  request: { headers: clientTypeHeader, body: json(registerSchema) },
  responses: { 201: ok('Account created and logged in', envelope(authPayload)), 409: err('Email already registered'), 422: err('Validation failed'), 429: err('Rate limited') },
});
path({
  method: 'post',
  path: '/api/v1/auth/login',
  tags: ['Auth'],
  summary: 'Log in with email and password',
  request: { headers: clientTypeHeader, body: json(loginSchema) },
  responses: {
    200: ok('Logged in', envelope(authPayload)),
    401: err('Invalid credentials'),
    403: err('Account disabled'),
    423: err('Account temporarily locked after repeated failures'),
    429: err('Rate limited'),
  },
});
path({
  method: 'post',
  path: '/api/v1/auth/refresh',
  tags: ['Auth'],
  summary: 'Rotate the refresh token and get a new access token',
  description:
    'Mobile: send `refreshToken` in the body. Web: the `asp_rt` httpOnly cookie is used and the request must include `X-Requested-With: XMLHttpRequest`. Re-using an already rotated token revokes the whole session.',
  request: { headers: clientTypeHeader, body: json(refreshSchema) },
  responses: { 200: ok('New session tokens', envelope(authPayload)), 401: err('Invalid, expired or reused refresh token') },
});
path({
  method: 'post',
  path: '/api/v1/auth/logout',
  tags: ['Auth'],
  summary: 'End the current session',
  request: { body: json(refreshSchema) },
  responses: { 200: ok('Logged out', envelope(z.null())) },
});
path({
  method: 'post',
  path: '/api/v1/auth/logout-all',
  tags: ['Auth'],
  summary: 'End every session of the current user',
  ...secured,
  responses: { 200: ok('Logged out everywhere', envelope(z.null())), ...standardErrors },
});
path({
  method: 'get',
  path: '/api/v1/auth/me',
  tags: ['Auth'],
  summary: 'Current user with effective permissions',
  ...secured,
  responses: { 200: ok('Current user', envelope(publicUser)), ...standardErrors },
});
path({
  method: 'post',
  path: '/api/v1/auth/change-password',
  tags: ['Auth'],
  summary: 'Change password (signs out other sessions)',
  ...secured,
  request: { body: json(changePasswordSchema) },
  responses: { 200: ok('Password changed; new session issued', envelope(authPayload)), ...standardErrors },
});
path({
  method: 'post',
  path: '/api/v1/auth/forgot-password',
  tags: ['Auth'],
  summary: 'Request a password reset email',
  request: { body: json(forgotPasswordSchema) },
  responses: {
    202: ok(
      'Always returned, whether or not the email exists. Local development with MAIL_TRANSPORT=log only: data.devResetUrl carries the link',
      envelope(z.object({ devResetUrl: z.string() }).nullable()),
    ),
  },
});
path({
  method: 'post',
  path: '/api/v1/auth/verify-email',
  tags: ['Auth'],
  summary: 'Confirm an email address with the emailed token (single use)',
  request: { body: json(verifyEmailSchema) },
  responses: { 200: ok('Email verified', envelope(z.null())), 400: err('Invalid or expired token'), 422: err('Validation failed') },
});
path({
  method: 'post',
  path: '/api/v1/auth/resend-verification',
  tags: ['Auth'],
  summary: 'Email a new verification link to the signed-in user',
  ...secured,
  responses: {
    202: ok(
      'Sent. Local development with MAIL_TRANSPORT=log only: data.devVerifyUrl carries the link',
      envelope(z.object({ devVerifyUrl: z.string() }).nullable()),
    ),
    400: err('Already verified'),
    401: err('Not signed in'),
  },
});
path({
  method: 'post',
  path: '/api/v1/auth/reset-password',
  tags: ['Auth'],
  summary: 'Reset password with the emailed token',
  request: { body: json(resetPasswordSchema) },
  responses: { 200: ok('Password reset', envelope(z.null())), 400: err('Invalid or expired token'), 422: err('Validation failed') },
});

// ---------- Users ----------
path({
  method: 'patch',
  path: '/api/v1/users/me',
  tags: ['Users'],
  summary: 'Update own profile',
  ...secured,
  request: { body: json(updateProfileSchema) },
  responses: { 200: ok('Updated profile', envelope(publicUser)), ...standardErrors },
});
path({
  method: 'get',
  path: '/api/v1/users',
  tags: ['Users'],
  summary: 'List users (organization-scoped; requires users:read)',
  ...secured,
  request: { query: listUsersQuerySchema },
  responses: { 200: ok('Users', envelope(z.array(publicUser), paginationMeta)), ...standardErrors },
});
path({
  method: 'post',
  path: '/api/v1/users',
  tags: ['Users'],
  summary: 'Create a user (requires users:manage; admin roles also need users:assign-admin)',
  ...secured,
  request: { body: json(createUserSchema) },
  responses: { 201: ok('Created user', envelope(publicUser)), 409: err('Email already registered'), ...standardErrors },
});
path({
  method: 'get',
  path: '/api/v1/users/{id}',
  tags: ['Users'],
  summary: 'Get a user',
  ...secured,
  request: { params: idParamsSchema },
  responses: { 200: ok('User', envelope(publicUser)), 404: err('Not found or outside your organization'), ...standardErrors },
});
path({
  method: 'patch',
  path: '/api/v1/users/{id}',
  tags: ['Users'],
  summary: 'Update role, status, name or assigned instructors',
  ...secured,
  request: { params: idParamsSchema, body: json(updateUserSchema) },
  responses: { 200: ok('Updated user', envelope(publicUser)), 404: err('Not found'), ...standardErrors },
});
path({
  method: 'delete',
  path: '/api/v1/users/{id}',
  tags: ['Users'],
  summary: 'Soft-delete and anonymise a user',
  ...secured,
  request: { params: idParamsSchema },
  responses: { 200: ok('Deleted', envelope(z.null())), 404: err('Not found'), ...standardErrors },
});

// ---------- Roles & permissions ----------
path({
  method: 'get',
  path: '/api/v1/roles',
  tags: ['Roles'],
  summary: 'List roles and their permissions',
  ...secured,
  responses: { 200: ok('Roles', envelope(z.array(role))), ...standardErrors },
});
path({
  method: 'patch',
  path: '/api/v1/roles/{key}',
  tags: ['Roles'],
  summary: 'Replace the permissions of a role (super admin)',
  ...secured,
  request: { params: roleKeyParamsSchema, body: json(updateRolePermissionsSchema) },
  responses: { 200: ok('Updated role', envelope(role)), 400: err('super_admin cannot be changed'), ...standardErrors },
});
path({
  method: 'get',
  path: '/api/v1/permissions',
  tags: ['Roles'],
  summary: 'Permission catalogue',
  ...secured,
  responses: {
    200: ok('Permissions', envelope(z.array(z.object({ key: z.string(), group: z.string(), description: z.string() })))),
    ...standardErrors,
  },
});

// ---------- Organizations ----------
path({
  method: 'get',
  path: '/api/v1/organizations',
  tags: ['Organizations'],
  summary: 'List organizations (admins only see their own)',
  ...secured,
  request: { query: listOrganizationsQuerySchema },
  responses: { 200: ok('Organizations', envelope(z.array(organization), paginationMeta)), ...standardErrors },
});
path({
  method: 'post',
  path: '/api/v1/organizations',
  tags: ['Organizations'],
  summary: 'Create an organization (super admin)',
  ...secured,
  request: { body: json(createOrganizationSchema) },
  responses: { 201: ok('Created', envelope(organization)), 409: err('Slug already taken'), ...standardErrors },
});
path({
  method: 'get',
  path: '/api/v1/organizations/{id}',
  tags: ['Organizations'],
  summary: 'Get an organization',
  ...secured,
  request: { params: idParamsSchema },
  responses: { 200: ok('Organization', envelope(organization)), 404: err('Not found'), ...standardErrors },
});
path({
  method: 'patch',
  path: '/api/v1/organizations/{id}',
  tags: ['Organizations'],
  summary: 'Update an organization (super admin)',
  ...secured,
  request: { params: idParamsSchema, body: json(updateOrganizationSchema) },
  responses: { 200: ok('Updated', envelope(organization)), 404: err('Not found'), ...standardErrors },
});

// ---------- Audit logs ----------
path({
  method: 'get',
  path: '/api/v1/audit-logs',
  tags: ['Audit logs'],
  summary: 'Search audit logs (organization-scoped)',
  ...secured,
  request: { query: listAuditLogsQuerySchema },
  responses: { 200: ok('Audit entries', envelope(z.array(auditLog), paginationMeta)), ...standardErrors },
});

// ---------- Health ----------
path({
  method: 'get',
  path: '/health',
  tags: ['Health'],
  summary: 'Liveness probe',
  responses: { 200: ok('Process is up', envelope(z.object({ status: z.literal('ok'), uptime: z.number() }))) },
});
path({
  method: 'get',
  path: '/health/ready',
  tags: ['Health'],
  summary: 'Readiness probe (checks MongoDB, and Redis when configured)',
  responses: {
    200: ok('Ready', envelope(z.object({ status: z.literal('ready'), database: z.literal('up'), redis: z.literal('up').optional() }))),
    503: err('Not ready'),
  },
});

for (const route of moduleRoutes({ ok, envelope, standardErrors, secured })) path(route);

let cached: ReturnType<OpenApiGeneratorV31['generateDocument']> | null = null;

export function getOpenApiDocument() {
  cached ??= new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'AI Study & Exam Preparation Platform API',
      version: '1.0.0',
      description:
        'REST API shared by the web app, admin dashboard and mobile app. All responses use the envelope `{ success, message, data, meta }`; errors use `{ success: false, message, error: { code, details, requestId } }`.',
    },
    servers: [{ url: '/' }],
  });
  return cached;
}
