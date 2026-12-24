# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

import re

from rest_framework_simplejwt.authentication import JWTAuthentication

from .models import AuditLog, Organization, OrganizationMember

ORG_PATH_RE = re.compile(r"^/api/organizations/(\d+)/")
MUTATING_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
SKIP_PREFIXES = ("/api/schema", "/api/docs", "/api/redoc")
ACTION_BY_METHOD = {"POST": "Created", "PUT": "Updated", "PATCH": "Updated", "DELETE": "Deleted"}


class AuditLogMiddleware:
    """Records authenticated mutating API requests for the org audit trail."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        try:
            self._record(request, response)
        except Exception:
            # Audit logging must never break the request it is observing.
            pass
        return response

    def _record(self, request, response):
        if request.method not in MUTATING_METHODS or not request.path.startswith("/api/"):
            return
        if request.path.startswith(SKIP_PREFIXES):
            return

        user = getattr(request, "user", None)
        if not (user and user.is_authenticated):
            try:
                auth = JWTAuthentication().authenticate(request)
                user = auth[0] if auth else None
            except Exception:
                user = None
        if not (user and user.is_authenticated):
            return

        match = ORG_PATH_RE.match(request.path)
        org_id = int(match.group(1)) if match else None
        if org_id is None and not user.is_superuser:
            membership = OrganizationMember.objects.filter(
                user=user, is_active=True
            ).select_related("organization").first()
            org_id = membership.organization_id if membership else None
        elif org_id is not None and not Organization.objects.filter(id=org_id).exists():
            org_id = None

        forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
        ip_address = forwarded.split(",")[0].strip() if forwarded else request.META.get("REMOTE_ADDR", "")

        AuditLog.objects.create(
            organization_id=org_id,
            user=user,
            user_email=user.email,
            action=ACTION_BY_METHOD.get(request.method, request.method),
            method=request.method,
            path=request.path[:500],
            status_code=getattr(response, "status_code", 0) or 0,
            ip_address=(ip_address or "")[:64],
        )
