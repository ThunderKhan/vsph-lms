# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

"""Actual Django/DB/auth boundary tests with a synthetic broker contract."""
import base64
import hashlib
import json
import secrets
from datetime import timedelta
from urllib.parse import urlparse, parse_qs

import pytest
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from accounts.models import User, PortalSSOAttempt, PortalSSOSession
from accounts import portal_sso
from organizations.models import Organization, OrganizationMember
from rbac.models import Role, UserRole
from curriculum.models import Course, Module, Node

pytestmark = pytest.mark.django_db
ORIGIN = "https://portal.example.invalid"


@pytest.fixture
def scenario(settings, monkeypatch):
    org = Organization.objects.create(name="Portal Demo", contact_email="demo@example.invalid")
    other = Organization.objects.create(name="Another tenant", contact_email="other@example.invalid")
    password = secrets.token_urlsafe(30)
    u = User.objects.create_user(email="mapped@example.invalid", password=password, is_active=True)
    second = User.objects.create_user(email="other@example.invalid", password=password, is_active=True)
    role = Role.objects.get_or_create(name="org_admin")[0]
    member = OrganizationMember.objects.create(user=u, organization=org, role=role)
    OrganizationMember.objects.create(user=second, organization=other, role=role)
    settings.LMS_PORTAL_ENABLED = True
    settings.LMS_PORTAL_PUBLIC_ORIGIN = ORIGIN
    settings.LMS_PORTAL_BACKCHANNEL_ORIGIN = ""
    settings.LMS_PORTAL_LINKS_JSON = json.dumps([
        {"subject": "201", "portal_organization": "101", "product_subject": str(u.pk), "product_organization": str(org.pk)},
        {"subject": "201", "portal_organization": "202", "product_subject": str(second.pk), "product_organization": str(other.pk)},
    ])
    settings.LMS_PORTAL_CLIENT_SECRET = secrets.token_urlsafe(48)
    settings.LMS_PORTAL_BINDING_KEY = secrets.token_urlsafe(32)
    token, code = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    now = timezone.now()
    claims = {
        "issuer": ORIGIN, "audience": "vsph-lms", "subject": "201", "portal_organization": "101",
        "product_subject": str(u.pk), "product_organization": str(org.pk),
    }
    flags = {"active": True, "fail": False}
    calls = []
    def broker(cfg, endpoint, body):
        assert cfg.issuer == ORIGIN and cfg.secret == settings.LMS_PORTAL_CLIENT_SECRET
        calls.append((endpoint, body))
        if flags["fail"]:
            raise portal_sso.PortalSSOError()
        if endpoint == "token":
            assert body["grant_type"] == "authorization_code"
            assert body["redirect_uri"] == ORIGIN + portal_sso.CALLBACK_PATH
            assert body["code"] == code
            return {**claims, "access_token": token, "token_type": "Bearer", "expires_in": 600}
        assert endpoint == "introspect" and body == {"token": token}
        return {**claims, "active": True, "expires_at": (now + timedelta(minutes=10)).isoformat()} if flags["active"] else {"active": False}
    monkeypatch.setattr(portal_sso, "broker", broker)
    return {
        "client": APIClient(), "u": u, "org": org, "other": other, "second": second, "member": member,
        "password": password, "role": role, "code": code, "token": token, "claims": claims, "flags": flags, "calls": calls,
    }


def begin(s, org="101"):
    c = s["client"]
    r = c.get(portal_sso.START_PATH, {"organization_id": org})
    assert r.status_code == 302 and r["Cache-Control"] == "no-store" and r["Referrer-Policy"] == "no-referrer"
    assert r.cookies[portal_sso.ATTEMPT_COOKIE]["httponly"] and r.cookies[portal_sso.ATTEMPT_COOKIE]["secure"]
    params = parse_qs(urlparse(r["Location"]).query)
    assert params["organization_id"] == [org]
    assert params["redirect_uri"] == [ORIGIN + portal_sso.CALLBACK_PATH] and params["code_challenge_method"] == ["S256"]
    return params


def callback(s, params):
    return s["client"].get(portal_sso.CALLBACK_PATH, {"code": s["code"], "state": params["state"][0]})


