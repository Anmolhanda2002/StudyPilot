<div align="center">

<img src="docs/assets/banner.svg" alt="StudyPilot: AI-powered study and exam preparation platform" width="100%"/>

# StudyPilot: AI Study & Exam Preparation Platform

**One platform for exam aspirants and the institutes that teach them: an AI tutor that cites your own notes, AI-generated quizzes and flashcards, full-length mock exams with rank and percentile, a day-by-day study planner and analytics. It ships as a student web app, an admin dashboard and an Android/iOS app, all on one API.**

![Node.js](https://img.shields.io/badge/Node.js-20.11+-339933?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_8-47A248?logo=mongodb&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Expo](https://img.shields.io/badge/Expo-58-000020?logo=expo&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white)
![Zod](https://img.shields.io/badge/Zod-4-3E67B1?logo=zod&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-BullMQ-DC382D?logo=redis&logoColor=white)
![Gemini](https://img.shields.io/badge/AI-Gemini_·_Groq_·_Ollama-8E75B2)
![Razorpay](https://img.shields.io/badge/Payments-Razorpay-0C2451?logo=razorpay&logoColor=white)

[Demo](#-demo) · [Features](#-features) · [Screenshots](#-screenshots) · [Architecture](#-architecture) · [Quick start](#-quick-start) · [Environment](#-environment-variables) · [API](#-api-reference) · [Testing](#-testing)

</div>

---

## 🎬 Demo

<table>
<tr>
<td width="50%" align="center"><b>🎓 Student app</b><br/><img src="docs/assets/demo-student.gif" alt="Student app tour" width="100%"/></td>
<td width="50%" align="center"><b>🛠️ Admin dashboard</b><br/><img src="docs/assets/demo-admin.gif" alt="Admin dashboard tour" width="100%"/></td>
</tr>
<tr>
<td colspan="2" align="center"><b>📝 Taking a mock exam: server timer, question palette, mark for review, instant rank</b><br/><img src="docs/assets/demo-exam.gif" alt="Taking a mock exam" width="75%"/></td>
</tr>
</table>

<sub>All recordings come from the real app running locally with demo data and **no AI key**: the tutor and quiz text you see is the platform's offline development fallback, not a real model.</sub>

## 📑 Table of contents

- [About](#-about)
- [Features](#-features)
- [Screenshots](#-screenshots)
- [Tech stack](#-tech-stack)
- [Architecture](#-architecture)
- [How the AI works](#-how-the-ai-works)
- [Project structure](#-project-structure)
- [Quick start](#-quick-start)
- [Environment variables](#-environment-variables)
- [What works without API keys](#-what-works-without-api-keys)
- [Scripts](#-scripts)
- [API reference](#-api-reference)
- [Roles and permissions](#-roles-and-permissions)
- [Testing](#-testing)
- [Security](#-security)
- [Deployment](#-deployment)
- [Troubleshooting](#-troubleshooting)
- [Documentation](#-documentation)

## 💡 About

Students preparing for competitive exams such as **JEE, NEET and UPSC** juggle PDFs, coaching notes, question banks and mock tests across many apps. StudyPilot puts them in one place and adds AI on top of the student's own material:

- **Learn:** structured courses (subjects → chapters → notes, videos and documents) with progress tracking.
- **Ask:** an AI tutor that answers from the student's uploaded notes and cites the exact page.
- **Practise:** AI quizzes from any document, chapter, topic or previous-year questions; spaced-repetition flashcards.
- **Test:** full-length mock exams with negative marking, server-side timers, auto-submit, rank, percentile and topic-wise analysis.
- **Plan:** a deterministic day-by-day study schedule up to the exam date, with AI-written rationale and weak-topic revision.

Institutes get an **admin dashboard** to build the catalog, run a question bank with a review queue, publish mock exams, track every student, and watch AI usage and cost. Everything is multi-tenant (organizations), role-based (27 permissions, 4 roles) and available in **English, Hindi and Punjabi**.

> **Status:** all 10 planned phases are implemented. The API has 128 integration tests and the shared client has 6, all passing (see [Testing](#-testing)). All five workspaces typecheck (builds are recorded in the progress log). The web and admin apps were exercised end to end against a live API to produce the screenshots here; the mobile app has not been run on a device in this pass. Progress log: [docs/DEVELOPMENT_PROGRESS.md](docs/DEVELOPMENT_PROGRESS.md).

## ✨ Features

<table>
<tr>
<td width="50%" valign="top">

### 🎓 For students
- **Dashboard:** streak, today's plan, accuracy, flashcards due, weak topics, upcoming exam dates
- **Courses:** subjects, chapters, notes, videos and downloadable documents, with completion tracking
- **Documents:** upload PDF, DOCX, TXT or images (OCR for scans), semantic search, AI summary
- **AI tutor:** chat over your documents or a course, **page-level citations**, streamed answers, regenerate and feedback, beginner or simple-English modes
- **AI quizzes:** from a document, chapter, topic, pasted text, PYQs or a question bank; timed, negative marking, explanations
- **Flashcards:** AI-generated or manual decks, **SM-2 spaced repetition**, review stats
- **Study planner:** schedule built from exam date, daily hours, subject priorities and weak topics; rebalance and reschedule
- **Mock exams:** sections, +4/−1 marking, server-side timer, auto-submit, question palette, mark for review, **rank, percentile**, topic-wise analysis, AI suggestions
- **Analytics:** accuracy trends, study time, topic mastery, strengths and weaknesses
- **Notifications:** in-app, push and email reminders
- **Subscription:** Free and Pro (₹299 / 30 days) via Razorpay

</td>
<td width="50%" valign="top">

### 🛠️ For admins and instructors
- **Overview:** sign-ups, active students, quiz attempts, documents, AI requests and cost, weakest topics
- **Students:** streaks, accuracy, per-student strengths, weaknesses and recommendations
- **Catalog:** exam categories, examinations (pattern, dates, languages), courses with a curriculum builder and publish workflow
- **Question bank:** banks, MCQ single/multiple and true/false, PYQ tags, **bulk JSON import (500 at a time)**, review queue
- **Mock exams:** manual builder or **auto-build** from banks by difficulty, per-exam analytics
- **AI usage:** requests, tokens, latency and estimated cost by feature, provider and user (prompts are never stored)
- **Users, roles and permissions:** RBAC editor, organizations as tenants
- **Subscriptions and payments**, **announcements** (in-app, push and email), **audit logs**

### 📱 Mobile (Expo)
- Tabs for Home, Study, Practice, Tutor and Profile
- Refresh token kept in the OS keychain/keystore (SecureStore)
- Push notifications, document upload, tutor, quizzes, flashcards, exams and planner

</td>
</tr>
</table>

## 📸 Screenshots

> Captured from the running apps with seeded demo data: a JEE Main catalog, a physics PYQ bank, one mock exam taken by four students, and one uploaded set of notes.

### 🎓 Student web app

<table>
<tr>
<td width="50%"><b>Dashboard</b><br/><img src="docs/assets/screenshots/student-dashboard.png" alt="Student dashboard"/></td>
<td width="50%"><b>AI tutor with cited sources</b><br/><img src="docs/assets/screenshots/tutor-chat.png" alt="AI tutor"/></td>
</tr>
<tr>
<td><b>Course curriculum and progress</b><br/><img src="docs/assets/screenshots/course-detail.png" alt="Course"/></td>
<td><b>Document with AI summary</b><br/><img src="docs/assets/screenshots/document-detail.png" alt="Document"/></td>
</tr>
<tr>
<td><b>Mock exam result: rank, percentile, topic analysis</b><br/><img src="docs/assets/screenshots/exam-result.png" alt="Exam result"/></td>
<td><b>Mock exam overview</b><br/><img src="docs/assets/screenshots/exam-detail.png" alt="Exam detail"/></td>
</tr>
<tr>
<td><b>Create an AI quiz</b><br/><img src="docs/assets/screenshots/quiz-new.png" alt="New quiz"/></td>
<td><b>Quiz result with explanations</b><br/><img src="docs/assets/screenshots/quiz-result.png" alt="Quiz result"/></td>
</tr>
<tr>
<td><b>Flashcards</b><br/><img src="docs/assets/screenshots/flashcards.png" alt="Flashcards"/></td>
<td><b>Spaced-repetition review</b><br/><img src="docs/assets/screenshots/flashcard-review.png" alt="Flashcard review"/></td>
</tr>
<tr>
<td><b>Study planner</b><br/><img src="docs/assets/screenshots/planner.png" alt="Planner"/></td>
<td><b>Analytics</b><br/><img src="docs/assets/screenshots/analytics.png" alt="Analytics"/></td>
</tr>
<tr>
<td><b>Courses</b><br/><img src="docs/assets/screenshots/courses.png" alt="Courses"/></td>
<td><b>Documents</b><br/><img src="docs/assets/screenshots/documents.png" alt="Documents"/></td>
</tr>
<tr>
<td><b>Subscription plans</b><br/><img src="docs/assets/screenshots/subscription.png" alt="Subscription"/></td>
<td><b>Settings: language, timezone, exam goals</b><br/><img src="docs/assets/screenshots/settings.png" alt="Settings"/></td>
</tr>
</table>

<details>
<summary><b>More student screens: login, register, quizzes, exams, tutor, notifications, mobile</b></summary>
<br/>
<table>
<tr>
<td width="50%"><b>Sign in</b><br/><img src="docs/assets/screenshots/login.png" alt="Login"/></td>
<td width="50%"><b>Create account</b><br/><img src="docs/assets/screenshots/register.png" alt="Register"/></td>
</tr>
<tr>
<td><b>Quizzes</b><br/><img src="docs/assets/screenshots/quizzes.png" alt="Quizzes"/></td>
<td><b>Mock exams</b><br/><img src="docs/assets/screenshots/exams.png" alt="Exams"/></td>
</tr>
<tr>
<td><b>AI tutor home</b><br/><img src="docs/assets/screenshots/tutor.png" alt="Tutor"/></td>
<td><b>Notifications</b><br/><img src="docs/assets/screenshots/notifications.png" alt="Notifications"/></td>
</tr>
</table>
<table>
<tr>
<td width="25%"><b>Mobile web: dashboard</b><br/><img src="docs/assets/screenshots/mobile-dashboard.png" alt="Mobile dashboard"/></td>
<td width="25%"><b>Mobile web: tutor</b><br/><img src="docs/assets/screenshots/mobile-tutor.png" alt="Mobile tutor"/></td>
<td width="50%"></td>
</tr>
</table>
</details>

### 🛠️ Admin dashboard

<table>
<tr>
<td width="50%"><b>Overview</b><br/><img src="docs/assets/screenshots/admin-dashboard.png" alt="Admin dashboard"/></td>
<td width="50%"><b>Student detail</b><br/><img src="docs/assets/screenshots/admin-student-detail.png" alt="Student detail"/></td>
</tr>
<tr>
<td><b>Course builder</b><br/><img src="docs/assets/screenshots/admin-course-editor.png" alt="Course editor"/></td>
<td><b>Question bank</b><br/><img src="docs/assets/screenshots/admin-questions.png" alt="Questions"/></td>
</tr>
<tr>
<td><b>Mock exam builder</b><br/><img src="docs/assets/screenshots/admin-mock-exam-analytics.png" alt="Mock exam"/></td>
<td><b>AI usage and cost</b><br/><img src="docs/assets/screenshots/admin-ai-usage.png" alt="AI usage"/></td>
</tr>
<tr>
<td><b>Roles and permissions</b><br/><img src="docs/assets/screenshots/admin-roles.png" alt="Roles"/></td>
<td><b>Audit logs</b><br/><img src="docs/assets/screenshots/admin-audit-logs.png" alt="Audit logs"/></td>
</tr>
</table>

<details>
<summary><b>More admin screens (14)</b></summary>
<br/>
<table>
<tr>
<td width="50%"><b>Students</b><br/><img src="docs/assets/screenshots/admin-students.png" alt="Students"/></td>
<td width="50%"><b>Users</b><br/><img src="docs/assets/screenshots/admin-users.png" alt="Users"/></td>
</tr>
<tr>
<td><b>Exam categories</b><br/><img src="docs/assets/screenshots/admin-categories.png" alt="Categories"/></td>
<td><b>Examinations</b><br/><img src="docs/assets/screenshots/admin-examinations.png" alt="Examinations"/></td>
</tr>
<tr>
<td><b>Courses</b><br/><img src="docs/assets/screenshots/admin-courses.png" alt="Courses"/></td>
<td><b>Question banks</b><br/><img src="docs/assets/screenshots/admin-question-banks.png" alt="Question banks"/></td>
</tr>
<tr>
<td><b>Review queue</b><br/><img src="docs/assets/screenshots/admin-review-queue.png" alt="Review queue"/></td>
<td><b>Bulk JSON import</b><br/><img src="docs/assets/screenshots/admin-question-import.png" alt="Import"/></td>
</tr>
<tr>
<td><b>Mock exams</b><br/><img src="docs/assets/screenshots/admin-mock-exams.png" alt="Mock exams"/></td>
<td><b>New mock exam</b><br/><img src="docs/assets/screenshots/admin-mock-exam-new.png" alt="New mock exam"/></td>
</tr>
<tr>
<td><b>Subscriptions</b><br/><img src="docs/assets/screenshots/admin-subscriptions.png" alt="Subscriptions"/></td>
<td><b>Announcements</b><br/><img src="docs/assets/screenshots/admin-announcements.png" alt="Announcements"/></td>
</tr>
<tr>
<td><b>Organizations</b><br/><img src="docs/assets/screenshots/admin-organizations.png" alt="Organizations"/></td>
<td><b>Sign in</b><br/><img src="docs/assets/screenshots/admin-login.png" alt="Admin login"/></td>
</tr>
</table>
</details>

## 🧰 Tech stack

| Part | Technologies |
|---|---|
| **API** (`apps/api`) | Node.js 20+, Express 5, TypeScript (strict), MongoDB + Mongoose 8, Zod 4 (validation + OpenAPI 3.1), JWT + argon2, Pino, Helmet, BullMQ + ioredis, AWS SDK S3, unpdf, mammoth, tesseract.js, Nodemailer, Swagger UI |
| **AI** | Gemini, Groq and Ollama behind one fallback chain; embeddings: local hashing, Gemini or Ollama; vectors in MongoDB or Qdrant |
| **Student web** (`apps/web`) | Next.js 16 (App Router, Turbopack), React 19, Tailwind CSS 4, TanStack Query, Recharts |
| **Admin** (`apps/admin`) | Next.js 16, React 19, Tailwind CSS 4, TanStack Query, Recharts |
| **Mobile** (`apps/mobile`) | Expo 58, Expo Router, SecureStore, expo-notifications, expo-document-picker, TanStack Query |
| **Shared** (`packages/shared`) | Types + `ApiClient` (envelope unwrapping, single-flight token refresh, SSE streaming) |
| **Payments** | Razorpay checkout and signed webhooks |
| **Infra** | npm workspaces, Docker + Docker Compose (MongoDB, Redis, Qdrant, API, worker) |
| **Testing** | Vitest, Supertest-style integration tests on a real `mongod` (mongodb-memory-server), ESLint |

## 🏗️ Architecture

<div align="center">
<img src="docs/assets/architecture-flow.svg" alt="Animated architecture: three clients, one API, worker, AI providers and data stores" width="100%"/>
</div>

```mermaid
flowchart LR
  Web[Student web · Next.js] -->|HTTPS + Bearer JWT<br/>refresh in httpOnly cookie| API
  Admin[Admin · Next.js] --> API
  Mobile[Mobile · Expo] -->|refresh token in SecureStore| API
  API[Express 5 API] --> Mongo[(MongoDB)]
  API --> Storage[(Disk / S3)]
  API -->|optional| Redis[(Redis · BullMQ + rate limits)]
  API -->|optional| Qdrant[(Qdrant)]
  API --> LLM[Gemini → Groq → Ollama]
  Worker[Worker + scheduler] --> Redis
  Worker --> Mongo
  Worker --> Qdrant
  Worker -->|push| Expo[Expo push]
  Razorpay -->|signed webhook| API
```

**Every external service has a local fallback**, so the whole platform runs, and is tested, with only MongoDB:

| Concern | Default (no extra infra) | Production option | Switch |
|---|---|---|---|
| Database | built-in dev MongoDB if none is running | MongoDB 7+ / Atlas | `MONGODB_URI`, `MONGODB_EMBEDDED` |
| File storage | local disk | S3 / R2 / MinIO | `STORAGE_DRIVER` |
| Jobs | in-process queue with retries | BullMQ on Redis + `worker.ts` | `REDIS_URL`, `QUEUE_DRIVER` |
| Rate limits | in-memory | Redis store shared by instances | `REDIS_URL` |
| Vectors | MongoDB brute-force cosine | Qdrant | `VECTOR_STORE` |
| Embeddings | local hashing n-grams | Gemini / Ollama | `EMBEDDING_PROVIDER` |
| LLM | deterministic dev fallback (never in production) | Gemini, Groq, Ollama chain | `AI_PROVIDERS` + keys |
| Payments | `manual` (simulated, never in production) | Razorpay | `PAYMENT_PROVIDER` |
| Email | printed to the API console (never in production) | SMTP | `MAIL_TRANSPORT` |

**API layering:** `routes` (authenticate → authorize(permission)) → `controller` (thin; `handle()` validates with Zod) → `service` (the only layer touching models) → `model`. 20 modules: auth, users, roles, organizations, audit-logs, examinations, courses, question-bank, dashboard, documents, ai-providers, ai-tutor, ai-quizzes, flashcards, study-planner, mock-exams, performance, analytics, notifications, subscriptions.

## 🧠 How the AI works

<div align="center">
<img src="docs/assets/document-pipeline.svg" alt="Animated document pipeline from upload to AI features" width="100%"/>
</div>

| Step | What happens |
|---|---|
| **Ingestion** | The file type is sniffed from magic bytes (not the extension), text is extracted with unpdf, mammoth or tesseract OCR, chunked **per page** (`CHUNK_SIZE` / `CHUNK_OVERLAP`), embedded and upserted. Jobs retry with backoff; permanent extraction errors notify the student. |
| **Retrieval** | The documents a user may read are resolved in MongoDB **first** and passed as a hard filter to vector search. The vector store never decides authorization. |
| **Generation** | Provider chain (`AI_PROVIDERS`, default `gemini,groq,ollama`) with timeouts. Structured output is validated with Zod, with one self-repair retry per provider. Streaming falls back to the next provider only before the first token. |
| **Prompt injection** | Retrieved text is placed in escaped `<source>` blocks under system rules that treat it as data. Generated questions are validated structurally before use. |
| **Accounting** | Every call is logged to `AIUsageLog` (tokens, latency, cost) for the admin AI-usage page. **Prompts are never stored.** |
| **Deterministic where it matters** | Grading, rank and percentile, SM-2 flashcard scheduling and study-plan scheduling are plain code. AI only writes text: explanations, rationale and suggestions. |

## 📁 Project structure

```text
.
├── apps/
│   ├── api/                      # Express 5 API + background worker
│   │   ├── src/
│   │   │   ├── config/env.ts     # Zod-validated environment (fails fast with a readable list)
│   │   │   ├── core/             # errors, response envelope, logger, pagination, tenancy, mailer
│   │   │   ├── middleware/       # request-id, validation, sanitize, authenticate, authorize, rate limits
│   │   │   ├── db/               # connection (incl. built-in dev MongoDB), bootstrap, seed
│   │   │   ├── docs/             # OpenAPI 3.1 generated from the validators
│   │   │   ├── infra/            # storage (local|s3), redis, queue (inline|bullmq)
│   │   │   ├── jobs/             # processors, scheduler, reminders
│   │   │   ├── modules/          # 20 feature modules (model · validators · service · controller · routes)
│   │   │   ├── app.ts            # middleware order and router mounting
│   │   │   ├── server.ts         # API entry
│   │   │   └── worker.ts         # BullMQ consumer + scheduler entry
│   │   ├── tests/                # integration tests on a real mongod
│   │   └── Dockerfile
│   ├── web/                      # Next.js student app (27 routes)       :3000
│   ├── admin/                    # Next.js admin dashboard (22 routes)   :3001
│   └── mobile/                   # Expo Router app: (auth), (tabs), courses, documents, exams, quizzes…
├── packages/shared/              # shared types + ApiClient
├── scripts/dev.mjs               # one-command local development
├── docs/                         # architecture, schema, API, security, deployment, progress
├── docker-compose.yml            # MongoDB, Redis, Qdrant (+ API and worker with --profile app)
└── package.json                  # npm workspaces
```

## 🚀 Quick start

### Prerequisites

- **Node.js 20.11+** and npm 10+
- MongoDB 7+ is **optional in development**: a built-in database starts if none is running.
- Optional: Redis, Qdrant, an AI key (`GEMINI_API_KEY` or `GROQ_API_KEY`) or a local Ollama.

### Option A: one command (recommended)

```bash
git clone <your-fork-url> studypilot && cd studypilot
npm run dev            # API + student app + admin dashboard
npm run dev:all        # the same, plus the Expo mobile app
```

On the first run `npm run dev`:

1. installs dependencies if needed;
2. creates `apps/api/.env` from the template with **random JWT secrets** and a local super admin (`admin@example.com` / `Admin12345`; change these in `apps/api/.env`), and creates `.env.local` for web and admin;
3. uses MongoDB on `localhost:27017` if one is running, **otherwise starts a built-in development database** (data in `apps/api/.data/`);
4. creates the roles, the default organization and the super admin automatically;
5. picks the next free port if 4000, 3000 or 3001 is taken, and points the apps at each other.

| App | URL |
|---|---|
| Student web app | http://localhost:3000 |
| Admin dashboard | http://localhost:3001 |
| API docs (Swagger UI) | http://localhost:4000/api/docs |
| OpenAPI JSON | http://localhost:4000/api/docs/openapi.json |
| Health / readiness | http://localhost:4000/health · `/health/ready` |

Press **Ctrl+C** to stop everything.

### Option B: Docker Compose

```bash
cp apps/api/.env.example apps/api/.env     # fill in JWT secrets (see below)
docker compose up -d mongo redis qdrant     # infrastructure only, then: npm run dev
# or the production-like stack:
docker compose --profile app up -d --build  # + API and worker containers
```

### Option C: run each part separately

```bash
npm install
npm run dev:api        # API in watch mode           :4000
npm run dev:web        # student app                  :3000
npm run dev:admin      # admin dashboard              :3001
npm run dev:mobile     # Expo (press a for Android, i for iOS)
npm run worker         # background worker (only when REDIS_URL is set)
```

### Mobile on a real phone

Create `apps/mobile/.env` from [`apps/mobile/.env.example`](apps/mobile/.env.example) and set `EXPO_PUBLIC_API_URL` to your computer's **LAN IP** (for example `http://192.168.1.20:4000`); on a phone `localhost` is the phone itself. Then run `npm run dev:mobile` and scan the QR code with Expo Go.

## 🔐 Environment variables

| File | Used by | Template |
|---|---|---|
| `apps/api/.env` | API and worker (validated by Zod at startup) | [`apps/api/.env.example`](apps/api/.env.example) |
| `apps/web/.env.local` | student web app | [`apps/web/.env.example`](apps/web/.env.example) |
| `apps/admin/.env.local` | admin dashboard | [`apps/admin/.env.example`](apps/admin/.env.example) |
| `apps/mobile/.env` | Expo app | [`apps/mobile/.env.example`](apps/mobile/.env.example) |

All real env files are git-ignored. The API treats **empty values as unset**, so blank placeholders fall back to defaults, and it exits with a list of every missing or invalid variable. In production it also refuses `MAIL_TRANSPORT=log`, `COOKIE_SECURE=false` and `AI_DEV_FALLBACK=true`.

<details>
<summary><b>📄 Full <code>apps/api/.env.example</code></b></summary>

```env
NODE_ENV=development
PORT=4000
LOG_LEVEL=info
TRUST_PROXY=0

# --- Database ---
MONGODB_URI=mongodb://localhost:27017/ai_study
# MONGODB_EMBEDDED=false

# --- Auth ---
JWT_ACCESS_SECRET=
JWT_REFRESH_SECRET=
JWT_ISSUER=ai-study-platform
JWT_AUDIENCE=ai-study-platform-clients
ACCESS_TOKEN_TTL_SECONDS=900
REFRESH_TOKEN_TTL_DAYS=30
MAX_FAILED_LOGINS=5
LOCKOUT_MINUTES=15
PASSWORD_RESET_TTL_MINUTES=30
EMAIL_VERIFICATION_TTL_HOURS=48

# --- Web clients ---
CORS_ORIGINS=http://localhost:3000,http://localhost:3001
APP_WEB_URL=http://localhost:3000
COOKIE_SECURE=false
COOKIE_DOMAIN=
API_DOCS_ENABLED=true

# --- Rate limiting ---
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX=300
AUTH_RATE_LIMIT_MAX=20

# --- Email ---
MAIL_TRANSPORT=log
MAIL_FROM=AI Study Platform <no-reply@example.com>
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
SMTP_SECURE=false

# --- Seed ---
SEED_SUPER_ADMIN_EMAIL=
SEED_SUPER_ADMIN_PASSWORD=
SEED_SUPER_ADMIN_NAME=Super Admin

# --- File storage ---
STORAGE_DRIVER=local
STORAGE_LOCAL_DIR=./storage
S3_BUCKET=
S3_REGION=us-east-1
S3_ENDPOINT=
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
S3_FORCE_PATH_STYLE=false

# --- Redis, queue, worker ---
REDIS_URL=
QUEUE_DRIVER=
WORKER_CONCURRENCY=4
# RUN_SCHEDULER=false

# --- Documents and retrieval ---
MAX_UPLOAD_MB=20
OCR_ENABLED=false
OCR_LANGUAGES=eng+hin
CHUNK_SIZE=1200
CHUNK_OVERLAP=200
VECTOR_STORE=mongo
QDRANT_URL=
QDRANT_API_KEY=
QDRANT_COLLECTION=asp_chunks
EMBEDDING_PROVIDER=local
EMBEDDING_MODEL=

# --- AI providers (tried in order) ---
AI_PROVIDERS=gemini,groq,ollama
AI_TIMEOUT_MS=60000
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash
GROQ_API_KEY=
GROQ_MODEL=llama-3.3-70b-versatile
OLLAMA_BASE_URL=
OLLAMA_MODEL=llama3.1
# AI_DEV_FALLBACK=true

# --- Payments ---
PAYMENT_PROVIDER=manual
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=

# --- Push notifications ---
EXPO_ACCESS_TOKEN=
```

</details>

#### API: server and auth

| Variable | Default | Description |
|---|---|---|
| `NODE_ENV` | `development` | `development` · `test` · `production` (enables the production safety checks) |
| `PORT` | `4000` | API port |
| `LOG_LEVEL` | `info` | `fatal` · `error` · `warn` · `info` · `debug` · `trace` · `silent` |
| `TRUST_PROXY` | `0` | Number of reverse proxies in front of the API (1 behind nginx / a load balancer) |
| `MONGODB_URI` | **required** | `mongodb://` or `mongodb+srv://` connection string |
| `MONGODB_EMBEDDED` | on in dev | `false` disables the built-in development database |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | **required** | ≥ 32 characters each and different from each other (`npm run dev` generates them) |
| `JWT_ISSUER` / `JWT_AUDIENCE` | `ai-study-platform` / `ai-study-platform-clients` | Token claims |
| `ACCESS_TOKEN_TTL_SECONDS` | `900` | Access token lifetime (60 to 86 400) |
| `REFRESH_TOKEN_TTL_DAYS` | `30` | Refresh token lifetime (1 to 180) |
| `MAX_FAILED_LOGINS` / `LOCKOUT_MINUTES` | `5` / `15` | Account lockout |
| `PASSWORD_RESET_TTL_MINUTES` / `EMAIL_VERIFICATION_TTL_HOURS` | `30` / `48` | One-time token lifetimes |

#### API: web clients, rate limits, email, seed

| Variable | Default | Description |
|---|---|---|
| `CORS_ORIGINS` | `http://localhost:3000,http://localhost:3001` | Allowed browser origins (comma-separated) |
| `APP_WEB_URL` | `http://localhost:3000` | Student app URL used in email links |
| `COOKIE_SECURE` | `true` in production | Must be `true` over HTTPS; `false` is rejected in production |
| `COOKIE_DOMAIN` | – | Cookie domain when web and API share a parent domain |
| `API_DOCS_ENABLED` | on outside production | Swagger UI at `/api/docs` |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX` / `AUTH_RATE_LIMIT_MAX` | `60000` / `300` / `20` | Per-IP limits (shared through Redis when set) |
| `MAIL_TRANSPORT` | `log` | `log` prints emails to the console (dev only) · `smtp` sends them |
| `MAIL_FROM` | `AI Study Platform <no-reply@example.com>` | Sender |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASSWORD` / `SMTP_SECURE` | – / `587` / – / – / `false` | SMTP. Gmail needs a 16-character **App Password** |
| `SEED_SUPER_ADMIN_EMAIL` / `_PASSWORD` / `_NAME` | – / – / `Super Admin` | First super admin, created on startup and by `npm run seed` |

#### API: storage, queue, documents

| Variable | Default | Description |
|---|---|---|
| `STORAGE_DRIVER` | `local` | `local` or `s3` (AWS, R2, MinIO) |
| `STORAGE_LOCAL_DIR` | `./storage` | Upload folder for `local` |
| `S3_BUCKET` / `S3_REGION` / `S3_ENDPOINT` | – / `us-east-1` / – | `S3_BUCKET` required with `s3`; `S3_ENDPOINT` for R2/MinIO |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` / `S3_FORCE_PATH_STYLE` | – / – / `false` | S3 credentials; path style for MinIO |
| `REDIS_URL` | – | Enables BullMQ jobs and shared rate limits. Unset: jobs run in the API process |
| `QUEUE_DRIVER` | auto | `inline` or `bullmq`; auto-selects `bullmq` when `REDIS_URL` is set |
| `WORKER_CONCURRENCY` | `4` | Parallel jobs in `npm run worker` |
| `RUN_SCHEDULER` | on | `false` on extra replicas so only one process runs reminders and auto-submit |
| `MAX_UPLOAD_MB` | `20` | Upload size cap (plan limits also apply) |
| `OCR_ENABLED` / `OCR_LANGUAGES` | `false` / `eng+hin` | OCR for scanned PDFs and images (tesseract.js) |
| `CHUNK_SIZE` / `CHUNK_OVERLAP` | `1200` / `200` | Characters per chunk; overlap must be smaller than size |
| `VECTOR_STORE` | `mongo` | `mongo` (brute-force cosine, up to ~100k chunks per tenant) or `qdrant` |
| `QDRANT_URL` / `QDRANT_API_KEY` / `QDRANT_COLLECTION` | – / – / `asp_chunks` | Qdrant connection |
| `EMBEDDING_PROVIDER` / `EMBEDDING_MODEL` | `local` / – | `local` (offline hashing) · `gemini` · `ollama`. Changing it requires reprocessing documents |

#### API: AI, payments, push

| Variable | Default | Description |
|---|---|---|
| `AI_PROVIDERS` | `gemini,groq,ollama` | Order of the fallback chain |
| `AI_TIMEOUT_MS` | `60000` | Per-provider timeout |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | – / `gemini-2.5-flash` | Google Gemini |
| `GROQ_API_KEY` / `GROQ_MODEL` | – / `llama-3.3-70b-versatile` | Groq |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL` | – / `llama3.1` | Local Ollama |
| `AI_DEV_FALLBACK` | on outside production | Deterministic offline answers when no provider is configured; rejected in production |
| `PAYMENT_PROVIDER` | `manual` | `manual` (simulated, dev only) or `razorpay` |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` | – | Required for `razorpay`. Webhook: `https://<api-host>/api/v1/webhooks/payments/razorpay` |
| `EXPO_ACCESS_TOKEN` | – | Optional; higher Expo push rate limits |

#### Clients

| App | Variable | Default | Description |
|---|---|---|---|
| web | `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | API origin (the client adds `/api/v1`); must be in the API's `CORS_ORIGINS` |
| admin | `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | API origin |
| admin | `NEXT_PUBLIC_STUDENT_APP_URL` | `http://localhost:3000` | Student app link shown to students who sign in to the admin app |
| mobile | `EXPO_PUBLIC_API_URL` | `app.json` → `extra.apiUrl` | API origin; use your LAN IP on a physical device |

**Generate a JWT secret:**

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

## 🔌 What works without API keys

| Feature | Without keys | With keys |
|---|---|---|
| Courses, question bank, mock exams, grading, rank and percentile, flashcards (SM-2), planner schedule, analytics | ✅ fully | ✅ |
| AI tutor, quizzes, flashcard generation, summaries, plan rationale | ✅ deterministic **dev fallback** text (outside production only) | real answers from Gemini / Groq / Ollama |
| Document search | ✅ local hashing embeddings | better semantic search with Gemini / Ollama embeddings |
| Payments | ✅ `manual` simulated checkout (dev) | Razorpay |
| Email | ✅ printed to the API console (dev) | SMTP |
| Background jobs | ✅ in-process queue | BullMQ + worker with Redis |

## 📜 Scripts

| Command (repo root) | What it does |
|---|---|
| `npm run dev` | **Everything**: API, student app and admin dashboard in one terminal |
| `npm run dev:all` | Everything plus the Expo mobile app |
| `npm run dev:api` / `dev:web` / `dev:admin` / `dev:mobile` | One part only |
| `npm run worker` | Background worker + scheduler (with Redis) |
| `npm run build` | Build all workspaces |
| `npm run typecheck` | Strict TypeScript check of every workspace |
| `npm run lint` | ESLint |
| `npm test` | All test suites |
| `npm run seed` | Idempotent platform seed (roles, default organization, super admin) |

## 📡 API reference

Base URL **`/api/v1`**. Every route is in the OpenAPI 3.1 document generated from the Zod validators: **Swagger UI at `/api/docs`**.

Responses use one envelope: `{ success: true, message, data, meta? }` or `{ success: false, error: { code, message, requestId, details? } }`.

**Authentication:** send `Authorization: Bearer <accessToken>` (15 min). The web app keeps the refresh token in an httpOnly `asp_rt` cookie and refreshes with `X-Requested-With: XMLHttpRequest`. Mobile sends `X-Client-Type: mobile` and stores the refresh token in SecureStore. Every refresh **rotates** the token, and replaying an old one revokes the session (`TOKEN_REUSED`).

| Area | Routes |
|---|---|
| Auth | `POST /auth/{register,login,refresh,logout,logout-all,change-password,forgot-password,reset-password}`, `GET /auth/me` |
| Users and access | `/users`, `/users/me`, `/users/:id`, `/roles`, `/roles/:key`, `/permissions`, `/organizations[/:id]`, `/audit-logs` |
| Catalog | `/exam-categories`, `/examinations`, `/courses`, `/courses/:id/{curriculum,progress,subjects}`, `/subjects/:id[/chapters]`, `/chapters/:id[/materials,/complete]` |
| Dashboard | `GET /dashboard` |
| Question bank | `/question-banks`, `/questions`, `/questions/import`, `/questions/:id/review` |
| Documents | `POST /documents` (multipart `file`), `/documents`, `/documents/search`, `/documents/:id[/download,/chunks,/reprocess,/summary]` |
| AI tutor | `/tutor/conversations[/:id]`, `POST /tutor/conversations/:id/messages` (`stream: true` for SSE), `/tutor/messages/:id/{regenerate,feedback}` |
| Quizzes | `/quizzes`, `/quizzes/:id/attempts`, `/quiz-attempts/:id[/answers,/submit]` |
| Flashcards | `/flashcards`, `/flashcards/{decks,review,stats,generate}`, `/flashcards/:id/review` |
| Study planner | `/study-plans`, `/study-plans/generate`, `/study-plans/:id/{rebalance,sessions}`, `/study-sessions[/:id/reschedule]` |
| Mock exams | staff: `/mock-exams/manage[/:id[/analytics]]`, `POST /mock-exams`, `/mock-exams/auto-build`; students: `/mock-exams[/:id[/attempts]]`, `/exam-attempts/:id[/answers,/submit]` |
| Analytics | `/analytics/{me,students,students/:id,organization,platform,ai-usage}` |
| Notifications | `/notifications`, `/notifications/{read-all,devices,announcements}`, `/notifications/:id/read` |
| Subscriptions | `/subscriptions/{plans,me,me/payments,checkout,confirm,cancel}`; admin: `/subscriptions`, `/subscriptions/payments`, `PUT /subscriptions/users/:id` |
| Webhooks | `POST /webhooks/payments/razorpay` (HMAC over the raw body) |
| Health | `GET /health`, `GET /health/ready` |

When a plan limit is reached the API returns `429` with `error.details.reason = "PLAN_LIMIT"`.

| Plan | Price | AI requests / day | Uploads / month | Storage | Max file |
|---|---|---|---|---|---|
| Free | ₹0 | 30 | 10 | 200 MB | 10 MB |
| Pro | ₹299 / 30 days | 500 | 200 | 5 GB | 50 MB |
| Institution | assigned by admin | 1 000 | 1 000 | 20 GB | 100 MB |

Full details: [docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md).

## 👥 Roles and permissions

| Permission | student | instructor | admin | super_admin |
|---|:-:|:-:|:-:|:-:|
| catalog:read, exams:attempt, documents:own, ai:use, flashcards:own, study-plans:own | ✓ | ✓ | ✓ | ✓ |
| catalog:manage, questions:read/manage/review, mock-exams:manage, students:read, analytics:org | | ✓ | ✓ | ✓ |
| catalog:publish, users:read/manage, roles:read, organizations:read, audit-logs:read, ai-usage:read | | | ✓ | ✓ |
| users:assign-admin, roles:manage, organizations:manage, analytics:platform, ai:configure, subscriptions:manage, settings:manage | | | | ✓ |

Permissions are defined in code; the role → permission mapping lives in MongoDB, so super admins can tune it in the admin dashboard without a deploy.

## 🧪 Testing

```bash
npm run typecheck   # api, shared, web, admin, mobile
npm run lint
npm test            # API integration tests + shared client tests
```

| Check | Result (run 2026-12-11, Windows 11, Node 24) |
|---|---|
| `npm run typecheck`: api, shared, web, admin, mobile | ✅ 0 errors |
| `npm run lint` | ✅ clean |
| API integration tests (9 files) | ✅ **128 passed** |
| Shared client tests (1 file) | ✅ **6 passed** |

The API tests run against a **real `mongod`** (mongodb-memory-server). The first run downloads the binary (~780 MB) into `~/.cache/mongodb-binaries`. They cover auth (rotation, reuse detection, lockout, CSRF), RBAC and tenant isolation, catalog, document ingestion, AI features, exams and analytics, subscriptions and reminders, and Razorpay signatures.

## 🔒 Security

- **Passwords:** argon2 hashing, lockout after `MAX_FAILED_LOGINS`, reset tokens single-use and time-limited.
- **Tokens:** short-lived access JWTs; opaque, **HMAC-hashed** refresh tokens with rotation and reuse detection. The web refresh token lives in an httpOnly, SameSite=Strict cookie; mobile uses hardware-backed SecureStore.
- **Live re-checks:** every request reloads role, status and token version, so demotion, disabling, logout and password changes apply immediately.
- **Tenancy:** organizations are the tenant boundary. Cross-tenant ids return **404**, not 403, so ids cannot be probed.
- **Input:** every body, query and param is validated with Zod (unknown keys stripped); `$`-prefixed and dotted keys are removed (NoSQL injection); 1 MB JSON limit; uploads checked by magic bytes.
- **Transport:** Helmet, CORS allow-list, rate limiting (stricter on credential endpoints), request ids, logs with auth headers and cookies redacted.
- **AI:** retrieval is authorization-filtered before vector search; retrieved text is escaped and treated as data; prompts are never stored.
- **Payments:** Razorpay webhooks verified with HMAC over the raw body; activation is idempotent.
- **Production guards:** the API refuses to start with dev-only settings (log email, insecure cookies, AI dev fallback).

Details: [docs/SECURITY.md](docs/SECURITY.md).

## ☁️ Deployment

- **API + worker:** build `apps/api/Dockerfile`, or use `docker compose --profile app up -d --build`. Run one worker with Redis (`npm run worker` / `node dist/worker.js`) and set `RUN_SCHEDULER=false` on extra replicas.
- **Web and admin:** any Next.js host (Vercel, Node server). Set `NEXT_PUBLIC_API_URL` and add both origins to `CORS_ORIGINS`.
- **Mobile:** build with EAS / `expo export`, setting `EXPO_PUBLIC_API_URL` to the public API URL.
- **Production checklist:** `NODE_ENV=production` · strong JWT secrets · `COOKIE_SECURE=true` · `MAIL_TRANSPORT=smtp` · an AI key · `REDIS_URL` · `STORAGE_DRIVER=s3` for more than one host · `PAYMENT_PROVIDER=razorpay` with the webhook secret · `TRUST_PROXY=1` behind a proxy · `API_DOCS_ENABLED` as needed.

Full guide: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## 🩺 Troubleshooting

| Problem | Fix |
|---|---|
| `Invalid environment configuration` on start | The message lists every missing or invalid variable. Compare with `apps/api/.env.example` |
| "This project is already running in another terminal" | Another `npm run dev` is active. Stop it (Ctrl+C, or `taskkill /PID <pid> /T /F` on Windows) |
| First `npm test` is slow | mongodb-memory-server downloads a ~780 MB `mongod` binary once |
| npm warns about blocked install scripts | Root `package.json` `allowScripts` approves `argon2`, `esbuild` and `mongodb-memory-server`. After upgrading one, run `npm install-scripts approve <pkg>` |
| Web refresh returns 403 | Cookie refresh requires the `X-Requested-With: XMLHttpRequest` header (CSRF protection) |
| Tutor answers look generic | No AI key: the dev fallback is answering. Set `GEMINI_API_KEY` or `GROQ_API_KEY`, or `OLLAMA_BASE_URL` |
| Search quality is poor after switching embeddings | Vectors from different models are not comparable: reprocess documents |
| Mobile app can't reach the API | Use your computer's LAN IP in `EXPO_PUBLIC_API_URL`, not `localhost` |
| Emails never arrive | `MAIL_TRANSPORT=log` prints them to the API console. Use `smtp` with a Gmail App Password |

## 📚 Documentation

| Document | Contents |
|---|---|
| [Architecture](docs/ARCHITECTURE.md) | System overview, layering, AI pipeline, key decisions, request lifecycle, scaling |
| [Database schema](docs/DATABASE_SCHEMA.md) | Models, indexes, ER diagram |
| [API](docs/API_DOCUMENTATION.md) | Envelope, error codes, auth flow, endpoints, plan limits, payments |
| [Security](docs/SECURITY.md) | Threat model and controls |
| [Deployment](docs/DEPLOYMENT.md) | Production setup |
| [Development progress](docs/DEVELOPMENT_PROGRESS.md) | Phase-by-phase status and verification |

<div align="center">
<sub>Built with Express, Next.js and Expo · AI output can be wrong: always check it against your study material.</sub>
</div>
