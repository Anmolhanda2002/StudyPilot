import { Types } from 'mongoose';
import {
  assertCanWrite,
  canPublish,
  canSeeDrafts,
  courseReadScope,
  slugify,
  targetOrganization,
} from '../../core/catalog-scope.js';
import { AppError } from '../../core/errors.js';
import type { AuthContext } from '../../core/express.js';
import { escapeRegex, parseSort, toSkip } from '../../core/pagination.js';
import { buildPaginationMeta } from '../../core/response.js';
import { toObjectId } from '../../core/tenancy.js';
import { DocumentModel } from '../documents/document.models.js';
import { resolveVisibleExaminations } from '../examinations/examinations.service.js';
import { recordStudyActivity } from '../performance/learning-stats.service.js';
import { UserProgressModel } from '../performance/user-progress.model.js';
import { UserModel } from '../users/user.model.js';
import { ChapterModel, CourseModel, StudyMaterialModel, SubjectModel } from './course.models.js';
import type {
  CreateChapterInput,
  CreateCourseInput,
  CreateMaterialInput,
  CreateSubjectInput,
  ListCoursesQuery,
  StudyTimeInput,
  UpdateChapterInput,
  UpdateCourseInput,
  UpdateMaterialInput,
  UpdateSubjectInput,
} from './courses.validators.js';

type Status = 'draft' | 'published' | 'archived';

function assertCanSetStatus(auth: AuthContext, status: Status | undefined, current: Status = 'draft') {
  if (status === undefined || status === current) return;
  if (status !== 'draft' && !canPublish(auth)) {
    throw AppError.forbidden('Publishing or archiving requires the catalog:publish permission');
  }
  if (current !== 'draft' && status === 'draft' && !canPublish(auth)) {
    throw AppError.forbidden('Unpublishing requires the catalog:publish permission');
  }
}

async function resolveInstructors(ids: string[] | undefined, organization: Types.ObjectId) {
  if (!ids || ids.length === 0) return [];
  const unique = [...new Set(ids)].map((id) => new Types.ObjectId(id));
  const found = await UserModel.countDocuments({
    _id: { $in: unique },
    organization,
    role: { $in: ['instructor', 'admin'] },
  });
  if (found !== unique.length) {
    throw AppError.validation([{ path: 'instructors', message: 'Instructors must be staff in the same organization' }]);
  }
  return unique;
}

// ===================================================================== courses

export async function listCourses(auth: AuthContext, query: ListCoursesQuery) {
  const and: Record<string, unknown>[] = [courseReadScope(auth)];
  if (query.search) {
    const rx = { $regex: escapeRegex(query.search), $options: 'i' };
    and.push({ $or: [{ title: rx }, { tags: rx }] });
  }
  if (query.examination) and.push({ examinations: new Types.ObjectId(query.examination) });
  if (query.level) and.push({ level: query.level });
  if (query.status) and.push({ status: query.status });
  if (query.mine) and.push({ $or: [{ createdBy: auth.userId }, { instructors: auth.userId }] });
  const filter = { $and: and };
  const sort = parseSort(
    query.sort,
    ['title', 'createdAt', 'publishedAt'] as const,
    { publishedAt: -1, createdAt: -1 },
  );

  const [items, total] = await Promise.all([
    CourseModel.find(filter, { __v: 0 })
      .populate('examinations', 'name shortName slug')
      .populate('instructors', 'name avatarUrl')
      .sort(sort)
      .skip(toSkip(query))
      .limit(query.limit)
      .lean(),
    CourseModel.countDocuments(filter),
  ]);
  return { items, meta: buildPaginationMeta(query.page, query.limit, total) };
}

/** Loads a course the caller may read, or 404. */
export async function loadVisibleCourse(auth: AuthContext, id: string | Types.ObjectId) {
  const _id = typeof id === 'string' ? toObjectId(id, 'Course') : id;
  const course = await CourseModel.findOne({ $and: [{ _id }, courseReadScope(auth)] });
  if (!course) throw AppError.notFound('Course');
  return course;
}

async function loadWritableCourse(auth: AuthContext, id: string | Types.ObjectId) {
  const course = await loadVisibleCourse(auth, id);
  assertCanWrite(auth, course.organization, 'Course');
  return course;
}

