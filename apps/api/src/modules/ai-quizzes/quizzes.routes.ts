import { Router } from 'express';
import { paginationQuerySchema } from '../../core/pagination.js';
import { sendSuccess } from '../../core/response.js';
import { idParamsSchema, objectIdSchema } from '../../core/validators.js';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { handle, requireAuth } from '../../middleware/handle.js';
import { PERMISSIONS } from '../roles/permissions.constants.js';
import * as service from './quizzes.service.js';
import { generateQuizSchema, listQuizzesQuerySchema, saveAnswersSchema, submitAttemptSchema } from './quizzes.validators.js';

const attempt = authorize(PERMISSIONS.EXAMS_ATTEMPT);

export const quizzesRouter = Router();
quizzesRouter.use(authenticate);

quizzesRouter.post(
  '/',
  authorize(PERMISSIONS.EXAMS_ATTEMPT),
  handle({ body: generateQuizSchema }, async ({ body, req, res }) => {
    const quiz = await service.createQuiz(requireAuth(req), body, String(req.id));
    return sendSuccess(res, quiz, {
      status: quiz.status === 'ready' ? 201 : 202,
      message: quiz.status === 'ready' ? 'Quiz created' : 'Quiz generation started',
    });
  }),
);
quizzesRouter.get(
  '/',
  attempt,
  handle({ query: listQuizzesQuerySchema }, async ({ query, req, res }) => {
    const { items, meta } = await service.listQuizzes(requireAuth(req), query);
    return sendSuccess(res, items, { meta: { pagination: meta } });
  }),
);
quizzesRouter.get(
  '/:id',
  attempt,
  handle({ params: idParamsSchema }, async ({ params, req, res }) => sendSuccess(res, await service.getQuiz(requireAuth(req), params.id))),
);
quizzesRouter.delete(
  '/:id',
  attempt,
  handle({ params: idParamsSchema }, async ({ params, req, res }) => {
    await service.deleteQuiz(requireAuth(req), params.id);
    return sendSuccess(res, null, { message: 'Quiz deleted' });
  }),
);
quizzesRouter.post(
  '/:id/attempts',
  attempt,
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.startAttempt(requireAuth(req), params.id), { status: 201 }),
  ),
);

export const quizAttemptsRouter = Router();
quizAttemptsRouter.use(authenticate, attempt);

quizAttemptsRouter.get(
  '/',
  handle({ query: paginationQuerySchema.extend({ quiz: objectIdSchema.optional() }) }, async ({ query, req, res }) => {
    const { items, meta } = await service.listAttempts(requireAuth(req), query);
    return sendSuccess(res, items, { meta: { pagination: meta } });
  }),
);
quizAttemptsRouter.get(
  '/:id',
  handle({ params: idParamsSchema }, async ({ params, req, res }) => sendSuccess(res, await service.getAttempt(requireAuth(req), params.id))),
);
quizAttemptsRouter.put(
  '/:id/answers',
  handle({ params: idParamsSchema, body: saveAnswersSchema }, async ({ params, body, req, res }) =>
    sendSuccess(res, await service.saveAnswers(requireAuth(req), params.id, body.answers), { message: 'Answers saved' }),
  ),
);
quizAttemptsRouter.post(
  '/:id/submit',
  handle({ params: idParamsSchema, body: submitAttemptSchema }, async ({ params, body, req, res }) =>
    sendSuccess(res, await service.submitAttempt(requireAuth(req), params.id, body.answers), { message: 'Attempt submitted' }),
  ),
);