def sign_in(s):
    params = begin(s)
    r = callback(s, params)
    assert r.status_code == 302 and r["Location"] == ORIGIN + portal_sso.FINISH_PATH
    assert s["token"] not in r["Location"] and s["code"] not in r["Location"]
    assert r.cookies[portal_sso.COMPLETE_COOKIE]["httponly"]
    verifier = s["calls"][-1][1]["code_verifier"]
    assert base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=") == params["code_challenge"][0]
    r = s["client"].post(portal_sso.COMPLETE_PATH, HTTP_ORIGIN=ORIGIN)
    assert r.status_code == 200
    result = r.json()
    assert s["token"] not in r.content.decode() and result["user"]["id"] == str(s["u"].pk)
    assert result["portal_role"] == "org_admin" and not result["user"]["is_superuser"]
    assert len(result["user"]["organizations"]) == 1
    assert AccessToken(result["access"])[portal_sso.TENANT_CLAIM] == s["org"].pk
    assert s["token"] not in str(AccessToken(result["access"]).payload)
    assert s["token"] not in str(RefreshToken(result["refresh"]).payload)
    stored = PortalSSOSession.objects.get(pk=AccessToken(result["access"])[portal_sso.SESSION_CLAIM])
    assert stored.entitlement_ciphertext and s["token"] not in stored.entitlement_ciphertext
    s["client"].credentials(HTTP_AUTHORIZATION="Bearer " + result["access"])
    return result


def test_valid_single_use_and_tenant_data(scenario):
    s = scenario
    c = s["client"]
    params = begin(s)
    attempt = PortalSSOAttempt.objects.get()
    assert params["state"][0] != attempt.state_digest
    assert c.get(portal_sso.CALLBACK_PATH, {"state": secrets.token_urlsafe(32), "code": s["code"]}).status_code == 403
    assert not s["calls"]
    result = sign_in(s)
    assert c.post(portal_sso.COMPLETE_PATH, HTTP_ORIGIN=ORIGIN).status_code == 403
    assert c.get("/lms/api/users/me/").status_code == 200
    assert c.get(f"/lms/api/organizations/{s['org'].pk}/").status_code == 200
    assert c.get(f"/lms/api/organizations/{s['other'].pk}/").status_code == 403
    assert c.get("/lms/api/admin/dashboard/").status_code == 403
    assert c.get("/lms/api/user-roles/").status_code == 403
    assert c.post(f"/lms/api/organizations/{s['org'].pk}/members/", {}, format="json").status_code == 403
    foreign_course = Course.objects.create(organization=s["other"], title="Foreign")
    foreign_module = Module.objects.create(course=foreign_course, title="Foreign module")
    foreign_node = Node.objects.create(module=foreign_module, title="Foreign node")
    assert c.post(f"/lms/api/nodes/{foreign_node.pk}/complete/", {}, format="json").status_code == 403
    r = c.post("/lms/api/auth/refresh/", {"refresh": result["refresh"]}, format="json")
    assert r.status_code == 200
    assert AccessToken(r.json()["access"])[portal_sso.SESSION_CLAIM] == AccessToken(result["access"])[portal_sso.SESSION_CLAIM]
    assert c.post("/lms/api/auth/refresh/", {"refresh": result["refresh"]}, format="json").status_code in (400, 401)
    assert c.post("/lms/api/auth/logout/", {"refresh": r.json()["refresh"]}, format="json").status_code == 205
    assert c.get("/lms/api/users/me/").status_code in (401, 403)


@pytest.mark.parametrize("claim,bad", [
    ("issuer", "https://wrong.example.invalid"), ("audience", "vsph-crm"), ("portal_organization", "202"),
    ("product_subject", "00000000-0000-0000-0000-000000000000"), ("product_organization", "999"),
])
def test_wrong_binding_fails_closed(scenario, claim, bad):
    s = scenario
    s["claims"][claim] = bad
    assert callback(s, begin(s)).status_code == 403
    assert not PortalSSOSession.objects.exists()


def test_complete_rejects_cross_origin_and_conflicting_existing_auth(scenario):
    s = scenario
    c = s["client"]
    assert callback(s, begin(s)).status_code == 302
    assert c.post(portal_sso.COMPLETE_PATH, HTTP_ORIGIN="https://wrong.example.invalid").status_code == 403
    assert callback(s, begin(s)).status_code == 302
    assert c.post(portal_sso.COMPLETE_PATH, HTTP_ORIGIN=ORIGIN, HTTP_AUTHORIZATION="Bearer existing").status_code == 403
    assert not c.cookies.get(portal_sso.COMPLETE_COOKIE).value


@pytest.mark.parametrize("change", ["staff", "superuser", "temporary", "inactive", "membership", "global_role", "wrong_native_tenant"])
def test_native_scope_and_account_denials(scenario, change):
    s = scenario
    u = s["u"]
    if change == "staff":
        u.is_staff = True
    elif change == "superuser":
        u.is_superuser = True
    elif change == "temporary":
        u.must_change_password = True
    elif change == "inactive":
        u.is_active = False
    elif change == "membership":
        OrganizationMember.objects.create(user=u, organization=s["other"], role=s["role"])
    elif change == "global_role":
        UserRole.objects.create(user=u, role=s["role"])
    elif change == "wrong_native_tenant":
        s["claims"]["product_subject"] = str(s["second"].pk)
    u.save()
    assert callback(s, begin(s)).status_code == 403
    assert not PortalSSOSession.objects.exists()


