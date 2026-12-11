import { Router } from 'express';
import { sendSuccess } from '../../core/response.js';
import { idParamsSchema } from '../../core/validators.js';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { handle, requireAuth } from '../../middleware/handle.js';
import { recordAudit } from '../audit-logs/audit.service.js';
import { PERMISSIONS } from '../roles/permissions.constants.js';
import * as service from './questions.service.js';
import {
  createBankSchema,
  createQuestionSchema,
  importQuestionsSchema,
  listBanksQuerySchema,
  listQuestionsQuerySchema,
  reviewQuestionSchema,
  updateBankSchema,
  updateQuestionSchema,
} from './questions.validators.js';

const P = PERMISSIONS;
const read = authorize(P.QUESTIONS_READ);
const manage = authorize(P.QUESTIONS_MANAGE);

// ===================================================================== /question-banks
export const questionBanksRouter = Router();
questionBanksRouter.use(authenticate);

questionBanksRouter.get(
  '/',
  read,
  handle({ query: listBanksQuerySchema }, async ({ query, req, res }) => {
    const { items, meta } = await service.listBanks(requireAuth(req), query);
    return sendSuccess(res, items, { meta: { pagination: meta } });
  }),
);
questionBanksRouter.post(
  '/',
  manage,
  handle({ body: createBankSchema }, async ({ body, req, res }) => {
    const bank = await service.createBank(requireAuth(req), body);
    await recordAudit({ action: 'questions.bank.create', resourceType: 'QuestionBank', resourceId: bank._id, req });
    return sendSuccess(res, bank, { status: 201, message: 'Question bank created successfully' });
  }),
);
questionBanksRouter.get(
  '/:id',
  read,
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.getBank(requireAuth(req), params.id)),
  ),
);
questionBanksRouter.patch(
  '/:id',
  manage,
  handle({ params: idParamsSchema, body: updateBankSchema }, async ({ params, body, req, res }) => {
    const bank = await service.updateBank(requireAuth(req), params.id, body);
    await recordAudit({ action: 'questions.bank.update', resourceType: 'QuestionBank', resourceId: bank._id, req });
    return sendSuccess(res, bank, { message: 'Question bank updated successfully' });
  }),
);
questionBanksRouter.delete(
  '/:id',
  manage,
  handle({ params: idParamsSchema }, async ({ params, req, res }) => {
    const bank = await service.deleteBank(requireAuth(req), params.id);
    await recordAudit({ action: 'questions.bank.delete', resourceType: 'QuestionBank', resourceId: bank._id, req });
    return sendSuccess(res, null, { message: 'Question bank deleted successfully' });
  }),
);

// ===================================================================== /questions
export const questionsRouter = Router();
questionsRouter.use(authenticate);

questionsRouter.get(
  '/',
  read,
  handle({ query: listQuestionsQuerySchema }, async ({ query, req, res }) => {
    const { items, meta } = await service.listQuestions(requireAuth(req), query);
    return sendSuccess(res, items, { meta: { pagination: meta } });
  }),
);
questionsRouter.post(
  '/',
  manage,
  handle({ body: createQuestionSchema }, async ({ body, req, res }) => {
    const q = await service.createQuestion(requireAuth(req), body);
    await recordAudit({ action: 'questions.create', resourceType: 'Question', resourceId: q._id, req });
    return sendSuccess(res, q, { status: 201, message: 'Question created successfully' });
  }),
);
questionsRouter.post(
  '/import',
  manage,
  handle({ body: importQuestionsSchema }, async ({ body, req, res }) => {
    const result = await service.importQuestions(requireAuth(req), body);
    await recordAudit({
      action: 'questions.import',
      resourceType: 'QuestionBank',
      resourceId: body.bank,
      metadata: { count: result.imported },
      req,
    });
    return sendSuccess(res, result, { status: 201, message: `${result.imported} questions imported` });
  }),
);
questionsRouter.get(
  '/:id',
  read,
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.getQuestion(requireAuth(req), params.id)),
  ),
);
questionsRouter.patch(
  '/:id',
  manage,
  handle({ params: idParamsSchema, body: updateQuestionSchema }, async ({ params, body, req, res }) => {
    const q = await service.updateQuestion(requireAuth(req), params.id, body);
    await recordAudit({
      action: 'questions.update',
      resourceType: 'Question',
      resourceId: q._id,
      metadata: { fields: Object.keys(body) },
      req,
    });
    return sendSuccess(res, q, { message: 'Question updated successfully' });
  }),
);
questionsRouter.post(
  '/:id/review',
  authorize(P.QUESTIONS_REVIEW),
  handle({ params: idParamsSchema, body: reviewQuestionSchema }, async ({ params, body, req, res }) => {
    const q = await service.reviewQuestion(requireAuth(req), params.id, body);
    await recordAudit({
      action: `questions.${body.decision}`,
      resourceType: 'Question',
      resourceId: q._id,
      req,
    });
    return sendSuccess(res, q, { message: `Question ${body.decision}` });
  }),
);
questionsRouter.delete(
  '/:id',
  manage,
  handle({ params: idParamsSchema }, async ({ params, req, res }) => {
    const q = await service.deleteQuestion(requireAuth(req), params.id);
    await recordAudit({ action: 'questions.delete', resourceType: 'Question', resourceId: q._id, req });
    return sendSuccess(res, null, { message: 'Question deleted successfully' });
  }),
);
