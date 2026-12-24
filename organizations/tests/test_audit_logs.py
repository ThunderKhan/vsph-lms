# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

from datetime import date, timedelta

import pytest
from rest_framework import status
from rest_framework.test import APIClient

from accounts.models import User
from organizations.models import AuditLog, Organization, OrganizationMember
from rbac.models import Role


@pytest.fixture
def audit_setup(db):
    org = Organization.objects.create(name="Audit Org", slug="audit-org", contact_email="a@org.com")
    admin_role, _ = Role.objects.get_or_create(name="org_admin")
    teacher_role, _ = Role.objects.get_or_create(name="teacher")
    admin = User.objects.create_user(email="admin@audit.com", password="pw")
    teacher = User.objects.create_user(email="teacher@audit.com", password="pw")
    OrganizationMember.objects.create(user=admin, organization=org, role=admin_role)
    OrganizationMember.objects.create(user=teacher, organization=org, role=teacher_role)
    return {"org": org, "admin": admin, "teacher": teacher}


@pytest.mark.django_db
def test_mutating_request_is_recorded_and_admin_can_list(audit_setup):
    org = audit_setup["org"]
    client = APIClient()
    client.force_authenticate(audit_setup["admin"])
    payload = {
        "name": "Audit Batch",
        "start_date": str(date.today()),
        "end_date": str(date.today() + timedelta(days=30)),
    }
    res = client.post(f"/api/organizations/{org.id}/batches/", payload, format="json")
    assert res.status_code == status.HTTP_201_CREATED

    log = AuditLog.objects.get(organization=org, method="POST")
    assert log.user_email == "admin@audit.com"
    assert log.action == "Created"
    assert log.status_code == 201
    assert log.path == f"/api/organizations/{org.id}/batches/"

    res = client.get(f"/api/organizations/{org.id}/audit-logs/")
    assert res.status_code == status.HTTP_200_OK
    assert res.data["count"] == 1
    assert res.data["results"][0]["user_email"] == "admin@audit.com"
    assert res.data["results"][0]["method"] == "POST"

    res = client.get(f"/api/organizations/{org.id}/audit-logs/?search=admin@audit.com&method=POST")
    assert res.data["count"] == 1
    res = client.get(f"/api/organizations/{org.id}/audit-logs/?method=DELETE")
    assert res.data["count"] == 0


@pytest.mark.django_db
def test_audit_logs_require_org_admin(audit_setup):
    org = audit_setup["org"]
    client = APIClient()
    client.force_authenticate(audit_setup["teacher"])
    res = client.get(f"/api/organizations/{org.id}/audit-logs/")
    assert res.status_code == status.HTTP_403_FORBIDDEN
