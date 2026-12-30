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

