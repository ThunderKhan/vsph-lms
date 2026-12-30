# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

import pytest
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APIClient
from accounts.credential_links import build_password_reset_token

OLD = "Local-Temporary-Password-452"
NEW = "A-Distinct-Strong-Passphrase-789"


def login(client, email, password):
    return client.post(reverse("login"), {"email": email, "password": password}, format="json")


def auth(client, token):
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")


@pytest.mark.django_db
def test_flagged_login_requires_change_and_restricted_jwt_never_upgrades():
    User = get_user_model()
    user = User.objects.create_superuser(email="operator@lms.test", password=OLD, must_change_password=True)
    other = User.objects.create_user(email="other@lms.test", password=OLD, must_change_password=True)
    client = APIClient()
    signed = login(client, user.email, OLD)
    assert signed.status_code == 200
    assert signed.data["user"] == {"id": str(user.pk), "email": user.email, "must_change_password": True}
    assert signed.data["organizations"] == [] and signed.data["must_change_password"] is True
    token = signed.data["access"]
    auth(client, token)
    assert client.get(reverse("user-list")).status_code == 403
    change = reverse("change_password")
    invalid = client.post(change, {"current_password": "wrong", "new_password": NEW, "confirm_password": NEW},
                          format="json")
    assert invalid.status_code == 400
    user.refresh_from_db()
    assert user.must_change_password and user.check_password(OLD)
    weak = client.post(change, {"current_password": OLD, "new_password": "password", "confirm_password": "password"},
                       format="json")
    assert weak.status_code == 400
    changed = client.post(change, {"current_password": OLD, "new_password": NEW, "confirm_password": NEW},
                          format="json")
    assert changed.status_code == 200, changed.data
    user.refresh_from_db()
    other.refresh_from_db()
    assert not user.must_change_password and user.check_password(NEW) and other.must_change_password
    assert client.get(reverse("user-list")).status_code == 403
    client.credentials()
    assert login(client, user.email, OLD).status_code == 400
    fresh = login(client, user.email, NEW)
    assert fresh.status_code == 200 and not fresh.data["user"]["must_change_password"]
    auth(client, fresh.data["access"])
    assert client.get(reverse("user-list")).status_code == 200


@pytest.mark.django_db
def test_flagged_user_can_logout_and_use_valid_signed_reset_only():
    User = get_user_model()
    user = User.objects.create_superuser(email="reset@lms.test", password=OLD, must_change_password=True)
    client = APIClient()
    signed = login(client, user.email, OLD)
    auth(client, signed.data["access"])
    assert client.post(reverse("logout"), {"refresh": signed.data["refresh"]}, format="json").status_code == 205
    assert client.get(reverse("user-list")).status_code == 403
    client.credentials()
    user.refresh_from_db()  # login updates last_login, which is included in reset token validity
    token = build_password_reset_token(user)
    reset = reverse("reset_password")
    assert client.post(reset, {"token": "bad", "password": NEW}, format="json").status_code == 400
    user.refresh_from_db()
    assert user.must_change_password
    response = client.post(reset, {"token": token, "password": NEW}, format="json")
    assert response.status_code == 200, response.data
    assert not response.data["user"]["must_change_password"]
    assert client.post(reset, {"token": token, "password": NEW}, format="json").status_code == 400
    user.refresh_from_db()
    assert not user.must_change_password and user.check_password(NEW)
    auth(client, response.data["access"])
    assert client.get(reverse("user-list")).status_code == 200


@pytest.mark.django_db
def test_default_false_normal_user_flag_is_not_writable():
    User = get_user_model()
    user = User.objects.create_superuser(email="regular@lms.test", password=OLD)
    assert not user.must_change_password
    from accounts.serializers import UserSerializer
    assert UserSerializer().fields["must_change_password"].read_only
    client = APIClient()
    signed = login(client, user.email, OLD)
    assert signed.status_code == 200 and not signed.data["user"]["must_change_password"]
    auth(client, signed.data["access"])
    assert client.get(reverse("user-list")).status_code == 200
