# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

"""Confidential authorization-code/PKCE client for the VSPH portal.

The portal is authoritative for application grants; LMS is authoritative for
accounts, tenant membership, roles and data. No email matching/provisioning.
"""
import base64
import hashlib
import hmac
import json
import re
import secrets
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta
from urllib.parse import urlencode, urlsplit

import requests
from cryptography.fernet import Fernet, InvalidToken as InvalidCiphertext
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from django.conf import settings
from django.db import transaction
from django.http import JsonResponse, HttpResponseRedirect
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework.throttling import SimpleRateThrottle
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.utils import get_md5_hash_password

from accounts.models import PortalSSOAttempt, PortalSSOSession, User
from organizations.models import OrganizationMember
from accounts.serializers import UserSerializer

CLIENT_ID = "vsph-lms"
START_PATH = "/lms/api/auth/portal/start/"
CALLBACK_PATH = "/lms/api/auth/portal/callback/"
COMPLETE_PATH = "/lms/api/auth/portal/complete/"
FINISH_PATH = "/lms/portal-login"
COOKIE_PATH = "/lms/api/auth/portal/"
ATTEMPT_COOKIE = "lms_portal_attempt"
COMPLETE_COOKIE = "lms_portal_complete"
SESSION_CLAIM = "lms_portal_session"
TENANT_CLAIM = "lms_portal_org"
NATIVE_ROLES = {"org_admin", "teacher", "student"}
TOKEN_PATTERN = re.compile(r"[A-Za-z0-9_-]{43}\Z")
ID_PATTERN = re.compile(r"[1-9][0-9]{0,15}\Z")
FAILURE = "Portal sign-in is unavailable or no longer authorized."


class PortalSSOError(Exception):
    pass


class PortalSSORevoked(PortalSSOError):
    pass


class PortalTokenRevoked(AuthenticationFailed):
    def __init__(self, session_id):
        self.session_id = session_id
        super().__init__(FAILURE, code="portal_session_invalid")


def revoke(session_id):
    PortalSSOSession.objects.filter(pk=session_id).update(revoked=True, entitlement_ciphertext="")


def decimal(value):
    if isinstance(value, str) and ID_PATTERN.fullmatch(value) and int(value) <= 9007199254740991:
        return value
    raise PortalSSOError()


def native_uuid(value):
    try:
        if not isinstance(value, str) or str(uuid.UUID(value)) != value:
            raise PortalSSOError()
        return value
    except (ValueError, AttributeError, TypeError) as exc:
        raise PortalSSOError() from exc


def opaque(value):
    if not isinstance(value, str) or not TOKEN_PATTERN.fullmatch(value):
        raise PortalSSOError()
    return value


def digest(value):
    return hashlib.sha256(value.encode("ascii")).hexdigest()


def safe_origin(value):
    try:
        parsed = urlsplit(value)
        if parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment or not parsed.hostname:
            raise PortalSSOError()
        if parsed.scheme == "https":
            pass
        elif parsed.scheme == "http" and settings.DEBUG and parsed.hostname in {"localhost", "127.0.0.1", "::1"}:
            pass
        else:
            raise PortalSSOError()
        if value != f"{parsed.scheme}://{parsed.netloc}":
            raise PortalSSOError()
        return value
    except (TypeError, ValueError) as exc:
        raise PortalSSOError() from exc


@dataclass(frozen=True)
class Config:
    issuer: str
    backchannel: str
    secret: str
    key: bytes
    organizations: dict
    links: frozenset

    @property
    def redirect_uri(self):
        return self.issuer + CALLBACK_PATH

    @property
    def secure(self):
        return self.issuer.startswith("https://")


