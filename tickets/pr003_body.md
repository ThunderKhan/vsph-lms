### Summary
Namespaces all LMS API endpoints under `/lms/api/` so they can be reverse-proxied alongside CRM (`/crm/api/`) and the portal (`/`) per Phase 1 of the VSPH Unified Application Portal proposal.

### Changes
- **lms_core/urls.py** — All API routes moved under `path("lms/api/", include([...]))`:
  - `accounts.urls` → `/lms/api/auth/login/`, `/lms/api/users/`, etc.
  - `rbac.urls`, `curriculum.urls`, `gamification.urls` → `/lms/api/...`
  - `organizations.urls`, `organizations.platform_urls`, `analytics.urls` → `/lms/api/organizations/...`
  - OpenAPI schema/docs → `/lms/api/schema/`, `/lms/api/docs/`, `/lms/api/redoc/`
- Removed root-level `auth/change-password/` duplicate (accounts.urls already serves it under `/lms/api/auth/change-password/`)
- **docker-compose.yml** — Frontend `VITE_API_BASE_URL` changed from `/api` to `/lms/api`
- **frontend/README.md** — Docker build example and env var example updated to `/lms/api`
- **22 test files** — All `/api/` references updated to `/lms/api/`
- **accounts/tests/test_change_password.py** — Root fallback test changed from expecting 200 → 404 (route intentionally removed)

### Frontend (no source changes needed)
`frontend/src/config.ts` uses relative endpoint paths concatenated with `BASE_URL` (set via `VITE_API_BASE_URL`). Ticket 001 already set that to `http://localhost:8000/lms/api`, so all frontend API calls automatically target `/lms/api/...` without code changes.

### Verification
- Django `manage.py check`: pass
- `GET /lms/api/schema/` → 200 ✓
- `POST /lms/api/auth/login/` → reachable ✓
- `GET /api/auth/login/` → 404 (old path correctly removed) ✓
- Frontend `npm run build`: pass
- Frontend `npm run lint`: clean
- Backend tests: accounts 6/6, rbac+orgs 18/18, curriculum+analytics 21/21

### Dependencies
- Depends on ticket 001 (frontend base path `/lms`) — already merged
- Blocks ticket 002 (auth API calls now use `/lms/api/`)
