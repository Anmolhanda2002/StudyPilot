import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { bearer, buildApp, createAndLogin, createOrg, defaultOrgId, useTestDatabase } from './helpers.js';

useTestDatabase();
const app = buildApp();

async function world() {
  const orgA = await createOrg('org-a');
  const orgB = await createOrg('org-b');
  const superAdmin = await createAndLogin(app, { role: 'super_admin', organization: await defaultOrgId() });
  const adminA = await createAndLogin(app, { role: 'admin', organization: orgA });
  const instructorA = await createAndLogin(app, { role: 'instructor', organization: orgA });
  const studentA = await createAndLogin(app, { role: 'student', organization: orgA });
  const instructorB = await createAndLogin(app, { role: 'instructor', organization: orgB });
  const studentB = await createAndLogin(app, { role: 'student', organization: orgB });
  return { orgA, orgB, superAdmin, adminA, instructorA, studentA, instructorB, studentB };
}

let w: Awaited<ReturnType<typeof world>>;
beforeEach(async () => {
  w = await world();
});

const api = (method: 'get' | 'post' | 'patch' | 'delete', path: string, token: string, body?: object) => {
  const r = request(app)[method](`/api/v1${path}`).set(bearer(token));
  return body ? r.send(body) : r;
};

async function platformExam() {
  const cat = await api('post', '/exam-categories', w.superAdmin.accessToken, { name: 'Banking Exams' });
  expect(cat.status).toBe(201);
  expect(cat.body.data.organization).toBeNull();
  expect(cat.body.data.slug).toBe('banking-exams');
  const exam = await api('post', '/examinations', w.superAdmin.accessToken, {
    category: cat.body.data._id,
    name: 'IBPS PO',
    shortName: 'IBPS PO',
    upcomingDates: [{ label: 'Prelims', date: new Date(Date.now() + 30 * 86400_000).toISOString() }],
    pattern: { durationMinutes: 60, totalQuestions: 100, negativeMarking: 0.25 },
  });
  expect(exam.status).toBe(201);
  return { categoryId: cat.body.data._id as string, examId: exam.body.data._id as string };
}

/** A course in org A with one subject, two published chapters and one draft chapter. */
async function courseTree(publish = true) {
  const course = await api('post', '/courses', w.instructorA.accessToken, {
    title: 'Quantitative Aptitude',
    level: 'beginner',
    tags: ['Maths'],
  });
  expect(course.status).toBe(201);
  expect(course.body.data.status).toBe('draft');
  const courseId = course.body.data._id as string;
  const subject = await api('post', `/courses/${courseId}/subjects`, w.instructorA.accessToken, { name: 'Arithmetic' });
  expect(subject.status).toBe(201);
  const subjectId = subject.body.data._id as string;

  const chapters: string[] = [];
  for (const title of ['Percentages', 'Ratios']) {
    const ch = await api('post', `/subjects/${subjectId}/chapters`, w.instructorA.accessToken, { title, topics: [title] });
    expect(ch.status).toBe(201);
    chapters.push(ch.body.data._id);
  }
  const draft = await api('post', `/subjects/${subjectId}/chapters`, w.instructorA.accessToken, { title: 'Draft chapter' });
  const material = await api('post', `/chapters/${chapters[0]}/materials`, w.instructorA.accessToken, {
    title: 'Percentages notes',
    type: 'note',
    content: '# Percentages\nA percentage is a fraction of 100.',
  });
  expect(material.status).toBe(201);

  if (publish) {
    expect((await api('patch', `/courses/${courseId}`, w.adminA.accessToken, { status: 'published' })).status).toBe(200);
    for (const id of chapters) {
      expect((await api('patch', `/chapters/${id}`, w.adminA.accessToken, { status: 'published' })).status).toBe(200);
    }
    await api('patch', `/materials/${material.body.data._id}`, w.adminA.accessToken, { status: 'published' });
  }
  return { courseId, subjectId, chapters, draftChapterId: draft.body.data._id as string, materialId: material.body.data._id as string };
}