def config():
    if not getattr(settings, "LMS_PORTAL_ENABLED", False):
        raise PortalSSOError()
    public = safe_origin(settings.LMS_PORTAL_PUBLIC_ORIGIN)
    backchannel = safe_origin(settings.LMS_PORTAL_BACKCHANNEL_ORIGIN or public)
    secret = settings.LMS_PORTAL_CLIENT_SECRET
    if not isinstance(secret, str) or not re.fullmatch(r"[A-Za-z0-9_-]{43,256}", secret) or len(set(secret)) < 16:
        raise PortalSSOError()
    try:
        raw = json.loads(settings.LMS_PORTAL_LINKS_JSON)
        if not isinstance(raw, list) or not raw or len(raw) > 500:
            raise PortalSSOError()
        orgs, links, identities, native_users = {}, set(), set(), set()
        for row in raw:
            if not isinstance(row, dict) or set(row) != {"subject", "portal_organization", "product_subject", "product_organization"}:
                raise PortalSSOError()
            link = (decimal(row["subject"]), decimal(row["portal_organization"]), native_uuid(row["product_subject"]), decimal(row["product_organization"]))
            subject, portal_org, product_subject, product_org = link
            if (subject, portal_org) in identities or product_subject in native_users or (portal_org in orgs and orgs[portal_org] != product_org):
                raise PortalSSOError()
            identities.add((subject, portal_org))
            native_users.add(product_subject)
            orgs[portal_org] = product_org
            links.add(link)
        if len(set(orgs.values())) != len(orgs):
            raise PortalSSOError()
    except (ValueError, TypeError) as exc:
        raise PortalSSOError() from exc
    encryption_key = opaque(settings.LMS_PORTAL_BINDING_KEY)
    if encryption_key == secret or len(set(encryption_key)) < 16:
        raise PortalSSOError()
    key = base64.urlsafe_b64decode(encryption_key + "=")
    if base64.urlsafe_b64encode(key).decode("ascii").rstrip("=") != encryption_key:
        raise PortalSSOError()
    return Config(public, backchannel, secret, key, orgs, frozenset(links))


def cipher(cfg, purpose):
    material = HKDF(algorithm=hashes.SHA256(), length=32, salt=b"vsph-lms-portal-sso-v1", info=purpose.encode("ascii")).derive(cfg.key)
    return Fernet(base64.urlsafe_b64encode(material))


def seal(cfg, purpose, identifier, value):
    return cipher(cfg, purpose).encrypt(json.dumps({"context": identifier, "value": value}, separators=(",", ":")).encode()).decode("ascii")


def unseal(cfg, purpose, identifier, ciphertext):
    try:
        record = json.loads(cipher(cfg, purpose).decrypt(ciphertext.encode("ascii")))
        if record.get("context") != identifier or not isinstance(record.get("value"), str):
            raise PortalSSOError()
        return record["value"]
    except (InvalidCiphertext, ValueError, TypeError, AttributeError, UnicodeError) as exc:
        raise PortalSSOError() from exc


def broker(cfg, endpoint, body):
    # Exact configured origin, client authentication and no redirect following.
    try:
        with requests.Session() as client:
            client.trust_env = False
            response = client.post(
                cfg.backchannel + "/portal-api/sso/" + endpoint,
                data=body, auth=(CLIENT_ID, cfg.secret), headers={"Origin": cfg.issuer, "Accept": "application/json"},
                timeout=(2, 4), allow_redirects=False,
            )
            if response.status_code != 200 or len(response.content) > 8192:
                raise PortalSSOError()
            value = response.json()
            if not isinstance(value, dict):
                raise PortalSSOError()
            return value
    except (requests.RequestException, ValueError) as exc:
        # No entitlement, credential, URL query or provider body in exceptions.
        raise PortalSSOError() from exc


def binding(cfg, claims):
    if claims.get("issuer") != cfg.issuer or claims.get("audience") != CLIENT_ID:
        raise PortalSSOError()
    portal_subject = decimal(claims.get("subject"))
    portal_org = decimal(claims.get("portal_organization"))
    product_subject = native_uuid(claims.get("product_subject"))
    product_org = decimal(claims.get("product_organization"))
    link = (portal_subject, portal_org, product_subject, product_org)
    if link not in cfg.links or cfg.organizations.get(portal_org) != product_org:
        raise PortalSSOError()
    return link


def tenant_member(user, org_id):
    if not user.is_active or user.is_deleted or user.status != User.STATUS_ACTIVE or user.is_staff or user.is_superuser or user.must_change_password:
        raise PortalSSOError()
    # All global roles and additional memberships are excluded from this narrow
    # launch lane, including inactive memberships that a legacy endpoint could
    # otherwise expose. Multiple portal orgs require separate native accounts.
    if user.roles.exists():
        raise PortalSSOError()
    memberships = list(OrganizationMember.objects.filter(user=user).select_related("organization", "role").prefetch_related("roles")[:2])
    if len(memberships) != 1:
        raise PortalSSOError()
    member = memberships[0]
    if (str(member.organization_id) != str(org_id) or not member.is_active or not member.organization.is_active
            or member.organization.is_deleted or member.role.is_deleted or member.role.name not in NATIVE_ROLES
            or not {r.name for r in member.roles.all() if not r.is_deleted}.issubset(NATIVE_ROLES)):
        raise PortalSSOError()
    return member


