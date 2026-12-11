import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { ExamAttemptModel } from '../src/modules/mock-exams/mock-exam.models.js';
import { autoSubmitExpiredAttempts } from '../src/modules/mock-exams/mock-exams.service.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { bearer, buildApp, createAndLogin, createOrg, defaultOrgId, useTestDatabase, waitForIdle } from './helpers.js';

useTestDatabase();
const app = buildApp();

type Session = Awaited<ReturnType<typeof createAndLogin>>;
let org: Awaited<ReturnType<typeof createOrg>>;
let admin: Session;
let teacher: Session;
let alice: Session;
let bob: Session;
let outsider: Session;
let questionIds: string[];

const call = (method: 'get' | 'post' | 'patch' | 'put', path: string, token: string, body?: object) => {
  const r = request(app)[method](`/api/v1${path}`).set(bearer(token));
  return body ? r.send(body) : r;
};

beforeEach(async () => {
  org = await createOrg('coaching');
  admin = await createAndLogin(app, { role: 'admin', organization: org });
  teacher = await createAndLogin(app, { role: 'instructor', organization: org });
  alice = await createAndLogin(app, { role: 'student', organization: org });
  bob = await createAndLogin(app, { role: 'student', organization: org });
  outsider = await createAndLogin(app, { role: 'student', organization: await defaultOrgId() });

  questionIds = [];
  const topics = ['Algebra', 'Algebra', 'Geometry', 'Geometry'];
  for (const [i, topic] of topics.entries()) {
    const q = await call('post', '/questions', teacher.accessToken, {
      type: 'mcq_single',
      stem: `Question ${i + 1}: pick option A`,
      options: [
        { key: 'A', text: `Right ${i}` },
        { key: 'B', text: `Wrong ${i}` },
        { key: 'C', text: `Also wrong ${i}` },
      ],
      correctOptionKeys: ['A'],
      explanation: 'A is right',
      topic,
    });
    questionIds.push(q.body.data._id);
  }
});

async function publishedExam(overrides: object = {}) {
  const exam = await call('post', '/mock-exams', teacher.accessToken, {
    title: 'Weekly Maths Test',
    durationMinutes: 30,
    passingMarks: 4,
    maxAttempts: 2,
    sections: [
      { name: 'Algebra', questions: questionIds.slice(0, 2), marksPerQuestion: 2, negativeMarksPerQuestion: 0.5 },
      { name: 'Geometry', questions: questionIds.slice(2), marksPerQuestion: 1 },
    ],
    ...overrides,
  });
  expect(exam.status).toBe(201);
  expect(exam.body.data.totalMarks).toBe(6);
  const pub = await call('patch', `/mock-exams/${exam.body.data._id}`, teacher.accessToken, { status: 'published' });
  expect(pub.status).toBe(200);
  return exam.body.data._id as string;
}

describe('mock exam authoring', () => {
  it('rejects unapproved or foreign questions', async () => {
    const otherTeacher = await createAndLogin(app, { role: 'instructor', organization: await defaultOrgId() });
    const res = await call('post', '/mock-exams', otherTeacher.accessToken, {
      title: 'Stolen',
      durationMinutes: 10,
      sections: [{ name: 'S', questions: questionIds }],
    });
    expect(res.status).toBe(422);
  });

  it('auto-builds an exam from approved questions', async () => {
    const res = await call('post', '/mock-exams/auto-build', teacher.accessToken, {
      title: 'Auto test',
      durationMinutes: 20,
      sections: [{ name: 'All', count: 3, marksPerQuestion: 1 }],
    });
    expect(res.status).toBe(201);
    expect(res.body.data.sections[0].questions).toHaveLength(3);
    const tooMany = await call('post', '/mock-exams/auto-build', teacher.accessToken, {
      title: 'Too big',
      durationMinutes: 20,
      sections: [{ name: 'All', count: 50 }],
    });
    expect(tooMany.status).toBe(422);
  });

  it('forbids students from authoring', async () => {
    expect((await call('get', '/mock-exams/manage', alice.accessToken)).status).toBe(403);
  });
});

