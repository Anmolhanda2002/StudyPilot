import { Types } from 'mongoose';
import { AppError } from '../../core/errors.js';
import type { AuthContext } from '../../core/express.js';
import { escapeRegex, toSkip } from '../../core/pagination.js';
import { buildPaginationMeta } from '../../core/response.js';
import { isPlatformScope, orgScope, toObjectId } from '../../core/tenancy.js';
import { ChapterModel, CourseModel, SubjectModel } from '../courses/course.models.js';
import { resolveVisibleExaminations } from '../examinations/examinations.service.js';
import { PERMISSIONS } from '../roles/permissions.constants.js';
import { QuestionBankModel, QuestionModel } from './question.models.js';
import type {
  CreateBankInput,
  CreateQuestionInput,
  ImportQuestionsInput,
  ListBanksQuery,
  ListQuestionsQuery,
  ReviewQuestionInput,
  UpdateBankInput,
  UpdateQuestionInput,
} from './questions.validators.js';

const canReview = (auth: AuthContext) => auth.permissions.has(PERMISSIONS.QUESTIONS_REVIEW);

function writeOrg(auth: AuthContext): Types.ObjectId {
  if (!auth.organizationId) throw AppError.forbidden('No organization assigned to this account');
  return auth.organizationId;
}

/** Banks visible to staff: their own org's banks plus banks other orgs made public. */
function bankReadScope(auth: AuthContext): Record<string, unknown> {
  if (isPlatformScope(auth)) return {};
  return { $or: [{ organization: auth.organizationId }, { visibility: 'public' }] };
}

/** Checks optional catalog references belong to the organization. */
async function assertRefs(
  organization: Types.ObjectId,
  refs: { course?: string | null; subject?: string | null; chapter?: string | null },
) {
  const checks: [string, string | null | undefined, (f: object) => Promise<unknown>][] = [
    ['course', refs.course, (f) => CourseModel.exists(f)],
    ['subject', refs.subject, (f) => SubjectModel.exists(f)],
    ['chapter', refs.chapter, (f) => ChapterModel.exists(f)],
  ];
  for (const [path, id, exists] of checks) {
    if (!id) continue;
    if (!(await exists({ _id: new Types.ObjectId(id), organization }))) {
      throw AppError.validation([{ path, message: `${path} does not exist in this organization` }]);
    }
  }
}

// ===================================================================== banks

async function refreshBankCount(bankId: Types.ObjectId | null | undefined) {
  if (!bankId) return;
  const count = await QuestionModel.countDocuments({ bank: bankId, status: { $ne: 'archived' } });
  await QuestionBankModel.updateOne({ _id: bankId }, { questionCount: count });
}

export async function listBanks(auth: AuthContext, query: ListBanksQuery) {
  const and: Record<string, unknown>[] = [bankReadScope(auth)];
  if (query.search) and.push({ name: { $regex: escapeRegex(query.search), $options: 'i' } });
  if (query.examination) and.push({ examination: new Types.ObjectId(query.examination) });
  if (query.subject) and.push({ subject: new Types.ObjectId(query.subject) });
  // Private banks are visible only to their creator.
  if (!isPlatformScope(auth)) and.push({ $or: [{ visibility: { $ne: 'private' } }, { createdBy: auth.userId }] });
  const filter = { $and: and };
  const [items, total] = await Promise.all([
    QuestionBankModel.find(filter, { __v: 0 })
      .populate('examination', 'name shortName')
      .populate('subject', 'name')
      .sort({ createdAt: -1 })
      .skip(toSkip(query))
      .limit(query.limit)
      .lean(),
    QuestionBankModel.countDocuments(filter),
  ]);
  return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
}

async function loadBank(auth: AuthContext, id: string | Types.ObjectId, write: boolean) {
  const _id = typeof id === 'string' ? toObjectId(id, 'Question bank') : id;
  const bank = await QuestionBankModel.findOne({ $and: [{ _id }, write ? orgScope(auth) : bankReadScope(auth)] });
  if (!bank) throw AppError.notFound('Question bank');
  if (!isPlatformScope(auth) && bank.visibility === 'private' && !bank.createdBy.equals(auth.userId)) {
    throw AppError.notFound('Question bank');
  }
  return bank;
}

