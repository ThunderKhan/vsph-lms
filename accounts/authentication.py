# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

from rest_framework.exceptions import PermissionDenied
from rest_framework_simplejwt.authentication import JWTAuthentication


PASSWORD_CHANGE_ONLY_CLAIM = "lms_password_change_only"


class AccountJWTAuthentication(JWTAuthentication):
    """A flagged account may prove/change its password, but cannot read LMS data."""

    def authenticate(self, request):
        authenticated = super().authenticate(request)
        if authenticated is None:
            return None
        user, token = authenticated
        # Only portal-bound tokens trigger live external entitlement enforcement.
        from accounts.portal_sso import SESSION_CLAIM, verify_token, guard_scope, verify_logout
        if SESSION_CLAIM in token:
            # Logout grants no data: it must remain possible to revoke only
            # this signed native session locally when the broker is down.
            if request.method == "POST" and request.resolver_match and request.resolver_match.url_name == "logout":
                verify_logout(user, token)
            else:
                portal_session, membership = verify_token(user, token)
                guard_scope(request, portal_session, membership)
        if user.must_change_password or token.get(PASSWORD_CHANGE_ONLY_CLAIM) is True:
            match = request.resolver_match
            if request.method != "POST" or match is None or match.url_name not in {
                "change_password", "logout",
            }:
                raise PermissionDenied(
                    "You must change your password before accessing LMS. Sign in again if needed.",
                    code="password_change_required",
                )
        return authenticated

