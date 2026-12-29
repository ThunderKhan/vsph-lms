### Summary
Fixes authentication redirects, password reset links, invitation links, and role-based navigation to work under the `/lms` base path, per Phase 1 of the VSPH Unified Application Portal proposal.

### Changes
- **frontend/src/features/auth/pages/Login.tsx** — `window.location.replace()` now uses `/lms`-prefixed role paths (e.g., `/lms/student/home`). `window.location.replace()` is NOT auto-prefixed by React Router's `basename='/lms'`, unlike `<Link>` and `navigate()`.
- **accounts/views.py** — Invite and password reset email links now use `build_frontend_url('/lms/reset-password')` so emails point to `/lms/reset-password?token=...`.
- **analytics/tests/test_views.py** — Contract test updated to `/lms/api/` URLs matching the new API namespace.

### What was already correct (no changes needed)
- All `<Link>`, `navigate()`, and `<Navigate>` calls are auto-prefixed by `basename="/lms"` from ticket 001.
- `ChangePassword.tsx` only uses `navigate(-1)`.

### Verification
- Django `manage.py check`: pass
- Frontend `npm run build`: pass
- Frontend `npm run lint`: clean

### Dependencies
- Depends on ticket 001 (frontend base path `/lms`) — already merged
