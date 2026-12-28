# Production Deployment

Production deployment of the TutorLoom LMS under the `/lms` path prefix,
alongside CRM at its own domain. Follow these steps for a production rollout.

## 1. Prerequisites

| Component | Version | Notes |
|-----------|---------|-------|
| Docker | 24+ | Or containerd-compatible runtime |
| Docker Compose | v2 | For the all-in-one stack |
| PostgreSQL | 16 | Via `postgres:16-alpine` image (Docker) or external |
| Redis | 7 | Via `redis:7-alpine` image (Docker) or external |
| CPU | 2+ cores | Recommended for Gunicorn (4 workers) + Celery |
| RAM | 4 GB | Recommended minimum |
| Disk | 20 GB | For static files, media uploads, Postgres data |

### Network ports

| Service | Container port | Host port (default) | Notes |
|---------|---------------|---------------------|-------|
| nginx (reverse proxy) | 80 | 80 | Public entry point for `/lms/*` |
| Frontend (Vite dev) | 5173 | 5173 | Only exposed for local dev |
| Backend (Gunicorn) | 8000 | 8010 | Proxied by nginx; not public |
| Postgres | 5432 | Not published | Internal network only |
| Redis | 6379 | Not published | Internal network only |

## 2. Environment variables

Copy `.env.example` to `.env` and adjust for production:

```bash
cp .env.example .env
cp frontend/.env.example frontend/.env
```

### Backend (.env)

| Variable | Example | Required | Notes |
|----------|---------|----------|-------|
| `SECRET_KEY` | `django-insecure-...` | **Yes** | Must be a strong, unique value in production |
| `DEBUG` | `False` | **Yes** | Must be `False` in production |
| `ALLOWED_HOSTS` | `app.vsph.in,localhost` | **Yes** | Comma-separated; include your public domain |
| `DB_NAME` | `lms_db` | No | Defaults to `lms_db` |
| `DB_USER` | `postgres` | No | |
| `DB_PASSWORD` | `changeme` | **Yes** | |
| `DB_HOST` | `db` | No | Service name in Docker Compose; host/IP for external |
| `DB_PORT` | `5432` | No | |
| `REDIS_URL` | `redis://redis:6379/1` | No | Service name for Docker; host/IP for external |
| `CELERY_BROKER_URL` | `redis://redis:6379/0` | No | |
| `CELERY_RESULT_BACKEND` | `django-db` | No | |
| `FRONTEND_URL` | `https://app.vsph.in/lms` | **Yes** | Used for CORS, CSRF, email links |
| `BACKEND_PUBLIC_URL` | `https://app.vsph.in/lms/api` | **Yes** | Public URL of the API behind nginx |
| `CSRF_TRUSTED_ORIGINS` | `https://app.vsph.in` | **Yes** | Comma-separated; must include public domain |
| `SESSION_COOKIE_PATH` | `/lms/` | No | Defaults to `/lms/` |
| `CSRF_COOKIE_PATH` | `/lms/` | No | Defaults to `/lms/` |
| `SECURE_PROXY_SSL_HEADER` | `HTTP_X_FORWARDED_PROTO,https` | No | Required when behind HTTPS proxy |
| `USE_X_FORWARDED_HOST` | `True` | No | Required when behind reverse proxy |
| `NUM_PROXIES` | `1` | No | Number of reverse proxies for client IP detection |
| `EMAIL_BACKEND` | `django.core.mail.backends.smtp.EmailBackend` | No | Use console backend for dev |
| `EMAIL_HOST` | `smtp.gmail.com` | No | For production email |
| `EMAIL_PORT` | `587` | No | |
| `EMAIL_USE_TLS` | `True` | No | |
| `EMAIL_HOST_USER` | `user@example.com` | No | |
| `EMAIL_HOST_PASSWORD` | `app-password` | No | |
| `DEFAULT_FROM_EMAIL` | `no-reply@app.vsph.in` | No | |
| `USE_S3` | `True` | No | Set to `True` for S3 media storage |
| `AWS_S3_ACCESS_KEY_ID` | `AKIA...` | No | Required if `USE_S3=True` |
| `AWS_S3_SECRET_ACCESS_KEY` | `...` | No | Required if `USE_S3=True` |
| `AWS_STORAGE_BUCKET_NAME` | `lms-media` | No | Required if `USE_S3=True` |
| `AWS_S3_REGION_NAME` | `ap-south-1` | No | Defaults to `ap-south-1` |
| `GUNICORN_WORKERS` | `4` | No | Defaults to 4 |

### Frontend (frontend/.env)

| Variable | Example | Required | Notes |
|----------|---------|----------|-------|
| `VITE_API_BASE_URL` | `https://app.vsph.in/lms/api` | **Yes** | Must be browser-reachable |
| `VITE_CSRFTOKEN` | *(optional)* | No | Static CSRF token override |

