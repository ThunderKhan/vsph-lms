# Personal Vercel Hobby demonstration

This branch deploys the public LMS fork as a **private, synthetic, personal noncommercial test**. Do not use this environment for VSPH/client/student data or production workloads. No company domains are involved.

## Deploy the checked-out branch

Use the existing `vsph-lms-personal-test` Vercel project with repository root `.`, this branch as its production branch, and Vercel Authentication enabled for the test site. Keep automatic Vercel system environment variables enabled. Vercel Services (beta) serves the Vite SPA and native Django function from the same host; the browser uses `/api`. Python 3.13 is pinned and Node 22.22.2+ or Node 24 satisfies the frontend manifest. Django static collection is automatic. The Django service filters the existing `requirements.txt` to omit only the unused Gunicorn and Flower CLI/runtime tools, then installs the remaining requirements into Vercel’s service-specific Python virtual environment. This avoids the native builder’s Poetry-metadata dependency discovery issue and reduces the function bundle size. The separate Celery Docker image and local Docker retain the complete existing requirements.

Configure Production environment variables in the Vercel project, not in Git:

| Variable | Purpose |
|---|---|
| `DJANGO_SETTINGS_MODULE` | `lms_core.vercel_settings` |
| `LMS_PERSONAL_TEST_ORIGIN` | `https://vsph-lms-personal-test.vercel.app` |
| `VITE_API_BASE_URL` | `/api` |
| `SECRET_KEY` | Strong unique Django secret; never commit or log |
| `DEBUG` | `False` (forced by this settings module) |
| `DATABASE_URL` | Integration's pooled, isolated Neon PostgreSQL URL |
| `DATABASE_URL_UNPOOLED` | Matching direct Neon connection, used only for guarded bootstrap |
| `REDIS_URL` | Integration's isolated Redis TCP endpoint; settings enforce verified TLS |
| `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION` | Optional Neon Object Storage integration credentials |
| `AWS_STORAGE_BUCKET_NAME` | `vsph-lms-personal-test` when storage credentials are configured |
| `LMS_BOOTSTRAP_DEMO` | Temporarily `1` for the explicit first production build only |
| `DEMO_PASSWORD` | Temporarily set a strong, unique random password (16+ characters) for that first build only |

Leave `LMS_USE_UNPOOLED_DB` unset globally. The explicit build helper sets it only for the guarded migration/seed subprocess. Both PostgreSQL connections use full certificate/hostname verification and channel binding against the installed Python public CA bundle (certifi); serverless requests use the pooler. Redis uses certificate verification for cache and worker; no eager task substitution. Django accepts exact personal deployment hostnames, with secure cookies and no real email delivery. Keep the other project variables secret. No credentials belong in Vite variables except the public API path.

The initial flag-enabled build checks the synthetic database, checks/creates only the private Neon bucket (if configured), then explicitly migrates the direct connection and transactionally creates a sample organization, batch/course and five roles/accounts:

- `superadmin@lms-demo.test`
- `admin@lms-demo.test`
- `teacher@lms-demo.test`
- `student@lms-demo.test`
- `sample@lms-demo.test`

The bootstrap refuses other account/organization data, requires a validated password, uses a database advisory lock, and does not reset/promote existing accounts. If an unchanged sample database is present, it leaves it unchanged. The script does not expose an HTTP seed route, or migrate on requests or ordinary builds. If storage permissions fail, create the dedicated private bucket in the Neon Console or fix the isolated integration permissions; no public fallback is used. When the bootstrap succeeds, **remove `LMS_BOOTSTRAP_DEMO` and `DEMO_PASSWORD`** from Vercel project variables before the next deployment. Login uses the original securely saved demo password, not `local`.

## Worker and scheduler

Vercel Daemons are a production-only beta on Hobby. The initial bootstrap build used zero worker instances. After the actual personal demo seed succeeded, the configuration now specifies **one** worker instance in Mumbai, with 1 GiB memory and concurrency 1; this singleton runs the actual Celery worker plus embedded Beat for the demo. Stop the worker in the Vercel dashboard when testing finishes (set its instance override to zero).

Hobby includes 5 Active CPU-hours and 420 GB-hours of daemon memory monthly across the account's projects; the 1 GiB instance alone could consume the memory quota in about 17.5 days even when idle. Redis/provider quotas can run out earlier. Never upgrade to a paid plan to keep the demo running. The embedded Beat schedule is ephemeral on redeploy; daily processing is best-effort, not a reliable production schedule. Pending queued work can resume when the worker is running.

## File and media handling

When the isolated Neon storage variables are configured, Django uses private S3-compatible path-style storage and short-lived signed read URLs. The bootstrap creates only the designated private bucket if missing and scopes browser read CORS to the personal site. Verify the bucket is private in the Neon Console; do not make files public. If storage is intentionally absent, upload operations fail explicitly rather than writing to Vercel's ephemeral filesystem. Certificate PDF generation is in memory. Vercel Functions impose request-size and duration limits; test small sample files, not production bulk uploads.

## Verification and platform caveats

This is a different deployment branch; native Docker development and existing feature/main/upstream branches remain unchanged. Vercel static/backend/worker builds and cloud integrations need actual deployment verification. The skill catalog and mobile source are excluded from Vercel runtime bundles and Docker build contexts; the Git clone may still contain tracked source. The Flutter native app remains a separate mobile build, not a Vercel web service.

Official references: [Vercel Services](https://vercel.com/docs/services), [Django](https://vercel.com/docs/frameworks/full-stack/django), [Daemons limits](https://vercel.com/docs/daemons/limits), [Neon private bucket behavior](https://neon.com/docs/storage/buckets), [Neon S3 compatibility](https://neon.com/docs/storage/s3-compatibility), [Neon TLS](https://neon.com/docs/connect/connect-securely).
