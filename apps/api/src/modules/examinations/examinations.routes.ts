import { Router } from 'express';
import { sendSuccess } from '../../core/response.js';
import { idParamsSchema } from '../../core/validators.js';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { handle, requireAuth } from '../../middleware/handle.js';
import { recordAudit } from '../audit-logs/audit.service.js';
import { PERMISSIONS } from '../roles/permissions.constants.js';
import * as service from './examinations.service.js';
import {
  createCategorySchema,
  createExaminationSchema,
  listCategoriesQuerySchema,
  listExaminationsQuerySchema,
  updateCategorySchema,
  updateExaminationSchema,
} from './examinations.validators.js';

const P = PERMISSIONS;

// ------------------------------------------------------------- exam categories
export const examCategoriesRouter = Router();
examCategoriesRouter.use(authenticate);

examCategoriesRouter.get(
  '/',
  authorize(P.CATALOG_READ),
  handle({ query: listCategoriesQuerySchema }, async ({ query, req, res }) => {
    const { items, meta } = await service.listCategories(requireAuth(req), query);
    return sendSuccess(res, items, { meta: { pagination: meta } });
  }),
);

examCategoriesRouter.get(
  '/:id',
  authorize(P.CATALOG_READ),
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.getCategory(requireAuth(req), params.id)),
  ),
);

examCategoriesRouter.post(
  '/',
  authorize(P.CATALOG_MANAGE),
  handle({ body: createCategorySchema }, async ({ body, req, res }) => {
    const cat = await service.createCategory(requireAuth(req), body);
    await recordAudit({ action: 'catalog.category.create', resourceType: 'ExamCategory', resourceId: cat._id, req });
    return sendSuccess(res, cat, { status: 201, message: 'Exam category created successfully' });
  }),
);

examCategoriesRouter.patch(
  '/:id',
  authorize(P.CATALOG_MANAGE),
  handle({ params: idParamsSchema, body: updateCategorySchema }, async ({ params, body, req, res }) => {
    const cat = await service.updateCategory(requireAuth(req), params.id, body);
    await recordAudit({
      action: 'catalog.category.update',
      resourceType: 'ExamCategory',
      resourceId: cat._id,
      metadata: { fields: Object.keys(body) },
      req,
    });
    return sendSuccess(res, cat, { message: 'Exam category updated successfully' });
  }),
);

examCategoriesRouter.delete(
  '/:id',
  authorize(P.CATALOG_MANAGE),
  handle({ params: idParamsSchema }, async ({ params, req, res }) => {
    const cat = await service.deleteCategory(requireAuth(req), params.id);
    await recordAudit({ action: 'catalog.category.delete', resourceType: 'ExamCategory', resourceId: cat._id, req });
    return sendSuccess(res, null, { message: 'Exam category deleted successfully' });
  }),
);

// ---------------------------------------------------------------- examinations
export const examinationsRouter = Router();
examinationsRouter.use(authenticate);

examinationsRouter.get(
  '/',
  authorize(P.CATALOG_READ),
  handle({ query: listExaminationsQuerySchema }, async ({ query, req, res }) => {
    const { items, meta } = await service.listExaminations(requireAuth(req), query);
    return sendSuccess(res, items, { meta: { pagination: meta } });
  }),
);

examinationsRouter.get(
  '/:id',
  authorize(P.CATALOG_READ),
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.getExamination(requireAuth(req), params.id)),
  ),
);

examinationsRouter.post(
  '/',
  authorize(P.CATALOG_MANAGE),
  handle({ body: createExaminationSchema }, async ({ body, req, res }) => {
    const exam = await service.createExamination(requireAuth(req), body);
    await recordAudit({ action: 'catalog.examination.create', resourceType: 'Examination', resourceId: exam._id, req });
    return sendSuccess(res, exam, { status: 201, message: 'Examination created successfully' });
  }),
);

examinationsRouter.patch(
  '/:id',
  authorize(P.CATALOG_MANAGE),
  handle({ params: idParamsSchema, body: updateExaminationSchema }, async ({ params, body, req, res }) => {
    const exam = await service.updateExamination(requireAuth(req), params.id, body);
    await recordAudit({
      action: 'catalog.examination.update',
      resourceType: 'Examination',
      resourceId: exam._id,
      metadata: { fields: Object.keys(body) },
      req,
    });
    return sendSuccess(res, exam, { message: 'Examination updated successfully' });
  }),
);

examinationsRouter.delete(
  '/:id',
  authorize(P.CATALOG_MANAGE),
  handle({ params: idParamsSchema }, async ({ params, req, res }) => {
    const exam = await service.deleteExamination(requireAuth(req), params.id);
    await recordAudit({ action: 'catalog.examination.delete', resourceType: 'Examination', resourceId: exam._id, req });
    return sendSuccess(res, null, { message: 'Examination deleted successfully' });
  }),
);
