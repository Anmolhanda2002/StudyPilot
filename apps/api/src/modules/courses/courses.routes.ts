import { Router, type Request } from 'express';
import { sendSuccess } from '../../core/response.js';
import { idParamsSchema } from '../../core/validators.js';
import { authenticate, authorize } from '../../middleware/authenticate.js';
import { handle, requireAuth } from '../../middleware/handle.js';
import { recordAudit } from '../audit-logs/audit.service.js';
import { PERMISSIONS } from '../roles/permissions.constants.js';
import * as service from './courses.service.js';
import {
  createChapterSchema,
  createCourseSchema,
  createMaterialSchema,
  createSubjectSchema,
  listCoursesQuerySchema,
  studyTimeSchema,
  updateChapterSchema,
  updateCourseSchema,
  updateMaterialSchema,
  updateSubjectSchema,
} from './courses.validators.js';

const P = PERMISSIONS;
const read = authorize(P.CATALOG_READ);
const manage = authorize(P.CATALOG_MANAGE);

function audit(req: Request, action: string, resourceType: string, id: unknown, metadata?: Record<string, unknown>) {
  return recordAudit({ action, resourceType, resourceId: String(id), req, ...(metadata ? { metadata } : {}) });
}

// ===================================================================== /courses
export const coursesRouter = Router();
coursesRouter.use(authenticate);

coursesRouter.get(
  '/',
  read,
  handle({ query: listCoursesQuerySchema }, async ({ query, req, res }) => {
    const { items, meta } = await service.listCourses(requireAuth(req), query);
    return sendSuccess(res, items, { meta: { pagination: meta } });
  }),
);

coursesRouter.post(
  '/',
  manage,
  handle({ body: createCourseSchema }, async ({ body, req, res }) => {
    const course = await service.createCourse(requireAuth(req), body);
    await audit(req, 'catalog.course.create', 'Course', course._id);
    return sendSuccess(res, course, { status: 201, message: 'Course created successfully' });
  }),
);

coursesRouter.get(
  '/:id',
  read,
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.getCourse(requireAuth(req), params.id)),
  ),
);

coursesRouter.patch(
  '/:id',
  manage,
  handle({ params: idParamsSchema, body: updateCourseSchema }, async ({ params, body, req, res }) => {
    const course = await service.updateCourse(requireAuth(req), params.id, body);
    await audit(req, body.status ? `catalog.course.${body.status}` : 'catalog.course.update', 'Course', course._id, {
      fields: Object.keys(body),
    });
    return sendSuccess(res, course, { message: 'Course updated successfully' });
  }),
);

coursesRouter.delete(
  '/:id',
  manage,
  handle({ params: idParamsSchema }, async ({ params, req, res }) => {
    const course = await service.deleteCourse(requireAuth(req), params.id);
    await audit(req, 'catalog.course.delete', 'Course', course._id);
    return sendSuccess(res, null, { message: 'Course deleted successfully' });
  }),
);

coursesRouter.get(
  '/:id/curriculum',
  read,
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.getCurriculum(requireAuth(req), params.id)),
  ),
);

coursesRouter.get(
  '/:id/progress',
  read,
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.getCourseProgress(requireAuth(req), params.id)),
  ),
);

coursesRouter.get(
  '/:id/subjects',
  read,
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.listSubjects(requireAuth(req), params.id)),
  ),
);

coursesRouter.post(
  '/:id/subjects',
  manage,
  handle({ params: idParamsSchema, body: createSubjectSchema }, async ({ params, body, req, res }) => {
    const subject = await service.createSubject(requireAuth(req), params.id, body);
    await audit(req, 'catalog.subject.create', 'Subject', subject._id);
    return sendSuccess(res, subject, { status: 201, message: 'Subject created successfully' });
  }),
);

// ===================================================================== /subjects
export const subjectsRouter = Router();
subjectsRouter.use(authenticate);

subjectsRouter.get(
  '/:id',
  read,
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.getSubject(requireAuth(req), params.id)),
  ),
);
subjectsRouter.patch(
  '/:id',
  manage,
  handle({ params: idParamsSchema, body: updateSubjectSchema }, async ({ params, body, req, res }) => {
    const subject = await service.updateSubject(requireAuth(req), params.id, body);
    await audit(req, 'catalog.subject.update', 'Subject', subject._id, { fields: Object.keys(body) });
    return sendSuccess(res, subject, { message: 'Subject updated successfully' });
  }),
);
subjectsRouter.delete(
  '/:id',
  manage,
  handle({ params: idParamsSchema }, async ({ params, req, res }) => {
    const subject = await service.deleteSubject(requireAuth(req), params.id);
    await audit(req, 'catalog.subject.delete', 'Subject', subject._id);
    return sendSuccess(res, null, { message: 'Subject deleted successfully' });
  }),
);
subjectsRouter.get(
  '/:id/chapters',
  read,
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.listChapters(requireAuth(req), params.id)),
  ),
);
subjectsRouter.post(
  '/:id/chapters',
  manage,
  handle({ params: idParamsSchema, body: createChapterSchema }, async ({ params, body, req, res }) => {
    const chapter = await service.createChapter(requireAuth(req), params.id, body);
    await audit(req, 'catalog.chapter.create', 'Chapter', chapter._id);
    return sendSuccess(res, chapter, { status: 201, message: 'Chapter created successfully' });
  }),
);