def test_live_revocation_and_outage(scenario):
    s, c = scenario, scenario["client"]
    result = sign_in(s)
    s["flags"]["fail"] = True
    assert c.get("/lms/api/users/me/").status_code in (401, 403)
    s["flags"]["fail"] = False
    assert c.get("/lms/api/users/me/").status_code == 200
    s["flags"]["active"] = False
    assert c.post("/lms/api/auth/refresh/", {"refresh": result["refresh"]}, format="json").status_code in (400, 401, 403)
    s["flags"]["active"] = True
    assert PortalSSOSession.objects.get().revoked
    assert c.get("/lms/api/users/me/").status_code in (401, 403)


def test_native_login_unchanged_when_portal_disabled(scenario, settings):
    s = scenario
    settings.LMS_PORTAL_ENABLED = False
    c = s["client"]
    assert c.get(portal_sso.START_PATH, {"organization_id": "101"}).status_code == 403
    r = c.post("/lms/api/auth/login/", {"email": s["u"].email, "password": s["password"]}, format="json")
    assert r.status_code == 200
    token = r.json()["access"]
    assert portal_sso.SESSION_CLAIM not in AccessToken(token)
    c.credentials(HTTP_AUTHORIZATION="Bearer " + token)
    assert c.get("/lms/api/users/me/").status_code == 200
    assert c.post("/lms/api/auth/refresh/", {"refresh": r.json()["refresh"]}, format="json").status_code == 200


def test_encrypted_entitlement_tamper_and_rotated_key_fail_closed(scenario, settings):
    s, c = scenario, scenario["client"]
    result = sign_in(s)
    session = PortalSSOSession.objects.get()
    original = session.entitlement_ciphertext
    session.entitlement_ciphertext = original[:-2] + ("AA" if not original.endswith("AA") else "BB")
    session.save(update_fields=["entitlement_ciphertext"])
    before = len(s["calls"])
    assert c.get("/lms/api/users/me/").status_code in (401, 403)
    assert len(s["calls"]) == before
    assert PortalSSOSession.objects.get().revoked
    # A fresh valid session is denied if the dedicated local key is rotated.
    c.credentials()
    second = sign_in(s)
    settings.LMS_PORTAL_BINDING_KEY = secrets.token_urlsafe(32)
    before = len(s["calls"])
    assert c.post("/lms/api/auth/refresh/", {"refresh": second["refresh"]}, format="json").status_code in (401, 403)
    assert len(s["calls"]) == before


def test_exact_product_account_pin_and_second_context(scenario):
    s, c = scenario, scenario["client"]
    wrong = User.objects.create_user(email="another-mapped-tenant@example.invalid", password=s["password"], is_active=True)
    OrganizationMember.objects.create(user=wrong, organization=s["org"], role=s["role"])
    s["claims"]["product_subject"] = str(wrong.pk)
    assert callback(s, begin(s)).status_code == 403
    assert not PortalSSOSession.objects.exists()
    s["claims"].update(portal_organization="202", product_organization=str(s["other"].pk), product_subject=str(s["second"].pk))
    assert callback(s, begin(s, "202")).status_code == 302
    r = c.post(portal_sso.COMPLETE_PATH, HTTP_ORIGIN=ORIGIN)
    assert r.status_code == 200 and r.json()["user"]["id"] == str(s["second"].pk)
    c.credentials(HTTP_AUTHORIZATION="Bearer " + r.json()["access"])
    assert c.get(f"/lms/api/organizations/{s['other'].pk}/").status_code == 200
    assert c.get(f"/lms/api/organizations/{s['org'].pk}/").status_code == 403


def test_password_bound_refresh_cannot_remint_after_native_change(scenario, monkeypatch):
    s, c = scenario, scenario["client"]
    monkeypatch.setattr(portal_sso.api_settings, "CHECK_REVOKE_TOKEN", True)
    result = sign_in(s)
    assert portal_sso.api_settings.REVOKE_TOKEN_CLAIM in RefreshToken(result["refresh"]).payload
    s["u"].set_password(secrets.token_urlsafe(30))
    s["u"].save(update_fields=["password"])
    before = len(s["calls"])
    r = c.post("/lms/api/auth/refresh/", {"refresh": result["refresh"]}, format="json")
    assert r.status_code in (400, 401, 403)
    assert len(s["calls"]) == before


def test_portal_logout_revokes_even_during_broker_outage(scenario):
    s, c = scenario, scenario["client"]
    result = sign_in(s)
    s["flags"]["fail"] = True
    r = c.post("/lms/api/auth/logout/", {"refresh": result["refresh"]}, format="json")
    assert r.status_code == 205
    s["flags"]["fail"] = False
    assert c.get("/lms/api/users/me/").status_code in (401, 403)
