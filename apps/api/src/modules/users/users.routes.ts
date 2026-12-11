import { Router } from 'express';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { PERMISSIONS } from '../roles/permissions.constants.js';
import * as controller from './users.controller.js';

const router = Router();
router.use(authenticate);

// Self-service (any authenticated user). Declared before '/:id' so "me" is not parsed as an id.
router.patch('/me', controller.updateMe);

// Administration (organization-scoped in the service layer).
router.get('/', authorize(PERMISSIONS.USERS_READ), controller.list);
router.post('/', authorize(PERMISSIONS.USERS_MANAGE), controller.create);
router.get('/:id', authorize(PERMISSIONS.USERS_READ), controller.getById);
router.patch('/:id', authorize(PERMISSIONS.USERS_MANAGE), controller.update);
router.delete('/:id', authorize(PERMISSIONS.USERS_MANAGE), controller.remove);

export default router;