def role_signature(member):
    return member.role.name + ":" + ",".join(sorted(r.name for r in member.roles.all() if not r.is_deleted))


def introspect(session, cfg):
    if session.revoked or not session.entitlement_ciphertext or session.expires_at <= timezone.now():
        raise PortalSSOError()
    try:
        entitlement = opaque(unseal(cfg, "entitlement-v1", str(session.pk), session.entitlement_ciphertext))
    except PortalSSOError as exc:
        raise PortalSSORevoked() from exc
    answer = broker(cfg, "introspect", {"token": entitlement})
    if answer.get("active") is not True:
        raise PortalSSORevoked()
    expected = (session.portal_subject, session.portal_organization, str(session.user_id), str(session.organization_id))
    try:
        if binding(cfg, answer) != expected:
            raise PortalSSORevoked()
    except PortalSSOError as exc:
        raise PortalSSORevoked() from exc
    try:
        remote_expiry = datetime.fromisoformat(answer["expires_at"].replace("Z", "+00:00"))
        if remote_expiry.tzinfo is None or remote_expiry <= timezone.now():
            raise PortalSSOError()
    except (KeyError, TypeError, ValueError, AttributeError) as exc:
        raise PortalSSOError() from exc
    try:
        member = tenant_member(session.user, session.organization_id)
        if member.uuid != session.native_membership or role_signature(member) != session.native_role:
            raise PortalSSORevoked()
        return member
    except PortalSSOError as exc:
        raise PortalSSORevoked() from exc


def verify_token(user, token, *, lock=False):
    try:
        cfg = config()
        local_id = native_uuid(token.get(SESSION_CLAIM))
        query = PortalSSOSession.objects.select_related("user", "organization")
        if lock:
            query = query.select_for_update()
        session = query.get(pk=local_id, user_id=user.pk)
        if token.get(TENANT_CLAIM) != session.organization_id or token.get(api_settings.USER_ID_CLAIM) != str(user.pk):
            raise PortalSSOError()
        # In the pilot CHECK_REVOKE_TOKEN is enabled. Never mint a new
        # password-bound JWT from a refresh carrying an earlier password hash.
        if api_settings.CHECK_REVOKE_TOKEN and token.get(api_settings.REVOKE_TOKEN_CLAIM) != get_md5_hash_password(user.password):
            raise PortalSSORevoked()
        member = introspect(session, cfg)
        return session, member
    except PortalSSORevoked as exc:
        revoke(session.pk)
        raise PortalTokenRevoked(session.pk) from exc
    except (PortalSSOError, PortalSSOSession.DoesNotExist) as exc:
        raise AuthenticationFailed(FAILURE, code="portal_session_invalid") from exc


def verify_logout(user, token):
    """Allow only revocation of one's own local session during broker outage."""
    try:
        local_id = native_uuid(token.get(SESSION_CLAIM))
        session = PortalSSOSession.objects.get(pk=local_id, user_id=user.pk)
        if token.get(TENANT_CLAIM) != session.organization_id or token.get(api_settings.USER_ID_CLAIM) != str(user.pk):
            raise PortalSSOError()
    except (PortalSSOError, PortalSSOSession.DoesNotExist) as exc:
        raise AuthenticationFailed(FAILURE, code="portal_session_invalid") from exc


