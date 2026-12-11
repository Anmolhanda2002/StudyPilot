# @asp/web — StudyPilot student web app

A Next.js 16 (App Router) client for students. It talks to `apps/api` only through the shared `ApiClient` from `@asp/shared`.

## Run

```bash
cp .env.example .env.local      # NEXT_PUBLIC_API_URL, default http://localhost:4000
npm run dev -w @asp/web         # or: cd apps/web && npx next dev
npx next build && npx next start
```

The API must allow the web origin through CORS with credentials, because the refresh token is an httpOnly cookie.

## Auth model

- The client type is `web`. The access token lives in memory only, and the refresh token is a cookie the API sets.
- On load, `AuthProvider` ([src/lib/auth.tsx](src/lib/auth.tsx)) calls `api.refresh()` and then `GET /auth/me`.
- When the session expires, the app clears the query cache and sends the user to `/login`.

## Routes

| Route | Purpose |
| --- | --- |
| `/login`, `/register`, `/forgot-password`, `/reset-password?token=` | Authentication |
| `/dashboard` | Today's sessions, due cards, stats, recommendations |
| `/courses`, `/courses/:id` | Course catalogue; curriculum with progress and bookmarks |
| `/documents`, `/documents/:id` | Upload, semantic search, processing status, AI summary, chunks |
| `/tutor`, `/tutor/:id` | AI tutor chat (SSE streaming, citations, feedback) |
| `/quizzes`, `/quizzes/new`, `/quizzes/:id`, `/quizzes/attempts/:id` | Quiz generation, timed runner with autosave, review |
| `/flashcards`, `/flashcards/review` | Decks, cards, AI generation, spaced-repetition review |
| `/planner` | AI study plans, week view, session actions, rebalance |
| `/exams`, `/exams/:id`, `/exams/attempts/:id` | Mock exams: overview, exam-style runner, results with rank |
| `/analytics` | Accuracy trend, study time, topic mastery, recommendations |
| `/notifications` | Inbox with deep links |
| `/subscription` | Plans, usage, checkout (manual or Razorpay), payments |
| `/settings` | Profile, exam goals, password, sessions |

## Layout

- `src/lib`: API client instance, auth context, formatters, form-error helper, and the response types missing from `@asp/shared` (`types.ts`).
- `src/components`: UI primitives (`ui.tsx`), toast, markdown, the question card and countdown, and the tutor workspace.
- `src/app/(auth)` and `src/app/(app)`: route groups. `(app)` holds the authenticated shell.
