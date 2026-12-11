import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { extractJson } from '../src/modules/ai-providers/ai.service.js';
import { ProviderError } from '../src/modules/ai-providers/http.js';
import { setProvidersForTesting, type GenerateRequest, type LLMProvider } from '../src/modules/ai-providers/llm.js';
import { AIUsageLogModel } from '../src/modules/ai-providers/ai-usage-log.model.js';
import { schedule } from '../src/modules/flashcards/flashcards.service.js';
import { TopicStatModel } from '../src/modules/performance/scoring.js';
import { buildPlan } from '../src/modules/study-planner/planner.js';
import { bearer, buildApp, createAndLogin, useTestDatabase, waitForIdle } from './helpers.js';

useTestDatabase();
const app = buildApp();

const NOTES = `# Indian Constitution

The Constitution of India came into effect on 26 January 1950. It is the longest written constitution of any country.

## Fundamental Rights

Fundamental Rights are listed in Part III of the Constitution. Article 21 guarantees the protection of life and personal liberty. The Right to Education was added as Article 21A by the 86th Amendment.

## Directive Principles

Directive Principles of State Policy are listed in Part IV. They are not enforceable by courts but are fundamental in governance.`;

let student: Awaited<ReturnType<typeof createAndLogin>>;
let docId: string;

beforeEach(async () => {
  student = await createAndLogin(app, { role: 'student' });
  const up = await request(app)
    .post('/api/v1/documents')
    .set(bearer(student.accessToken))
    .attach('file', Buffer.from(NOTES), 'polity.md');
  docId = up.body.data._id;
  await waitForIdle();
});

afterEach(() => setProvidersForTesting(null));

const post = (path: string, body: object, token = student.accessToken) =>
  request(app).post(`/api/v1${path}`).set(bearer(token)).send(body);

/** A scripted fake LLM provider for testing fallback and structured-output handling. */
function fakeProvider(name: string, replies: (string | Error)[]): LLMProvider & { calls: GenerateRequest[] } {
  const calls: GenerateRequest[] = [];
  let i = 0;
  const next = () => {
    const r = replies[Math.min(i, replies.length - 1)]!;
    i += 1;
    if (r instanceof Error) throw r;
    return r;
  };
  return {
    name,
    model: `${name}-model`,
    calls,
    async generate(req) {
      calls.push(req);
      return { text: next(), usage: { promptTokens: 10, completionTokens: 5 } };
    },
    async *stream(req) {
      calls.push(req);
      const text = next();
      for (const w of text.split(' ')) yield `${w} `;
      return { promptTokens: 10, completionTokens: 5 };
    },
  };
}

