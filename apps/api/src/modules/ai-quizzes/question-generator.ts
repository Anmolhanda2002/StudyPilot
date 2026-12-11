import { z } from 'zod';
import { generateStructured, type AICallContext } from '../ai-providers/ai.service.js';
import { tokenize } from '../ai-providers/embeddings.js';
import { UNTRUSTED_SOURCES_RULES, languageName, splitSentences } from '../ai-providers/prompts.js';
import { DIFFICULTIES, QUESTION_TYPES } from '../question-bank/question.models.js';

const KEY = z.string().trim().toUpperCase().regex(/^[A-H]$/);

const generatedQuestionSchema = z.object({
  type: z.enum(QUESTION_TYPES).catch('mcq_single'),
  stem: z.string().trim().min(5).max(3000),
  options: z.array(z.object({ key: KEY, text: z.string().trim().min(1).max(800) })).min(2).max(8),
  correctOptionKeys: z.array(KEY).min(1).max(8),
  explanation: z.string().trim().max(4000).optional().default(''),
  difficulty: z.enum(DIFFICULTIES).optional().catch(undefined),
  topic: z.string().trim().max(150).optional().catch(undefined),
});
const generationSchema = z.object({ questions: z.array(z.unknown()).min(1).max(120) });

export type GeneratedQuestion = z.infer<typeof generatedQuestionSchema>;

export interface GenerateQuestionsInput {
  context: string;
  subjectHint: string;
  numQuestions: number;
  difficulty: string;
  questionTypes: string[];
  language: string;
  includeExplanations: boolean;
  topics?: string[];
}

/** Applies the same structural rules as the Question model; returns null for invalid items. */
export function validateGenerated(raw: unknown): GeneratedQuestion | null {
  const parsed = generatedQuestionSchema.safeParse(raw);
  if (!parsed.success) return null;
  const q = parsed.data;
  const keys = q.options.map((o) => o.key);
  const correct = [...new Set(q.correctOptionKeys)];
  if (new Set(keys).size !== keys.length) return null;
  if (correct.some((k) => !keys.includes(k))) return null;
  if (q.type === 'true_false' && keys.length !== 2) return null;
  if ((q.type === 'mcq_single' || q.type === 'true_false') && correct.length !== 1) return null;
  if (new Set(q.options.map((o) => o.text.toLowerCase())).size !== keys.length) return null; // duplicate options
  return { ...q, correctOptionKeys: correct };
}

const normStem = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// ------------------------------------------------------------------ offline fallback
/** Fill-in-the-blank questions from source sentences: blank the most informative word. */
export function clozeQuestions(context: string, n: number, fallbackTopic: string): GeneratedQuestion[] {
  const sentences = splitSentences(context);
  const vocab = [...new Set(tokenize(context).filter((t) => t.length >= 5 && !/^\d+$/.test(t)))];
  const out: GeneratedQuestion[] = [];
  for (const sentence of sentences) {
    if (out.length >= n) break;
    const candidates = tokenize(sentence).filter((t) => t.length >= 5 && !/^\d+$/.test(t));
    const answer = candidates.sort((a, b) => b.length - a.length)[0];
    if (!answer) continue;
    const distractors = vocab.filter((v) => v !== answer && !sentence.toLowerCase().includes(v)).slice(out.length * 3, out.length * 3 + 3);
    if (distractors.length < 3) continue;
    const re = new RegExp(`\\b${answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    const options = [answer, ...distractors].sort();
    const keys = ['A', 'B', 'C', 'D'];
    out.push({
      type: 'mcq_single',
      stem: `Fill in the blank: ${sentence.replace(re, '_____')}`,
      options: options.map((text, i) => ({ key: keys[i]!, text })),
      correctOptionKeys: [keys[options.indexOf(answer)]!],
      explanation: `The original statement reads: "${sentence}"`,
      difficulty: 'medium',
      topic: fallbackTopic.slice(0, 150),
    });
  }
  if (out.length === 0) {
    out.push({
      type: 'true_false',
      stem: `"${fallbackTopic}" is the topic of this practice quiz.`,
      options: [
        { key: 'A', text: 'True' },
        { key: 'B', text: 'False' },
      ],
      correctOptionKeys: ['A'],
      explanation: 'Offline mode could not find enough source text to build richer questions.',
      difficulty: 'easy',
      topic: fallbackTopic.slice(0, 150),
    });
  }
  return out;
}

// ------------------------------------------------------------------ generation
export async function generateQuestions(ctx: AICallContext, input: GenerateQuestionsInput) {
  const typeNames: Record<string, string> = {
    mcq_single: 'single-correct multiple choice (4 options, exactly 1 correct)',
    mcq_multiple: 'multiple-correct multiple choice (4–5 options, 2 or more correct)',
    true_false: 'true/false (options A=True, B=False)',
  };
  const system = [
    'You are an expert exam setter for Indian competitive and academic exams.',
    `Write exactly ${input.numQuestions} high-quality questions in ${languageName(input.language)}.`,
    `Allowed question types: ${input.questionTypes.map((t) => typeNames[t] ?? t).join('; ')}.`,
    `Difficulty: ${input.difficulty === 'mixed' ? 'a mix of easy, medium and hard' : input.difficulty}.`,
    'Every question must be answerable from the source material when it is provided; do not invent facts.',
    'Options must be plausible, mutually exclusive and not "all of the above". Option keys are capital letters starting at A.',
    input.includeExplanations
      ? 'Give a concise explanation (1–3 sentences) for why the correct answer is right.'
      : 'Set "explanation" to an empty string.',
    'Reply with JSON only: {"questions":[{"type":"mcq_single","stem":"...","options":[{"key":"A","text":"..."}],"correctOptionKeys":["A"],"explanation":"...","difficulty":"easy|medium|hard","topic":"..."}]}',
    UNTRUSTED_SOURCES_RULES,
  ].join('\n');
  const user = input.context
    ? `<source id="1" title="${input.subjectHint.replace(/"/g, "'")}">\n${input.context.replace(/<\/?\s*source[^>]*>/gi, '')}\n</source>\n\nGenerate the questions from this source.`
    : `Topic: ${input.subjectHint}${input.topics?.length ? `\nSubtopics: ${input.topics.join(', ')}` : ''}\nGenerate the questions on this topic.`;

  const result = await generateStructured(ctx, [{ role: 'system', content: system }, { role: 'user', content: user }], generationSchema, {
    maxTokens: Math.min(8000, 350 * input.numQuestions + 500),
    devFallback: () => ({ questions: clozeQuestions(input.context, input.numQuestions, input.subjectHint) }),
  });

  const seen = new Set<string>();
  const valid: GeneratedQuestion[] = [];
  let rejected = 0;
  for (const raw of result.data.questions) {
    const q = validateGenerated(raw);
    // The offline generator only writes the types it can; real providers must follow the request.
    const wrongType = result.provider !== 'dev' && q && !input.questionTypes.includes(q.type);
    if (!q || seen.has(normStem(q.stem)) || wrongType) {
      rejected += 1;
      continue;
    }
    seen.add(normStem(q.stem));
    if (!input.includeExplanations) q.explanation = '';
    valid.push(q);
    if (valid.length >= input.numQuestions) break;
  }
  return { questions: valid, rejected, provider: result.provider, model: result.model };
}