## 3. Startup commands

### Docker Compose (recommended)

```bash
# 1. Clone the repository
git clone https://github.com/vsph-global/vsph-lms.git
cd TutorLoom

# 2. Configure environment
cp .env.example .env
cp frontend/.env.example frontend/.env
# Edit .env files with production values

# 3. Build and start all services
docker compose up -d --build

# 4. Verify all services are healthy
docker compose ps

# 5. Create the initial organisation and admin
docker compose exec backend python manage.py create_initial_organization \
  --name "Acme Academy" --slug "acme-academy" \
  --admin-email "admin@acme.edu" --password "SecurePassword123" \
  --batch-name "Batch 1"

# 6. Access the application
# Frontend:  http://localhost/lms/       (or your public domain)
# API docs:  http://localhost/lms/api/docs/
# Django admin: http://localhost/admin/
```

### Production Docker image (standalone)

```bash
# Backend
docker build -t tutorloom-backend .
docker run -d -p 8000:8000 --env-file .env tutorloom-backend

# Frontend
docker build -t lms-frontend --build-arg VITE_API_BASE_URL=https://app.vsph.in/lms/api ./frontend
docker run -d -p 80:80 lms-frontend
```

> [!IMPORTANT]
> The backend image starts Gunicorn (production WSGI), not Django's development server.
> Do not use `runserver` in production.

### Manual setup (without Docker)

Prerequisites: Python 3.13, Poetry 2.x, PostgreSQL, Redis, Node.js 22.22.2

```bash
# Backend
git clone https://github.com/vsph-global/vsph-lms.git
cd TutorLoom
cp .env.example .env
# Edit .env with production values

poetry install
poetry run python manage.py migrate
poetry run python manage.py create_initial_organization \
  --name "Acme Academy" --slug "acme-academy" \
  --admin-email "admin@acme.edu" --password "SecurePassword123" \
  --batch-name "Batch 1"

# Run backend + worker
poetry run python manage.py runserver 0.0.0.0:8000 &
poetry run celery -A lms_core worker -l info &

# Frontend
cd frontend
cp .env.example .env
# Set VITE_API_BASE_URL=https://app.vsph.in/lms/api
npm ci
npm run build   # Production build
npm run preview # Or serve `dist/` with nginx
```

## 4. Security checklist (production)

- [ ] `DEBUG=False`
- [ ] `SECRET_KEY` is strong and unique
- [ ] `ALLOWED_HOSTS` includes only trusted domains
- [ ] `CSRF_TRUSTED_ORIGINS` includes your public domain
- [ ] `SESSION_COOKIE_PATH=/lms/` and `CSRF_COOKIE_PATH=/lms/`
- [ ] `SECURE_PROXY_SSL_HEADER` set when behind HTTPS proxy
- [ ] `USE_X_FORWARDED_HOST=True`
- [ ] `USE_S3=True` for media uploads in production (or configure a media volume)
- [ ] Email backend configured (SES or SMTP), not console backend
- [ ] Strong database password (not the default `postgres`)
- [ ] Celery worker running alongside the web process
- [ ] Exactly one Celery beat scheduler (do not run multiple)
- [ ] TLS terminated at nginx or a load balancer

## 5. Health checks

```bash
# All services
docker compose ps

# Individual service logs
docker compose logs -f backend
docker compose logs -f frontend
docker compose logs -f nginx
docker compose logs -f celery

# API health
curl http://localhost/lms/api/schema/   # OpenAPI schema (200 expected)
curl http://localhost/lms/              # Frontend SPA (200 expected)
```

## 6. Rollback

```bash
# Stop the current stack
docker compose down

# Roll back to the previous image tag
docker compose up -d --build

# Database migrations are idempotent; they run on every backend start.
# If a migration fails, roll back the code and re-run:
docker compose exec backend python manage.py migrate
```

## 7. Ports summary

| Service | Container | Host (dev) | Host (production via nginx) |
|---------|-----------|------------|-----------------------------|
| nginx reverse proxy | 80 | 80 | 80 (public) |
| Frontend (Vite dev) | 5173 | 5173 | Not exposed directly |
| Backend (Gunicorn) | 8000 | 8010 | Not exposed directly |
| Postgres | 5432 | Not published | Not published |
| Redis | 6379 | Not published | Not published |

## 8. Related documents

- [`frontend/README.md`](frontend/README.md) — Frontend build, lint, test, and environment variables
- [`student_mobile_app/README.md`](student_mobile_app/README.md) — Flutter mobile app
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — Contributing guidelines
- [`SECURITY.md`](SECURITY.md) — Security policy
- [`PROJECT_OVERVIEW.md`](PROJECT_OVERVIEW.md) — Architecture and endpoint reference