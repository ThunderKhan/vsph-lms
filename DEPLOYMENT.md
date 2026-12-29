# LMS production deployment

The LMS owns **only** `https://app.vsph.in/lms/`. Its Django API already
includes the prefix, so the gateway must forward `/lms/api/*` unchanged.
CRM, the root application and the VSPH marketing site remain separate. This
is path routing, not shared authentication or an application-entitlement gate.

## 1. Deployment prerequisites

Use an approved VSPH-owned Linux host or comparable container service with
Docker 24+, Compose v2, at least 2 CPU cores and 4 GB RAM. Obtain approved:

- PostgreSQL 16 database, credentials, backups and network access.
- Redis 7 for cache/throttling and the Celery broker (separate databases or
  instances; persistent broker and no eviction of queued work).
- AWS S3 private bucket with restricted object permissions and backups.
  Current LMS storage settings use AWS S3, not an arbitrary S3-compatible
  endpoint. Verify bucket public-access blocking and signed downloads.
- SMTP account with TLS and a verified sender. Existing explicit SES
  credentials may be used by the app, but the SMTP fallback must also work.
- Trusted HTTPS ingress with the public host and validated client IP.

The current rollout has a **free-only** infrastructure constraint. The
[Render free service documentation](https://render.com/docs/free) describes
shared workspace instance hours (750 per month), sleeping web instances,
ephemeral disks and 30-day free PostgreSQL; persistent background workers
and cron are not available on free compute. Do not add a free web service
or keep-alive that risks consuming CRM's allowance, repurpose personal test
databases, enable paid products, or disable LMS jobs to fit the tier.
For full production, use an existing approved company-owned persistent
host and services with sufficient capacity and no new charge. If none are
available, a separately authorized synthetic pilot may be demonstrated, not
presented as a full production deployment.

Keep database, Redis, bucket and SMTP credentials in VSPH-owned secret
storage, never Git or a frontend build. Use provider-verified TLS for remote
database/Redis connections; for PostgreSQL prefer `sslmode=verify-full`
with the correct CA, and for external Redis use `rediss://` with certificate
verification (including Celery's Redis client). Private network endpoints
must not be Internet-accessible.

**Do not deploy the development `docker-compose.yml` publicly.** It includes
Vite hot reload, developer defaults, a local database, open service ports
and console email. Use `docker-compose.production.yml` alone. There is no
automatic database creation, migration, seeding or third-party provisioning
in that file.

## 2. Configure the reviewed release

Check out the reviewed immutable commit, then:

```sh
cp production.env.example .env.production
chmod 600 .env.production
# Set LMS_RELEASE to the exact reviewed SHA and fill every required value.
git rev-parse HEAD
```

| Setting | Value / requirement |
| --- | --- |
| `LMS_RELEASE` | Reviewed commit SHA (used for local image tags) |
| `SECRET_KEY` | Strong unique random secret; retain the existing production key on upgrades |
| `DEBUG` | `False` |
| `ALLOWED_HOSTS` | `app.vsph.in` |
| `FRONTEND_URL`, `BACKEND_PUBLIC_URL` | Both `https://app.vsph.in` — **no path**, no trailing slash; email link builders add `/lms` and browser origins contain no paths |
| `DATABASE_URL` | Approved PostgreSQL connection URL, not the development database |
| `REDIS_URL`, `CELERY_BROKER_URL` | Authenticated Redis endpoints; distinct cache/broker logical databases or instances |
| `CELERY_RESULT_BACKEND` | `django-db` |
| `CELERY_TASK_ALWAYS_EAGER` | `False` |
| `USE_S3` | `True` |
| `AWS_S3_ACCESS_KEY_ID`, `AWS_S3_SECRET_ACCESS_KEY`, `AWS_STORAGE_BUCKET_NAME`, `AWS_S3_REGION_NAME` | Approved private S3 bucket configuration |
| `EMAIL_BACKEND`, `EMAIL_HOST`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `EMAIL_PORT`, `EMAIL_USE_TLS`, `DEFAULT_FROM_EMAIL` | Real SMTP configuration; no console mail or sample sender |
| `LMS_GATEWAY_PORT` | Loopback origin port, default 8082 |

Production Compose selects `lms_core.production_settings` for every Django
process. It refuses development configuration; CORS and CSRF use the exact
public origin, cookies are secure and path-scoped, and Redis failures are
not silently ignored. HSTS for the shared hostname is owned by the HTTPS
edge (Django may report security.W004). Do not change the entire hostname's
HSTS policy as part of this LMS path rollout.

The production frontend builds with `VITE_API_BASE_URL=/lms/api`, no secrets
or hardcoded backend URL. Vite and React Router already use `/lms/`.
The production NGINX image serves the built files, not the Vite server.

## 3. Build, preflight and release

Use one project name for the approved environment. Stage the release against
an isolated database and storage first; do not point staging at customer data.

```sh
dc() { docker compose --env-file .env.production -f docker-compose.production.yml "$@"; }

dc config --quiet
dc build backend frontend
dc run --rm --no-deps backend python manage.py check --deploy --fail-level ERROR
dc run --rm --no-deps backend python manage.py migrate --plan
```

Review the deployment-check output and migration plan. Confirm the target
database and a restorable backup before running any migration. The following
migration command is a deliberate operator action, not an automatic startup
step. Do **not** create sample organizations or use demo passwords in production.

```sh
# Only after backup, migration review and approval:
dc run --rm --no-deps backend python manage.py migrate --noinput
dc run --rm --no-deps backend python manage.py collectstatic --noinput
dc up -d --no-build backend celery frontend
dc ps
```

Static collection is an explicit step with runtime settings, into a named
volume read by NGINX. It must succeed; no ignored build failure or Gunicorn
static-file fallback. Backend startup checks that migrations are current and
static files exist without migrating or populating the database.

Start **one** scheduler only if VSPH has approved scheduled analytics and
there is no other running beat instance:

```sh
dc --profile scheduled up -d --no-build celery-beat
```

Verify real Celery work in staging, not just that the worker process is up.

## 4. Origin and edge routing

Only the production frontend/gateway publishes a port, bound to loopback.
The deployment owner must configure an authenticated/trusted TLS terminator
or tunnel, **not expose that HTTP port directly**. It must overwrite Host
with `app.vsph.in` and `X-Real-IP` with the verified client IP; discard
client-supplied forwarded headers. The internal NGINX forwards a single
verified address to Django's throttle logic and sets HTTPS explicitly.
Requests for other hosts are rejected. Do not proxy Admin at root.

| Public path | Contract |
| --- | --- |
| `/lms` | GET/HEAD temporary redirect to `/lms/`, preserving query |
| `/lms/` and client routes | Actual built SPA, including direct refresh |
| `/lms/assets/*` | Hashed built files; missing assets 404, not SPA |
| `/lms/branding/*` | Actual public branding files |
| `/lms/static/*` | Collected Django static files from read-only volume |
| `/lms/api/*` | Pass full path, query, method, body, Authorization and backend status; no redirect or SPA fallback; never CDN-cache |
| `/lms/media/*` | Not public in production; authorized API responses provide signed private S3 URLs |
| All other paths | Not routed to LMS; including `/`, `/crm/*`, root `/api/*` and `/admin/*` |

Attach a new, narrowly guarded LMS edge route only after the origin is
verified. If a route pattern also matches paths such as `/lms-other`, the
edge must explicitly fall through for those siblings. Do not alter the
existing CRM Worker, DNS or the apex website. Preserve auth errors and
prevent credential-bearing redirects to arbitrary hosts. No cache for
API responses. This config does not create or verify that edge route.

The NGINX upload limit is 100 MB; verify required upload sizes against the
actual ingress and storage limits before rollout. The existing browser uses
LMS-specific JWT storage and independent app authentication. A path prefix
is not a browser security boundary.

## 5. Smoke tests and rollout

From the approved origin host with a verified local HTTPS ingress:

```sh
curl -i -H 'Host: app.vsph.in' http://127.0.0.1:8082/lms/
curl -i -H 'Host: app.vsph.in' http://127.0.0.1:8082/lms/login
curl -i -H 'Host: app.vsph.in' http://127.0.0.1:8082/lms/api/schema/
curl -i -H 'Host: app.vsph.in' http://127.0.0.1:8082/lms/api/users/
curl -i -H 'Host: app.vsph.in' http://127.0.0.1:8082/lms/assets/missing.js
curl -i -H 'Host: app.vsph.in' http://127.0.0.1:8082/lms/media/private-example
```

Expect 200 for SPA/schema, 401 for unauthenticated users (not HTML), and
404 for missing/private paths. Verify built JS/CSS/branding MIME and no
root-level LMS assets. Use only authorized synthetic test accounts/data in
staging to verify login, refresh, logout, invitation/password-reset links,
two-tenant isolation, role-restricted APIs, real mail delivery, signed S3
upload/download, and Celery assignment completion. Check old root, CRM and
marketing URLs before and after enabling the LMS edge route.

Verify `dc ps` and bounded service logs, without exporting credential-bearing
headers, email contents or signed media URLs. Do not claim production-ready
until the actual target's dependencies, backups, staging and edge tests pass.

The repository includes an opt-in local gateway smoke test (no real API
or customer data): build the frontend with `VITE_API_BASE_URL=/lms/api`,
then run `LMS_NGINX_BIN=/path/to/nginx LMS_NGINX_MIME_TYPES=/path/to/mime.types
pytest tests/test_production_gateway.py` using the normal test environment.
It uses the actual NGINX configuration, compiled frontend, and a fake
loopback API to verify routes, status, body and caching behavior.

## 6. Rollback

Disable only the LMS-specific edge route first if the release misbehaves;
CRM and root traffic are unaffected. Retain the preceding immutable image
tags and its collected static files; rebuild/recollect them if necessary.
Use the prior release's Compose settings and image tags with `--no-build`.
Review backward compatibility of the database migration before restarting
old code. Migrations cannot generally be rolled back merely by restarting
old containers; use the reviewed migration rollback or approved database
restore plan. Never remove persistent database, Redis or media resources
as part of an application rollback.
