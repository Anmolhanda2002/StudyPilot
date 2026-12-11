'use client';

import type { Quiz, QuizSourceType } from '@asp/shared';
import { hasPermission } from '@asp/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { DocumentSelect, SyllabusSelect } from '@/components/source-pickers';
import { Button, Card, ErrorAlert, Field, Input, Loading, PageHeader, Select, Textarea } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { ExaminationOption } from '@/lib/types';
import { useFormError } from '@/lib/use-form-error';

const SOURCES: { value: QuizSourceType; label: string; ai: boolean }[] = [
  { value: 'document', label: 'One of my documents', ai: true },
  { value: 'chapter', label: 'A course chapter', ai: true },
  { value: 'subject', label: 'A whole subject', ai: true },
  { value: 'topic', label: 'A topic', ai: true },
  { value: 'text', label: 'Pasted text', ai: true },
  { value: 'pyq', label: 'Previous-year questions', ai: false },
  { value: 'question_bank', label: 'A question bank', ai: false },
];

const TYPES = [
  { value: 'mcq_single', label: 'Single correct' },
  { value: 'mcq_multiple', label: 'Multiple correct' },
  { value: 'true_false', label: 'True / false' },
];

function NewQuizForm() {
  const params = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();
  const canBanks = hasPermission(user, 'questions:read');

  const [title, setTitle] = useState('');
  const [type, setType] = useState<QuizSourceType>(params.get('document') ? 'document' : params.get('topic') ? 'topic' : 'document');
  const [document, setDocument] = useState(params.get('document') ?? '');
  const [syllabus, setSyllabus] = useState({ course: '', subject: '', chapter: '' });
  const [topic, setTopic] = useState(params.get('topic') ?? '');
  const [text, setText] = useState('');
  const [bank, setBank] = useState('');
  const [examination, setExamination] = useState('');
  const [numQuestions, setNum] = useState(10);
  const [difficulty, setDifficulty] = useState('medium');
  const [questionTypes, setTypes] = useState<string[]>(['mcq_single']);
  const [language, setLanguage] = useState('en');
  const [timeLimit, setTimeLimit] = useState('');
  const [negativeMarking, setNegative] = useState(0);
  const form = useFormError();

  const exams = useQuery({ queryKey: ['examinations', 'options'], queryFn: () => api.list<ExaminationOption>('/examinations', { limit: 100 }), enabled: type === 'pyq' });
  const banks = useQuery({
    queryKey: ['question-banks', 'options'],
    queryFn: () => api.list<{ _id: string; name: string; questionCount: number }>('/question-banks', { limit: 100 }),
    enabled: type === 'question_bank' && canBanks,
  });

  const create = useMutation({
    mutationFn: () => {
      const source: Record<string, unknown> = { type };
      if (type === 'document') source.document = document || undefined;
      if (type === 'chapter') source.chapter = syllabus.chapter || undefined;
      if (type === 'subject') source.subject = syllabus.subject || undefined;
      if (type === 'topic') source.topic = topic.trim() || undefined;
      if (type === 'text') source.text = text.trim() || undefined;
      if (type === 'question_bank') source.bank = bank || undefined;
      if (type === 'pyq' && examination) source.examination = examination;
      return api.post<Quiz>('/quizzes', {
        ...(title.trim() ? { title: title.trim() } : {}),
        source,
        numQuestions,
        difficulty,
        questionTypes,
        language,
        timeLimitMinutes: timeLimit ? Number(timeLimit) : null,
        negativeMarking,
        includeExplanations: true,
      });
    },
    onSuccess: (quiz) => router.push(`/quizzes/${quiz._id}`),
    onError: form.setError,
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    form.clear();
    create.mutate();
  }

  const sourceField = (name: string) => form.field(`source.${name}`);
  const visibleFields = ['title', 'numQuestions', 'difficulty', 'questionTypes', 'timeLimitMinutes', 'negativeMarking', 'source.document', 'source.chapter', 'source.subject', 'source.topic', 'source.text', 'source.bank'];

  return (
    <form onSubmit={submit} className="space-y-6">
      <ErrorAlert error={form.banner(visibleFields)} />
      <Card className="space-y-4 p-5">
        <h2 className="font-semibold text-slate-900">Source</h2>
        <Field label="Create questions from" htmlFor="src-type">
          <Select id="src-type" value={type} onChange={(e) => setType(e.target.value as QuizSourceType)}>
            {SOURCES.filter((s) => s.value !== 'question_bank' || canBanks).map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
                {s.ai ? ' (AI)' : ''}
              </option>
            ))}
          </Select>
        </Field>
        {type === 'document' && <DocumentSelect value={document} onChange={setDocument} error={sourceField('document')} />}
        {(type === 'chapter' || type === 'subject') && (
          <SyllabusSelect {...syllabus} onChange={setSyllabus} needChapter={type === 'chapter'} errors={{ subject: sourceField('subject'), chapter: sourceField('chapter') }} />
        )}
        {type === 'topic' && (
          <Field label="Topic" htmlFor="src-topic" error={sourceField('topic')}>
            <Input id="src-topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Newton’s laws of motion" />
          </Field>
        )}
        {type === 'text' && (
          <Field label="Text" htmlFor="src-text" error={sourceField('text')} hint="At least 100 characters.">
            <Textarea id="src-text" rows={8} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
        )}
        {type === 'pyq' && (
          <Field label="Examination (optional)" htmlFor="src-exam">
            <Select id="src-exam" value={examination} onChange={(e) => setExamination(e.target.value)}>
              <option value="">Any</option>
              {exams.data?.items.map((e) => (
                <option key={e._id} value={e._id}>
                  {e.shortName ?? e.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {type === 'question_bank' && (
          <Field label="Question bank" htmlFor="src-bank" error={sourceField('bank')}>
            <Select id="src-bank" value={bank} onChange={(e) => setBank(e.target.value)}>
              <option value="">Select a bank</option>
              {banks.data?.items.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name} ({b.questionCount})
                </option>
              ))}
            </Select>
          </Field>
        )}
      </Card>

      <Card className="space-y-4 p-5">
        <h2 className="font-semibold text-slate-900">Settings</h2>
        <Field label="Title (optional)" htmlFor="quiz-title" error={form.field('title')}>
          <Input id="quiz-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Questions" htmlFor="quiz-n" error={form.field('numQuestions')}>
            <Input id="quiz-n" type="number" min={1} max={50} value={numQuestions} onChange={(e) => setNum(Number(e.target.value))} />
          </Field>
          <Field label="Difficulty" htmlFor="quiz-diff">
            <Select id="quiz-diff" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
              <option value="mixed">Mixed</option>
            </Select>
          </Field>
          <Field label="Language" htmlFor="quiz-lang">
            <Select id="quiz-lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="en">English</option>
              <option value="hi">Hindi</option>
              <option value="pa">Punjabi</option>
            </Select>
          </Field>
          <Field label="Time limit (minutes)" htmlFor="quiz-time" error={form.field('timeLimitMinutes')} hint="Leave empty for untimed.">
            <Input id="quiz-time" type="number" min={1} max={600} value={timeLimit} onChange={(e) => setTimeLimit(e.target.value)} />
          </Field>
          <Field label="Negative marks per wrong answer" htmlFor="quiz-neg" error={form.field('negativeMarking')}>
            <Input id="quiz-neg" type="number" min={0} max={5} step={0.25} value={negativeMarking} onChange={(e) => setNegative(Number(e.target.value))} />
          </Field>
        </div>
        <Field label="Question types" error={form.field('questionTypes')}>
          <div className="flex flex-wrap gap-4">
            {TYPES.map((t) => (
              <label key={t.value} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={questionTypes.includes(t.value)}
                  onChange={(e) => setTypes(e.target.checked ? [...questionTypes, t.value] : questionTypes.filter((x) => x !== t.value))}
                  className="rounded border-slate-300 text-indigo-600"
                />
                {t.label}
              </label>
            ))}
          </div>
        </Field>
      </Card>
      <div className="flex justify-end">
        <Button type="submit" loading={create.isPending} disabled={questionTypes.length === 0}>
          Create quiz
        </Button>
      </div>
    </form>
  );
}

export default function NewQuizPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="New quiz" description="AI quizzes are generated in the background; you’ll be notified when ready." />
      <Suspense fallback={<Loading />}>
        <NewQuizForm />
      </Suspense>
    </div>
  );
}