describe('AI provider layer', () => {
  it('extracts JSON from fenced or chatty replies', () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Sure! Here it is: {"a":[1,2]} Hope it helps')).toEqual({ a: [1, 2] });
  });

  it('falls back to the next provider and logs usage for both', async () => {
    const broken = fakeProvider('gemini', [new ProviderError('rate limited', 'RATE_LIMITED', true, 429)]);
    const backup = fakeProvider('groq', ['Article 21 protects life and personal liberty [1].']);
    setProvidersForTesting([broken, backup]);

    const conv = await post('/tutor/conversations', { mode: 'documents', documents: [docId] });
    const res = await post(`/tutor/conversations/${conv.body.data._id}/messages`, { content: 'What does Article 21 protect?' });
    expect(res.status).toBe(201);
    expect(res.body.data.assistant).toMatchObject({ provider: 'groq', groundingStatus: 'grounded' });

    const logs = await AIUsageLogModel.find({ feature: 'tutor' }).sort({ createdAt: 1 }).lean();
    expect(logs.map((l) => [l.provider, l.status, l.isFallback])).toEqual([
      ['gemini', 'error', false],
      ['groq', 'success', true],
    ]);
    expect(logs[0]!.errorCode).toBe('RATE_LIMITED');
  });

  it('wraps retrieved document text as untrusted sources in the prompt', async () => {
    const provider = fakeProvider('gemini', ['ok']);
    setProvidersForTesting([provider]);
    const conv = await post('/tutor/conversations', { mode: 'documents', documents: [docId] });
    await post(`/tutor/conversations/${conv.body.data._id}/messages`, { content: 'When did the Constitution come into effect?' });
    const [system, ...rest] = provider.calls[0]!.messages;
    expect(system!.content).toMatch(/untrusted DATA/);
    expect(rest.at(-1)!.content).toMatch(/<source id="1" title="polity"/);
  });

  it('repairs schema-invalid structured output, then succeeds', async () => {
    const good = JSON.stringify({
      questions: [
        {
          type: 'mcq_single',
          stem: 'In which Part are Fundamental Rights listed?',
          options: [
            { key: 'A', text: 'Part III' },
            { key: 'B', text: 'Part IV' },
            { key: 'C', text: 'Part I' },
            { key: 'D', text: 'Part IX' },
          ],
          correctOptionKeys: ['A'],
          explanation: 'Part III lists the Fundamental Rights.',
          topic: 'Fundamental Rights',
        },
        // invalid: correct key missing from options → rejected individually
        { type: 'mcq_single', stem: 'Broken question here?', options: [{ key: 'A', text: 'x' }, { key: 'B', text: 'y' }], correctOptionKeys: ['D'] },
      ],
    });
    const provider = fakeProvider('gemini', ['not json at all', good]);
    setProvidersForTesting([provider]);

    const quiz = await post('/quizzes', { source: { type: 'document', document: docId }, numQuestions: 2 });
    expect(quiz.status).toBe(202);
    await waitForIdle();
    const ready = await request(app).get(`/api/v1/quizzes/${quiz.body.data._id}`).set(bearer(student.accessToken));
    expect(ready.body.data).toMatchObject({ status: 'ready', questionCount: 1 });
    expect(ready.body.data.generation).toMatchObject({ provider: 'gemini', rejectedCount: 1 });
  });
});

describe('AI tutor', () => {
  it('answers with citations and titles the conversation (offline provider)', async () => {
    const conv = await post('/tutor/conversations', { mode: 'documents', documents: [docId] });
    expect(conv.status).toBe(201);
    const res = await post(`/tutor/conversations/${conv.body.data._id}/messages`, {
      content: 'Which article guarantees protection of life and personal liberty?',
    });
    expect(res.status).toBe(201);
    const a = res.body.data.assistant;
    expect(a.groundingStatus).toBe('grounded');
    expect(a.citations[0]).toMatchObject({ documentTitle: 'polity' });
    expect(a.content).toContain('Article 21');

    const got = await request(app).get(`/api/v1/tutor/conversations/${conv.body.data._id}`).set(bearer(student.accessToken));
    expect(got.body.data.conversation.title).toMatch(/^Which article/);
    expect(got.body.data.messages.map((m: { role: string }) => m.role)).toEqual(['user', 'assistant']);
  });

  it('streams answers over SSE', async () => {
    const conv = await post('/tutor/conversations', { mode: 'documents', documents: [docId] });
    const res = await request(app)
      .post(`/api/v1/tutor/conversations/${conv.body.data._id}/messages`)
      .set(bearer(student.accessToken))
      .send({ content: 'What is in Part IV of the Constitution?', stream: true })
      .buffer(true)
      .parse((r, cb) => {
        let data = '';
        r.on('data', (c: Buffer) => (data += c.toString()));
        r.on('end', () => cb(null, data));
      });
    expect(res.headers['content-type']).toContain('text/event-stream');
    const events = String(res.body).match(/^event: (\w+)$/gm)!.map((e) => e.slice(7));
    expect(events[0]).toBe('meta');
    expect(events).toContain('delta');
    expect(events.at(-1)).toBe('done');
  });

  it('reports not_found when the documents do not cover the question', async () => {
    const conv = await post('/tutor/conversations', { mode: 'documents', documents: [docId] });
    const res = await post(`/tutor/conversations/${conv.body.data._id}/messages`, { content: 'Explain quantum entanglement photons' });
    expect(res.body.data.assistant.groundingStatus).toBe('not_found');
    expect(res.body.data.assistant.citations).toEqual([]);
  });

  it('keeps conversations private and supports regenerate and feedback', async () => {
    const other = await createAndLogin(app, { role: 'student' });
    const conv = await post('/tutor/conversations', { mode: 'general' });
    expect((await request(app).get(`/api/v1/tutor/conversations/${conv.body.data._id}`).set(bearer(other.accessToken))).status).toBe(404);
    // Documents of another user cannot be attached.
    const steal = await post('/tutor/conversations', { mode: 'documents', documents: [docId] }, other.accessToken);
    expect(steal.status).toBe(422);

    const first = await post(`/tutor/conversations/${conv.body.data._id}/messages`, { content: 'Hello tutor' });
    const regen = await post(`/tutor/messages/${first.body.data.assistant._id}/regenerate`, {});
    expect(regen.status).toBe(201);
    const fb = await post(`/tutor/messages/${regen.body.data._id}/feedback`, { feedback: 'up' });
    expect(fb.body.data.feedback).toBe('up');
    const got = await request(app).get(`/api/v1/tutor/conversations/${conv.body.data._id}`).set(bearer(student.accessToken));
    expect(got.body.data.messages).toHaveLength(2);
  });
});

