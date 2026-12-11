import type { Id, ISODate, PublishStatus, Role } from '@asp/shared';

/** Admin-only shapes not covered by @asp/shared (mirrored from apps/api). */

export interface AdminUser {
  id: Id;
  name: string;
  email: string;
  role: Role;
  organization: Id | null;
  status: 'active' | 'disabled' | 'pending';
  lastLoginAt: ISODate | null;
  createdAt: ISODate | null;
  learningStats?: { currentStreak?: number; totalStudyMinutes?: number } | null;
}

export interface PermissionDef {
  _id: Id;
  key: string;
  group: string;
  description: string;
}

export interface CategoryRow {
  _id: Id;
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  order: number;
  isActive: boolean;
  organization: Id | null;
}

export interface ExaminationRow {
  _id: Id;
  category: Id | { _id: Id; name: string };
  name: string;
  slug: string;
  shortName?: string;
  description?: string;
  conductingBody?: string;
  officialUrl?: string;
  pattern?: { durationMinutes?: number; totalMarks?: number; totalQuestions?: number; negativeMarking?: number };
  isActive: boolean;
}

export interface ChapterRow {
  _id: Id;
  subject: Id;
  title: string;
  description?: string;
  topics?: string[];
  order: number;
  estimatedMinutes: number;
  status?: PublishStatus;
}

export interface AuditRow {
  _id: Id;
  actor: Id | null;
  actorRole: string | null;
  actorEmail: string | null;
  organization: Id | null;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  status: 'success' | 'failure';
  ip?: string;
  userAgent?: string;
  requestId?: string;
  metadata?: Record<string, unknown>;
  createdAt: ISODate;
}

export interface OrgAnalytics {
  range: { from: ISODate; to: ISODate };
  students: { total: number; activeLast7Days: number; newInRange: number };
  quizzes: { attempts: number; averageAccuracy: number | null };
  mockExams: { mockExam: Id; title: string; attempts: number; averageScore: number; averageAccuracy: number }[];
  weakTopics: { topic: string; students: number; accuracy: number }[];
  documentsUploaded: number;
  ai: { requests: number; tokens: number; estimatedCostUsd: number };
  signups: { date: string; count: number }[];
}

export interface PlatformAnalytics {
  range: { from: ISODate; to: ISODate };
  organizations: Record<string, number>;
  usersByRole: Record<string, number>;
  signups: { date: string; count: number }[];
  activeSubscriptions: Record<string, number>;
  documents: { status: string; count: number; storageMb: number }[];
  aiProviders: { provider: string; status: string; requests: number; tokens: number; estimatedCostUsd: number; avgLatencyMs: number }[];
}

export interface AiUsageReport {
  range: { from: ISODate; to: ISODate };
  daily: { date: string; requests: number; tokens: number; estimatedCostUsd: number; errors: number }[];
  byFeature: { feature: string; requests: number; tokens: number; estimatedCostUsd: number }[];
  byProvider: { provider: string; model: string; requests: number; errorRate: number; fallbacks: number; avgLatencyMs: number; estimatedCostUsd: number }[];
  topUsers: { user: Id; name: string; requests: number; tokens: number }[];
}

export interface StudentRow {
  _id: Id;
  name: string;
  email: string;
  status: string;
  currentStreak: number;
  totalStudyMinutes: number;
  lastStudyDate: ISODate | null;
  lastLoginAt: ISODate | null;
  questionsAnswered: number;
  accuracy: number | null;
}

export interface StudentAnalytics {
  student: { _id: Id; name: string; email: string; lastLoginAt: ISODate | null; joinedAt: ISODate };
  summary: {
    currentStreak: number;
    longestStreak: number;
    totalStudyMinutes: number;
    questionsAnswered: number;
    overallAccuracy: number | null;
    flashcardReviews: number;
    tutorQuestions: number;
    examsTaken: number;
  };
  accuracyTrend: { week: string; quizAccuracy: number | null; examAccuracy: number | null; attempts: number }[];
  studyTime: { date: string; minutes: number; sessions: number }[];
  topics: { topic: string; attempted: number; accuracy: number; mastery: number; lastAttemptAt: ISODate }[];
  strengths: string[];
  weaknesses: string[];
  recentExams: {
    _id: Id;
    mockExam: { _id: Id; title: string; totalMarks: number } | null;
    attemptNumber: number;
    submittedAt: ISODate | null;
    result?: { score: number | null; maxScore: number | null; accuracy: number | null; passed?: boolean | null };
  }[];
  courses: { _id: Id; course: { _id: Id; title: string } | null; progressPercent: number; studyMinutes: number; lastAccessedAt?: ISODate }[];
  recommendations: { type: string; title: string; detail: string }[];
}

export interface ExamAnalytics {
  exam: { _id: Id; title: string; totalMarks: number; passingMarks: number | null };
  attempts: number;
  uniqueStudents: number;
  averageScore: number;
  medianScore: number;
  highestScore: number;
  passRate: number | null;
  distribution: { from: number; to: number; count: number }[];
  questions: { question: Id; stem: string; topic: string | null; attempted: number; correctRate: number | null }[];
}

export interface SubscriptionRow {
  _id: Id;
  user: { _id: Id; name: string; email: string } | Id | null;
  plan: 'free' | 'pro' | 'institution';
  status: string;
  currentPeriodStart?: ISODate;
  currentPeriodEnd: ISODate | null;
  cancelAtPeriodEnd?: boolean;
  provider: string;
  createdAt: ISODate;
}

export interface PaymentRow {
  _id: Id;
  user: { _id: Id; name: string; email: string } | Id | null;
  amountMinor: number;
  currency: string;
  status: string;
  provider: string;
  method?: string;
  providerOrderId?: string;
  providerPaymentId?: string;
  paidAt?: ISODate | null;
  createdAt: ISODate;
}