describe('exam categories and examinations', () => {
  it('lets super admins create platform-wide content that every org can read', async () => {
    const { examId } = await platformExam();
    for (const s of [w.studentA, w.studentB]) {
      const res = await api('get', '/examinations', s.accessToken);
      expect(res.status).toBe(200);
      expect(res.body.data.map((e: { _id: string }) => e._id)).toContain(examId);
      expect(res.body.data[0].category.name).toBe('Banking Exams');
    }
  });

  it('scopes org categories to their organization and forbids editing platform rows', async () => {
    const { categoryId } = await platformExam();
    const own = await api('post', '/exam-categories', w.instructorA.accessToken, { name: 'Org A Internal' });
    expect(own.status).toBe(201);
    expect(own.body.data.organization).toBe(String(w.orgA));

    const listB = await api('get', '/exam-categories', w.studentB.accessToken);
    expect(listB.body.data.map((c: { name: string }) => c.name)).toEqual(['Banking Exams']);
    expect((await api('get', `/exam-categories/${own.body.data._id}`, w.studentB.accessToken)).status).toBe(404);

    const edit = await api('patch', `/exam-categories/${categoryId}`, w.adminA.accessToken, { name: 'Hacked' });
    expect(edit.status).toBe(403);
  });

  it('forbids students from creating catalog content', async () => {
    const res = await api('post', '/exam-categories', w.studentA.accessToken, { name: 'Nope' });
    expect(res.status).toBe(403);
  });

  it('refuses to delete a category that still has examinations', async () => {
    const { categoryId } = await platformExam();
    const res = await api('delete', `/exam-categories/${categoryId}`, w.superAdmin.accessToken);
    expect(res.status).toBe(409);
  });
});

describe('courses', () => {
  it('hides drafts from students and requires catalog:publish to publish', async () => {
    const { courseId } = await courseTree(false);
    expect((await api('get', `/courses/${courseId}`, w.studentA.accessToken)).status).toBe(404);
    expect((await api('get', '/courses', w.studentA.accessToken)).body.data).toHaveLength(0);

    const byInstructor = await api('patch', `/courses/${courseId}`, w.instructorA.accessToken, { status: 'published' });
    expect(byInstructor.status).toBe(403);
    const byAdmin = await api('patch', `/courses/${courseId}`, w.adminA.accessToken, { status: 'published' });
    expect(byAdmin.status).toBe(200);
    expect(byAdmin.body.data.publishedAt).toBeTruthy();

    expect((await api('get', `/courses/${courseId}`, w.studentA.accessToken)).status).toBe(200);
  });

  it('keeps organization courses inside the tenant; public courses are visible to all', async () => {
    const { courseId } = await courseTree();
    expect((await api('get', `/courses/${courseId}`, w.studentB.accessToken)).status).toBe(404);
    expect((await api('patch', `/courses/${courseId}`, w.instructorB.accessToken, { title: 'Mine now' })).status).toBe(404);

    await api('patch', `/courses/${courseId}`, w.adminA.accessToken, { visibility: 'public' });
    expect((await api('get', `/courses/${courseId}`, w.studentB.accessToken)).status).toBe(200);
    // Readable, but still not writable by another org.
    expect((await api('patch', `/courses/${courseId}`, w.instructorB.accessToken, { title: 'Mine now' })).status).toBe(404);
  });

  it('returns a curriculum tree without draft chapters for students', async () => {
    const { courseId } = await courseTree();
    const student = await api('get', `/courses/${courseId}/curriculum`, w.studentA.accessToken);
    expect(student.status).toBe(200);
    const chapters = student.body.data.subjects[0].chapters;
    expect(chapters.map((c: { title: string }) => c.title)).toEqual(['Percentages', 'Ratios']);
    expect(chapters[0].materials).toHaveLength(1);
    expect(chapters[0].materials[0].content).toBeUndefined();

    const staff = await api('get', `/courses/${courseId}/curriculum`, w.instructorA.accessToken);
    expect(staff.body.data.subjects[0].chapters).toHaveLength(3);
  });

  it('tracks chapter completion, bookmarks and study time', async () => {
    const { courseId, chapters, materialId, draftChapterId } = await courseTree();
    expect((await api('post', `/chapters/${draftChapterId}/complete`, w.studentA.accessToken)).status).toBe(404);

    const done = await api('post', `/chapters/${chapters[0]}/complete`, w.studentA.accessToken);
    expect(done.status).toBe(200);
    expect(done.body.data.progressPercent).toBe(50);

    await api('post', `/materials/${materialId}/bookmark`, w.studentA.accessToken);
    const bookmarks = await api('get', '/progress/bookmarks', w.studentA.accessToken);
    expect(bookmarks.body.data).toHaveLength(1);
    expect(bookmarks.body.data[0].course.title).toBe('Quantitative Aptitude');

    const time = await api('post', '/progress/study-time', w.studentA.accessToken, { minutes: 25, course: courseId });
    expect(time.status).toBe(200);
    expect(time.body.data).toMatchObject({ currentStreak: 1, totalStudyMinutes: 25 });

    const undo = await api('delete', `/chapters/${chapters[0]}/complete`, w.studentA.accessToken);
    expect(undo.body.data.progressPercent).toBe(0);
  });

  it('validates material payloads by type', async () => {
    const { chapters } = await courseTree();
    const res = await api('post', `/chapters/${chapters[0]}/materials`, w.instructorA.accessToken, {
      title: 'Broken video',
      type: 'video',
    });
    expect(res.status).toBe(422);
    expect(res.body.error.details[0].path).toBe('url');
  });

  it('soft-deletes a course with its children', async () => {
    const { courseId, chapters } = await courseTree();
    expect((await api('delete', `/courses/${courseId}`, w.adminA.accessToken)).status).toBe(200);
    expect((await api('get', `/courses/${courseId}`, w.adminA.accessToken)).status).toBe(404);
    expect((await api('get', `/chapters/${chapters[0]}`, w.adminA.accessToken)).status).toBe(404);
  });
});