# Audited native tenant route names; new endpoints require explicit review.
TENANT_ROUTES = {
    "organization-detail", "organization-analytics-overview",
    "organization-members-list", "organization-members-detail",
    "organization-staff-list", "organization-staff-detail",
    "organization-batches-list", "organization-batches-detail",
    "organization-batch-students-list", "organization-batch-students-detail",
    "organization-students-list", "organization-students-detail",
    "organization-batch-students-download-template", "organization-students-download-template",
    "teacher-dashboard", "org-admin-batches-overview", "organization-audit-logs",
    "course-list-create", "course-detail", "module-list-create", "module-detail",
    "chapter-list-create", "chapter-detail", "chapter-node-reorder", "module-node-reorder",
    "node-create", "node-detail", "node-content-update",
    "course-roadmap", "discussion-list-create", "discussion-reply-create",
    "pending-evaluations", "teacher-task-review", "export-all-learners-progress",
    "learner-progress", "node-submission-detail", "student-enrolled-courses", "student-personal-progress",
    "admin_dashboard", "teacher_dashboard", "student_dashboard",
    "organization-certificates", "organization-certificate-download", "course-certificate-claim",
    "course-certificate-claim-legacy", "organization-certificate-template",
}
# Keep global identity provisioning, role assignment, email, and shared account
# mutation on the existing independent LMS sign-in path, not the demo bridge.
IDENTITY_ROUTES = {
    "organization-members-list", "organization-members-detail", "organization-staff-list",
    "organization-staff-detail", "organization-batch-students-list", "organization-batch-students-detail",
    "organization-students-list", "organization-students-detail",
}


def guard_scope(request, session, member):
    """Extra portal session boundary. Native DRF role/enrollment checks still apply."""
    match = request.resolver_match
    if not match:
        raise PermissionDenied(FAILURE)
    path, method, name = request.path, request.method, match.url_name
    org_id = str(member.organization_id)
    kwargs = match.kwargs

    if path == "/lms/api/auth/logout/" and method == "POST":
        return
    if path == "/lms/api/auth/change-password/" and method == "POST":
        return  # still requires the existing native password
    if path == "/lms/api/users/me/" and method in {"GET", "HEAD", "PATCH"}:
        return
    if path == f"/lms/api/users/{session.user_id}/" and method in {"GET", "HEAD"}:
        return
    if path == "/lms/api/roles/org-roles/" and method in {"GET", "HEAD"}:
        return
    if path == "/lms/api/organizations/" and method in {"GET", "HEAD"}:
        return  # native queryset is limited to the user's sole membership
    if name in {"user-certificates", "current-user-certificates"} and method in {"GET", "HEAD"}:
        if (kwargs.get("user_id") is None or str(kwargs["user_id"]) == str(session.user_id)) and request.query_params.get("org_id") == org_id:
            return

    # All existing tenant-specific routes come with an explicit tenant URL.
    explicit = kwargs.get("org_id", kwargs.get("org_pk"))
    if name in {"organization-detail", "organization-analytics-overview"}:
        explicit = kwargs.get("pk")
    if explicit is not None and str(explicit) == org_id and name in TENANT_ROUTES:
        if name in IDENTITY_ROUTES and method not in {"GET", "HEAD"}:
            raise PermissionDenied(FAILURE, code="portal_scope_required")
        if any(request.query_params.get(key) not in (None, org_id) for key in ("org_id", "org_pk", "organization", "organization_id")):
            raise PermissionDenied(FAILURE)
        if path.startswith(f"/lms/api/organizations/{org_id}/") or path.startswith(f"/lms/api/organizations/analytics/{org_id}/"):
            # Reject foreign parent IDs before view logic; the view must still
            # check the actual nested relation and native role/enrollment.
            from curriculum.models import Course, Module, Chapter, Node, TaskSubmission, DiscussionThread
            from gamification.models import Certificate
            from organizations.models import Batch
            checks = {
                "course_id": (Course, "organization_id"),
                "module_id": (Module, "course__organization_id"),
                "chapter_id": (Chapter, "module__course__organization_id"),
                "node_id": (Node, "module__course__organization_id"),
                "batch_id": (Batch, "organization_id"),
                "batch_pk": (Batch, "organization_id"),
                "submission_id": (TaskSubmission, "task__node__module__course__organization_id"),
                "thread_id": (DiscussionThread, "course__organization_id"),
                "certificate_id": (Certificate, "organization_id"),
            }
            for key, (model, relation) in checks.items():
                if key in kwargs and not model.objects.filter(pk=kwargs[key], **{relation: org_id}).exists():
                    raise PermissionDenied(FAILURE)
            if "teacher_id" in kwargs:
                if member.role.name != "org_admin" and str(kwargs["teacher_id"]) != str(session.user_id):
                    raise PermissionDenied(FAILURE)
                if not OrganizationMember.objects.filter(
                    organization_id=org_id, user_id=kwargs["teacher_id"], is_active=True
                ).exists():
                    raise PermissionDenied(FAILURE)
            # Global role management and platform administration are not routed
            # here. Tenant-local native permission checks remain authoritative.
            return

    # Historic routes with a global node/quiz ID resolve their actual tenant.
    if name in {"node-complete", "assignment-submission", "task-submission", "teacher-task-submissions", "student-task-result"}:
        from curriculum.models import Node
        if Node.objects.filter(pk=kwargs.get("node_id"), module__course__organization_id=org_id).exists():
            return
    if name == "quiz-submission":
        from curriculum.models import Quiz
        if Quiz.objects.filter(pk=kwargs.get("quiz_id"), node__module__course__organization_id=org_id).exists():
            return
    # Fail closed on platform collections, user-role assignment, global
    # certificate/history routes or new unclassified non-tenant endpoints.
    raise PermissionDenied(FAILURE, code="portal_scope_required")