export async function getBank(auth: AuthContext, id: string) {
  const bank = await loadBank(auth, id, false);
  const byStatus = await QuestionModel.aggregate<{ _id: string; count: number }>([
    { $match: { bank: bank._id } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
  return {
    ...bank.toObject({ versionKey: false }),
    statusCounts: Object.fromEntries(byStatus.map((r) => [r._id, r.count])),
  };
}

export async function createBank(auth: AuthContext, input: CreateBankInput) {
  const organization = writeOrg(auth);
  await assertRefs(organization, input);
  const [examination] = await resolveVisibleExaminations(auth, input.examination ? [input.examination] : [], 'examination');
  const bank = await QuestionBankModel.create({
    ...input,
    examination: examination ?? null,
    organization,
    createdBy: auth.userId,
  });
  return bank.toObject({ versionKey: false });
}

export async function updateBank(auth: AuthContext, id: string, input: UpdateBankInput) {
  const bank = await loadBank(auth, id, true);
  await assertRefs(bank.organization, input);
  const { examination, ...rest } = input;
  bank.set(rest);
  if (examination !== undefined) {
    const [exam] = await resolveVisibleExaminations(auth, examination ? [examination] : [], 'examination');
    bank.examination = exam ?? null;
  }
  await bank.save();
  return bank.toObject({ versionKey: false });
}

export async function deleteBank(auth: AuthContext, id: string) {
  const bank = await loadBank(auth, id, true);
  const now = new Date();
  await QuestionModel.updateMany({ bank: bank._id }, { deletedAt: now });
  bank.set({ deletedAt: now });
  await bank.save();
  return bank;
}

// ===================================================================== questions

function initialStatus(auth: AuthContext, requested: CreateQuestionInput['status']) {
  if (requested === 'approved' && !canReview(auth)) {
    throw AppError.forbidden('Approving questions requires the questions:review permission');
  }
  return requested ?? (canReview(auth) ? 'approved' : 'pending_review');
}

async function buildQuestionDoc(auth: AuthContext, input: CreateQuestionInput, organization: Types.ObjectId) {
  if (input.bank) await loadBank(auth, input.bank, true);
  await assertRefs(organization, input);
  const status = initialStatus(auth, input.status);
  return {
    ...input,
    examinations: await resolveVisibleExaminations(auth, input.examinations),
    status,
    ...(status === 'approved' ? { reviewedBy: auth.userId, reviewedAt: new Date() } : {}),
    organization,
    createdBy: auth.userId,
  };
}

export async function listQuestions(auth: AuthContext, query: ListQuestionsQuery) {
  // Personal AI-quiz questions (owner set) belong to students and never appear in banks.
  const filter: Record<string, unknown> = { ...orgScope(auth), owner: null };
  if (query.bank) {
    const bank = await loadBank(auth, query.bank, false);
    filter.bank = bank._id;
    // A public bank from another org can be browsed, but only its approved questions.
    if (!isPlatformScope(auth) && !bank.organization.equals(auth.organizationId!)) {
      delete filter.organization;
      filter.status = 'approved';
    }
  }
  if (query.status && filter.status === undefined) filter.status = query.status;
  if (query.difficulty) filter.difficulty = query.difficulty;
  if (query.type) filter.type = query.type;
  if (query.source) filter.source = query.source;
  if (query.examination) filter.examinations = new Types.ObjectId(query.examination);
  if (query.subject) filter.subject = new Types.ObjectId(query.subject);
  if (query.chapter) filter.chapter = new Types.ObjectId(query.chapter);
  if (query.topic) filter.topic = query.topic;
  if (query.year) filter['pyq.year'] = query.year;
  if (query.search) filter.stem = { $regex: escapeRegex(query.search), $options: 'i' };

  const [items, total] = await Promise.all([
    QuestionModel.find(filter, { __v: 0 }).sort({ createdAt: -1 }).skip(toSkip(query)).limit(query.limit).lean(),
    QuestionModel.countDocuments(filter),
  ]);
  return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
}

async function loadQuestion(auth: AuthContext, id: string) {
  const q = await QuestionModel.findOne({ _id: toObjectId(id, 'Question'), owner: null, ...orgScope(auth) });
  if (!q) throw AppError.notFound('Question');
  return q;
}

export async function getQuestion(auth: AuthContext, id: string) {
  return (await loadQuestion(auth, id)).toObject({ versionKey: false });
}

export async function createQuestion(auth: AuthContext, input: CreateQuestionInput) {
  const organization = writeOrg(auth);
  const question = await QuestionModel.create(await buildQuestionDoc(auth, input, organization));
  await refreshBankCount(question.bank);
  return question.toObject({ versionKey: false });
}

export async function importQuestions(auth: AuthContext, input: ImportQuestionsInput) {
  const organization = writeOrg(auth);
  const bank = await loadBank(auth, input.bank, true);
  const docs = [];
  for (const q of input.questions) {
    docs.push(await buildQuestionDoc(auth, { ...q, bank: input.bank, source: q.source ?? 'import' }, organization));
  }
  const created = await QuestionModel.insertMany(docs);
  await refreshBankCount(bank._id);
  return { imported: created.length, bank: bank._id };
}

export async function updateQuestion(auth: AuthContext, id: string, input: UpdateQuestionInput) {
  const question = await loadQuestion(auth, id);
  if (input.status === 'approved' && question.status !== 'approved' && !canReview(auth)) {
    throw AppError.forbidden('Approving questions requires the questions:review permission');
  }
  if (input.bank) await loadBank(auth, input.bank, true);
  await assertRefs(question.organization, input);
  const previousBank = question.bank;
  const { examinations, ...rest } = input;
  question.set(rest);
  if (examinations) question.set('examinations', await resolveVisibleExaminations(auth, examinations));
  // Editing the content of an approved question sends it back for review unless the editor can review.
  const contentChanged = ['stem', 'options', 'correctOptionKeys'].some((k) => k in input);
  if (contentChanged && question.status === 'approved' && !canReview(auth)) question.status = 'pending_review';
  await question.save();
  await Promise.all([refreshBankCount(previousBank), refreshBankCount(question.bank)]);
  return question.toObject({ versionKey: false });
}

export async function reviewQuestion(auth: AuthContext, id: string, input: ReviewQuestionInput) {
  const question = await loadQuestion(auth, id);
  question.status = input.decision;
  question.reviewedBy = auth.userId;
  question.reviewedAt = new Date();
  if (input.notes) question.set('ai.validationNotes', input.notes);
  await question.save();
  await refreshBankCount(question.bank);
  return question.toObject({ versionKey: false });
}

export async function deleteQuestion(auth: AuthContext, id: string) {
  const question = await loadQuestion(auth, id);
  question.set({ deletedAt: new Date() });
  await question.save();
  await refreshBankCount(question.bank);
  return question;
}
