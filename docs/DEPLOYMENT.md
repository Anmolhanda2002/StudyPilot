# Deployment

This guide covers running the platform in production: the API, the background worker, the two
Next.js apps and the mobile app, plus the infrastructure they need.

## Components

| Component | Runs as | Needs |
| --- | --- | --- |
| API (`apps/api`) | `node dist/server.js`, stateless, scale horizontally | MongoDB; Redis when there is more than one instance or a separate worker |
| Worker (`apps/api`) | `node dist/worker.js`, same image as the API | MongoDB, Redis, the same storage and vector store as the API |
| Student web (`apps/web`) | `next start`, port 3000 | `NEXT_PUBLIC_API_URL` |
| Admin (`apps/admin`) | `next start`, port 3001 | `NEXT_PUBLIC_API_URL` |
| Mobile (`apps/mobile`) | EAS build → App Store / Play Store | `EXPO_PUBLIC_API_URL`, an Expo project id for push |
| MongoDB 7+ | Atlas or self-hosted replica set | backups |
| Redis 7+ | managed (Upstash, ElastiCache) or self-hosted | `maxmemory-policy noeviction` (BullMQ requirement) |
| Qdrant (optional) | Qdrant Cloud or container | `VECTOR_STORE=qdrant`; otherwise vectors live in MongoDB |
| Object storage | S3, Cloudflare R2 or MinIO | `STORAGE_DRIVER=s3` for any multi-host deployment |

## Topologies

**Small (one server).** One API process with no Redis. Jobs run in-process with retries, and the
API also runs the scheduler (exam auto-submit, reminders, subscription expiry). Local disk storage
and MongoDB vector search. Good for development, demos and a single coaching centre.

**Production.** At least two API instances behind a load balancer, one or more workers, and Redis
(shared rate limits plus the BullMQ queue), S3-compatible storage and, for large corpora, Qdrant.
Exactly one process runs the scheduler: workers run it by default, so set `RUN_SCHEDULER=false`
on additional worker replicas. With Redis configured the API never runs the scheduler.

## Docker

`docker-compose.yml` at the repo root:

```bash
# infrastructure only (MongoDB, Redis, Qdrant), then run the apps with npm
docker compose up -d mongo redis qdrant

# production-like stack including the API and worker images
cp apps/api/.env.example apps/api/.env   # fill in secrets
docker compose --profile app up -d --build
docker compose exec api node dist/db/seed.js   # first super admin (SEED_SUPER_ADMIN_* vars)
```

The API image (`apps/api/Dockerfile`) is multi-stage, runs as the unprivileged `node` user and
has a `HEALTHCHECK` on `/health/ready`. The worker uses the same image with
`command: node dist/worker.js`.

> The Dockerfile and compose file were written but not built on the development machine (Docker
> is not installed there). Build them once in CI before relying on them.

## Production environment checklist

The API refuses to start with unsafe production settings. Set at least:

- `NODE_ENV=production`
- `MONGODB_URI`: replica set / Atlas URI with credentials
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`: two different random values, ≥ 32 characters
- `CORS_ORIGINS`: the exact web and admin origins (https)
- `APP_WEB_URL`: used in password-reset emails
- `TRUST_PROXY=1` (or the number of proxies) behind a load balancer, so rate limits see client IPs
- `COOKIE_DOMAIN`: when web and API share a parent domain (e.g. `.example.com`). The refresh
  cookie is `SameSite=Strict`, so the web app and the API must be on the same site
  (`app.example.com` + `api.example.com` works; two unrelated domains do not)
- `MAIL_TRANSPORT=smtp` and the `SMTP_*` values (`log` is rejected in production)
- `REDIS_URL` for more than one API instance
- `STORAGE_DRIVER=s3` and the `S3_*` values for more than one host
- AI: `GEMINI_API_KEY` and/or `GROQ_API_KEY` or `OLLAMA_BASE_URL`. `AI_DEV_FALLBACK` is rejected
  in production; without a provider, AI endpoints return 503
- `EMBEDDING_PROVIDER=gemini|ollama` for good retrieval quality. Changing it later means
  reprocessing documents (`POST /documents/:id/reprocess`)
- Payments: `PAYMENT_PROVIDER=razorpay` with `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and
  `RAZORPAY_WEBHOOK_SECRET`. Register the webhook URL
  `https://<api-host>/api/v1/webhooks/payments/razorpay` for `payment.captured`, `order.paid` and
  `payment.failed`. With `manual`, checkout is disabled in production
- `API_DOCS_ENABLED=false` (the default in production) unless the docs should be public

## Build and release

```bash
npm ci
npm run typecheck && npm run lint && npm test
npm run build -w @asp/api          # apps/api/dist
npm run build -w @asp/web          # .next (set NEXT_PUBLIC_API_URL at build time)
npm run build -w @asp/admin
```

`NEXT_PUBLIC_*` variables are inlined at build time, so build the web apps once per environment.

Mobile: `cd apps/mobile && npx eas build --platform all` (requires an Expo account; set
`EXPO_PUBLIC_API_URL` in `eas.json` per profile). For push notifications, configure FCM (Android)
and APNs (iOS) credentials in EAS, and optionally set `EXPO_ACCESS_TOKEN` on the API.

## Operations

- **Health:** `GET /health` (liveness) and `GET /health/ready` (MongoDB, plus Redis when configured).
- **Logs:** JSON (Pino) on stdout, with secrets redacted. Ship them to your log platform and alert
  on `level >= 50`.
- **Backups:** MongoDB point-in-time backups. Uploaded files live in object storage (enable
  versioning). Qdrant can be rebuilt by reprocessing documents.
- **Indexes:** created by Mongoose on startup. On very large collections, build them ahead of
  time and set `autoIndex` off.
- **Migrations:** schema changes are additive; there is no migration tool yet.
- **Secrets rotation:** rotating `JWT_REFRESH_SECRET` invalidates every refresh token (all users
  log in again). Rotating `JWT_ACCESS_SECRET` invalidates access tokens, which clients recover from
  by refreshing.
- **Scaling AI cost:** per-plan daily AI limits (`apps/api/src/modules/subscriptions/plans.ts`)
  and the `/analytics/ai-usage` report (tokens and estimated cost per provider and feature).