export async function getCourse(auth: AuthContext, id: string) {
  const course = await loadVisibleCourse(auth, id);
  await course.populate([
    { path: 'examinations', select: 'name shortName slug' },
    { path: 'instructors', select: 'name avatarUrl' },
  ]);
  const [subjectCount, chapterCount] = await Promise.all([
    SubjectModel.countDocuments({ course: course._id }),
    ChapterModel.countDocuments({
      course: course._id,
      ...(canSeeDrafts(auth, course.organization) ? {} : { status: 'published' }),
    }),
  ]);
  return { ...course.toObject({ versionKey: false }), subjectCount, chapterCount };
}

export async function createCourse(auth: AuthContext, input: CreateCourseInput) {
  const organization = targetOrganization(auth, input.organization, false)!;
  const course = await CourseModel.create({
    ...input,
    slug: input.slug ?? slugify(input.title),
    examinations: await resolveVisibleExaminations(auth, input.examinations),
    instructors: await resolveInstructors(input.instructors, organization),
    organization,
    status: 'draft',
    createdBy: auth.userId,
  });
  return course.toObject({ versionKey: false });
}

export async function updateCourse(auth: AuthContext, id: string, input: UpdateCourseInput) {
  const course = await loadWritableCourse(auth, id);
  assertCanSetStatus(auth, input.status, course.status as Status);
  const { examinations, instructors, ...rest } = input;
  course.set(rest);
  if (examinations) course.set('examinations', await resolveVisibleExaminations(auth, examinations));
  if (instructors) course.set('instructors', await resolveInstructors(instructors, course.organization));
  if (input.status === 'published' && !course.publishedAt) course.publishedAt = new Date();
  await course.save();
  return course.toObject({ versionKey: false });
}

export async function deleteCourse(auth: AuthContext, id: string) {
  const course = await loadWritableCourse(auth, id);
  const now = new Date();
  await Promise.all([
    SubjectModel.updateMany({ course: course._id }, { deletedAt: now }),
    ChapterModel.updateMany({ course: course._id }, { deletedAt: now }),
    StudyMaterialModel.updateMany({ course: course._id }, { deletedAt: now }),
  ]);
  course.set({ deletedAt: now });
  await course.save();
  return course;
}

/**
 * The full course tree (subjects → chapters → materials) plus the caller's progress.
 * Students only see published chapters and materials. Note bodies are omitted here;
 * fetch a single material to read it.
 */
export async function getCurriculum(auth: AuthContext, courseId: string) {
  const course = await loadVisibleCourse(auth, courseId);
  const drafts = canSeeDrafts(auth, course.organization);
  const statusFilter = drafts ? {} : { status: 'published' };

  const [subjects, chapters, materials, progress] = await Promise.all([
    SubjectModel.find({ course: course._id }, { __v: 0 }).sort({ order: 1, name: 1 }).lean(),
    ChapterModel.find({ course: course._id, ...statusFilter }, { __v: 0 }).sort({ order: 1, title: 1 }).lean(),
    StudyMaterialModel.find({ course: course._id, ...statusFilter }, { content: 0, __v: 0 })
      .sort({ order: 1, title: 1 })
      .lean(),
    UserProgressModel.findOne({ user: auth.userId, course: course._id }).lean(),
  ]);

  const completed = new Set((progress?.completedChapters ?? []).map(String));
  const completedMaterials = new Set((progress?.completedMaterials ?? []).map(String));
  const bookmarked = new Set((progress?.bookmarkedMaterials ?? []).map(String));

  const tree = subjects.map((s) => ({
    ...s,
    chapters: chapters
      .filter((c) => c.subject.equals(s._id))
      .map((c) => ({
        ...c,
        completed: completed.has(String(c._id)),
        materials: materials
          .filter((m) => m.chapter.equals(c._id))
          .map((m) => ({
            ...m,
            completed: completedMaterials.has(String(m._id)),
            bookmarked: bookmarked.has(String(m._id)),
          })),
      })),
  }));

  return {
    course: { _id: course._id, title: course.title, slug: course.slug, status: course.status },
    subjects: tree,
    progress: {
      progressPercent: progress?.progressPercent ?? 0,
      completedChapters: completed.size,
      totalChapters: chapters.filter((c) => c.status === 'published').length,
      lastChapter: progress?.lastChapter ?? null,
      studyMinutes: progress?.studyMinutes ?? 0,
    },
  };
}

// ===================================================================== subjects

export async function listSubjects(auth: AuthContext, courseId: string) {
  const course = await loadVisibleCourse(auth, courseId);
  return SubjectModel.find({ course: course._id }, { __v: 0 }).sort({ order: 1, name: 1 }).lean();
}

