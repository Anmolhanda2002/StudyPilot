'use client';

import type { QuestionBank } from '@asp/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { RequirePermission } from '@/components/guard';
import { QuestionTabs } from '@/components/question-tabs';
import { Alert, Button, Card, Field, PageHeader, Select, Textarea, useToast } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { useOptions } from '@/lib/hooks';

const SAMPLE = `[
  {
    "type": "mcq_single",
    "stem": "What is the SI unit of force?",
    "options": [
      { "key": "A", "text": "Joule" },
      { "key": "B", "text": "Newton" },
      { "key": "C", "text": "Pascal" },
      { "key": "D", "text": "Watt" }
    ],
    "correctOptionKeys": ["B"],
    "explanation": "1 N = 1 kg·m/s².",
    "difficulty": "easy",
    "topic": "Units and measurement",
    "tags": ["physics"]
  }
]`;

export default function ImportPage() {
  return (
    <RequirePermission anyOf={['questions:manage']}>
      <Import />
    </RequirePermission>
  );
}

function Import() {
  const banks = useOptions<QuestionBank>('banks', '/question-banks');
  const qc = useQueryClient();
  const toast = useToast();
  const [bank, setBank] = useState('');
  const [text, setText] = useState(SAMPLE);
  const [busy, setBusy] = useState(false);
  const [issues, setIssues] = useState<{ path: string; message: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);

  const parsed = useMemo(() => {
    try {
      const v: unknown = JSON.parse(text);
      const arr = Array.isArray(v) ? v : (v as { questions?: unknown[] })?.questions;
      return Array.isArray(arr) ? { ok: true as const, questions: arr } : { ok: false as const, message: 'Expected a JSON array of questions' };
    } catch (e) {
      return { ok: false as const, message: (e as Error).message };
    }
  }, [text]);

  async function submit() {
    if (!parsed.ok || !bank) return;
    setBusy(true);
    setIssues([]);
    setError(null);
    setDone(null);
    try {
      const res = await api.post<{ imported: number }>('/questions/import', { bank, questions: parsed.questions });
      setDone(res.imported);
      toast.success(`${res.imported} questions imported`);
      void qc.invalidateQueries({ queryKey: ['questions'] });
      void qc.invalidateQueries({ queryKey: ['banks'] });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed');
      if (e instanceof ApiError && Array.isArray(e.details)) setIssues((e.details as { path: string; message: string }[]).slice(0, 50));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Question bank" description="Paste up to 500 questions as JSON. Each question is validated before anything is saved." />
      <QuestionTabs />
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card title="Questions JSON">
          <Textarea rows={22} className="font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
          <div className="mt-2 text-xs">
            {parsed.ok ? <span className="text-emerald-700">✓ {parsed.questions.length} questions parsed</span> : <span className="text-red-600">Invalid JSON: {parsed.message}</span>}
          </div>
        </Card>
        <div className="space-y-4">
          <Card title="Import into">
            <div className="space-y-3">
              <Field label="Bank">
                <Select value={bank} onChange={(e) => setBank(e.target.value)}>
                  <option value="">Choose a bank…</option>
                  {banks.data?.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button className="w-full" disabled={!parsed.ok || !bank || parsed.questions.length > 500} loading={busy} onClick={() => void submit()}>
                Import {parsed.ok ? parsed.questions.length : ''} questions
              </Button>
              {done !== null && <Alert tone="green">{done} questions imported. They are pending review unless a status was given.</Alert>}
              {error && <Alert>{error}</Alert>}
              {issues.length > 0 && (
                <ul className="max-h-64 space-y-1 overflow-y-auto text-xs text-red-700">
                  {issues.map((i, n) => (
                    <li key={n}>
                      <code>{i.path}</code>: {i.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
          <Card title="Format">
            <ul className="list-disc space-y-1 pl-4 text-xs text-slate-600">
              <li>
                <code>type</code>: mcq_single, mcq_multiple or true_false
              </li>
              <li>2–8 options with keys A–H; true/false needs exactly 2</li>
              <li>
                <code>correctOptionKeys</code> must reference option keys
              </li>
              <li>Optional: explanation, difficulty, topic, tags, marks, negativeMarks, pyq {'{ examName, year }'}</li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
