# Architecture

## System overview

```mermaid
flowchart LR
  Web[Next.js web app] -->|HTTPS + Bearer JWT<br/>refresh via httpOnly cookie| API
  Admin[Next.js admin] --> API
  Mobile[Expo app] -->|HTTPS + Bearer JWT<br/>refresh token in SecureStore| API
  API[Express API] --> Mongo[(MongoDB)]
  API --> Storage[(Local disk / S3)]
  API -->|optional| Redis[(Redis: BullMQ + rate limits)]
  API -->|optional| Qdrant[(Qdrant vectors)]
  API --> LLM[Gemini / Groq / Ollama]
  Worker[Worker + scheduler] --> Redis
  Worker --> Mongo
  Worker --> Storage
  Worker --> Qdrant
  Worker --> LLM
  Razorpay -->|signed webhook| API
  Worker -->|push| Expo[Expo push service]
```

All three clients use the same API, auth system and data. Business rules live only in the API.

## API layering

```
src/
  config/env.ts          Zod-validated environment, loaded once at startup
  core/                  Errors, response envelope, logger, pagination, tenancy, mailer
  middleware/            request-id, handle() validation wrapper, sanitize, authenticate,
                         authorize, rate limits, error handler
  db/                    connection, soft-delete plugin, model registry, bootstrap, seed
  docs/openapi*.ts       OpenAPI 3.1 generated from the route validators
  infra/                 storage (local|s3), redis, queue (inline|bullmq)
  jobs/                  job processor registry, scheduler (periodic tasks), reminders
  modules/<module>/
    *.model(s).ts        Mongoose schema + indexes
    *.validators.ts      Zod request schemas (also feed OpenAPI)
    *.service.ts         Business logic; the only layer that touches models
    *.controller.ts      Thin: parse (via handle()) → call service → sendSuccess()
    *.routes.ts          Wiring: authenticate → authorize(permission) → controller
  app.ts                 createApp(): middleware order and router mounting
  server.ts              Process entry: connect, bootstrap, listen, graceful shutdown
  worker.ts              Worker entry: BullMQ consumer + scheduler
```

Modules: auth, users, roles, organizations, audit-logs, examinations, courses, question-bank,
dashboard, documents (ingestion + retrieval), ai-providers, ai-tutor, ai-quizzes, flashcards,
study-planner, mock-exams, performance (grading, topic mastery), analytics, notifications,
subscriptions (plans, usage limits, payments).

Clients:

```
packages/shared   Types + ApiClient (envelope unwrapping, single-flight refresh, SSE streaming)
apps/web          Next.js student app
apps/admin        Next.js admin dashboard
apps/mobile       Expo Router app (SecureStore token store, push registration)
```

## Pluggable infrastructure

Every external dependency has a local fallback, so the whole platform runs (and is tested) with
only MongoDB:

| Concern | Default (no extra infra) | Production option | Switch |
| --- | --- | --- | --- |
| File storage | local disk | S3 / R2 / MinIO | `STORAGE_DRIVER` |
| Jobs | in-process queue with retries | BullMQ on Redis + `worker.ts` | `REDIS_URL` |
| Rate limits | in-memory | Redis store shared by instances | `REDIS_URL` |
| Vectors | MongoDB brute-force cosine | Qdrant | `VECTOR_STORE` |
| Embeddings | local hashing n-grams | Gemini / Ollama | `EMBEDDING_PROVIDER` |
| LLM | deterministic dev fallback (never in production) | Gemini, Groq, Ollama chain | `AI_PROVIDERS` + keys |
| Payments | `manual` (simulated, never in production) | Razorpay | `PAYMENT_PROVIDER` |

## AI pipeline

- **Ingestion** (`documents.processor.ts`): sniff the type from magic bytes, extract (unpdf,
  mammoth, tesseract OCR), chunk per page (chunks never span pages, so citations are exact),
  embed, upsert vectors. Retries with backoff; extraction errors are permanent and notify the user.