describe('taking a mock exam', () => {
  it('runs a full attempt with server-side grading, sections, topics and rank', async () => {
    const examId = await publishedExam();
    expect((await call('get', `/mock-exams/${examId}`, outsider.accessToken)).status).toBe(404);

    const list = await call('get', '/mock-exams', alice.accessToken);
    expect(list.body.data[0]).toMatchObject({ title: 'Weekly Maths Test', attemptsUsed: 0, isOpen: true });

    const start = await call('post', `/mock-exams/${examId}/attempts`, alice.accessToken);
    expect(start.status).toBe(201);
    const { attempt, questions } = start.body.data;
    expect(questions).toHaveLength(4);
    expect(questions[0].correctOptionKeys).toBeUndefined();
    expect(attempt.remainingSeconds).toBeGreaterThan(1700);

    // Q1 right (+2), Q2 wrong (−0.5), Q3 right (+1), Q4 blank. Total 2.5.
    const save = await call('put', `/exam-attempts/${attempt._id}/answers`, alice.accessToken, {
      answers: [
        { question: questionIds[0], selectedOptionKeys: ['A'], visited: true },
        { question: questionIds[1], selectedOptionKeys: ['B'], markedForReview: true },
      ],
    });
    expect(save.status).toBe(200);
    const submit = await call('post', `/exam-attempts/${attempt._id}/submit`, alice.accessToken, {
      answers: [{ question: questionIds[2], selectedOptionKeys: ['A'] }],
    });
    expect(submit.status).toBe(200);
    const r = submit.body.data.attempt.result;
    expect(r).toMatchObject({ score: 2.5, maxScore: 6, correct: 2, incorrect: 1, unattempted: 1, passed: false });
    expect(r.sectionScores.map((s: { label: string; score: number }) => [s.label, s.score])).toEqual([
      ['Algebra', 1.5],
      ['Geometry', 1],
    ]);
    expect(r.topicScores[0].label).toBe('Algebra'); // 1.5/4 is weaker than 1/2
    expect(submit.body.data.questions[0].correctOptionKeys).toEqual(['A']);

    // Bob scores higher → Alice ranks 2nd of 2.
    const b = await call('post', `/mock-exams/${examId}/attempts`, bob.accessToken);
    await call('post', `/exam-attempts/${b.body.data.attempt._id}/submit`, bob.accessToken, {
      answers: questionIds.map((q) => ({ question: q, selectedOptionKeys: ['A'] })),
    });
    await waitForIdle();
    const result = await call('get', `/exam-attempts/${attempt._id}/result`, alice.accessToken);
    expect(result.body.data.rank).toEqual({ position: 2, outOf: 2, percentile: 0 });
    const stored = await ExamAttemptModel.findById(attempt._id).lean();
    expect(stored?.result?.aiSuggestions).toBeTruthy();
  });

  it('enforces attempt limits and lets students resume', async () => {
    const examId = await publishedExam({ maxAttempts: 1 });
    const a = await call('post', `/mock-exams/${examId}/attempts`, alice.accessToken);
    const again = await call('post', `/mock-exams/${examId}/attempts`, alice.accessToken);
    expect(again.body.data.attempt._id).toBe(a.body.data.attempt._id);
    await call('post', `/exam-attempts/${a.body.data.attempt._id}/submit`, alice.accessToken, {});
    expect((await call('post', `/mock-exams/${examId}/attempts`, alice.accessToken)).status).toBe(409);
  });

  it('rejects late answers and auto-submits expired attempts', async () => {
    const examId = await publishedExam();
    const a = await call('post', `/mock-exams/${examId}/attempts`, alice.accessToken);
    await call('put', `/exam-attempts/${a.body.data.attempt._id}/answers`, alice.accessToken, {
      answers: [{ question: questionIds[0], selectedOptionKeys: ['A'] }],
    });
    await ExamAttemptModel.updateOne({ _id: a.body.data.attempt._id }, { expiresAt: new Date(Date.now() - 120_000) });

    const late = await call('put', `/exam-attempts/${a.body.data.attempt._id}/answers`, alice.accessToken, {
      answers: [{ question: questionIds[1], selectedOptionKeys: ['A'] }],
    });
    expect(late.status).toBe(409);
    const view = await call('get', `/exam-attempts/${a.body.data.attempt._id}`, alice.accessToken);
    expect(view.body.data.attempt.status).toBe('auto_submitted');
    expect(view.body.data.attempt.result.score).toBe(2); // only the on-time answer counts

    const b = await call('post', `/mock-exams/${examId}/attempts`, bob.accessToken);
    await ExamAttemptModel.updateOne({ _id: b.body.data.attempt._id }, { expiresAt: new Date(Date.now() - 120_000) });
    expect(await autoSubmitExpiredAttempts()).toBe(1);
  });

  it('withholds results until the exam closes when configured', async () => {
    const examId = await publishedExam({ showResultsImmediately: false, availableUntil: new Date(Date.now() + 86_400_000).toISOString() });
    const a = await call('post', `/mock-exams/${examId}/attempts`, alice.accessToken);
    const submit = await call('post', `/exam-attempts/${a.body.data.attempt._id}/submit`, alice.accessToken, {
      answers: [{ question: questionIds[0], selectedOptionKeys: ['A'] }],
    });
    expect(submit.body.data.attempt).toMatchObject({ result: null, resultPending: true });
    expect(submit.body.data.questions[0].correctOptionKeys).toBeUndefined();
    const list = await call('get', '/exam-attempts', alice.accessToken);
    expect(list.body.data[0]).toMatchObject({ result: null, resultPending: true });
  });

  it('blocks structural edits once attempts exist', async () => {
    const examId = await publishedExam();
    await call('post', `/mock-exams/${examId}/attempts`, alice.accessToken);
    const res = await call('patch', `/mock-exams/${examId}`, teacher.accessToken, { durationMinutes: 5 });
    expect(res.status).toBe(409);
  });
});

