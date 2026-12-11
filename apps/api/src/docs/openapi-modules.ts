import type { RouteConfig } from '@asteasolutions/zod-to-openapi';
import { z, type ZodObject, type ZodType } from 'zod';
import { paginationQuerySchema } from '../core/pagination.js';
import { idParamsSchema, objectIdSchema } from '../core/validators.js';
import * as quizzes from '../modules/ai-quizzes/quizzes.validators.js';
import * as tutor from '../modules/ai-tutor/tutor.validators.js';
import * as analytics from '../modules/analytics/analytics.service.js';
import * as courses from '../modules/courses/courses.validators.js';
import * as documents from '../modules/documents/documents.validators.js';
import * as exams from '../modules/examinations/examinations.validators.js';
import * as flashcards from '../modules/flashcards/flashcards.service.js';
import * as mock from '../modules/mock-exams/mock-exams.validators.js';
import * as notifications from '../modules/notifications/notifications.routes.js';
import * as questions from '../modules/question-bank/questions.validators.js';
import * as plans from '../modules/study-planner/study-plans.service.js';
import * as subs from '../modules/subscriptions/subscriptions.service.js';

type Method = RouteConfig['method'];
interface Spec {
  params?: boolean;
  query?: ZodObject;
  body?: ZodType;
  status?: 200 | 201 | 202 | 204;
  stream?: boolean;
  multipart?: boolean;
  file?: boolean;
  public?: boolean;
}
type Row = [Method, string, string, string, Spec?];

const days = (min: number, def: number) => z.object({ days: z.coerce.number().int().min(min).max(365).default(def) });
const P = { params: true } as const;

/**
 * Every module route: [method, path (Express syntax), tag, summary, request spec]. Request
 * schemas are the same Zod schemas the routes validate with; responses use the standard
 * envelope (`data` shapes are documented in docs/API.md).
 */
