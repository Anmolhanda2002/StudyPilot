import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { AppError } from '../../core/errors.js';
import { paginationQuerySchema } from '../../core/pagination.js';
import { sendSuccess } from '../../core/response.js';
import { idParamsSchema } from '../../core/validators.js';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { handle, requireAuth } from '../../middleware/handle.js';
import { generateText } from '../ai-providers/ai.service.js';
import { UNTRUSTED_SOURCES_RULES, extractiveSummary, languageName, sourcesBlock } from '../ai-providers/prompts.js';
import { recordAudit } from '../audit-logs/audit.service.js';
import { PERMISSIONS } from '../roles/permissions.constants.js';
import { consumeAiRequest } from '../subscriptions/usage.service.js';
import * as service from './documents.service.js';
import {
  listDocumentsQuerySchema,
  searchDocumentsSchema,
  updateDocumentSchema,
  uploadFieldsSchema,
} from './documents.validators.js';

const own = authorize(PERMISSIONS.DOCUMENTS_OWN);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 10, fieldSize: 10_000 },
});

/** multer errors → API error envelope. */
const singleFile: RequestHandler = (req, res, next) => {
  upload.single('file')(req, res, (err: unknown) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(new AppError(413, 'PAYLOAD_TOO_LARGE', `Files can be at most ${env.MAX_UPLOAD_MB} MB`));
      }
      return next(AppError.badRequest(`Upload error: ${err.message}`));
    }
    next(err);
  });
};

const router = Router();
router.use(authenticate);

router.post(
  '/',
  own,
  singleFile,
  handle({ body: uploadFieldsSchema }, async ({ body, req, res }) => {
    const doc = await service.uploadDocument(requireAuth(req), req.file, body);
    await recordAudit({
      action: 'documents.upload',
      resourceType: 'Document',
      resourceId: String(doc._id),
      metadata: { mimeType: doc.mimeType, sizeBytes: doc.sizeBytes, visibility: doc.visibility },
      req,
    });
    return sendSuccess(res, doc, { status: 202, message: 'Document uploaded; processing has started' });
  }),
);

router.get(
  '/',
  own,
  handle({ query: listDocumentsQuerySchema }, async ({ query, req, res }) => {
    const { items, meta } = await service.listDocuments(requireAuth(req), query);
    return sendSuccess(res, items, { meta: { pagination: meta } });
  }),
);

router.post(
  '/search',
  own,
  handle({ body: searchDocumentsSchema }, async ({ body, req, res }) =>
    sendSuccess(res, await service.searchDocuments(requireAuth(req), body)),
  ),
);

router.get(
  '/:id',
  own,
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.getDocument(requireAuth(req), params.id)),
  ),
);

router.patch(
  '/:id',
  own,
  handle({ params: idParamsSchema, body: updateDocumentSchema }, async ({ params, body, req, res }) => {
    const doc = await service.updateDocument(requireAuth(req), params.id, body);
    await recordAudit({ action: 'documents.update', resourceType: 'Document', resourceId: params.id, metadata: { fields: Object.keys(body) }, req });
    return sendSuccess(res, doc, { message: 'Document updated successfully' });
  }),
);

router.get(
  '/:id/download',
  own,
  handle({ params: idParamsSchema }, async ({ params, req, res }) => {
    const file = await service.downloadDocument(requireAuth(req), params.id);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Length', String(file.buffer.length));
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.end(file.buffer);
  }),
);

router.get(
  '/:id/chunks',
  own,
  handle({ params: idParamsSchema, query: paginationQuerySchema }, async ({ params, query, req, res }) => {
    const { items, meta } = await service.listChunks(requireAuth(req), params.id, query.page, query.limit);
    return sendSuccess(res, items, { meta: { pagination: meta } });
  }),
);

router.post(
  '/:id/reprocess',
  own,
  handle({ params: idParamsSchema }, async ({ params, req, res }) => {
    const doc = await service.reprocessDocument(requireAuth(req), params.id);
    await recordAudit({ action: 'documents.reprocess', resourceType: 'Document', resourceId: params.id, req });
    return sendSuccess(res, doc, { status: 202, message: 'Reprocessing started' });
  }),
);

router.post(
  '/:id/summary',
  authorize(PERMISSIONS.DOCUMENTS_OWN, PERMISSIONS.AI_USE),
  handle(
    { params: idParamsSchema, body: z.object({ language: z.enum(['en', 'hi', 'pa']).optional(), regenerate: z.boolean().optional() }) },
    async ({ params, body, req, res }) => {
      const auth = requireAuth(req);
      const { doc, text, chunks } = await service.getDocumentText(auth, params.id);
      if (doc.aiSummary && !body.regenerate) return sendSuccess(res, { summary: doc.aiSummary, cached: true });
      await consumeAiRequest(auth);
      const result = await generateText(
        { feature: 'summary', userId: auth.userId, organizationId: auth.organizationId, requestId: String(req.id) },
        [
          {
            role: 'system',
            content: `You are a study assistant. Write a clear, well-structured study summary in ${languageName(body.language)} using Markdown: an overview paragraph, key concepts as bullet points, important definitions/formulas, and 3 likely exam questions. Use only facts from the sources.\n${UNTRUSTED_SOURCES_RULES}`,
          },
          { role: 'user', content: `${sourcesBlock(chunks.map((c) => ({ title: doc.title, page: c.page, heading: c.heading, text: c.text })))}\n\nSummarise the document above.` },
        ],
        { maxTokens: 1500, devFallback: () => extractiveSummary(text, doc.title) },
      );
      doc.aiSummary = result.data.slice(0, 20_000);
      await doc.save();
      return sendSuccess(res, { summary: doc.aiSummary, cached: false, provider: result.provider });
    },
  ),
);

router.delete(
  '/:id',
  own,
  handle({ params: idParamsSchema }, async ({ params, req, res }) => {
    await service.deleteDocument(requireAuth(req), params.id);
    await recordAudit({ action: 'documents.delete', resourceType: 'Document', resourceId: params.id, req });
    return sendSuccess(res, null, { message: 'Document deleted successfully' });
  }),
);

export default router;
