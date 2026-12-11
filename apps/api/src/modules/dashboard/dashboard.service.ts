import type { AuthContext } from '../../core/express.js';
import { courseReadScope } from '../../core/catalog-scope.js';
import { QuizAttemptModel } from '../ai-quizzes/quiz.models.js';
import { CourseModel } from '../courses/course.models.js';
import { DocumentModel } from '../documents/document.models.js';
import { ExaminationModel } from '../examinations/examination.models.js';
import { FlashcardModel } from '../flashcards/flashcard.models.js';
import { ExamAttemptModel } from '../mock-exams/mock-exam.models.js';
import { NotificationModel } from '../notifications/notification.model.js';
import { localDay } from '../performance/learning-stats.service.js';
import { TopicStatModel } from '../performance/scoring.js';
import { UserProgressModel } from '../performance/user-progress.model.js';
import { StudySessionModel } from '../study-planner/study-plan.models.js';
import { UserModel } from '../users/user.model.js';

const DAY_MS = 24 * 3600 * 1000;

/**
 * Everything the student home screen needs in one round trip. Each section is independent and
 * cheap (indexed, limited queries), so the screen renders without a waterfall of requests.
 */
export async function getStudentDashboard(auth: AuthContext) {
  const user = await UserModel.findById(auth.userId, {
    name: 1,
    examGoals: 1,
    learningStats: 1,
    timezone: 1,
  }).lean();
  const tz = user?.timezone ?? 'Asia/Kolkata';
  const now = new Date();
  const startOfToday = new Date(`${localDay(now, tz)}T00:00:00Z`);
  // Window wide enough to cover "today" in any timezone; filtered precisely below.
  const windowStart = new Date(startOfToday.getTime() - DAY_MS);
  const windowEnd = new Date(startOfToday.getTime() + 2 * DAY_MS);
  const goals = user?.examGoals ?? [];

  const [
    continueLearning,
    recommendedCourses,
    examGoals,
    sessions,
    dueFlashcards,
    recentQuizzes,
    recentExams,
    recentDocuments,
    unreadNotifications,
    weakTopicRows,
  ] = await Promise.all([
    UserProgressModel.find({ user: auth.userId }, { course: 1, lastChapter: 1, progressPercent: 1, lastAccessedAt: 1 })
      .sort({ lastAccessedAt: -1 })
      .limit(3)
      .populate('course', 'title slug thumbnailUrl')
      .populate('lastChapter', 'title')
      .lean(),
    CourseModel.find(
      { $and: [courseReadScope(auth), { status: 'published' }, ...(goals.length ? [{ examinations: { $in: goals } }] : [])] },
      { title: 1, slug: 1, thumbnailUrl: 1, level: 1, examinations: 1 },
    )
      .sort({ publishedAt: -1 })
      .limit(6)
      .lean(),
    goals.length
      ? ExaminationModel.find({ _id: { $in: goals } }, { name: 1, shortName: 1, upcomingDates: 1 }).lean()
      : Promise.resolve([]),
    StudySessionModel.find({ user: auth.userId, date: { $gte: windowStart, $lt: windowEnd } }, { __v: 0 })
      .sort({ date: 1, startTime: 1 })
      .lean(),
    FlashcardModel.countDocuments({ owner: auth.userId, 'srs.dueAt': { $lte: now } }),
    QuizAttemptModel.find({ user: auth.userId, status: 'submitted' }, { quiz: 1, result: 1, submittedAt: 1 })
      .sort({ submittedAt: -1 })
      .limit(5)
      .populate('quiz', 'title')
      .lean(),
    ExamAttemptModel.find(
      { user: auth.userId, status: { $in: ['submitted', 'auto_submitted'] } },
      { mockExam: 1, result: 1, submittedAt: 1 },
    )
      .sort({ submittedAt: -1 })
      .limit(5)
      .populate('mockExam', 'title')
      .lean(),
    DocumentModel.find({ owner: auth.userId }, { title: 1, status: 1, mimeType: 1, createdAt: 1 })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    NotificationModel.countDocuments({ user: auth.userId, readAt: null }),
    TopicStatModel.find({ user: auth.userId, attempted: { $gte: 3 } }).sort({ mastery: 1 }).limit(5).lean(),
  ]);

  const today = localDay(now, tz);
  const todaySessions = sessions.filter((s) => localDay(s.date, tz) === today);

  const upcomingExams = examGoals
    .flatMap((e) =>
      (e.upcomingDates ?? [])
        .filter((d) => d.date >= now)
        .map((d) => ({
          examination: e._id,
          name: e.shortName ?? e.name,
          label: d.label,
          date: d.date,
          daysLeft: Math.ceil((d.date.getTime() - now.getTime()) / DAY_MS),
        })),
    )
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(0, 5);

  const accuracies = [...recentQuizzes, ...recentExams]
    .map((a) => a.result?.accuracy)
    .filter((v): v is number => typeof v === 'number');
  const averageAccuracy = accuracies.length
    ? Math.round(accuracies.reduce((s, v) => s + v, 0) / accuracies.length)
    : null;

  const weakTopics = weakTopicRows.map((t) => ({
    topic: t.topic,
    mastery: Math.round(t.mastery * 100),
    attempted: t.attempted,
  }));

  const stats = user?.learningStats;
  const todayMinutes = todaySessions
    .filter((s) => s.status === 'completed')
    .reduce((sum, s) => sum + (s.actualMinutes ?? s.durationMinutes), 0);

  return {
    user: { name: user?.name ?? '', examGoals: goals },
    stats: {
      currentStreak: stats?.currentStreak ?? 0,
      longestStreak: stats?.longestStreak ?? 0,
      totalStudyMinutes: stats?.totalStudyMinutes ?? 0,
      dailyGoalMinutes: stats?.dailyGoalMinutes ?? 60,
      todayPlannedMinutes: todaySessions.reduce((s, x) => s + x.durationMinutes, 0),
      todayCompletedMinutes: todayMinutes,
      averageAccuracy,
      dueFlashcards,
      unreadNotifications,
    },
    continueLearning,
    recommendedCourses,
    upcomingExams,
    todaySessions,
    recentActivity: {
      quizzes: recentQuizzes,
      exams: recentExams,
      documents: recentDocuments,
    },
    weakTopics,
  };
}