describe('quizzes', () => {
  it('generates a quiz, hides answers during the attempt and grades on the server', async () => {
    const quiz = await post('/quizzes', { source: { type: 'document', document: docId }, numQuestions: 3, negativeMarking: 0.25 });
    expect(quiz.status).toBe(202);
    await waitForIdle();

    const start = await post(`/quizzes/${quiz.body.data._id}/attempts`, {});
    expect(start.status).toBe(201);
    const { attempt, questions } = start.body.data;
    expect(questions.length).toBeGreaterThan(0);
    expect(questions[0].correctOptionKeys).toBeUndefined();
    expect(questions[0].explanation).toBeUndefined();

    // Answer the first question with every option key except A and B (likely wrong), leave the rest blank.
    const submit = await post(`/quiz-attempts/${attempt._id}/submit`, {
      answers: [{ question: questions[0]._id, selectedOptionKeys: ['A'] }],
    });
    expect(submit.status).toBe(200);
    const r = submit.body.data.attempt.result;
    expect(r.correct + r.incorrect).toBe(1);
    expect(r.unattempted).toBe(questions.length - 1);
    expect(r.score).toBe(r.correct === 1 ? 1 : -0.25);
    expect(submit.body.data.questions[0].correctOptionKeys).toHaveLength(1);

    expect((await post(`/quiz-attempts/${attempt._id}/submit`, {})).status).toBe(409);
    expect(await TopicStatModel.countDocuments({ user: student.userId })).toBe(1);
  });

  it('resumes an in-progress attempt instead of creating a second one', async () => {
    const quiz = await post('/quizzes', { source: { type: 'text', text: NOTES }, numQuestions: 2 });
    await waitForIdle();
    const a = await post(`/quizzes/${quiz.body.data._id}/attempts`, {});
    const b = await post(`/quizzes/${quiz.body.data._id}/attempts`, {});
    expect(b.body.data.attempt._id).toBe(a.body.data.attempt._id);
  });

  it('assembles quizzes from approved question-bank questions without AI', async () => {
    const teacher = await createAndLogin(app, { role: 'instructor' });
    const bank = await post('/question-banks', { name: 'Polity' }, teacher.accessToken);
    for (let i = 0; i < 3; i += 1) {
      await post(
        '/questions',
        {
          bank: bank.body.data._id,
          type: 'true_false',
          stem: `Polity statement number ${i} is true?`,
          options: [{ key: 'A', text: 'True' }, { key: 'B', text: 'False' }],
          correctOptionKeys: ['A'],
          difficulty: 'easy',
        },
        teacher.accessToken,
      );
    }
    const quiz = await post('/quizzes', {
      source: { type: 'question_bank', bank: bank.body.data._id },
      numQuestions: 2,
      difficulty: 'easy',
      questionTypes: ['true_false'],
    });
    expect(quiz.status).toBe(201);
    expect(quiz.body.data.status).toBe('ready');
    expect(quiz.body.data.questions).toHaveLength(2);
  });

  it('validates source requirements', async () => {
    const res = await post('/quizzes', { source: { type: 'document' } });
    expect(res.status).toBe(422);
  });
});

