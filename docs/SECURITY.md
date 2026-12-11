# Security

This file covers what is implemented and what remains. Each implemented
control has an automated test in `apps/api/tests`.

## Implemented

| Area | Control |
| --- | --- |
| Passwords | Argon2id (19 MiB, t=2, p=1), transparent rehash on login; policy 8–128 chars with upper/lower/digit |
| Login | Uniform error for unknown email / wrong password, dummy hash to equalise timing; lockout after `MAX_FAILED_LOGINS` for `LOCKOUT_MINUTES`; status checked only after the password is verified |
| Access tokens | HS256 JWT, 15 min, issuer/audience/algorithm pinned (`alg:none` and foreign keys rejected); accepted only from the `Authorization` header |
| Server-side revocation | Every request re-checks user status, role, `tokenVersion` and session revocation. Logout, logout-all, password change, disable and delete take effect immediately |
| Refresh tokens | 384-bit opaque tokens, HMAC-SHA256 hashed at rest, rotated on every use, atomic consumption (concurrent replay → only one wins), reuse of a rotated token revokes the whole session family and is audited; TTL index purges expired rows |
| Web token storage | httpOnly, SameSite=Strict, Path-scoped cookie; `Secure` forced in production |
| CSRF | Access tokens are never read from cookies. Cookie-based refresh/logout require `X-Requested-With`, which cross-site requests can't send without a preflight our CORS allow-list rejects |
| Password reset | 256-bit single-use token, SHA-256 hashed, 30 min expiry, no account enumeration; reset revokes all sessions. The `log` mail transport is forbidden in production |
| RBAC | Permission checks on every protected route (`authorize`). Role taken from the DB, not the token. Role hierarchy: staff can't manage peers or superiors, can't grant roles ≥ their own, admin roles require `users:assign-admin`, nobody edits their own role/status |
| Tenant isolation / IDOR | `orgScope()` on all staff queries; cross-organization ids return 404; `?organization=` honoured only for super admins |
| Mass assignment | Zod schemas strip unknown keys: `role`, `organization`, `status` can't be injected via register or profile endpoints |
| NoSQL injection | Zod type validation plus a sanitizer stripping `$`/dotted keys; `strictQuery`; user search input is regex-escaped |
| Transport / headers | Helmet (HSTS, nosniff, frameguard, CSP), `x-powered-by` off, CORS allow-list with credentials |
| Abuse | Global and credential-endpoint rate limits; 1 MB JSON body limit; server request timeouts |
| Errors | Centralised handler; only `AppError` messages reach clients; stack traces never exposed; every error carries a request id |
| Logging | Pino with redaction of auth headers, cookies, passwords and tokens; audit logs never store secrets |
| Config | Startup validation: secrets ≥ 32 chars and distinct; unsafe production settings rejected; `.env` git-ignored |
| Data minimisation | Explicit allow-list serializer for users; soft-deleted users are anonymised; storage keys never leave the API |
| File uploads | Type detected from magic bytes (not the extension or client MIME type) against an allow-list; per-plan size, count and storage quotas; server-generated storage keys (no user-controlled paths); sanitized download filenames; duplicate detection by checksum |
| Document access | Every document read goes through an owner/organization/course visibility filter; downloads, chunks, summaries and search use the same filter |
| RAG authorization | Readable document ids are resolved in MongoDB, then enforced as a hard filter **inside** the vector query (Mongo and Qdrant), so retrieval cannot return another tenant's chunks |
| Prompt injection | Retrieved content is escaped and wrapped in `<source>` tags; system rules tell the model to treat it as data and ignore instructions in it; structured AI output is schema-validated before use; AI never grades answers |
| Assessment integrity | Answers are never sent before submission; grading is server-side; time limits are enforced server-side (30 s grace) and expired attempts are auto-submitted by the scheduler; mock-exam structure is locked once attempts exist |
| AI abuse and cost | Per-plan daily AI quota with an atomic counter; prompts are not logged; per-call usage and cost tracked |
| Rate limits | Redis-backed (shared by all instances) when `REDIS_URL` is set, in-memory otherwise |
| Payments | Razorpay signatures (checkout and webhook) verified with HMAC-SHA256 and constant-time comparison; webhook verified over the raw body; idempotent activation through an atomic payment state transition; users can only confirm their own payments; the simulated provider is disabled in production; assigning plans requires the platform-level `subscriptions:manage` permission |
| Notifications | Push tokens bound to the authenticated user; deep-link payloads carry routes only, never secrets |

## Not yet implemented

- Malware scanning of uploads (e.g. ClamAV). Files are never executed or rendered by the API, but
  add a scanner before accepting uploads from the general public.
- Optional 2FA for staff accounts. (Email verification is implemented but does not yet gate any
  feature; unverified users can use the app and see a reminder.)
- Dependency auditing and secret scanning in CI (there is no CI pipeline yet).
- Content Security Policy tuning for the Next.js apps (Helmet covers the API only).

## Reporting

Please report vulnerabilities privately to the maintainers rather than opening a public issue.
