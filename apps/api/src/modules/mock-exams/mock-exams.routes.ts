import { Router } from 'express';
import { paginationQuerySchema } from '../../core/pagination.js';
import { sendSuccess } from '../../core/response.js';
import { idParamsSchema } from '../../core/validators.js';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { handle, requireAuth } from '../../middleware/handle.js';
import { recordAudit } from '../audit-logs/audit.service.js';
import { PERMISSIONS } from '../roles/permissions.constants.js';
import * as service from './mock-exams.service.js';
import {
  autoBuildSchema,
  createMockExamSchema,
  listMockExamsQuerySchema,
  saveExamAnswersSchema,
  submitExamSchema,
  updateMockExamSchema,
} from './mock-exams.validators.js';

const manage = authorize(PERMISSIONS.MOCK_EXAMS_MANAGE);
const attempt = authorize(PERMISSIONS.EXAMS_ATTEMPT);

export const mockExamsRouter = Router();
mockExamsRouter.use(authenticate);

// ---- authoring (staff) — declared before '/:id' routes
mockExamsRouter.get(
  '/manage',
  manage,
  handle({ query: listMockExamsQuerySchema }, async ({ query, req, res }) => {
    const { items, meta } = await service.listManagedExams(requireAuth(req), query);
    return sendSuccess(res, items, { meta: { pagination: meta } });
  }),
);
mockExamsRouter.post(
  '/',
  manage,
  handle({ body: createMockExamSchema }, async ({ body, req, res }) => {
    const exam = await service.createMockExam(requireAuth(req), body);
    await recordAudit({ action: 'mock-exams.create', resourceType: 'MockExam', resourceId: exam._id, req });
    return sendSuccess(res, exam, { status: 201, message: 'Mock exam created' });
  }),
);
mockExamsRouter.post(
  '/auto-build',
  manage,
  handle({ body: autoBuildSchema }, async ({ body, req, res }) => {
    const exam = await service.autoBuildMockExam(requireAuth(req), body);
    await recordAudit({ action: 'mock-exams.create', resourceType: 'MockExam', resourceId: exam._id, metadata: { auto: true }, req });
    return sendSuccess(res, exam, { status: 201, message: 'Mock exam created' });
  }),
);
mockExamsRouter.get(
  '/manage/:id',
  manage,
  handle({ params: idParamsSchema }, async ({ params, req, res }) => sendSuccess(res, await service.getManagedExam(requireAuth(req), params.id))),
);
mockExamsRouter.get(
  '/manage/:id/analytics',
  manage,
  handle({ params: idParamsSchema }, async ({ params, req, res }) => sendSuccess(res, await service.examAnalytics(requireAuth(req), params.id))),
);
mockExamsRouter.patch(
  '/:id',
  manage,
  handle({ params: idParamsSchema, body: updateMockExamSchema }, async ({ params, body, req, res }) => {
    const exam = await service.updateMockExam(requireAuth(req), params.id, body);
    await recordAudit({
      action: body.status ? `mock-exams.${body.status}` : 'mock-exams.update',
      resourceType: 'MockExam',
      resourceId: exam._id,
      metadata: { fields: Object.keys(body) },
      req,
    });
    return sendSuccess(res, exam, { message: 'Mock exam updated' });
  }),
);
mockExamsRouter.delete(
  '/:id',
  manage,
  handle({ params: idParamsSchema }, async ({ params, req, res }) => {
    await service.deleteMockExam(requireAuth(req), params.id);
    await recordAudit({ action: 'mock-exams.delete', resourceType: 'MockExam', resourceId: params.id, req });
    return sendSuccess(res, null, { message: 'Mock exam deleted' });
  }),
);

// ---- taking exams (students)
mockExamsRouter.get(
  '/',
  attempt,
  handle({ query: listMockExamsQuerySchema }, async ({ query, req, res }) => {
    const { items, meta } = await service.listAvailableExams(requireAuth(req), query);
    return sendSuccess(res, items, { meta: { pagination: meta } });
  }),
);
mockExamsRouter.get(
  '/:id',
  attempt,
  handle({ params: idParamsSchema }, async ({ params, req, res }) => sendSuccess(res, await service.getExamOverview(requireAuth(req), params.id))),
);
mockExamsRouter.post(
  '/:id/attempts',
  attempt,
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.startExamAttempt(requireAuth(req), params.id), { status: 201 }),
  ),
);

export const examAttemptsRouter = Router();
examAttemptsRouter.use(authenticate, attempt);

examAttemptsRouter.get(
  '/',
  handle({ query: paginationQuerySchema }, async ({ query, req, res }) => {
    const { items, meta } = await service.listMyExamAttempts(requireAuth(req), query);
    return sendSuccess(res, items, { meta: { pagination: meta } });
  }),
);
examAttemptsRouter.get(
  '/:id',
  handle({ params: idParamsSchema }, async ({ params, req, res }) => sendSuccess(res, await service.getExamAttempt(requireAuth(req), params.id))),
);
examAttemptsRouter.put(
  '/:id/answers',
  handle({ params: idParamsSchema, body: saveExamAnswersSchema }, async ({ params, body, req, res }) =>
    sendSuccess(res, await service.saveExamAnswers(requireAuth(req), params.id, body.answers), { message: 'Answers saved' }),
  ),
);
examAttemptsRouter.post(
  '/:id/submit',
  handle({ params: idParamsSchema, body: submitExamSchema }, async ({ params, body, req, res }) =>
    sendSuccess(res, await service.submitExamAttempt(requireAuth(req), params.id, body.answers), { message: 'Exam submitted' }),
  ),
);
examAttemptsRouter.get(
  '/:id/result',
  handle({ params: idParamsSchema }, async ({ params, req, res }) => sendSuccess(res, await service.getExamResult(requireAuth(req), params.id))),
);
