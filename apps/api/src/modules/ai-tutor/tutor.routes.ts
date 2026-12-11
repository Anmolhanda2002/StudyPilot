import { Router } from 'express';
import { paginationQuerySchema } from '../../core/pagination.js';
import { sendSuccess } from '../../core/response.js';
import { runSse, wantsStream } from '../../core/sse.js';
import { idParamsSchema } from '../../core/validators.js';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { handle, requireAuth } from '../../middleware/handle.js';
import { PERMISSIONS } from '../roles/permissions.constants.js';
import * as service from './tutor.service.js';
import {
  createConversationSchema,
  feedbackSchema,
  listConversationsQuerySchema,
  sendMessageSchema,
  updateConversationSchema,
} from './tutor.validators.js';

const router = Router();
router.use(authenticate, authorize(PERMISSIONS.AI_USE));

router.get(
  '/conversations',
  handle({ query: listConversationsQuerySchema }, async ({ query, req, res }) => {
    const { items, meta } = await service.listConversations(requireAuth(req), query);
    return sendSuccess(res, items, { meta: { pagination: meta } });
  }),
);
router.post(
  '/conversations',
  handle({ body: createConversationSchema }, async ({ body, req, res }) =>
    sendSuccess(res, await service.createConversation(requireAuth(req), body), { status: 201, message: 'Conversation created' }),
  ),
);
router.get(
  '/conversations/:id',
  handle({ params: idParamsSchema, query: paginationQuerySchema }, async ({ params, query, req, res }) => {
    const { conversation, messages, meta } = await service.getConversation(requireAuth(req), params.id, query.page, query.limit);
    return sendSuccess(res, { conversation, messages }, { meta });
  }),
);
router.patch(
  '/conversations/:id',
  handle({ params: idParamsSchema, body: updateConversationSchema }, async ({ params, body, req, res }) =>
    sendSuccess(res, await service.updateConversation(requireAuth(req), params.id, body), { message: 'Conversation updated' }),
  ),
);
router.delete(
  '/conversations/:id',
  handle({ params: idParamsSchema }, async ({ params, req, res }) => {
    await service.deleteConversation(requireAuth(req), params.id);
    return sendSuccess(res, null, { message: 'Conversation deleted' });
  }),
);

/**
 * Ask a question. JSON by default; with `"stream": true` (or `Accept: text/event-stream`) the
 * answer streams as SSE events: `meta` (citations), `delta` (text chunks), then `done` or `error`.
 */
router.post(
  '/conversations/:id/messages',
  handle({ params: idParamsSchema, body: sendMessageSchema }, async ({ params, body, req, res }) => {
    const auth = requireAuth(req);
    if (!wantsStream(req, body.stream)) {
      const result = await service.sendMessage(auth, params.id, body.content, {}, String(req.id));
      return sendSuccess(res, result, { status: 201 });
    }
    await runSse(req, res, async (sse) => {
      const result = await service.sendMessage(
        auth,
        params.id,
        body.content,
        {
          onMeta: (m) => sse.send('meta', m),
          onDelta: (text) => sse.send('delta', { text }),
          signal: sse.signal,
        },
        String(req.id),
      );
      return { messageId: String(result.assistant._id), groundingStatus: result.assistant.groundingStatus };
    });
  }),
);

router.post(
  '/messages/:id/regenerate',
  handle({ params: idParamsSchema, body: sendMessageSchema.pick({ stream: true }) }, async ({ params, body, req, res }) => {
    const auth = requireAuth(req);
    if (!wantsStream(req, body.stream)) {
      return sendSuccess(res, await service.regenerate(auth, params.id, {}, String(req.id)), { status: 201 });
    }
    await runSse(req, res, async (sse) => {
      const msg = await service.regenerate(
        auth,
        params.id,
        { onMeta: (m) => sse.send('meta', m), onDelta: (text) => sse.send('delta', { text }), signal: sse.signal },
        String(req.id),
      );
      return { messageId: String(msg._id), groundingStatus: msg.groundingStatus };
    });
  }),
);

router.post(
  '/messages/:id/feedback',
  handle({ params: idParamsSchema, body: feedbackSchema }, async ({ params, body, req, res }) =>
    sendSuccess(res, await service.setFeedback(requireAuth(req), params.id, body.feedback), { message: 'Feedback saved' }),
  ),
);

export default router;
