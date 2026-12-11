import { Router } from 'express';
import { z } from 'zod';
import { sendSuccess } from '../../core/response.js';
import { idParamsSchema } from '../../core/validators.js';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { handle, requireAuth } from '../../middleware/handle.js';
import { PERMISSIONS } from '../roles/permissions.constants.js';
import * as service from './flashcards.service.js';

const router = Router();
router.use(authenticate, authorize(PERMISSIONS.FLASHCARDS_OWN));

router.get(
  '/',
  handle({ query: service.listFlashcardsQuerySchema }, async ({ query, req, res }) => {
    const { items, meta } = await service.listFlashcards(requireAuth(req), query);
    return sendSuccess(res, items, { meta: { pagination: meta } });
  }),
);
router.post(
  '/',
  handle({ body: service.createFlashcardSchema }, async ({ body, req, res }) =>
    sendSuccess(res, await service.createFlashcard(requireAuth(req), body), { status: 201, message: 'Flashcard created' }),
  ),
);
router.get('/decks', handle({}, async ({ req, res }) => sendSuccess(res, await service.listDecks(requireAuth(req)))));
router.get(
  '/review',
  handle(
    { query: z.object({ deck: z.string().trim().max(100).optional(), limit: z.coerce.number().int().min(1).max(100).default(20) }) },
    async ({ query, req, res }) => sendSuccess(res, await service.reviewQueue(requireAuth(req), query.deck, query.limit)),
  ),
);
router.get(
  '/stats',
  handle({ query: z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }) }, async ({ query, req, res }) =>
    sendSuccess(res, await service.reviewStats(requireAuth(req), query.days)),
  ),
);
router.post(
  '/generate',
  authorize(PERMISSIONS.AI_USE),
  handle({ body: service.generateFlashcardsSchema }, async ({ body, req, res }) =>
    sendSuccess(res, await service.generateFlashcards(requireAuth(req), body, String(req.id)), {
      status: 201,
      message: 'Flashcards generated',
    }),
  ),
);
router.patch(
  '/:id',
  handle({ params: idParamsSchema, body: service.updateFlashcardSchema }, async ({ params, body, req, res }) =>
    sendSuccess(res, await service.updateFlashcard(requireAuth(req), params.id, body), { message: 'Flashcard updated' }),
  ),
);
router.delete(
  '/:id',
  handle({ params: idParamsSchema }, async ({ params, req, res }) => {
    await service.deleteFlashcard(requireAuth(req), params.id);
    return sendSuccess(res, null, { message: 'Flashcard deleted' });
  }),
);
router.post(
  '/:id/review',
  handle({ params: idParamsSchema, body: service.reviewSchema }, async ({ params, body, req, res }) =>
    sendSuccess(res, await service.reviewFlashcard(requireAuth(req), params.id, body)),
  ),
);

export default router;
