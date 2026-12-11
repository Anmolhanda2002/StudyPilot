# API documentation

The live, authoritative reference is the generated OpenAPI 3.1 document:

- Swagger UI: `GET /api/docs` (enabled by default outside production; `API_DOCS_ENABLED`)
- JSON: `GET /api/docs/openapi.json`

Base path: `/api/v1`.

## Conventions

Success:

```json
{ "success": true, "message": "Operation completed successfully", "data": {}, "meta": {} }
```

Error:

```json
{ "success": false, "message": "Request validation failed",
  "error": { "code": "VALIDATION_ERROR", "details": [{ "location": "body", "path": "password", "message": "..." }], "requestId": "..." } }
```

Lists return `meta.pagination = { page, limit, total, totalPages, hasNextPage, hasPrevPage }`.
Query parameters: `page` (default 1) and `limit` (default 20, max 100).

| Status | Code(s) |
| --- | --- |
| 400 | `BAD_REQUEST` (malformed JSON, invalid reset token) |
| 401 | `UNAUTHORIZED`, `INVALID_CREDENTIALS`, `TOKEN_EXPIRED`, `TOKEN_INVALID`, `TOKEN_REUSED` |
| 403 | `FORBIDDEN`, `ACCOUNT_DISABLED` |
| 404 | `NOT_FOUND` (also returned for resources in another organization) |
| 409 | `CONFLICT` |
| 413 | `PAYLOAD_TOO_LARGE` |
| 422 | `VALIDATION_ERROR` |
| 423 | `ACCOUNT_LOCKED` |
| 429 | `RATE_LIMITED` |
| 500 / 503 | `INTERNAL_ERROR`, `SERVICE_UNAVAILABLE` |

## Authentication flow

| Client | Send on login/refresh | Receives |
| --- | --- | --- |
| Web | nothing extra | `accessToken` in body; refresh token in `asp_rt` cookie (httpOnly, SameSite=Strict, Path=/api/v1/auth) |
| Mobile | `X-Client-Type: mobile` | `accessToken` **and** `refreshToken` in body. Store the refresh token in SecureStore. |

- Call protected routes with `Authorization: Bearer <accessToken>` (15 min default).
- On `401 TOKEN_EXPIRED`, call `POST /auth/refresh`. Web sends `X-Requested-With: XMLHttpRequest`
  and relies on the cookie; mobile sends `{ "refreshToken": "..." }`. Every refresh returns a
  **new** refresh token. Clients must replace the old one and serialise concurrent refreshes
  (single-flight), because replaying a used token revokes the session (`TOKEN_REUSED`).

## Endpoints (Phase 2)

| Method | Path | Auth / permission |
| --- | --- | --- |
| POST | `/auth/register` | public, rate-limited. Always creates a `student` in the default org. |
| POST | `/auth/login` | public, rate-limited, lockout after `MAX_FAILED_LOGINS` |
| POST | `/auth/refresh` | refresh token |
| POST | `/auth/logout` | refresh token (idempotent) |
| POST | `/auth/logout-all` | authenticated |
| GET | `/auth/me` | authenticated. Includes effective `permissions[]` for UI gating. |
| POST | `/auth/change-password` | authenticated; signs out other sessions, returns a fresh session |
| POST | `/auth/forgot-password` | public; always `202` |
| POST | `/auth/reset-password` | one-time token |
| PATCH | `/users/me` | authenticated (profile, language, exam goals, daily goal) |
| GET | `/users` | `users:read` (org-scoped; filters `role,status,search,organization*,sort`) |
| POST | `/users` | `users:manage` (+ `users:assign-admin` for admin roles) |
| GET/PATCH/DELETE | `/users/:id` | `users:read` / `users:manage` |
| GET | `/roles`, `/permissions` | `roles:read` |
| PATCH | `/roles/:key` | `roles:manage` |
| GET | `/organizations`, `/organizations/:id` | `organizations:read` (admins: own org only) |
| POST/PATCH | `/organizations`, `/organizations/:id` | `organizations:manage` |
| GET | `/audit-logs` | `audit-logs:read` (org-scoped; filters `action, actor, resourceType, status, from, to`) |
| GET | `/health`, `/health/ready` | public |

\* `organization` filter is honoured only for super admins.

## Endpoints (Phases 3–10)

Every route below is in the OpenAPI document with its exact request schema. Permissions are
listed where they go beyond "authenticated".

