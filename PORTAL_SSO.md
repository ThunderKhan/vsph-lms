# Optional VSPH App Portal identity handoff

This review branch implements a confidential authorization-code + PKCE client
for the separately deployed VSPH App Portal. It is not an OIDC discovery
provider or a shared database. **Disabled by default; no deployment or real
account/tenant provisioning is part of this change.**

## Configure only an authorized tenant and account

- Portal/issuer and browser gateway are one exact origin (no trailing slash).
  Set `LMS_PORTAL_PUBLIC_ORIGIN`; `LMS_PORTAL_BACKCHANNEL_ORIGIN` defaults to that
  origin and may only be another explicitly configured HTTPS origin. HTTP is
  allowed solely for DEBUG loopback fixtures.
- Register confidential client `vsph-lms` with exact redirect
  `<origin>/lms/api/auth/portal/callback/` and start path
  `/lms/api/auth/portal/start/?organization_id=<portal org ID>`. Use the same
  private random `LMS_PORTAL_CLIENT_SECRET` in the two services; never put it
  in Vite settings, client storage, URLs or source.
- Generate a separate private key with `secrets.token_urlsafe(32)` and store
  as `LMS_PORTAL_BINDING_KEY` on LMS only. No default. HKDF-SHA256 separates
  the PKCE and entitlement encryption purposes; Fernet authenticates
  ciphertext with the exact attempt/session ID included in the encrypted
  payload. A changed key or tampered ciphertext fails closed; rotation
  invalidates in-flight portal sign-ins, requiring re-launch. No plaintext
  broker access token or PKCE verifier is stored.
- `LMS_PORTAL_LINKS_JSON` is the LMS-side explicit list of links, with string
  fields `subject` (portal user integer ID), `portal_organization` (portal
  org integer ID), `product_subject` (existing LMS user UUID), and
  `product_organization` (existing LMS org integer ID). Verify both sides
  independently; **never infer any identifier or copy an account based on
  email or portal role**. Duplicate native user mappings and inconsistent
  org mappings fail closed. A single portal user may have distinct
  explicitly bound native users/tenants for distinct portal organizations.
  The broker itself requires active portal account/session, membership, app
  availability & grant, and a registered link for the selected context.
- The eligible native account must already be active, not deleted, not
  staff/superuser, not subject to required password change, with exactly one
  existing non-deleted active native organization membership and no global
  UserRole assignments. Native primary/secondary roles must be
  org_admin/teacher/student. No role, account, password, enrollment,
  organization, invite or grant is created or promoted automatically.
- Set `LMS_PORTAL_ENABLED=1` only after verifying those conditions and
  corresponding portal client enablement.

## Authorization and limitations

The browser starts at the product, receives a short-lived HttpOnly
path-scoped binding cookie; the product generates state and PKCE proof.
Callback consumes the state transaction once, validates exact issuer,
audience, registered callback and selected portal organization and the
independent native binding. The portal entitlement is held only encrypted
server-side; the browser receives a short-lived, one-use completion cookie
and a clean `/lms/portal-login` route. An existing LMS access token is not
silently overwritten; sign out of the current LMS account before re-launch.
Django issues its normal product-only JWTs containing only a local
SSO session identifier/tenant identifier, then existing LMS frontend auth
storage is used. The provider token, code, proof and client secret do not
enter LMS localStorage. Note the existing same-origin native JWT storage
model is unchanged; path routing itself is not a browser storage boundary.

Each portal-derived protected API and refresh validates the authenticated
broker introspection, matching subject/tenant, current native account/role
and exact membership, and native DRF authorization. Network failure,
revocation, missing or mismatched binding, expiry, role/tenant change,
secret rotation and wrong context fail closed. The local session is bounded
by the broker lifetime and never extended by a refresh. When the native
password-binding check is enabled, an earlier password hash cannot remint
an SSO JWT after a native password change. Self-session logout can revoke
locally even during a broker outage; it grants no access to data. The portal broker
permanently invalidates its old entitlement on grant/mapping revocation or
session logout, even if grants are later restored. Independent native
password login/refresh, temporary-password change and existing reset/invite
email behavior remain unchanged, and independent login is not revoked by
portal-only grant changes.

Only known native tenant routes are admitted, plus own account and limited
role metadata. Global/platform admin and global role-assignment/history
routes are not exposed to portal-bound sessions. Global node/quiz URLs are
checked against their actual course tenant; explicit nested resource IDs
must belong to the mapped tenant. Native permission/enrollment/role checks
remain additional requirements. Account/member/staff/student provisioning
mutations and bulk email/invite flows stay on the independent native login
path in this narrow first integration. The bridge does not add media,
storage, email or product-specific role management. Do not claim broader
cross-tenant administration or every native operation as part of SSO.

## Release gates

This adds two empty tables in `accounts.0011_portal_sso_sessions`; the
previous email/password migrations and data are unchanged. The current LMS
pilot adopts an exact known migration history. **Do not bypass the database
startup check or fake a migration.** An actual release requires an
independently reviewed backup and explicit migration plan applied to the
pinned authorized LMS database, then startup preflight. This branch does
not apply it to any live database. Review rollback: disable the LMS SSO
client/feature flag before rollback; retain additive tables to preserve
schema compatibility until a reviewed cleanup.

Review the version-controlled [Cloudflare gateway](deployment/cloudflare/README.md)
and its tests before release. Verify the actual edge routes before enabling: preserve query and exact
redirect on `/lms/api/auth/portal/{start,callback,complete}/`, cookies and
Set-Cookie, no caching, trusted ingress/Origin, and SPA
`/lms/portal-login`; the existing `/lms/api/` prefix remains the LMS
backend. Ensure gateway/access logs redact callback query (code/state)
and never record Authorization, Cookie, token exchange bodies, secrets or
native JWTs. Do not expose the protected backend origin; keep current edge
and no-storage protections intact.

Local tests must use disposable loopback DBs, synthetic accounts and secret
keys, disabled AWS metadata/Secrets Manager/S3/email discovery and no
external email endpoint. Run the Django product boundary test suite plus
native credential regressions and a real joint portal-broker/LMS browser
test before any review merge. A mock broker test alone is not an end-to-end
integration.


The fork-only review workflow runs these PostgreSQL boundary and native
credential regression tests with `tests/portal_sso_loopback/sitecustomize.py`
on the test process path, demo SES endpoints pointed to a refused loopback
port, and no cloud credentials. The frontend has a dedicated single-use
completion and conflicting-session component test; its same-origin build
uses `VITE_API_BASE_URL=/lms/api`. The workflow is branch/repository limited
and has read-only contents permission; it is not a release mechanism.
