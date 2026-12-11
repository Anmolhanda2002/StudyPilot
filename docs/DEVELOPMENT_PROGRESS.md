# Development progress

_Last updated: 2026-12-03_

## Phase 1: Foundation ✅

- Monorepo (npm workspaces, `apps/*`, `packages/*`), git initialised, editorconfig/prettier.
- `apps/api`: Express 5, strict TypeScript (`noUncheckedIndexedAccess`, `verbatimModuleSyntax`),
  ESLint (no `any`, no `console`), Vitest.
- Zod-validated environment with aggregated, human-readable errors and production safety checks.
- Core: error model, response envelope, Pino logging with redaction, pagination, tenancy helpers.

## Phase 2: Auth, RBAC, data model ✅

- Auth: register, login, refresh rotation with reuse detection, logout, logout-all, me,
  change password, forgot/reset password, lockout, audit trail.
- RBAC: 27 permissions, 4 system roles stored in MongoDB, cached resolution, roles API.
- Organizations (tenant boundary) with default org; users admin API with hierarchy rules;
  audit-log API.
- All 29 required Mongoose models plus Organization and RefreshToken, indexed, with soft delete.
- OpenAPI 3.1 + Swagger UI generated from the validators.
- Seed script (idempotent) for the first super admin.

### Verification

- `npm run typecheck`: clean. `npm run lint`: clean. `npm run build`: OK.
- `npm test`: **59 tests passing** against a real `mongod` 8.2 (mongodb-memory-server):
  auth (22), RBAC/tenant isolation/user management (24), platform/env/models (13).
- Manual smoke test of the compiled server (`node dist/server.js`) against a standalone mongod:
  seed (run twice), register, cookie flags, login, RBAC 403, CSRF guard on cookie refresh,
  rotation and reuse detection, Swagger UI, audit trail. All behaved as expected.

### Known limitations

- Rate limiting is in-memory (single instance) until Redis arrives.
- Two clients refreshing the same token at once: one gets 401 by design. Web/mobile clients must
  single-flight their refresh calls (built into the API client in Phase 7/8).
- Email delivery uses the `log` transport in development; SMTP needs real credentials.
- No email verification flow yet (`emailVerifiedAt` exists on the model).

## Phases 3–10 ✅

| Phase | Delivered |
| --- | --- |
| 3 | Exam categories, examinations, courses, subjects, chapters, materials (publish workflow), progress and bookmarks, question banks and questions (import, review queue), student dashboard |
| 4 | Uploads with magic-byte type detection and quotas; PDF/DOCX/TXT/image extraction with OCR; page-aware chunking; embeddings (local, Gemini, Ollama); vector store (MongoDB or Qdrant); in-process or BullMQ queue; worker process |
| 5 | LLM provider chain (Gemini, Groq, Ollama) with structured output and self-repair; AI tutor with retrieval, citations and SSE streaming; AI quizzes; flashcards with SM-2; document summaries; study planner (deterministic schedule plus AI rationale) |
| 6 | Mock exams (sections, negative marking, server-side timers, auto-submit, rank and percentile, AI suggestions), topic mastery, student/organization/platform/AI-usage analytics |
| 7 | `packages/shared` (types and API client), Next.js student app (27 routes), Next.js admin dashboard (22 routes) |
| 8 | Expo Router mobile app (SecureStore sessions, push registration, uploads, tutor, practice, planner) |
| 9 | Notifications (in-app, push, email) and reminders; plans with atomic usage limits; Razorpay checkout and signed webhooks; Redis-backed rate limiting |
| 10 | OpenAPI covering every route; security review items (see SECURITY.md); Dockerfile and docker-compose; deployment guide |

### Verification (2026-12-03)

- `npm run typecheck` (api, shared, web, admin, mobile): clean. `npm run lint`: clean.
- `npm test`: **131 tests passing**: API 125 (auth, RBAC, platform, catalog, documents, AI
  features, exams and analytics, subscriptions and reminders, Razorpay signatures) and shared client 6.
- `next build` succeeds for web and admin. `expo export --platform android` bundles the mobile app.

### Not yet verified / known gaps

- The web, admin and mobile apps have not been clicked through against a running API (no MongoDB
  on the development machine outside tests). Do an end-to-end pass before release.
- Docker images were written but not built (Docker is not installed on the development machine).
- Razorpay has only been tested with mocked signatures, not real sandbox keys.
- Mobile: push needs a physical device and an EAS project id; tutor answers arrive whole (React
  Native fetch can't read streams); icons and charts are deliberately simple (no extra libraries).
- No automated tests for the client apps yet; no CI pipeline.
- Upload malware scanning, email verification and staff 2FA are not implemented (see SECURITY.md).