// ===================================================================== /chapters
export const chaptersRouter = Router();
chaptersRouter.use(authenticate);

chaptersRouter.get(
  '/:id',
  read,
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.getChapter(requireAuth(req), params.id)),
  ),
);
chaptersRouter.patch(
  '/:id',
  manage,
  handle({ params: idParamsSchema, body: updateChapterSchema }, async ({ params, body, req, res }) => {
    const chapter = await service.updateChapter(requireAuth(req), params.id, body);
    await audit(req, 'catalog.chapter.update', 'Chapter', chapter._id, { fields: Object.keys(body) });
    return sendSuccess(res, chapter, { message: 'Chapter updated successfully' });
  }),
);
chaptersRouter.delete(
  '/:id',
  manage,
  handle({ params: idParamsSchema }, async ({ params, req, res }) => {
    const chapter = await service.deleteChapter(requireAuth(req), params.id);
    await audit(req, 'catalog.chapter.delete', 'Chapter', chapter._id);
    return sendSuccess(res, null, { message: 'Chapter deleted successfully' });
  }),
);
chaptersRouter.post(
  '/:id/complete',
  read,
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.setChapterCompletion(requireAuth(req), params.id, true), {
      message: 'Chapter marked as complete',
    }),
  ),
);
chaptersRouter.delete(
  '/:id/complete',
  read,
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.setChapterCompletion(requireAuth(req), params.id, false), {
      message: 'Chapter marked as not complete',
    }),
  ),
);
chaptersRouter.get(
  '/:id/materials',
  read,
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.listMaterials(requireAuth(req), params.id)),
  ),
);
chaptersRouter.post(
  '/:id/materials',
  manage,
  handle({ params: idParamsSchema, body: createMaterialSchema }, async ({ params, body, req, res }) => {
    const material = await service.createMaterial(requireAuth(req), params.id, body);
    await audit(req, 'catalog.material.create', 'StudyMaterial', material._id);
    return sendSuccess(res, material, { status: 201, message: 'Study material created successfully' });
  }),
);

// ===================================================================== /materials
export const materialsRouter = Router();
materialsRouter.use(authenticate);

materialsRouter.get(
  '/:id',
  read,
  handle({ params: idParamsSchema }, async ({ params, req, res }) =>
    sendSuccess(res, await service.getMaterial(requireAuth(req), params.id)),
  ),
);
materialsRouter.patch(
  '/:id',
  manage,
  handle({ params: idParamsSchema, body: updateMaterialSchema }, async ({ params, body, req, res }) => {
    const material = await service.updateMaterial(requireAuth(req), params.id, body);
    await audit(req, 'catalog.material.update', 'StudyMaterial', material._id, { fields: Object.keys(body) });
    return sendSuccess(res, material, { message: 'Study material updated successfully' });
  }),
);
materialsRouter.delete(
  '/:id',
  manage,
  handle({ params: idParamsSchema }, async ({ params, req, res }) => {
    const material = await service.deleteMaterial(requireAuth(req), params.id);
    await audit(req, 'catalog.material.delete', 'StudyMaterial', material._id);
    return sendSuccess(res, null, { message: 'Study material deleted successfully' });
  }),
);
for (const [path, flag] of [
  ['complete', 'completedMaterials'],
  ['bookmark', 'bookmarkedMaterials'],
] as const) {
  materialsRouter.post(
    `/:id/${path}`,
    read,
    handle({ params: idParamsSchema }, async ({ params, req, res }) =>
      sendSuccess(res, await service.setMaterialFlag(requireAuth(req), params.id, flag, true)),
    ),
  );
  materialsRouter.delete(
    `/:id/${path}`,
    read,
    handle({ params: idParamsSchema }, async ({ params, req, res }) =>
      sendSuccess(res, await service.setMaterialFlag(requireAuth(req), params.id, flag, false)),
    ),
  );
}

// ===================================================================== /progress
export const progressRouter = Router();
progressRouter.use(authenticate);

progressRouter.get(
  '/bookmarks',
  read,
  handle({}, async ({ req, res }) => sendSuccess(res, await service.listBookmarks(requireAuth(req)))),
);
progressRouter.post(
  '/study-time',
  read,
  handle({ body: studyTimeSchema }, async ({ body, req, res }) =>
    sendSuccess(res, await service.logStudyTime(requireAuth(req), body), { message: 'Study time recorded' }),
  ),
);