describe('analytics', () => {
  async function seedAttempts() {
    const examId = await publishedExam();
    for (const s of [alice, bob]) {
      const a = await call('post', `/mock-exams/${examId}/attempts`, s.accessToken);
      await call('post', `/exam-attempts/${a.body.data.attempt._id}/submit`, s.accessToken, {
        answers: questionIds.map((q, i) => ({ question: q, selectedOptionKeys: [s === alice && i >= 2 ? 'B' : 'A'] })),
      });
    }
    await waitForIdle();
    return examId;
  }

  it('gives students their own analytics with weaknesses and recommendations', async () => {
    await seedAttempts();
    const res = await call('get', '/analytics/me', alice.accessToken);
    expect(res.status).toBe(200);
    expect(res.body.data.summary).toMatchObject({ questionsAnswered: 4, overallAccuracy: 50, examsTaken: 1 });
    expect(res.body.data.topics.map((t: { topic: string }) => t.topic)).toEqual(['Geometry', 'Algebra']);
    expect(res.body.data.accuracyTrend[0].examAccuracy).toBe(50);
  });

  it('scopes instructors to assigned students', async () => {
    await seedAttempts();
    const none = await call('get', '/analytics/students', teacher.accessToken);
    expect(none.body.data).toHaveLength(0);
    await UserModel.updateOne({ _id: alice.userId }, { $addToSet: { assignedInstructors: teacher.userId } });
    const one = await call('get', '/analytics/students', teacher.accessToken);
    expect(one.body.data.map((s: { _id: string }) => s._id)).toEqual([alice.userId]);
    expect((await call('get', `/analytics/students/${bob.userId}`, teacher.accessToken)).status).toBe(404);

    const all = await call('get', '/analytics/students?sort=accuracy', admin.accessToken);
    expect(all.body.data.map((s: { accuracy: number }) => s.accuracy)).toEqual([100, 50]);
    expect((await call('get', `/analytics/students/${outsider.userId}`, admin.accessToken)).status).toBe(404);
  });

  it('reports organization analytics and exam item analysis', async () => {
    const examId = await seedAttempts();
    const org = await call('get', '/analytics/organization', admin.accessToken);
    expect(org.status).toBe(200);
    expect(org.body.data.students.total).toBe(2);
    expect(org.body.data.mockExams[0]).toMatchObject({ title: 'Weekly Maths Test', attempts: 2 });

    const items = await call('get', `/mock-exams/manage/${examId}/analytics`, teacher.accessToken);
    expect(items.body.data).toMatchObject({ attempts: 2, highestScore: 6, passRate: 100 });
    expect(items.body.data.questions[0].correctRate).toBe(50);
  });

  it('restricts platform analytics and reports AI usage', async () => {
    expect((await call('get', '/analytics/platform', admin.accessToken)).status).toBe(403);
    const sa = await createAndLogin(app, { role: 'super_admin' });
    const platform = await call('get', '/analytics/platform', sa.accessToken);
    expect(platform.body.data.usersByRole.student).toBe(3);
    await seedAttempts();
    const usage = await call('get', '/analytics/ai-usage', admin.accessToken);
    expect(usage.status).toBe(200);
    expect(usage.body.data.byFeature.map((f: { feature: string }) => f.feature)).toContain('recommendation');
  });
});