| Area | Routes | Notes |
| --- | --- | --- |
| Catalog | `/exam-categories`, `/examinations`, `/courses`, `/courses/:id/{curriculum,progress,subjects}`, `/subjects/:id[/chapters]`, `/chapters/:id[/materials,/complete]`, `/materials/:id[/bookmark,/complete]`, `/progress/{bookmarks,study-time}` | read: `catalog:read`; write: `catalog:manage`; publishing: `catalog:publish`. Students see published content only |
| Dashboard | `GET /dashboard` | student overview |
| Question bank | `/question-banks`, `/questions`, `/questions/import`, `/questions/:id/review` | `questions:read/manage/review` |
| Documents | `POST /documents` (multipart `file`), `/documents`, `/documents/search`, `/documents/:id[/download,/chunks,/reprocess,/summary]` | `documents:own`; processing is asynchronous (`status` goes pending → processing → completed/failed, plus a notification); duplicates return 409 with `documentId` |
| AI tutor | `/tutor/conversations[/:id]`, `POST /tutor/conversations/:id/messages`, `/tutor/messages/:id/{regenerate,feedback}` | `ai:use`; send `stream: true` or `Accept: text/event-stream` for SSE (`meta`, `delta {text}`, `done`, `error`) |
| Quizzes | `/quizzes`, `/quizzes/:id/attempts`, `/quiz-attempts/:id[/answers,/submit]` | AI-generated quizzes return 202 and finish in the background (`quiz_ready` notification); question bank/PYQ quizzes return 201 |
| Flashcards | `/flashcards`, `/flashcards/{decks,review,stats,generate}`, `/flashcards/:id/review` | SM-2 scheduling; `rating`: easy, medium or difficult |
| Study planner | `/study-plans`, `/study-plans/generate`, `/study-plans/:id/{rebalance,sessions}`, `/study-sessions[/:id/reschedule]` | the schedule is deterministic; AI writes the rationale |
| Mock exams | staff: `/mock-exams/manage[/:id[/analytics]]`, `POST /mock-exams`, `/mock-exams/auto-build`; students: `/mock-exams[/:id[/attempts]]`, `/exam-attempts/:id[/answers,/submit,/result]` | `mock-exams:manage` / `exams:attempt`; timers are enforced server-side and expired attempts auto-submit |
| Analytics | `/analytics/{me,students,students/:id,organization,platform,ai-usage}` | `students:read`, `analytics:org`, `analytics:platform`, `ai-usage:read` |
| Notifications | `/notifications`, `/notifications/{read-all,devices,announcements}`, `/notifications/:id/read` | announcements need `users:manage` |
| Subscriptions | `/subscriptions/{plans,me,me/payments,checkout,confirm,cancel}`; admin: `GET /subscriptions`, `/subscriptions/payments`, `PUT /subscriptions/users/:id` | admin routes need `subscriptions:manage` (super admin) |
| Webhooks | `POST /webhooks/payments/razorpay` | public; HMAC signature over the raw body (`X-Razorpay-Signature`) |

### Plan limits

When a plan limit is reached the API returns `429 RATE_LIMITED` with
`error.details.reason = "PLAN_LIMIT"` (distinct from request-rate limiting). Limits per plan are
in `GET /subscriptions/plans`; current usage is in `GET /subscriptions/me`.

### Payments (Razorpay)

1. `POST /subscriptions/checkout { plan: "pro" }` returns `{ paymentId, order: { id, amount, currency, keyId } }`.
2. Open Razorpay Checkout with `order.id` and `keyId`.
3. `POST /subscriptions/confirm { paymentId, razorpayOrderId, razorpayPaymentId, razorpaySignature }`.
4. The webhook activates the plan as well, so a closed browser tab still upgrades the account.
   Activation is idempotent.

With `PAYMENT_PROVIDER=manual` (development only), step 3 needs only `paymentId`.

## Default role permissions

| Permission | student | instructor | admin | super_admin |
| --- | :-: | :-: | :-: | :-: |
| catalog:read, exams:attempt, documents:own, ai:use, flashcards:own, study-plans:own | ✓ | ✓ | ✓ | ✓ |
| catalog:manage, questions:read/manage/review, mock-exams:manage, students:read, analytics:org | | ✓ | ✓ | ✓ |
| catalog:publish, users:read/manage, roles:read, organizations:read, audit-logs:read, ai-usage:read | | | ✓ | ✓ |
| users:assign-admin, roles:manage, organizations:manage, analytics:platform, ai:configure, subscriptions:manage, settings:manage | | | | ✓ |

Super admins can change non-super-admin role permissions via `PATCH /roles/:key`.