def mint_tokens(session, member):
    user = session.user
    seconds = int((session.expires_at - timezone.now()).total_seconds())
    if seconds < 1:
        raise PortalSSOError()
    refresh = RefreshToken()
    refresh[api_settings.USER_ID_CLAIM] = str(user.pk)
    if api_settings.CHECK_REVOKE_TOKEN:
        refresh[api_settings.REVOKE_TOKEN_CLAIM] = get_md5_hash_password(user.password)
    refresh[SESSION_CLAIM] = str(session.pk)
    refresh[TENANT_CLAIM] = member.organization_id
    refresh.set_exp(lifetime=timedelta(seconds=seconds))
    refresh.outstand()  # store only the already-scoped token
    access = refresh.access_token
    access.set_exp(lifetime=min(api_settings.ACCESS_TOKEN_LIFETIME, timedelta(seconds=seconds)))
    return str(access), str(refresh)


def response_headers(response):
    response["Cache-Control"] = "no-store"
    response["Referrer-Policy"] = "no-referrer"
    return response


def fail(code=400):
    return response_headers(JsonResponse({"detail": FAILURE}, status=code))


def cookie(response, key, value, cfg, seconds):
    response.set_cookie(key, value, max_age=seconds, secure=cfg.secure, httponly=True, samesite="Lax", path=COOKIE_PATH)


def clear_cookie(response, key):
    response.delete_cookie(key, path=COOKIE_PATH, samesite="Lax")


def redirect_to(target):
    return response_headers(HttpResponseRedirect(target))


class PortalStartThrottle(SimpleRateThrottle):
    scope = "auth_token"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": "portal_sso_start", "ident": self.get_ident(request)}


@transaction.non_atomic_requests
@require_GET
def start(request):
    try:
        cfg = config()
        if not PortalStartThrottle().allow_request(request, None):
            return fail(429)
        if set(request.GET) != {"organization_id"} or len(request.GET.getlist("organization_id")) != 1:
            raise PortalSSOError()
        org = decimal(request.GET.get("organization_id"))
        if org not in cfg.organizations:
            raise PortalSSOError()
        state = secrets.token_urlsafe(32)
        verifier = secrets.token_urlsafe(48)
        browser_key = secrets.token_urlsafe(32)
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest()).decode().rstrip("=")
        now = timezone.now()
        PortalSSOAttempt.objects.filter(expires_at__lte=now).delete()
        PortalSSOSession.objects.filter(expires_at__lte=now).delete()
        cookie_digest = digest(browser_key)
        PortalSSOAttempt.objects.create(cookie_digest=cookie_digest, state_digest=digest(state),
                                        verifier_ciphertext=seal(cfg, "pkce-v1", cookie_digest, verifier),
                                        portal_organization=org, expires_at=now + timedelta(minutes=5))
        params = {"response_type": "code", "client_id": CLIENT_ID, "redirect_uri": cfg.redirect_uri, "state": state,
                  "code_challenge": challenge, "code_challenge_method": "S256", "organization_id": org}
        response = redirect_to(cfg.issuer + "/portal-api/sso/authorize?" + urlencode(params))
        cookie(response, ATTEMPT_COOKIE, browser_key, cfg, 300)
        clear_cookie(response, COMPLETE_COOKIE)
        return response
    except PortalSSOError:
        return fail(403)


