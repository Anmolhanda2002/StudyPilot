/** Response shapes not covered by @asp/shared, taken from the API services. */
import type {
  AttemptQuestion,
  AttemptResult,
  Chapter,
  Course,
  ChatMessage,
  Conversation,
  Flashcard,
  ISODate,
  Id,
  MockExam,
  Quiz,
  ReviewQuestion,
  ScoreBreakdown,
  StudyMaterial,
  StudyPlan,
  StudySession,
  Subject,
} from '@asp/shared';

export interface CourseListItem extends Course {
  examinations?: { _id: Id; name: string; shortName?: string }[] | Id[];
}
export interface CourseDetail extends Course {
  examinations: { _id: Id; name: string; shortName?: string; slug: string }[];
  instructors: { _id: Id; name: string; avatarUrl?: string }[];
  subjectCount: number;
  chapterCount: number;
}

export interface CurriculumMaterial extends StudyMaterial {
  completed: boolean;
  bookmarked: boolean;
}
export interface CurriculumChapter extends Chapter {
  completed: boolean;
  materials: CurriculumMaterial[];
}
export interface CurriculumSubject extends Subject {
  chapters: CurriculumChapter[];
}
export interface Curriculum {
  course: { _id: Id; title: string; slug: string; status: string };
  subjects: CurriculumSubject[];
  progress: { progressPercent: number; completedChapters: number; totalChapters: number; lastChapter: Id | null; studyMinutes: number };
}

export interface MaterialDetail extends Omit<StudyMaterial, 'document'> {
  document: { _id: Id; title: string; mimeType: string; sizeBytes: number; status: string; pageCount: number | null } | null;
}

export interface ExaminationOption {
  _id: Id;
  name: string;
  shortName?: string;
}

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  page: number | null;
  heading: string | null;
  text: string;
  score: number;
}

export interface DocumentChunk {
  _id: Id;
  chunkIndex: number;
  pageStart: number | null;
  pageEnd: number | null;
  heading: string | null;
  charCount: number;
  preview?: string;
}

export interface ConversationDetail {
  conversation: Conversation & { documents: { _id: Id; title: string; status: string }[] | Id[] };
  messages: ChatMessage[];
}

export interface QuizListItem extends Quiz {
  questionCount: number;
  attempts: number;
  bestAccuracy: number | null;
}

export type ServedQuestion = AttemptQuestion & {
  difficulty?: string | null;
  multipleCorrect?: boolean;
  correctOptionKeys?: string[];
  explanation?: string | null;
};

export interface QuizAttemptView {
  attempt: {
    _id: Id;
    quiz: Id;
    title: string;
    status: 'in_progress' | 'submitted' | 'expired';
    startedAt: ISODate;
    expiresAt: ISODate | null;
    submittedAt: ISODate | null;
    answers: { question: Id; selectedOptionKeys: string[]; timeSpentSeconds: number; isCorrect?: boolean | null; marksAwarded?: number }[];
    result: AttemptResult | null;
  };
  questions: ServedQuestion[];
}

export interface QuizAttemptListItem {
  _id: Id;
  quiz: { _id: Id; title: string } | null;
  status: string;
  startedAt: ISODate;
  submittedAt: ISODate | null;
  result?: AttemptResult;
}

export interface Deck {
  deck: string;
  total: number;
  due: number;
  mastered: number;
}
export interface ReviewQueue {
  cards: Flashcard[];
  totalDue: number;
}
export interface ReviewStat {
  date: string;
  reviews: number;
  easy: number;
  difficult: number;
}

export interface PlanDetail extends StudyPlan {
  progress: { totalSessions: number; completed: number; skipped: number; planned: number; completionPercent: number; daysLeft: number };
}
export type Session = StudySession;

export interface ExamListItem extends Omit<MockExam, 'examination'> {
  examination: { _id: Id; name: string; shortName?: string } | null;
  attemptsUsed: number;
  bestScore: number | null;
  hasAttemptInProgress: boolean;
  isOpen: boolean;
}

