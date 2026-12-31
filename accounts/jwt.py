# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework_simplejwt.exceptions import InvalidToken
from rest_framework_simplejwt.serializers import TokenRefreshSerializer
from rest_framework_simplejwt.views import TokenRefreshView
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.tokens import RefreshToken


class AccountTokenRefreshSerializer(TokenRefreshSerializer):
    def validate(self, attrs):
        try:
            from accounts.portal_sso import SESSION_CLAIM, verify_token, mint_tokens, PortalSSOError, PortalTokenRevoked, revoke
            incoming = RefreshToken(attrs["refresh"])
            if SESSION_CLAIM in incoming:
                with transaction.atomic():
                    user = get_user_model().objects.get(**{api_settings.USER_ID_FIELD: incoming[api_settings.USER_ID_CLAIM]})
                    session, member = verify_token(user, incoming, lock=True)
                    # Recheck blacklist after obtaining the session lock so two
                    # concurrent uses of the same refresh cannot both rotate.
                    incoming = RefreshToken(attrs["refresh"])
                    incoming.blacklist()
                    try:
                        access, refresh = mint_tokens(session, member)
                    except PortalSSOError as exc:
                        raise InvalidToken() from exc
                    return {"access": access, "refresh": refresh}
            return super().validate(attrs)
        except PortalTokenRevoked as exc:
            revoke(exc.session_id)
            raise
        except get_user_model().DoesNotExist as exc:
            # The default manager hides soft-deleted accounts. A refresh for an
            # account no longer found by SimpleJWT is invalid, not a server error.
            raise InvalidToken() from exc


class AccountTokenRefreshView(TokenRefreshView):
    serializer_class = AccountTokenRefreshSerializer