export async function createSubject(auth: AuthContext, courseId: string, input: CreateSubjectInput) {
  const course = await loadWritableCourse(auth, courseId);
  const subject = await SubjectModel.create({
    ...input,
    slug: input.slug ?? slugify(input.name),
    course: course._id,
    organization: course.organization,
    createdBy: auth.userId,
  });
  return subject.toObject({ versionKey: false });
}

async function loadSubject(auth: AuthContext, id: string, write: boolean) {
  const subject = await SubjectModel.findById(toObjectId(id, 'Subject'));
  if (!subject) throw AppError.notFound('Subject');
  const course = await (write ? loadWritableCourse : loadVisibleCourse)(auth, subject.course).catch(() => {
    throw AppError.notFound('Subject');
  });
  return { subject, course };
}

export async function getSubject(auth: AuthContext, id: string) {
  const { subject } = await loadSubject(auth, id, false);
  return subject.toObject({ versionKey: false });
}

export async function updateSubject(auth: AuthContext, id: string, input: UpdateSubjectInput) {
  const { subject } = await loadSubject(auth, id, true);
  subject.set(input);
  await subject.save();
  return subject.toObject({ versionKey: false });
}

export async function deleteSubject(auth: AuthContext, id: string) {
  const { subject } = await loadSubject(auth, id, true);
  const now = new Date();
  await Promise.all([
    ChapterModel.updateMany({ subject: subject._id }, { deletedAt: now }),
    StudyMaterialModel.updateMany({ subject: subject._id }, { deletedAt: now }),
  ]);
  subject.set({ deletedAt: now });
  await subject.save();
  return subject;
}

// ===================================================================== chapters

export async function listChapters(auth: AuthContext, subjectId: string) {
  const { subject, course } = await loadSubject(auth, subjectId, false);
  const filter = canSeeDrafts(auth, course.organization) ? {} : { status: 'published' };
  return ChapterModel.find({ subject: subject._id, ...filter }, { __v: 0 }).sort({ order: 1, title: 1 }).lean();
}

export async function createChapter(auth: AuthContext, subjectId: string, input: CreateChapterInput) {
  const { subject, course } = await loadSubject(auth, subjectId, true);
  assertCanSetStatus(auth, input.status);
  const chapter = await ChapterModel.create({
    ...input,
    slug: input.slug ?? slugify(input.title),
    course: course._id,
    subject: subject._id,
    organization: course.organization,
    createdBy: auth.userId,
  });
  return chapter.toObject({ versionKey: false });
}

async function loadChapter(auth: AuthContext, id: string, write: boolean) {
  const chapter = await ChapterModel.findById(toObjectId(id, 'Chapter'));
  if (!chapter) throw AppError.notFound('Chapter');
  const course = await (write ? loadWritableCourse : loadVisibleCourse)(auth, chapter.course).catch(() => {
    throw AppError.notFound('Chapter');
  });
  if (!write && chapter.status !== 'published' && !canSeeDrafts(auth, course.organization)) {
    throw AppError.notFound('Chapter');
  }
  return { chapter, course };
}

export async function getChapter(auth: AuthContext, id: string) {
  const { chapter, course } = await loadChapter(auth, id, false);
  const filter = canSeeDrafts(auth, course.organization) ? {} : { status: 'published' };
  const materials = await StudyMaterialModel.find({ chapter: chapter._id, ...filter }, { content: 0, __v: 0 })
    .sort({ order: 1 })
    .lean();
  // Opening a chapter counts as "continue where you left off".
  await UserProgressModel.updateOne(
    { user: auth.userId, course: course._id },
    {
      $set: { lastChapter: chapter._id, lastAccessedAt: new Date() },
      $setOnInsert: { organization: auth.organizationId ?? course.organization },
    },
    { upsert: true },
  );
  return { ...chapter.toObject({ versionKey: false }), materials };
}

export async function updateChapter(auth: AuthContext, id: string, input: UpdateChapterInput) {
  const { chapter } = await loadChapter(auth, id, true);
  assertCanSetStatus(auth, input.status, chapter.status as Status);
  chapter.set(input);
  await chapter.save();
  return chapter.toObject({ versionKey: false });
}

export async function deleteChapter(auth: AuthContext, id: string) {
  const { chapter } = await loadChapter(auth, id, true);
  const now = new Date();
  await StudyMaterialModel.updateMany({ chapter: chapter._id }, { deletedAt: now });
  chapter.set({ deletedAt: now });
  await chapter.save();
  return chapter;
}