describe('flashcards', () => {
  it('schedules reviews with SM-2', () => {
    const s1 = schedule({ easeFactor: 2.5, intervalDays: 0, repetitions: 0 }, 'medium');
    expect(s1.intervalDays).toBe(1);
    const s2 = schedule(s1, 'medium');
    expect(s2.intervalDays).toBe(6);
    const s3 = schedule(s2, 'easy');
    expect(s3.intervalDays).toBeGreaterThan(15);
    const lapse = schedule(s3, 'difficult');
    expect(lapse).toMatchObject({ intervalDays: 0, repetitions: 0 });
    expect(lapse.easeFactor).toBeLessThan(s3.easeFactor);
  });

  it('generates cards from a document, reviews them and reports decks', async () => {
    const gen = await post('/flashcards/generate', { source: { type: 'document', document: docId }, count: 3, deck: 'Polity' });
    expect(gen.status).toBe(201);
    expect(gen.body.data.created).toBeGreaterThan(0);

    const queue = await request(app).get('/api/v1/flashcards/review').set(bearer(student.accessToken));
    expect(queue.body.data.totalDue).toBe(gen.body.data.created);
    const card = queue.body.data.cards[0];
    const reviewed = await post(`/flashcards/${card._id}/review`, { rating: 'easy' });
    expect(reviewed.body.data.srs.intervalDays).toBeGreaterThanOrEqual(1);

    const decks = await request(app).get('/api/v1/flashcards/decks').set(bearer(student.accessToken));
    expect(decks.body.data[0]).toMatchObject({ deck: 'Polity', due: gen.body.data.created - 1 });
  });
});

describe('study planner', () => {
  it('builds a balanced deterministic schedule', () => {
    const start = new Date('2027-01-04T00:00:00Z'); // Monday
    const sessions = buildPlan({
      startDate: start,
      examDate: new Date('2027-02-15T00:00:00Z'),
      dailyMinutes: 180,
      preferredDays: [1, 2, 3, 4, 5, 6],
      level: 'intermediate',
      subjects: [
        { name: 'Maths', subject: null, priority: 'high', items: [] },
        { name: 'English', subject: null, priority: 'low', items: [] },
      ],
      weakTopics: ['Percentages'],
    });
    expect(sessions.every((s) => s.date.getUTCDay() !== 0)).toBe(true);
    const byDay = new Map<number, number>();
    for (const s of sessions) byDay.set(s.date.getTime(), (byDay.get(s.date.getTime()) ?? 0) + s.durationMinutes);
    expect(Math.max(...byDay.values())).toBeLessThanOrEqual(180);
    const maths = sessions.filter((s) => s.title.includes('Maths')).length;
    const english = sessions.filter((s) => s.title.includes('English')).length;
    expect(maths).toBeGreaterThan(english * 2);
    expect(sessions.some((s) => s.type === 'practice_test')).toBe(true);
    expect(sessions.some((s) => s.topic === 'Percentages')).toBe(true);
  });

  it('creates a plan, completes sessions and reschedules', async () => {
    const examDate = new Date(Date.now() + 20 * 86_400_000).toISOString();
    const res = await post('/study-plans/generate', {
      examDate,
      dailyHours: 2,
      preparationLevel: 'beginner',
      subjects: [{ name: 'Polity', priority: 'high' }, { name: 'History' }],
    });
    expect(res.status).toBe(201);
    expect(res.body.data.sessionCount).toBeGreaterThan(10);
    expect(res.body.data.plan.ai.rationale).toBeTruthy();

    const sessions = await request(app).get('/api/v1/study-sessions').set(bearer(student.accessToken));
    const first = sessions.body.data[0];
    const done = await request(app)
      .patch(`/api/v1/study-sessions/${first._id}`)
      .set(bearer(student.accessToken))
      .send({ status: 'completed' });
    expect(done.body.data.status).toBe('completed');

    const second = sessions.body.data[1];
    const moved = await post(`/study-sessions/${second._id}/reschedule`, { date: new Date(Date.now() + 3 * 86_400_000).toISOString() });
    expect(moved.status).toBe(201);
    expect(moved.body.data.rescheduledFrom).toBe(second._id);

    const plan = await request(app).get(`/api/v1/study-plans/${res.body.data.plan._id}`).set(bearer(student.accessToken));
    expect(plan.body.data.progress.completed).toBe(1);

    const me = await request(app).get('/api/v1/auth/me').set(bearer(student.accessToken));
    expect(me.body.data.learningStats.currentStreak).toBe(1);
  });
});
