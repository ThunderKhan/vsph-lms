# LMS Cloudflare gateway

This directory brings the existing path-scoped LMS Worker into source control.
Its entrypoint is `lms-gateway.mjs`. It retains the deployed Worker name
`vsph-lms-edge-pilot`, route and asset layout, compatibility date 2025-10-01
with no compatibility flags, the existing `ASSETS` binding and the existing
private `LMS_EDGE_TOKEN` secret binding. Do not create a new Worker, change
the host/route, rotate the token implicitly, or switch to a paid plan.

Only three exact LMS API paths support the product's optional portal sign-in.
They forward the one cookie required by the current step (or none at start),
with no root portal, CRM, Django session or CSRF cookie forwarding.
Redirects are restricted to the known same-origin broker authorization URL
and clean LMS finish route. Only the two short-lived, host-only, path-scoped
binding cookies can be returned, with Secure, HttpOnly and SameSite=Lax.
All three paths and the finish document are private, no-store, no-referrer.
The normal LMS JWT API and asset handling are unchanged.

## Verify before release

From this directory with Node 22.22.2 or compatible:

```sh
npm ci
npm test
```

The tests exercise the request/response boundary and the actual local Workers
runtime at the live compatibility date. All upstream responses and secrets
are synthetic. They are not an enabled real-account SSO acceptance test.
The lockfile also pins the patched WebSocket dependency used by Miniflare;
it is test tooling only and is not bundled into the Worker.

Before any deployment, compare the live Worker version and bindings with
this entrypoint, retain the previous version for rollback, and verify the
current frontend assets and existing route. Upload a staged version with the
same assets and inherited secret binding, then deploy only that version.
Verify ordinary protected API denial, login and preview pages, and direct
origin access protection while LMS SSO is still disabled. Confirm that the
disabled handoff returns 403 and the finish route serves HTML without caching.

**Before enabling SSO**, verify that Cloudflare and Render request logs do
not retain the callback query (code/state) or sensitive request/response
headers or token exchange bodies. Complete the explicit native/user/tenant
mapping and paired broker configuration described in [PORTAL_SSO.md](../../PORTAL_SSO.md).
Use only a separately authorized, eligible test account to verify the first
real browser flow. The gateway does not provision, grant or approve access.
If the new flow fails, disable SSO before restoring the prior Worker version;
the ordinary password and JWT login path must continue to function.
