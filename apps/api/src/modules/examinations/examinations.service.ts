import { Types } from 'mongoose';
import {
  assertCanWrite,
  canManageCatalog,
  sharedReadScope,
  slugify,
  targetOrganization,
} from '../../core/catalog-scope.js';
import { AppError } from '../../core/errors.js';
import type { AuthContext } from '../../core/express.js';
import { escapeRegex, toSkip } from '../../core/pagination.js';
import { buildPaginationMeta } from '../../core/response.js';
import { toObjectId } from '../../core/tenancy.js';
import { ExamCategoryModel, ExaminationModel } from './examination.models.js';
import type {
  CreateCategoryInput,
  CreateExaminationInput,
  ListCategoriesQuery,
  ListExaminationsQuery,
  UpdateCategoryInput,
  UpdateExaminationInput,
} from './examinations.validators.js';

/**
 * Validates that every id refers to an active examination and returns them as ObjectIds.
 * Used wherever a user picks exam goals (registration, profile, onboarding).
 */
export async function resolveActiveExaminations(
  ids: string[] | undefined,
  field = 'examGoals',
): Promise<Types.ObjectId[]> {
  if (!ids || ids.length === 0) return [];
  const unique = [...new Set(ids)].map((id) => new Types.ObjectId(id));
  const found = await ExaminationModel.countDocuments({ _id: { $in: unique }, isActive: true });
  if (found !== unique.length) {
    throw AppError.validation([{ path: field, message: 'One or more examinations do not exist' }]);
  }
  return unique;
}

/** Same as above, but also checks the caller can see the examinations (tenant scope). */
export async function resolveVisibleExaminations(
  auth: AuthContext,
  ids: string[] | undefined,
  field = 'examinations',
): Promise<Types.ObjectId[]> {
  if (!ids || ids.length === 0) return [];
  const unique = [...new Set(ids)].map((id) => new Types.ObjectId(id));
  const found = await ExaminationModel.countDocuments({ _id: { $in: unique }, ...sharedReadScope(auth) });
  if (found !== unique.length) {
    throw AppError.validation([{ path: field, message: 'One or more examinations do not exist' }]);
  }
  return unique;
}

function activeFilter(auth: AuthContext, includeInactive?: boolean) {
  return includeInactive && canManageCatalog(auth) ? {} : { isActive: true };
}

// ---------------------------------------------------------------- categories

export async function listCategories(auth: AuthContext, query: ListCategoriesQuery) {
  const filter: Record<string, unknown> = {
    ...sharedReadScope(auth),
    ...activeFilter(auth, query.includeInactive),
  };
  if (query.search) filter.name = { $regex: escapeRegex(query.search), $options: 'i' };
  const [items, total] = await Promise.all([
    ExamCategoryModel.find(filter, { __v: 0 })
      .sort({ order: 1, name: 1 })
      .skip(toSkip(query))
      .limit(query.limit)
      .lean(),
    ExamCategoryModel.countDocuments(filter),
  ]);
  return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
}

async function loadCategory(auth: AuthContext, id: string) {
  const cat = await ExamCategoryModel.findOne({ _id: toObjectId(id, 'Exam category'), ...sharedReadScope(auth) });
  if (!cat) throw AppError.notFound('Exam category');
  return cat;
}

export async function getCategory(auth: AuthContext, id: string) {
  const cat = await loadCategory(auth, id);
  if (!cat.isActive && !canManageCatalog(auth)) throw AppError.notFound('Exam category');
  return cat.toObject({ versionKey: false });
}

export async function createCategory(auth: AuthContext, input: CreateCategoryInput) {
  const organization = targetOrganization(auth, input.organization, true);
  const cat = await ExamCategoryModel.create({
    ...input,
    slug: input.slug ?? slugify(input.name),
    organization,
    createdBy: auth.userId,
  });
  return cat.toObject({ versionKey: false });
}

export async function updateCategory(auth: AuthContext, id: string, input: UpdateCategoryInput) {
  const cat = await loadCategory(auth, id);
  assertCanWrite(auth, cat.organization, 'Exam category');
  cat.set(input);
  await cat.save();
  return cat.toObject({ versionKey: false });
}

export async function deleteCategory(auth: AuthContext, id: string) {
  const cat = await loadCategory(auth, id);
  assertCanWrite(auth, cat.organization, 'Exam category');
  if (await ExaminationModel.exists({ category: cat._id })) {
    throw AppError.conflict('Move or delete the examinations in this category first');
  }
  cat.set({ deletedAt: new Date() });
  await cat.save();
  return cat;
}

// ---------------------------------------------------------------- examinations

export async function listExaminations(auth: AuthContext, query: ListExaminationsQuery) {
  const filter: Record<string, unknown> = {
    ...sharedReadScope(auth),
    ...activeFilter(auth, query.includeInactive),
  };
  if (query.category) filter.category = new Types.ObjectId(query.category);
  if (query.search) {
    const rx = { $regex: escapeRegex(query.search), $options: 'i' };
    filter.$and = [{ $or: [{ name: rx }, { shortName: rx }] }];
  }
  const [items, total] = await Promise.all([
    ExaminationModel.find(filter, { __v: 0 })
      .populate('category', 'name slug icon')
      .sort({ name: 1 })
      .skip(toSkip(query))
      .limit(query.limit)
      .lean(),
    ExaminationModel.countDocuments(filter),
  ]);
  return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
}

async function loadExamination(auth: AuthContext, id: string) {
  const exam = await ExaminationModel.findOne({ _id: toObjectId(id, 'Examination'), ...sharedReadScope(auth) });
  if (!exam) throw AppError.notFound('Examination');
  return exam;
}

export async function getExamination(auth: AuthContext, id: string) {
  const exam = await loadExamination(auth, id);
  if (!exam.isActive && !canManageCatalog(auth)) throw AppError.notFound('Examination');
  await exam.populate('category', 'name slug icon');
  return exam.toObject({ versionKey: false });
}

async function assertCategoryUsable(auth: AuthContext, categoryId: string) {
  const exists = await ExamCategoryModel.exists({ _id: new Types.ObjectId(categoryId), ...sharedReadScope(auth) });
  if (!exists) throw AppError.validation([{ path: 'category', message: 'Exam category does not exist' }]);
}

export async function createExamination(auth: AuthContext, input: CreateExaminationInput) {
  await assertCategoryUsable(auth, input.category);
  const organization = targetOrganization(auth, input.organization, true);
  const exam = await ExaminationModel.create({
    ...input,
    slug: input.slug ?? slugify(input.shortName ?? input.name),
    organization,
    createdBy: auth.userId,
  });
  return exam.toObject({ versionKey: false });
}

export async function updateExamination(auth: AuthContext, id: string, input: UpdateExaminationInput) {
  const exam = await loadExamination(auth, id);
  assertCanWrite(auth, exam.organization, 'Examination');
  if (input.category) await assertCategoryUsable(auth, input.category);
  exam.set(input);
  await exam.save();
  return exam.toObject({ versionKey: false });
}

export async function deleteExamination(auth: AuthContext, id: string) {
  const exam = await loadExamination(auth, id);
  assertCanWrite(auth, exam.organization, 'Examination');
  exam.set({ deletedAt: new Date() });
  await exam.save();
  return exam;
}
