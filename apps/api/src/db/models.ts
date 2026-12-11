/**
 * Registers every Mongoose model in one place. Importing this module guarantees that all
 * models exist before `syncIndexes()` or `populate()` reference them by name.
 */
export { OrganizationModel } from '../modules/organizations/organization.model.js';
export { UserModel } from '../modules/users/user.model.js';
export { RoleModel } from '../modules/roles/role.model.js';
export { PermissionModel } from '../modules/roles/permission.model.js';
export { RefreshTokenModel } from '../modules/auth/refresh-token.model.js';
export { AuditLogModel } from '../modules/audit-logs/audit-log.model.js';
export { ExamCategoryModel, ExaminationModel } from '../modules/examinations/examination.models.js';
export {
  CourseModel,
  SubjectModel,
  ChapterModel,
  StudyMaterialModel,
} from '../modules/courses/course.models.js';
export { DocumentModel, DocumentChunkMetadataModel } from '../modules/documents/document.models.js';
export { ConversationModel, MessageModel } from '../modules/ai-tutor/conversation.models.js';
export { QuestionBankModel, QuestionModel } from '../modules/question-bank/question.models.js';
export { QuizModel, QuizAttemptModel } from '../modules/ai-quizzes/quiz.models.js';
export { MockExamModel, ExamAttemptModel } from '../modules/mock-exams/mock-exam.models.js';
export { FlashcardModel, FlashcardReviewModel } from '../modules/flashcards/flashcard.models.js';
export { StudyPlanModel, StudySessionModel } from '../modules/study-planner/study-plan.models.js';
export { UserProgressModel } from '../modules/performance/user-progress.model.js';
export { NotificationModel } from '../modules/notifications/notification.model.js';
export { SubscriptionModel, PaymentModel } from '../modules/subscriptions/subscription.models.js';
export { AIUsageLogModel } from '../modules/ai-providers/ai-usage-log.model.js';
export { VectorChunkModel } from '../modules/documents/vector-store.js';
export { UsageCounterModel } from '../modules/subscriptions/usage.service.js';
export { DeviceTokenModel } from '../modules/notifications/notifications.service.js';
export { TopicStatModel } from '../modules/performance/scoring.js';