// ===================================================================== materials

async function assertDocumentUsable(documentId: string | undefined, organization: Types.ObjectId) {
  if (!documentId) return null;
  const doc = await DocumentModel.exists({ _id: new Types.ObjectId(documentId), organization });
  if (!doc) throw AppError.validation([{ path: 'document', message: 'Document does not exist in this organization' }]);
  return new Types.ObjectId(documentId);
}

export async function listMaterials(auth: AuthContext, chapterId: string) {
  const { chapter, course } = await loadChapter(auth, chapterId, false);
  const filter = canSeeDrafts(auth, course.organization) ? {} : { status: 'published' };
  return StudyMaterialModel.find({ chapter: chapter._id, ...filter }, { content: 0, __v: 0 }).sort({ order: 1 }).lean();
}

export async function createMaterial(auth: AuthContext, chapterId: string, input: CreateMaterialInput) {
  const { chapter, course } = await loadChapter(auth, chapterId, true);
  assertCanSetStatus(auth, input.status);
  const material = await StudyMaterialModel.create({
    ...input,
    document: await assertDocumentUsable(input.document, course.organization),
    course: course._id,
    subject: chapter.subject,
    chapter: chapter._id,
    organization: course.organization,
    createdBy: auth.userId,
  });
  return material.toObject({ versionKey: false });
}

async function loadMaterial(auth: AuthContext, id: string, write: boolean) {
  const material = await StudyMaterialModel.findById(toObjectId(id, 'Study material'));
  if (!material) throw AppError.notFound('Study material');
  const course = await (write ? loadWritableCourse : loadVisibleCourse)(auth, material.course).catch(() => {
    throw AppError.notFound('Study material');
  });
  if (!write && material.status !== 'published' && !canSeeDrafts(auth, course.organization)) {
    throw AppError.notFound('Study material');
  }
  return { material, course };
}

export async function getMaterial(auth: AuthContext, id: string) {
  const { material } = await loadMaterial(auth, id, false);
  await material.populate('document', 'title mimeType sizeBytes status pageCount');
  return material.toObject({ versionKey: false });
}

export async function updateMaterial(auth: AuthContext, id: string, input: UpdateMaterialInput) {
  const { material, course } = await loadMaterial(auth, id, true);
  assertCanSetStatus(auth, input.status, material.status as Status);
  const { document, ...rest } = input;
  material.set(rest);
  if (document) material.document = await assertDocumentUsable(document, course.organization);
  await material.save();
  return material.toObject({ versionKey: false });
}

export async function deleteMaterial(auth: AuthContext, id: string) {
  const { material } = await loadMaterial(auth, id, true);
  material.set({ deletedAt: new Date() });
  await material.save();
  return material;
}

// ===================================================================== progress

async function recomputeProgress(userId: Types.ObjectId, courseId: Types.ObjectId) {
  const [progress, totalChapters] = await Promise.all([
    UserProgressModel.findOne({ user: userId, course: courseId }),
    ChapterModel.countDocuments({ course: courseId, status: 'published' }),
  ]);
  if (!progress) return null;
  const published = await ChapterModel.find(
    { _id: { $in: progress.completedChapters }, status: 'published' },
    { _id: 1 },
  ).lean();
  progress.progressPercent = totalChapters === 0 ? 0 : Math.round((published.length / totalChapters) * 100);
  await progress.save();
  return progress.toObject({ versionKey: false });
}

function progressUpsert(auth: AuthContext, courseOrg: Types.ObjectId) {
  return { organization: auth.organizationId ?? courseOrg };
}

export async function setChapterCompletion(auth: AuthContext, chapterId: string, completed: boolean) {
  const { chapter, course } = await loadChapter(auth, chapterId, false);
  await UserProgressModel.updateOne(
    { user: auth.userId, course: course._id },
    {
      ...(completed
        ? { $addToSet: { completedChapters: chapter._id } }
        : { $pull: { completedChapters: chapter._id } }),
      $set: { lastChapter: chapter._id, lastAccessedAt: new Date() },
      $setOnInsert: progressUpsert(auth, course.organization),
    },
    { upsert: true },
  );
  return recomputeProgress(auth.userId, course._id);
}

