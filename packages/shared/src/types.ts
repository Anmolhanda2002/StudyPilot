/**
 * Response shapes of the REST API (apps/api), mirrored from its Mongoose models.
 * Ids and dates arrive as strings over JSON. The API source is authoritative.
 */

export type Id = string;
export type ISODate = string;

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface ApiSuccessBody<T> {
  success: true;
  message: string;
  data: T;
  meta?: { pagination?: PaginationMeta; [k: string]: unknown };
}

export interface ApiFailureBody {
  success: false;
  message: string;
  error: { code: string; details?: unknown; requestId?: string };
}

// ------------------------------------------------------------------ identity
export const ROLES = ['super_admin', 'admin', 'instructor', 'student'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'users:read', 'users:manage', 'users:assign-admin', 'roles:read', 'roles:manage',
  'organizations:read', 'organizations:manage', 'audit-logs:read', 'catalog:read', 'catalog:manage',
  'catalog:publish', 'questions:read', 'questions:manage', 'questions:review', 'mock-exams:manage',
  'exams:attempt', 'documents:own', 'ai:use', 'flashcards:own', 'study-plans:own', 'students:read',
  'analytics:org', 'analytics:platform', 'ai:configure', 'ai-usage:read', 'subscriptions:manage',
  'settings:manage',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export interface User {
  id: Id;
  name: string;
  email: string;
  role: Role;
  organization: Id | null;
  status: 'active' | 'disabled' | 'pending';
  phone: string | null;
  avatarUrl: string | null;
  preferredLanguage: string;
  timezone: string;
  examGoals: string[];
  onboardingCompleted: boolean;
  emailVerified: boolean;
  lastLoginAt: ISODate | null;
  createdAt: ISODate | null;
  permissions?: Permission[];
}

export interface AuthPayload {
  user: User;
  accessToken: string;
  accessTokenExpiresIn: number;
  /** Mobile clients only (X-Client-Type: mobile). Web clients get an httpOnly cookie. */
  refreshToken?: string;
  refreshTokenExpiresAt?: ISODate;
}

export interface Organization {
  _id: Id;
  name: string;
  slug: string;
  status: 'active' | 'suspended';
  isDefault: boolean;
  contactEmail?: string;
  settings: { allowSelfRegistration: boolean; defaultLanguage: string };
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface RoleDefinition {
  _id: Id;
  key: Role;
  name: string;
  description?: string;
  permissions: Permission[];
  isSystem: boolean;
}

export interface AuditLog {
  _id: Id;
  action: string;
  status: 'success' | 'failure';
  actor?: { id?: Id; email?: string; role?: Role } | null;
  resourceType?: string;
  resourceId?: string;
  ip?: string;
  metadata?: Record<string, unknown>;
  createdAt: ISODate;
}

// ------------------------------------------------------------------ catalog
export type PublishStatus = 'draft' | 'published' | 'archived';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type Level = 'beginner' | 'intermediate' | 'advanced';

export interface ExamCategory {
  _id: Id;
  name: string;
  slug: string;
  description?: string;
  status: PublishStatus;
  [k: string]: unknown;
}

export interface Examination {
  _id: Id;
  name: string;
  slug: string;
  category: Id | ExamCategory;
  description?: string;
  status: PublishStatus;
  [k: string]: unknown;
}

export interface Course {
  _id: Id;
  title: string;
  slug: string;
  description?: string;
  examination?: Id | Examination | null;
  level: Level;
  language: string;
  thumbnailUrl?: string;
  tags: string[];
  status: PublishStatus;
  visibility: 'public' | 'organization';
  publishedAt: ISODate | null;
  createdAt: ISODate;
}

export interface Subject {
  _id: Id;
  course: Id;
  name: string;
  description?: string;
  order: number;
}

export interface Chapter {
  _id: Id;
  course: Id;
  subject: Id;
  title: string;
  description?: string;
  order: number;
  estimatedMinutes: number;
}

export interface StudyMaterial {
  _id: Id;
  course: Id;
  subject: Id;
  chapter: Id;
  title: string;
  type: 'note' | 'document' | 'video' | 'link';
  content?: string;
  url?: string;
  document: Id | null;
  isDownloadable: boolean;
  aiSummary?: string;
  order: number;
}

// ------------------------------------------------------------------ questions
export type QuestionType = 'mcq_single' | 'mcq_multiple' | 'true_false';
export type QuestionStatus = 'draft' | 'pending_review' | 'approved' | 'rejected' | 'archived';

export interface QuestionOption {
  key: string;
  text: string;
}

/** Question as served during an attempt: no answers. */
export interface AttemptQuestion {
  _id: Id;
  type: QuestionType;
  stem: string;
  options: QuestionOption[];
  marks?: number;
  negativeMarks?: number;
  topic?: string;
}

/** Question as served after submission. */
export interface ReviewQuestion extends AttemptQuestion {
  correctOptionKeys: string[];
  explanation?: string;
}

export interface Question extends ReviewQuestion {
  bank: Id | null;
  examinations: Id[];
  course: Id | null;
  subject: Id | null;
  chapter: Id | null;
  difficulty: Difficulty;
  tags: string[];
  language: string;
  source: 'manual' | 'ai' | 'pyq' | 'import';
  pyq?: { examName?: string; year?: number };
  status: QuestionStatus;
  reviewedAt: ISODate | null;
  createdAt: ISODate;
}

export interface QuestionBank {
  _id: Id;
  name: string;
  description?: string;
  examination: Id | null;
  course: Id | null;
  subject: Id | null;
  visibility: 'private' | 'organization' | 'public';
  questionCount: number;
}

// ------------------------------------------------------------------ documents
export type DocumentStatus = 'uploaded' | 'pending' | 'processing' | 'completed' | 'failed' | 'deleted';

export interface StudyDocument {
  _id: Id;
  owner: Id;
  visibility: 'private' | 'organization' | 'course';
  course: Id | null;
  title: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  status: DocumentStatus;
  processing: { attempts: number; startedAt: ISODate | null; completedAt: ISODate | null; error: string | null };
  pageCount: number | null;
  chunkCount: number;
  language: string | null;
  ocrApplied: boolean;
  aiSummary: string | null;
  createdAt: ISODate;
}

// ------------------------------------------------------------------ AI tutor
export interface Citation {
  document: Id;
  documentTitle?: string;
  chunkId: string;
  page: number | null;
  excerpt?: string;
  score?: number;
}

export type TutorLanguage = 'en' | 'hi' | 'pa';

export interface Conversation {
  _id: Id;
  title: string;
  mode: 'general' | 'documents' | 'course';
  documents: Id[];
  course: Id | null;
  language: TutorLanguage;
  explanationStyle: 'default' | 'beginner' | 'simple_english';
  messageCount: number;
  lastMessageAt: ISODate | null;
  isArchived: boolean;
  createdAt: ISODate;
}

export interface ChatMessage {
  _id: Id;
  conversation: Id;
  role: 'user' | 'assistant';
  content: string;
  citations: Citation[];
  groundingStatus?: 'grounded' | 'not_found' | 'not_applicable';
  status: 'complete' | 'streaming' | 'failed';
  replyTo: Id | null;
  feedback: 'up' | 'down' | null;
  createdAt: ISODate;
}

// ------------------------------------------------------------------ quizzes
export type QuizSourceType = 'document' | 'subject' | 'chapter' | 'topic' | 'pyq' | 'text' | 'question_bank';

export interface Quiz {
  _id: Id;
  title: string;
  source: { type: QuizSourceType; document: Id | null; subject: Id | null; chapter: Id | null; topic: string | null };
  config: {
    numQuestions: number;
    difficulty: Difficulty | 'mixed';
    questionTypes: QuestionType[];
    language: string;
    timeLimitMinutes: number | null;
    negativeMarking: number;
    includeExplanations: boolean;
  };
  status: 'generating' | 'ready' | 'failed';
  generation?: { error: string | null; rejectedCount: number };
  createdAt: ISODate;
}

export interface AttemptAnswer {
  question: Id;
  selectedOptionKeys: string[];
  isCorrect: boolean | null;
  marksAwarded: number;
  timeSpentSeconds: number;
}

export interface AttemptResult {
  score: number | null;
  maxScore: number | null;
  correct: number;
  incorrect: number;
  unattempted: number;
  accuracy: number | null;
  timeSpentSeconds: number;
}

/** Quiz attempt view; questions omit answers until the attempt is submitted. */
export interface QuizAttempt {
  _id: Id;
  quiz: Id;
  status: 'in_progress' | 'submitted' | 'expired';
  questions?: (AttemptQuestion | ReviewQuestion)[];
  answers: AttemptAnswer[];
  startedAt: ISODate;
  expiresAt: ISODate | null;
  submittedAt: ISODate | null;
  result?: AttemptResult;
  [k: string]: unknown;
}

// ------------------------------------------------------------------ flashcards
export type FlashcardRating = 'easy' | 'medium' | 'difficult';

export interface Flashcard {
  _id: Id;
  deck: string;
  front: string;
  back: string;
  explanation?: string;
  source: { type: 'manual' | 'document' | 'chapter' | 'conversation'; document: Id | null; chapter: Id | null };
  tags: string[];
  isBookmarked: boolean;
  srs: {
    easeFactor: number;
    intervalDays: number;
    repetitions: number;
    dueAt: ISODate;
    lastReviewedAt: ISODate | null;
    lastRating: FlashcardRating | null;
  };
  createdAt: ISODate;
}

// ------------------------------------------------------------------ planner
export interface StudyPlan {
  _id: Id;
  title: string;
  examination: Id | null;
  examDate: ISODate;
  startDate: ISODate;
  dailyHours: number;
  preparationLevel: Level;
  subjects: { subject: Id | null; name: string; priority: 'low' | 'medium' | 'high' }[];
  status: 'draft' | 'active' | 'completed' | 'archived';
  generatedBy: 'ai' | 'manual';
  ai?: { rationale: string | null };
  createdAt: ISODate;
}

export interface StudySession {
  _id: Id;
  plan: Id;
  date: ISODate;
  startTime: string | null;
  durationMinutes: number;
  type: 'study' | 'revision' | 'practice_test' | 'break';
  title: string;
  subject: Id | null;
  chapter: Id | null;
  topic?: string;
  notes?: string;
  status: 'planned' | 'completed' | 'skipped' | 'rescheduled';
  completedAt: ISODate | null;
  actualMinutes: number | null;
}

// ------------------------------------------------------------------ mock exams
export interface MockExamSection {
  _id?: Id;
  name: string;
  subject?: Id | null;
  questions: Id[];
  marksPerQuestion: number;
  negativeMarksPerQuestion: number;
  sectionTimeLimitMinutes?: number | null;
}

export interface MockExam {
  _id: Id;
  title: string;
  description?: string;
  instructions?: string;
  examination: Id | null;
  course: Id | null;
  sections: MockExamSection[];
  durationMinutes: number;
  totalMarks: number;
  passingMarks: number | null;
  maxAttempts: number;
  availableFrom: ISODate | null;
  availableUntil: ISODate | null;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  showResultsImmediately: boolean;
  visibility: 'public' | 'organization';
  status: PublishStatus;
  createdAt: ISODate;
}

export interface ScoreBreakdown {
  key: string;
  label: string;
  score: number;
  maxScore: number;
  correct: number;
  incorrect: number;
  unattempted: number;
}

export interface ExamAnswer extends AttemptAnswer {
  section: Id | null;
  markedForReview: boolean;
  visited: boolean;
  answeredAt: ISODate | null;
}

/** The attempt view (question list, result visibility) is built by mock-exams.service attemptView. */
export interface ExamAttempt {
  _id: Id;
  mockExam: Id;
  attemptNumber: number;
  status: 'in_progress' | 'submitted' | 'auto_submitted';
  startedAt: ISODate;
  expiresAt: ISODate;
  submittedAt: ISODate | null;
  answers: ExamAnswer[];
  result?: AttemptResult & {
    passed: boolean | null;
    sectionScores: ScoreBreakdown[];
    topicScores: ScoreBreakdown[];
    aiSuggestions: string | null;
  };
  [k: string]: unknown;
}

// ------------------------------------------------------------------ notifications & plans
export type NotificationType =
  | 'document_processed'
  | 'document_failed'
  | 'quiz_ready'
  | 'exam_result'
  | 'flashcard_reminder'
  | 'study_session_reminder'
  | 'announcement'
  | 'subscription'
  | 'system';

export interface AppNotification {
  _id: Id;
  type: NotificationType;
  title: string;
  body?: string;
  /** Deep link, e.g. { route: '/documents/123' }. */
  data?: { route?: string; [k: string]: unknown };
  readAt: ISODate | null;
  createdAt: ISODate;
}

export type PlanKey = 'free' | 'pro' | 'institution';
export interface PlanLimits {
  aiRequestsPerDay: number;
  documentUploadsPerMonth: number;
  storageMb: number;
  maxDocumentSizeMb: number;
}
export interface Plan {
  key: PlanKey;
  name: string;
  description: string;
  priceMinor: number;
  currency: string;
  periodDays: number;
  limits: PlanLimits;
  features: string[];
  selfServe: boolean;
}
export interface MySubscription {
  plan: PlanKey;
  status: string;
  limits: PlanLimits;
  currentPeriodEnd: ISODate | null;
  usage: { aiRequestsToday: number; uploadsThisMonth: number; storageUsedMb: number };
  paymentProvider: 'manual' | 'razorpay';
  subscription: { cancelAtPeriodEnd?: boolean } | null;
}

// ------------------------------------------------------------------ dashboard
export interface StudentDashboard {
  user: { name: string; examGoals: unknown[] };
  stats: {
    currentStreak: number;
    longestStreak: number;
    totalStudyMinutes: number;
    dailyGoalMinutes: number;
    todayPlannedMinutes: number;
    todayCompletedMinutes: number;
    averageAccuracy: number | null;
    dueFlashcards: number;
    unreadNotifications: number;
  };
  continueLearning: unknown[];
  recommendedCourses: Course[];
  upcomingExams: unknown[];
  todaySessions: StudySession[];
  recentActivity: { quizzes: unknown[]; exams: unknown[]; documents: StudyDocument[] };
  weakTopics: unknown[];
}

// ------------------------------------------------------------------ helpers
export const hasPermission = (user: Pick<User, 'permissions'> | null | undefined, permission: Permission) =>
  !!user?.permissions?.includes(permission);

export const isStaff = (user: Pick<User, 'role'> | null | undefined) => !!user && user.role !== 'student';

export function formatMinor(amountMinor: number, currency = 'INR', locale = 'en-IN') {
  return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(amountMinor / 100);
}