export interface ExamOverview extends Omit<MockExam, 'sections' | 'examination'> {
  examination: { _id: Id; name: string; shortName?: string } | null;
  sections: { _id: Id; name: string; questionCount: number; marksPerQuestion: number; negativeMarksPerQuestion: number; sectionTimeLimitMinutes: number | null }[];
  questionCount: number;
  attempts: { _id: Id; attemptNumber: number; status: string; startedAt: ISODate; submittedAt: ISODate | null; score: number | null }[];
  attemptsRemaining: number;
}

export type ExamQuestion = (AttemptQuestion | ReviewQuestion) & {
  index: number;
  section: Id | null;
  marks: number;
  negativeMarks: number;
  multipleCorrect?: boolean;
  correctOptionKeys?: string[];
  explanation?: string | null;
};

export interface ExamAttemptView {
  attempt: {
    _id: Id;
    mockExam: Id;
    title: string;
    attemptNumber: number;
    status: 'in_progress' | 'submitted' | 'auto_submitted';
    startedAt: ISODate;
    expiresAt: ISODate;
    submittedAt: ISODate | null;
    serverTime: ISODate;
    remainingSeconds: number;
    answers: {
      question: Id;
      section: Id | null;
      selectedOptionKeys: string[];
      markedForReview: boolean;
      visited: boolean;
      timeSpentSeconds: number;
      isCorrect?: boolean | null;
      marksAwarded?: number;
    }[];
    result:
      | (AttemptResult & { passed: boolean | null; sectionScores: ScoreBreakdown[]; topicScores: ScoreBreakdown[]; aiSuggestions: string | null })
      | null;
    resultPending: boolean;
  };
  sections: { _id: Id; name: string; marksPerQuestion: number; negativeMarksPerQuestion: number }[];
  questions: ExamQuestion[];
}

export interface ExamResultView extends ExamAttemptView {
  rank: { position: number; outOf: number; percentile: number } | null;
}

export interface MyAnalytics {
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
  recentExams: { _id: Id; mockExam: { _id: Id; title: string; totalMarks: number } | null; result?: AttemptResult; submittedAt: ISODate }[];
  courses: { _id: Id; course: { _id: Id; title: string } | null; progressPercent: number; studyMinutes: number }[];
  recommendations: { type: string; title: string; detail: string; action?: { route?: string } }[];
}

export interface DashboardData {
  user: { name: string; examGoals: Id[] };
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
  continueLearning: {
    _id: Id;
    course: { _id: Id; title: string; slug: string; thumbnailUrl?: string } | null;
    lastChapter: { _id: Id; title: string } | null;
    progressPercent: number;
  }[];
  recommendedCourses: { _id: Id; title: string; slug: string; thumbnailUrl?: string; level?: string }[];
  upcomingExams: { examination: Id; name: string; label?: string; date: ISODate; daysLeft: number }[];
  todaySessions: StudySession[];
  recentActivity: {
    quizzes: { _id: Id; quiz: { _id: Id; title: string } | null; result?: AttemptResult; submittedAt: ISODate }[];
    exams: { _id: Id; mockExam: { _id: Id; title: string } | null; result?: AttemptResult; submittedAt: ISODate }[];
    documents: { _id: Id; title: string; status: string; mimeType: string; createdAt: ISODate }[];
  };
  weakTopics: { topic: string; mastery: number; attempted: number }[];
}

export interface Payment {
  _id: Id;
  amountMinor: number;
  currency: string;
  status: string;
  provider: string;
  createdAt: ISODate;
  paidAt?: ISODate | null;
}

export type CheckoutResult =
  | { provider: 'manual'; paymentId: Id; plan: string; amount: number; currency: string }
  | { provider: 'razorpay'; paymentId: Id; plan: string; order: { id: string; amount: number; currency: string; keyId: string } };