export async function setMaterialFlag(
  auth: AuthContext,
  materialId: string,
  flag: 'completedMaterials' | 'bookmarkedMaterials',
  on: boolean,
) {
  const { material, course } = await loadMaterial(auth, materialId, false);
  await UserProgressModel.updateOne(
    { user: auth.userId, course: course._id },
    {
      ...(on ? { $addToSet: { [flag]: material._id } } : { $pull: { [flag]: material._id } }),
      $set: { lastAccessedAt: new Date() },
      $setOnInsert: progressUpsert(auth, course.organization),
    },
    { upsert: true },
  );
  return recomputeProgress(auth.userId, course._id);
}

export async function getCourseProgress(auth: AuthContext, courseId: string) {
  const course = await loadVisibleCourse(auth, courseId);
  const progress = await UserProgressModel.findOne({ user: auth.userId, course: course._id }, { __v: 0 }).lean();
  return (
    progress ?? {
      course: course._id,
      completedChapters: [],
      completedMaterials: [],
      bookmarkedMaterials: [],
      progressPercent: 0,
      studyMinutes: 0,
      lastChapter: null,
      lastAccessedAt: null,
      topicMastery: [],
    }
  );
}

export async function logStudyTime(auth: AuthContext, input: StudyTimeInput) {
  if (input.course) {
    const course = await loadVisibleCourse(auth, input.course);
    await UserProgressModel.updateOne(
      { user: auth.userId, course: course._id },
      {
        $inc: { studyMinutes: input.minutes },
        $set: { lastAccessedAt: new Date(), ...(input.chapter ? { lastChapter: new Types.ObjectId(input.chapter) } : {}) },
        $setOnInsert: progressUpsert(auth, course.organization),
      },
      { upsert: true },
    );
  }
  await recordStudyActivity(auth.userId, input.minutes);
  const user = await UserModel.findById(auth.userId, { learningStats: 1 }).lean();
  return user?.learningStats ?? null;
}

export async function listBookmarks(auth: AuthContext) {
  const rows = await UserProgressModel.find({ user: auth.userId, 'bookmarkedMaterials.0': { $exists: true } }, {
    bookmarkedMaterials: 1,
  }).lean();
  const ids = rows.flatMap((r) => r.bookmarkedMaterials);
  if (ids.length === 0) return [];
  return StudyMaterialModel.find({ _id: { $in: ids }, status: 'published' }, { content: 0, __v: 0 })
    .populate('course', 'title slug')
    .populate('chapter', 'title')
    .lean();
}

// ===================================================================== AI context

/**
 * Study text for a chapter or subject (published notes + topic lists), used as source material
 * for quiz/flashcard generation. Respects the same visibility rules as reading the content.
 */
export async function getStudyText(
  auth: AuthContext,
  ref: { chapter?: string; subject?: string },
  maxChars = 20_000,
): Promise<{ title: string; text: string; topics: string[]; subject: Types.ObjectId | null; course: Types.ObjectId }> {
  let chapters: { _id: Types.ObjectId; title: string; topics?: string[] | null; description?: string | null }[];
  let title: string;
  let subjectId: Types.ObjectId | null;
  let courseId: Types.ObjectId;
  if (ref.chapter) {
    const { chapter, course } = await loadChapter(auth, ref.chapter, false);
    chapters = [chapter];
    title = chapter.title;
    subjectId = chapter.subject;
    courseId = course._id;
  } else if (ref.subject) {
    const { subject, course } = await loadSubject(auth, ref.subject, false);
    const filter = canSeeDrafts(auth, course.organization) ? {} : { status: 'published' };
    chapters = await ChapterModel.find({ subject: subject._id, ...filter }, { title: 1, topics: 1, description: 1 })
      .sort({ order: 1 })
      .lean();
    title = subject.name;
    subjectId = subject._id;
    courseId = course._id;
  } else {
    throw AppError.badRequest('chapter or subject is required');
  }
  const materials = await StudyMaterialModel.find(
    { chapter: { $in: chapters.map((c) => c._id) }, type: 'note', status: 'published' },
    { title: 1, content: 1, chapter: 1 },
  )
    .sort({ order: 1 })
    .lean();
  let text = '';
  for (const c of chapters) {
    text += `## ${c.title}\n${c.description ?? ''}\n`;
    for (const m of materials.filter((x) => x.chapter.equals(c._id))) {
      if (text.length > maxChars) break;
      text += `### ${m.title}\n${m.content ?? ''}\n\n`;
    }
  }
  const topics = [...new Set(chapters.flatMap((c) => c.topics ?? []))];
  return { title, text: text.slice(0, maxChars), topics, subject: subjectId, course: courseId };
}
