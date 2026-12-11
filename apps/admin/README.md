# Admin dashboard (`@asp/admin`)

The Next.js 16 (App Router) admin UI for staff (super admins, admins and instructors). It talks to `apps/api` only through `@asp/shared` (`ApiClient`).

## Run

```bash
cp apps/admin/.env.example apps/admin/.env.local   # NEXT_PUBLIC_API_URL, default http://localhost:4000
npm run dev:api                                      # API on :4000
npm run dev:admin                                    # dashboard on http://localhost:3001
```

`http://localhost:3001` must be listed in the API's `CORS_ORIGINS`; it is by default.

Checks: `npm run typecheck -w @asp/admin` and `npm run build -w @asp/admin`.

## Auth

- **Session storage:** web client mode. The access token lives in memory only. The refresh token is the API's httpOnly `SameSite=Strict` cookie.
- **Restoring on load:** a page load calls `POST /auth/refresh` and then `GET /auth/me`, which returns the user's permissions.
- **Who can sign in:** staff roles only. A student who signs in is logged out straight away and pointed to the student app (`NEXT_PUBLIC_STUDENT_APP_URL`).
- **Permissions:** every page and action is gated by the same permissions the API enforces (`src/lib/nav.ts`, `src/components/guard.tsx`). The API stays authoritative.

## Sections

| Area | Route | Permission |
| --- | --- | --- |
| Overview (org + platform analytics) | `/` | `analytics:org`, `analytics:platform` |
| Students and drill-down | `/students`, `/students/[id]` | `students:read` |
| AI usage | `/ai-usage` | `ai-usage:read` |
| Exam categories, examinations | `/catalog/categories`, `/catalog/examinations` | `catalog:read` / `catalog:manage` |
| Courses → subjects → chapters → materials | `/catalog/courses`, `/catalog/courses/[id]` | `catalog:read` / `catalog:manage`; publish needs `catalog:publish` |
| Questions, review queue, banks, bulk import | `/questions/*` | `questions:read` / `manage` / `review` |
| Mock exams (builder, auto-build, analytics) | `/mock-exams/*` | `mock-exams:manage` |
| Users | `/users` | `users:read` / `users:manage` (role rank and `users:assign-admin` rules applied) |
| Roles & permissions | `/roles` | `roles:read` / `roles:manage` |
| Organizations | `/organizations` | `organizations:manage` |
| Subscriptions & payments | `/subscriptions` | `subscriptions:manage` |
| Announcements | `/announcements` | `users:manage` |
| Audit logs | `/audit-logs` | `audit-logs:read` |
| Profile / password | `/profile` | signed in |

## Layout

- `src/lib`: API client singleton, auth context, data hooks (`useList`, `useGet`, `useOptions`), and admin-only types.
- `src/components`: the UI kit (tables, modals, confirm dialogs, toasts, form fields), charts (recharts), and feature forms.
- `src/app/(dashboard)`: the authenticated pages, inside the sidebar layout.
