# Database schema

MongoDB via Mongoose. All 29 required collections exist now, plus `Organization` (tenant
boundary) and `RefreshToken` (sessions). Models for features not built yet are defined so later
phases build on a reviewed schema rather than inventing one.

Conventions:

- `timestamps: true` (createdAt / updatedAt) everywhere; append-only logs keep only createdAt.
- **Soft delete** (`deletedAt`, hidden from all queries unless `{ withDeleted: true }`) on
  user-facing content: User, Organization, ExamCategory, Examination, Course, Subject, Chapter,
  StudyMaterial, Document, Conversation, QuestionBank, Question, Quiz, MockExam, Flashcard,
  StudyPlan.
- **Ownership** via `owner`/`user` plus `organization` on tenant data.
- Money is stored in minor units (`amountMinor`).
- Large text (document content, chunk text) is **not** stored in MongoDB. It lives in object
  storage and in the vector DB payload. `DocumentChunkMetadata` keeps only a 300-char preview.

## ER diagram (core relationships)

```mermaid
erDiagram
  Organization ||--o{ User : "members"
  Role ||--o{ User : "role key"
  User ||--o{ RefreshToken : "sessions"
  User ||--o{ AuditLog : "actor"

  ExamCategory ||--o{ Examination : contains
  Examination }o--o{ Course : "prepares for"
  Course ||--o{ Subject : has
  Subject ||--o{ Chapter : has
  Chapter ||--o{ StudyMaterial : has
  StudyMaterial }o--o| Document : "file"

  User ||--o{ Document : uploads
  Document ||--o{ DocumentChunkMetadata : "chunks (vectors in Qdrant)"
  User ||--o{ Conversation : owns
  Conversation ||--o{ Message : contains
  Message }o--o{ Document : cites

  QuestionBank ||--o{ Question : contains
  Quiz }o--o{ Question : uses
  User ||--o{ Quiz : generates
  Quiz ||--o{ QuizAttempt : attempts
  MockExam }o--o{ Question : "sections"
  MockExam ||--o{ ExamAttempt : attempts
  User ||--o{ ExamAttempt : takes

  User ||--o{ Flashcard : owns
  Flashcard ||--o{ FlashcardReview : reviews
  User ||--o{ StudyPlan : owns
  StudyPlan ||--o{ StudySession : schedules
  User ||--o{ UserProgress : "per course"
  Course ||--o{ UserProgress : tracks

  User ||--o{ Notification : receives
  User ||--o{ Subscription : has
  Subscription ||--o{ Payment : billed
  User ||--o{ AIUsageLog : "AI calls"
```

## Collections

| Module | Model | Purpose | Notable indexes / rules |
| --- | --- | --- | --- |
| organizations | Organization | Tenant | unique `slug`; partial-unique `isDefault:true` (exactly one default org) |
| users | User | Account, profile, learning stats | unique `email`; `{organization, role, createdAt}`; `passwordHash`, reset token, lockout fields are `select:false` |
| roles | Role | Role → permissions | unique `key` (super_admin, admin, instructor, student) |
| roles | Permission | Permission catalogue | unique `key` |
| auth | RefreshToken | Session / rotation chain | unique `tokenHash`; `familyId`; TTL on `expiresAt` |
| audit-logs | AuditLog | Security trail | `{organization, createdAt}`, `{actor, createdAt}`, `{action, createdAt}` |
| examinations | ExamCategory, Examination | Exam catalogue (`organization:null` = platform-wide) | unique `{organization, slug}`; text index on examination |
| courses | Course, Subject, Chapter, StudyMaterial | Learning content | unique slugs within parent; ordering indexes; text indexes |
| documents | Document | Uploaded file metadata, processing status | `{owner, status, createdAt}`; statuses uploaded→pending→processing→completed/failed/deleted |
| documents | DocumentChunkMetadata | Chunk ↔ vector link, page numbers | unique `{document, chunkIndex}`, unique `vectorId` |
| ai-tutor | Conversation, Message | Chat history with citations | `{user, isArchived, lastMessageAt}`, `{conversation, createdAt}` |
| question-bank | QuestionBank, Question | Questions (manual/AI/PYQ) | pre-validate hook: unique option keys, correct keys ⊆ options, exactly one answer for single/true-false; `correctOptionKeys` never sent before submission |
| ai-quizzes | Quiz, QuizAttempt | Generated quizzes and attempts | results computed server-side only |
| mock-exams | MockExam, ExamAttempt | Timed exams with sections | unique `{mockExam, user, attemptNumber}`; server-side `expiresAt` |
| flashcards | Flashcard, FlashcardReview | SM-2 spaced repetition | `{owner, srs.dueAt}` |
| study-planner | StudyPlan, StudySession | Plans and scheduled sessions | `{user, date}` |
| performance | UserProgress | Per (user, course) progress and topic mastery | unique `{user, course}` |
| notifications | Notification | In-app/push/email notifications | `{user, readAt, createdAt}`; TTL 180 days |
| subscriptions | Subscription, Payment | Plans, limits, payments | partial-unique provider ids |
| ai-providers | AIUsageLog | Tokens, cost, latency per LLM call; never prompts | `{organization, createdAt}`, `{provider, model, createdAt}` |
| documents | VectorChunk | Chunk text + embedding when `VECTOR_STORE=mongo` (string `_id` = vectorId) | `{document, chunkIndex}`; queries always filtered by the caller's readable document ids |
| performance | TopicStat | Per (user, topic) mastery, exponentially weighted (alpha 0.3), feeds weak topics and analytics | unique `{user, topic}` |
| subscriptions | UsageCounter | Daily AI request counter per user | unique `{user, day}` (atomic quota); TTL on `expiresAt` |
| notifications | DeviceToken | Expo push tokens per device | unique `token`; `{user}` |

## Relationship notes

- **Vectors** live in Qdrant (`VECTOR_STORE=qdrant`) or the `VectorChunk` collection (default).
  Each vector id equals `DocumentChunkMetadata.vectorId`, and its payload carries the document,
  owner and organization ids. Retrieval always filters by the document ids the caller may read.
- **Questions** are reused across QuestionBanks, Quizzes and MockExams by reference. Personal AI
  quiz questions carry `owner`; organization bank questions don't.
- **Attempts** snapshot `questionOrder` and answers. Scores are computed and stored by the server.