- **Retrieval:** the documents a user may read are resolved in MongoDB first and passed as a hard
  filter into the vector search. The vector store never decides authorization.
- **Generation** (`ai.service.ts`): provider fallback chain with timeouts. Structured output is
  validated with Zod, with one self-repair retry per provider. Streaming falls back to the next
  provider only before the first token. Every call is logged to `AIUsageLog` (tokens, latency,
  cost), but prompts are never stored.
- **Prompt injection:** retrieved text goes in escaped `<source>` blocks under system rules that
  treat it as data. Generated questions are validated structurally before use.
- **Deterministic where it matters:** grading, SM-2 flashcard scheduling and study-plan
  scheduling are plain code. AI only writes text (explanations, rationale, suggestions).

## Key decisions

| Decision | Why |
| --- | --- |
| **Express 5** | Native async error propagation, so no `asyncHandler` wrappers. |
| **`handle(schemas, fn)` wrapper** | Validates body/query/params with Zod and passes *typed* parsed input to controllers. No `any`, no unchecked `req.body`. Unknown keys are stripped. |
| **Zod → OpenAPI** | The same schemas validate requests and generate docs, so they cannot drift. |
| **Permissions in code, assignments in DB** | The catalogue is code, because a permission nobody checks is meaningless. Role→permission mapping is stored in MongoDB so super admins can tune it without a deploy. |
| **DB re-check on every request** | `authenticate` reloads role/status/tokenVersion and session revocation, so demotion, disabling, logout and password changes apply immediately. Cost: two indexed lookups per request; acceptable, cacheable in Redis later. |
| **Organizations as tenant boundary** | Every user has an organization; self-registered students join the default org. Staff queries go through `orgScope(auth)`. Cross-tenant ids return 404, not 403, so ids can't be probed. |
| **Opaque refresh tokens, HMAC-hashed** | Rotation and reuse detection need server state anyway. HMAC with `JWT_REFRESH_SECRET` means a DB leak alone can't be used to look up tokens. |
| **Web: cookie. Mobile: SecureStore** | Browsers never see the refresh token in JS (XSS-resistant); mobile has no cookie jar but has hardware-backed storage. |
| **Soft delete + anonymise users** | Keeps attempts/analytics referentially intact while removing personal data and freeing the email. |
| **npm workspaces** | pnpm could not be installed on the dev machine; the layout stays pnpm-compatible. |
| **One shared package** | `@asp/shared` ships TypeScript source (no build step); Next.js transpiles it and Metro resolves it. Types mirror the Mongoose models. |
| **Plans in code, limits copied to subscriptions** | Pricing changes ship with a deploy; a paid period keeps the limits it was bought with. |
| **Atomic usage counters** | The daily AI quota uses a unique-index upsert, so concurrent requests can't exceed the limit. |

## Request lifecycle

1. `requestId`: accepts a well-formed `X-Request-Id` or generates one, echoes it back.
2. `pino-http` structured access log (auth headers and cookies redacted).
3. `helmet`, `cors` (allow-list), JSON body limit 1 MB, cookie parser.
4. `sanitizeInput` strips `$`-prefixed and dotted keys.
5. Global rate limiter; stricter limiter on credential endpoints.
6. Router: `authenticate` → `authorize(...)` → `handle()` validation → service.
7. `errorHandler` maps `AppError`, Zod, Mongoose cast/validation and duplicate-key errors to the
   standard envelope. Unknown errors become a generic 500 with the request id.

## Scaling notes

- The API is stateless apart from the in-process role cache (30 s TTL). With `REDIS_URL` set,
  rate limits are shared across instances and jobs go to BullMQ, consumed by `worker.ts`.
- Exactly one process runs the scheduler: the API when there is no Redis, otherwise the worker
  (`RUN_SCHEDULER=false` on extra worker replicas). Tasks are idempotent, so an accidental
  double run is harmless.
- MongoDB vector search is brute force (fine up to roughly 100k chunks per tenant); use Qdrant
  beyond that.
- See [DEPLOYMENT.md](DEPLOYMENT.md).