describe('question bank', () => {
  const mcq = {
    type: 'mcq_single',
    stem: 'What is 10% of 250?',
    options: [
      { key: 'A', text: '20' },
      { key: 'B', text: '25' },
      { key: 'C', text: '30' },
    ],
    correctOptionKeys: ['B'],
    explanation: '250 × 0.1 = 25',
    difficulty: 'easy',
    topic: 'Percentages',
  };

  it('creates banks and questions, keeping the counter in sync', async () => {
    const bank = await api('post', '/question-banks', w.instructorA.accessToken, { name: 'Arithmetic drills' });
    expect(bank.status).toBe(201);
    const q = await api('post', '/questions', w.instructorA.accessToken, { ...mcq, bank: bank.body.data._id });
    expect(q.status).toBe(201);
    expect(q.body.data.status).toBe('approved');
    const fetched = await api('get', `/question-banks/${bank.body.data._id}`, w.instructorA.accessToken);
    expect(fetched.body.data.questionCount).toBe(1);
    expect(fetched.body.data.statusCounts).toEqual({ approved: 1 });
  });

  it('rejects structurally invalid questions with a 422', async () => {
    const res = await api('post', '/questions', w.instructorA.accessToken, { ...mcq, correctOptionKeys: ['A', 'B'] });
    expect(res.status).toBe(422);
    const res2 = await api('post', '/questions', w.instructorA.accessToken, { ...mcq, correctOptionKeys: ['Z'] });
    expect(res2.status).toBe(422);
  });

  it('denies students and other tenants', async () => {
    const q = await api('post', '/questions', w.instructorA.accessToken, mcq);
    expect((await api('get', '/questions', w.studentA.accessToken)).status).toBe(403);
    expect((await api('get', `/questions/${q.body.data._id}`, w.instructorB.accessToken)).status).toBe(404);
  });

  it('imports in bulk and supports review and filters', async () => {
    const bank = await api('post', '/question-banks', w.instructorA.accessToken, { name: 'Imported' });
    const imp = await api('post', '/questions/import', w.instructorA.accessToken, {
      bank: bank.body.data._id,
      questions: [
        { ...mcq, status: 'pending_review' },
        { ...mcq, stem: 'Is 50% equal to one half?', type: 'true_false', options: [{ key: 'A', text: 'True' }, { key: 'B', text: 'False' }], correctOptionKeys: ['A'], status: 'pending_review', source: 'pyq', pyq: { examName: 'SSC', year: 2023 } },
      ],
    });
    expect(imp.status).toBe(201);
    expect(imp.body.data.imported).toBe(2);

    const pending = await api('get', '/questions?status=pending_review', w.instructorA.accessToken);
    expect(pending.body.meta.pagination.total).toBe(2);
    const pyq = await api('get', '/questions?year=2023', w.instructorA.accessToken);
    expect(pyq.body.data).toHaveLength(1);

    const reviewed = await api('post', `/questions/${pyq.body.data[0]._id}/review`, w.adminA.accessToken, {
      decision: 'rejected',
      notes: 'Ambiguous',
    });
    expect(reviewed.status).toBe(200);
    expect(reviewed.body.data.status).toBe('rejected');
  });
});

describe('student dashboard', () => {
  it('aggregates goals, progress and stats', async () => {
    const { examId } = await platformExam();
    const { courseId, chapters } = await courseTree();
    await api('patch', `/courses/${courseId}`, w.adminA.accessToken, { examinations: [examId] });
    await request(app).patch('/api/v1/users/me').set(bearer(w.studentA.accessToken)).send({ examGoals: [examId] });
    await api('post', `/chapters/${chapters[0]}/complete`, w.studentA.accessToken);

    const res = await api('get', '/dashboard', w.studentA.accessToken);
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.upcomingExams[0]).toMatchObject({ name: 'IBPS PO', label: 'Prelims' });
    expect(d.upcomingExams[0].daysLeft).toBeGreaterThanOrEqual(29);
    expect(d.recommendedCourses.map((c: { _id: string }) => c._id)).toContain(courseId);
    expect(d.continueLearning[0].progressPercent).toBe(50);
    expect(d.stats).toMatchObject({ currentStreak: 0, dueFlashcards: 0, unreadNotifications: 0 });
  });
});
