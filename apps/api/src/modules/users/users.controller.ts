import { sendSuccess } from '../../core/response.js';
import { idParamsSchema } from '../../core/validators.js';
import { handle, requireAuth } from '../../middleware/handle.js';
import * as usersService from './users.service.js';
import {
  createUserSchema,
  listUsersQuerySchema,
  updateProfileSchema,
  updateUserSchema,
} from './users.validators.js';

export const list = handle({ query: listUsersQuerySchema }, async ({ query, req, res }) => {
  const { items, meta } = await usersService.listUsers(requireAuth(req), query);
  return sendSuccess(res, items, { meta: { pagination: meta } });
});

export const getById = handle({ params: idParamsSchema }, async ({ params, req, res }) => {
  return sendSuccess(res, await usersService.getUser(requireAuth(req), params.id));
});

export const create = handle({ body: createUserSchema }, async ({ body, req, res }) => {
  const user = await usersService.createUser(requireAuth(req), body, req);
  return sendSuccess(res, user, { status: 201, message: 'User created successfully' });
});

export const update = handle(
  { params: idParamsSchema, body: updateUserSchema },
  async ({ params, body, req, res }) => {
    const user = await usersService.updateUser(requireAuth(req), params.id, body, req);
    return sendSuccess(res, user, { message: 'User updated successfully' });
  },
);

export const remove = handle({ params: idParamsSchema }, async ({ params, req, res }) => {
  await usersService.deleteUser(requireAuth(req), params.id, req);
  return sendSuccess(res, null, { message: 'User deleted successfully' });
});

export const updateMe = handle({ body: updateProfileSchema }, async ({ body, req, res }) => {
  const user = await usersService.updateProfile(requireAuth(req).userId, body);
  return sendSuccess(res, user, { message: 'Profile updated successfully' });
});