const ROWS: Row[] = [
  // Catalog
  ['get', '/exam-categories', 'Catalog', 'List exam categories', { query: exams.listCategoriesQuerySchema }],
  ['post', '/exam-categories', 'Catalog', 'Create an exam category', { body: exams.createCategorySchema, status: 201 }],
  ['get', '/exam-categories/:id', 'Catalog', 'Get an exam category', P],
  ['patch', '/exam-categories/:id', 'Catalog', 'Update an exam category', { ...P, body: exams.updateCategorySchema }],
  ['delete', '/exam-categories/:id', 'Catalog', 'Delete an exam category', P],
  ['get', '/examinations', 'Catalog', 'List examinations', { query: exams.listExaminationsQuerySchema }],
  ['post', '/examinations', 'Catalog', 'Create an examination', { body: exams.createExaminationSchema, status: 201 }],
  ['get', '/examinations/:id', 'Catalog', 'Get an examination', P],
  ['patch', '/examinations/:id', 'Catalog', 'Update an examination', { ...P, body: exams.updateExaminationSchema }],
  ['delete', '/examinations/:id', 'Catalog', 'Delete an examination', P],
  ['get', '/courses', 'Courses', 'List courses', { query: courses.listCoursesQuerySchema }],
  ['post', '/courses', 'Courses', 'Create a course', { body: courses.createCourseSchema, status: 201 }],
  ['get', '/courses/:id', 'Courses', 'Get a course', P],
  ['patch', '/courses/:id', 'Courses', 'Update a course (status changes need catalog:publish)', { ...P, body: courses.updateCourseSchema }],
  ['delete', '/courses/:id', 'Courses', 'Delete a course', P],
  ['get', '/courses/:id/curriculum', 'Courses', 'Full subject → chapter → material tree', P],
  ['get', '/courses/:id/progress', 'Courses', 'My progress in a course', P],
  ['get', '/courses/:id/subjects', 'Courses', 'List subjects of a course', P],
  ['post', '/courses/:id/subjects', 'Courses', 'Add a subject', { ...P, body: courses.createSubjectSchema, status: 201 }],
  ['get', '/subjects/:id', 'Courses', 'Get a subject', P],
  ['patch', '/subjects/:id', 'Courses', 'Update a subject', { ...P, body: courses.updateSubjectSchema }],
  ['delete', '/subjects/:id', 'Courses', 'Delete a subject', P],
  ['get', '/subjects/:id/chapters', 'Courses', 'List chapters of a subject', P],
  ['post', '/subjects/:id/chapters', 'Courses', 'Add a chapter', { ...P, body: courses.createChapterSchema, status: 201 }],
  ['get', '/chapters/:id', 'Courses', 'Get a chapter', P],
  ['patch', '/chapters/:id', 'Courses', 'Update a chapter', { ...P, body: courses.updateChapterSchema }],
  ['delete', '/chapters/:id', 'Courses', 'Delete a chapter', P],
  ['post', '/chapters/:id/complete', 'Courses', 'Mark a chapter complete', P],
  ['delete', '/chapters/:id/complete', 'Courses', 'Mark a chapter incomplete', P],
  ['get', '/chapters/:id/materials', 'Courses', 'List study materials of a chapter', P],
  ['post', '/chapters/:id/materials', 'Courses', 'Add a study material', { ...P, body: courses.createMaterialSchema, status: 201 }],
  ['get', '/materials/:id', 'Courses', 'Get a study material', P],
  ['patch', '/materials/:id', 'Courses', 'Update a study material', { ...P, body: courses.updateMaterialSchema }],
  ['delete', '/materials/:id', 'Courses', 'Delete a study material', P],
  ['post', '/materials/:id/bookmark', 'Courses', 'Bookmark a material', P],
  ['delete', '/materials/:id/bookmark', 'Courses', 'Remove a bookmark', P],
  ['post', '/materials/:id/complete', 'Courses', 'Mark a material complete', P],
  ['delete', '/materials/:id/complete', 'Courses', 'Mark a material incomplete', P],
  ['get', '/progress/bookmarks', 'Courses', 'My bookmarked materials'],
  ['post', '/progress/study-time', 'Courses', 'Log study minutes (updates streak)', { body: courses.studyTimeSchema }],
  ['get', '/dashboard', 'Dashboard', 'Student dashboard (stats, weak topics, upcoming work)'],

  // Question bank
  ['get', '/question-banks', 'Question bank', 'List question banks', { query: questions.listBanksQuerySchema }],
  ['post', '/question-banks', 'Question bank', 'Create a question bank', { body: questions.createBankSchema, status: 201 }],
  ['get', '/question-banks/:id', 'Question bank', 'Get a question bank', P],
  ['patch', '/question-banks/:id', 'Question bank', 'Update a question bank', { ...P, body: questions.updateBankSchema }],
  ['delete', '/question-banks/:id', 'Question bank', 'Delete a question bank', P],
  ['get', '/questions', 'Question bank', 'Search questions', { query: questions.listQuestionsQuerySchema }],
  ['post', '/questions', 'Question bank', 'Create a question', { body: questions.createQuestionSchema, status: 201 }],
  ['post', '/questions/import', 'Question bank', 'Bulk import questions', { body: questions.importQuestionsSchema, status: 201 }],
  ['get', '/questions/:id', 'Question bank', 'Get a question', P],
  ['patch', '/questions/:id', 'Question bank', 'Update a question', { ...P, body: questions.updateQuestionSchema }],
  ['post', '/questions/:id/review', 'Question bank', 'Approve or reject a question', { ...P, body: questions.reviewQuestionSchema }],
  ['delete', '/questions/:id', 'Question bank', 'Delete a question', P],

  // Documents
  ['post', '/documents', 'Documents', 'Upload a PDF, DOCX, TXT or image (multipart field "file"); processing is asynchronous', { body: documents.uploadFieldsSchema, multipart: true, status: 201 }],
  ['get', '/documents', 'Documents', 'List my documents', { query: documents.listDocumentsQuerySchema }],
  ['post', '/documents/search', 'Documents', 'Semantic search across readable documents', { body: documents.searchDocumentsSchema }],
  ['get', '/documents/:id', 'Documents', 'Get a document', P],
  ['patch', '/documents/:id', 'Documents', 'Update document metadata', { ...P, body: documents.updateDocumentSchema }],
  ['get', '/documents/:id/download', 'Documents', 'Download the original file', { ...P, file: true }],
  ['get', '/documents/:id/chunks', 'Documents', 'List extracted chunks', { ...P, query: paginationQuerySchema }],
  ['post', '/documents/:id/reprocess', 'Documents', 'Re-run extraction and indexing', { ...P, status: 202 }],
  ['post', '/documents/:id/summary', 'Documents', 'AI summary of the document (cached)', P],
  ['delete', '/documents/:id', 'Documents', 'Delete a document and its index', P],

  // AI tutor
  ['get', '/tutor/conversations', 'AI tutor', 'List conversations', { query: tutor.listConversationsQuerySchema }],
  ['post', '/tutor/conversations', 'AI tutor', 'Start a conversation', { body: tutor.createConversationSchema, status: 201 }],
  ['get', '/tutor/conversations/:id', 'AI tutor', 'Conversation with paginated messages', { ...P, query: paginationQuerySchema }],
  ['patch', '/tutor/conversations/:id', 'AI tutor', 'Rename or re-scope a conversation', { ...P, body: tutor.updateConversationSchema }],
  ['delete', '/tutor/conversations/:id', 'AI tutor', 'Delete a conversation', P],
  ['post', '/tutor/conversations/:id/messages', 'AI tutor', 'Ask a question (JSON, or SSE when stream=true / Accept: text/event-stream)', { ...P, body: tutor.sendMessageSchema, stream: true }],
  ['post', '/tutor/messages/:id/regenerate', 'AI tutor', 'Regenerate an assistant answer', { ...P, body: tutor.sendMessageSchema.pick({ stream: true }), stream: true }],
  ['post', '/tutor/messages/:id/feedback', 'AI tutor', 'Rate an answer', { ...P, body: tutor.feedbackSchema }],

  // Quizzes
  ['post', '/quizzes', 'Quizzes', 'Create a quiz (AI sources → 202 and generated in the background; question bank/PYQ → 201)', { body: quizzes.generateQuizSchema, status: 201 }],
  ['get', '/quizzes', 'Quizzes', 'List my quizzes', { query: quizzes.listQuizzesQuerySchema }],
  ['get', '/quizzes/:id', 'Quizzes', 'Get a quiz', P],
  ['delete', '/quizzes/:id', 'Quizzes', 'Delete a quiz', P],
  ['post', '/quizzes/:id/attempts', 'Quizzes', 'Start or resume an attempt', { ...P, status: 201 }],
  ['get', '/quiz-attempts', 'Quizzes', 'List my attempts', { query: paginationQuerySchema.extend({ quiz: objectIdSchema.optional() }) }],
  ['get', '/quiz-attempts/:id', 'Quizzes', 'Get an attempt (answers revealed after submission)', P],
  ['put', '/quiz-attempts/:id/answers', 'Quizzes', 'Save answers', { ...P, body: quizzes.saveAnswersSchema }],
  ['post', '/quiz-attempts/:id/submit', 'Quizzes', 'Submit and grade', { ...P, body: quizzes.submitAttemptSchema }],

  // Flashcards
  ['get', '/flashcards', 'Flashcards', 'List flashcards', { query: flashcards.listFlashcardsQuerySchema }],
  ['post', '/flashcards', 'Flashcards', 'Create a flashcard', { body: flashcards.createFlashcardSchema, status: 201 }],
  ['get', '/flashcards/decks', 'Flashcards', 'List decks with counts'],
  ['get', '/flashcards/review', 'Flashcards', 'Cards due for review'],
  ['get', '/flashcards/stats', 'Flashcards', 'Review statistics', { query: days(1, 30) }],
  ['post', '/flashcards/generate', 'Flashcards', 'Generate flashcards with AI', { body: flashcards.generateFlashcardsSchema, status: 201 }],
  ['patch', '/flashcards/:id', 'Flashcards', 'Update a flashcard', { ...P, body: flashcards.updateFlashcardSchema }],
  ['delete', '/flashcards/:id', 'Flashcards', 'Delete a flashcard', P],
  ['post', '/flashcards/:id/review', 'Flashcards', 'Record a review (SM-2 scheduling)', { ...P, body: flashcards.reviewSchema }],

  // Study planner
  ['get', '/study-plans', 'Study planner', 'List my study plans', { query: plans.listPlansQuerySchema }],
  ['post', '/study-plans/generate', 'Study planner', 'Generate a study plan', { body: plans.generatePlanSchema, status: 201 }],
  ['get', '/study-plans/:id', 'Study planner', 'Get a plan', P],
  ['patch', '/study-plans/:id', 'Study planner', 'Update a plan', { ...P, body: plans.updatePlanSchema }],
  ['delete', '/study-plans/:id', 'Study planner', 'Delete a plan', P],
  ['post', '/study-plans/:id/rebalance', 'Study planner', 'Reschedule missed sessions', P],
  ['post', '/study-plans/:id/sessions', 'Study planner', 'Add a session', { ...P, body: plans.createSessionSchema, status: 201 }],
  ['get', '/study-sessions', 'Study planner', 'Sessions in a date range', { query: plans.sessionsQuerySchema }],
  ['patch', '/study-sessions/:id', 'Study planner', 'Update a session (e.g. mark completed)', { ...P, body: plans.updateSessionSchema }],
  ['post', '/study-sessions/:id/reschedule', 'Study planner', 'Move a session', { ...P, body: plans.rescheduleSchema }],
  ['delete', '/study-sessions/:id', 'Study planner', 'Delete a session', P],

  // Mock exams
  ['get', '/mock-exams/manage', 'Mock exams', 'List exams I can manage', { query: mock.listMockExamsQuerySchema }],
  ['post', '/mock-exams', 'Mock exams', 'Create a mock exam', { body: mock.createMockExamSchema, status: 201 }],
  ['post', '/mock-exams/auto-build', 'Mock exams', 'Build an exam by sampling approved questions', { body: mock.autoBuildSchema, status: 201 }],
  ['get', '/mock-exams/manage/:id', 'Mock exams', 'Get an exam with answers (staff)', P],
  ['get', '/mock-exams/manage/:id/analytics', 'Mock exams', 'Exam analytics (score distribution, item analysis)', P],
  ['patch', '/mock-exams/:id', 'Mock exams', 'Update an exam', { ...P, body: mock.updateMockExamSchema }],
  ['delete', '/mock-exams/:id', 'Mock exams', 'Delete an exam', P],
  ['get', '/mock-exams', 'Mock exams', 'List available exams', { query: mock.listMockExamsQuerySchema }],
  ['get', '/mock-exams/:id', 'Mock exams', 'Exam overview and my attempts', P],
  ['post', '/mock-exams/:id/attempts', 'Mock exams', 'Start or resume an attempt', { ...P, status: 201 }],
  ['get', '/exam-attempts', 'Mock exams', 'List my exam attempts', { query: paginationQuerySchema }],
  ['get', '/exam-attempts/:id', 'Mock exams', 'Get an attempt', P],
  ['put', '/exam-attempts/:id/answers', 'Mock exams', 'Save answers', { ...P, body: mock.saveExamAnswersSchema }],
  ['post', '/exam-attempts/:id/submit', 'Mock exams', 'Submit an attempt', { ...P, body: mock.submitExamSchema }],
  ['get', '/exam-attempts/:id/result', 'Mock exams', 'Result with rank, percentile and breakdowns', P],

  // Analytics
  ['get', '/analytics/me', 'Analytics', 'My performance analytics', { query: days(7, 90) }],
  ['get', '/analytics/students', 'Analytics', 'Students with performance summaries', { query: analytics.studentsQuerySchema }],
  ['get', '/analytics/students/:id', 'Analytics', 'One student’s analytics (staff)', P],
  ['get', '/analytics/organization', 'Analytics', 'Organization analytics', { query: analytics.rangeQuerySchema }],
  ['get', '/analytics/platform', 'Analytics', 'Platform analytics (super admin)', { query: analytics.rangeQuerySchema }],
  ['get', '/analytics/ai-usage', 'Analytics', 'AI usage and cost report', { query: analytics.rangeQuerySchema }],

  // Notifications
  ['get', '/notifications', 'Notifications', 'List my notifications', { query: notifications.listNotificationsQuerySchema }],
  ['post', '/notifications/read-all', 'Notifications', 'Mark all as read'],
  ['post', '/notifications/devices', 'Notifications', 'Register a push device token', { body: notifications.deviceSchema, status: 201 }],
  ['delete', '/notifications/devices', 'Notifications', 'Unregister a push device token', { body: notifications.deviceSchema.pick({ token: true }) }],
  ['post', '/notifications/announcements', 'Notifications', 'Send an announcement (staff)', { body: notifications.announcementSchema, status: 202 }],
  ['post', '/notifications/:id/read', 'Notifications', 'Mark as read', P],
  ['delete', '/notifications/:id', 'Notifications', 'Delete a notification', P],

  // Subscriptions
  ['get', '/subscriptions/plans', 'Subscriptions', 'Available plans'],
  ['get', '/subscriptions/me', 'Subscriptions', 'My plan, limits and usage'],
  ['get', '/subscriptions/me/payments', 'Subscriptions', 'My payments'],
  ['post', '/subscriptions/checkout', 'Subscriptions', 'Start a checkout (returns a Razorpay order)', { body: subs.checkoutSchema, status: 201 }],
  ['post', '/subscriptions/confirm', 'Subscriptions', 'Confirm a payment (verifies the Razorpay signature)', { body: subs.confirmSchema }],
  ['post', '/subscriptions/cancel', 'Subscriptions', 'Cancel at period end'],
  ['get', '/subscriptions', 'Subscriptions', 'List subscriptions (subscriptions:manage)', { query: subs.listSubscriptionsQuerySchema }],
  ['get', '/subscriptions/payments', 'Subscriptions', 'List payments and revenue (subscriptions:manage)', { query: paginationQuerySchema }],
  ['put', '/subscriptions/users/:id', 'Subscriptions', 'Assign a plan to a user (subscriptions:manage)', { ...P, body: subs.assignPlanSchema }],
  ['post', '/webhooks/payments/razorpay', 'Subscriptions', 'Razorpay webhook (HMAC-signed raw body, X-Razorpay-Signature)', { public: true }],
];