@transaction.non_atomic_requests
@require_GET
def callback(request):
    try:
        cfg = config()
        browser_key = opaque(request.COOKIES.get(ATTEMPT_COOKIE))
        state = opaque(request.GET.get("state"))
        if any(len(request.GET.getlist(key)) != 1 for key in request.GET):
            raise PortalSSOError()
        if set(request.GET) not in ({"state", "code"}, {"state", "error"}):
            raise PortalSSOError()
        with transaction.atomic():
            attempt = PortalSSOAttempt.objects.select_for_update().get(cookie_digest=digest(browser_key), expires_at__gt=timezone.now())
            if not hmac.compare_digest(attempt.state_digest, digest(state)):
                raise PortalSSOError()
            org = attempt.portal_organization
            verifier = unseal(cfg, "pkce-v1", attempt.cookie_digest, attempt.verifier_ciphertext)
            if not re.fullmatch(r"[A-Za-z0-9_-]{43,128}", verifier):
                raise PortalSSOError()
            attempt.delete()  # claim once before the backchannel, including failure
        if "error" in request.GET:
            raise PortalSSOError()
        code = opaque(request.GET.get("code"))
        reply = broker(cfg, "token", {"grant_type": "authorization_code", "code": code,
                                     "redirect_uri": cfg.redirect_uri, "code_verifier": verifier})
        portal_sub, portal_org, product_sub, product_org = binding(cfg, reply)
        ttl = reply.get("expires_in")
        if portal_org != org or reply.get("token_type") != "Bearer" or type(ttl) is not int or not 1 <= ttl <= 28800:
            raise PortalSSOError()
        user = User.objects.get(pk=product_sub)
        member = tenant_member(user, product_org)
        completion = secrets.token_urlsafe(32)
        now = timezone.now()
        session_id = uuid.uuid4()
        PortalSSOSession.objects.create(
            id=session_id, user=user, organization=member.organization, native_membership=member.uuid, native_role=role_signature(member),
            portal_subject=portal_sub, portal_organization=portal_org,
            entitlement_ciphertext=seal(cfg, "entitlement-v1", str(session_id), opaque(reply.get("access_token"))),
            expires_at=now + timedelta(seconds=ttl),
            completion_digest=digest(completion), completion_expires_at=now + timedelta(seconds=60),
        )
        response = redirect_to(cfg.issuer + FINISH_PATH)
        clear_cookie(response, ATTEMPT_COOKIE)
        cookie(response, COMPLETE_COOKIE, completion, cfg, 60)
        return response
    except (PortalSSOError, PortalSSOAttempt.DoesNotExist, User.DoesNotExist):
        response = fail(403)
        clear_cookie(response, ATTEMPT_COOKIE)
        clear_cookie(response, COMPLETE_COOKIE)
        return response


# Dedicated one-use cookie + exact Origin is the CSRF barrier for this completion,
# not a normal Django session. This does not exempt any existing auth endpoint.
@transaction.non_atomic_requests
@csrf_exempt
@require_POST
def complete(request):
    session = None
    try:
        cfg = config()
        if request.headers.get("Origin") != cfg.issuer or request.headers.get("Authorization"):
            raise PortalSSOError()
        completion = opaque(request.COOKIES.get(COMPLETE_COOKIE))
        with transaction.atomic():
            session = PortalSSOSession.objects.select_for_update().select_related("user", "organization").get(
                completion_digest=digest(completion), completion_expires_at__gt=timezone.now(), revoked=False)
            session.completion_digest = None
            session.completion_expires_at = None
            session.save(update_fields=["completion_digest", "completion_expires_at"])
        member = introspect(session, cfg)
        access, refresh = mint_tokens(session, member)
        response = response_headers(JsonResponse({
            "access": access, "refresh": refresh, "user": UserSerializer(session.user).data,
            "must_change_password": False, "portal_role": member.role.name,
        }))
    except (PortalSSOError, PortalSSOSession.DoesNotExist):
        if session is not None:
            PortalSSOSession.objects.filter(pk=session.pk).update(revoked=True, entitlement_ciphertext="")
        response = fail(403)
    clear_cookie(response, COMPLETE_COOKIE)
    return response