export interface OpenApiHelpers {
  ok: (description: string, schema: ZodType) => object;
  envelope: (data: ZodType) => ZodType;
  standardErrors: Record<number, object>;
  secured: { security: { bearerAuth: string[] }[] };
}

export function moduleRoutes(h: OpenApiHelpers): RouteConfig[] {
  return ROWS.map(([method, path, tag, summary, spec = {}]) => {
    const request: NonNullable<RouteConfig['request']> = {};
    if (spec.params) request.params = idParamsSchema;
    if (spec.query) request.query = spec.query;
    if (spec.body) {
      request.body = {
        content: spec.multipart
          ? { 'multipart/form-data': { schema: z.object({ file: z.string().describe('binary') }).and(spec.body) } }
          : { 'application/json': { schema: spec.body } },
      };
    }
    const status = spec.status ?? 200;
    const success = spec.file
      ? { description: 'File contents', content: { 'application/octet-stream': { schema: z.string() } } }
      : spec.stream
        ? {
            description: 'Answer (JSON), or a text/event-stream of meta, delta and done/error events',
            content: {
              'application/json': { schema: h.envelope(z.unknown()) },
              'text/event-stream': { schema: z.string() },
            },
          }
        : h.ok('Success', h.envelope(z.unknown()));
    return {
      method,
      path: `/api/v1${path.replace(/:(\w+)/g, '{$1}')}`,
      tags: [tag],
      summary,
      ...(spec.public ? {} : h.secured),
      request,
      responses: { [status]: success, 404: h.ok('Not found', z.object({ success: z.literal(false) })), ...(spec.public ? {} : h.standardErrors) },
    } as RouteConfig;
  });
}
