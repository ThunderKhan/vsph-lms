# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

import secrets
from io import StringIO
from unittest.mock import patch

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import DatabaseError

from accounts.models import User
from curriculum.models import Course, LearningMaterial, Quiz, TaskSubmission
from organizations.management.commands import bootstrap_personal_demo as bootstrap
from organizations.models import Batch, BatchStudent, Organization, OrganizationMember
from rbac.models import Role, UserRole


@pytest.fixture
def demo_configuration(settings, monkeypatch):
    settings.LMS_PERSONAL_TEST = True
    settings.LMS_USE_UNPOOLED_DB = True
    settings.FRONTEND_URL = "https://personal-demo.example.test"
    monkeypatch.setenv("LMS_BOOTSTRAP_DEMO", "1")
    monkeypatch.setenv("VERCEL_ENV", "production")
    password = secrets.token_urlsafe(24)
    monkeypatch.setenv("DEMO_PASSWORD", password)
    return password


@pytest.mark.parametrize("unsafe_setting", ["LMS_PERSONAL_TEST", "LMS_USE_UNPOOLED_DB"])
def test_requires_personal_and_direct_database_flags(demo_configuration, settings, unsafe_setting):
    setattr(settings, unsafe_setting, False)
    with patch.object(bootstrap.connection, "cursor") as cursor, pytest.raises(CommandError):
        call_command("bootstrap_personal_demo")
    cursor.assert_not_called()


@pytest.mark.parametrize("key,value", [
    ("LMS_BOOTSTRAP_DEMO", "0"),
    ("VERCEL_ENV", "preview"),
    ("DEMO_PASSWORD", "short"),
    ("DEMO_PASSWORD", "1234567890123456"),
])
def test_refuses_before_database_access(demo_configuration, monkeypatch, key, value):
    monkeypatch.setenv(key, value)
    with patch.object(bootstrap.connection, "cursor") as cursor, pytest.raises(CommandError):
        call_command("bootstrap_personal_demo")
    cursor.assert_not_called()


@pytest.mark.django_db
def test_bootstrap_seed_then_leave_existing_credentials_unchanged(demo_configuration, monkeypatch):
    # Migrations normally install all four roles; recreate them in an isolated
    # test database if a previous transaction test flushed data migrations.
    for role, _ in Role.ROLE_CHOICES:
        Role.objects.get_or_create(name=role)
    with patch("lms_core.personal_storage.ensure_personal_bucket") as bucket, patch.object(bootstrap, "call_command") as migrate:
        output = StringIO()
        call_command("bootstrap_personal_demo", stdout=output)
        migrate.assert_called_once_with("migrate", interactive=False, verbosity=0)
        assert demo_configuration not in output.getvalue()
        assert User.all_objects.count() == 5
        assert Organization.all_objects.get().slug == bootstrap.DEMO_SLUG
        assert OrganizationMember.all_objects.count() == 4
        assert UserRole.all_objects.get().role.name == "superadmin"
        assert Batch.objects.count() == Course.objects.count() == Quiz.objects.count() == 1
        assert BatchStudent.objects.count() == 2
        assert TaskSubmission.objects.get().status == "Pending"
        assert LearningMaterial.objects.get().content_url == "https://personal-demo.example.test/api/docs/"
        before = list(User.all_objects.order_by("email").values_list("id", "password", "is_superuser", "is_staff"))
        assert all(user.check_password(demo_configuration) for user in User.objects.all())
        monkeypatch.setenv("DEMO_PASSWORD", secrets.token_urlsafe(24))
        output = StringIO()
        call_command("bootstrap_personal_demo", stdout=output)
        assert "left unchanged" in output.getvalue()
        assert migrate.call_count == 1
        assert bucket.call_count == 2
        assert before == list(User.all_objects.order_by("email").values_list("id", "password", "is_superuser", "is_staff"))
        assert Course.objects.count() == TaskSubmission.objects.count() == 1


@pytest.mark.django_db
def test_refuses_even_soft_deleted_foreign_accounts(demo_configuration):
    outsider = User.objects.create_user(email="outside@example.test", password=secrets.token_urlsafe(24))
    outsider.delete()
    with patch("lms_core.personal_storage.ensure_personal_bucket") as bucket, patch.object(bootstrap, "call_command") as migrate:
        with pytest.raises(CommandError, match="existing or modified accounts"):
            call_command("bootstrap_personal_demo")
        bucket.assert_not_called()
        migrate.assert_not_called()
    assert User.all_objects.count() == 1
    assert Organization.all_objects.count() == 0


@pytest.mark.django_db
def test_seed_failure_rolls_back_created_data(demo_configuration, monkeypatch):
    for role, _ in Role.ROLE_CHOICES:
        Role.objects.get_or_create(name=role)
    seed = bootstrap._seed_demo

    def fail_after_seed(*args):
        seed(*args)
        raise DatabaseError("synthetic insertion failure")

    monkeypatch.setattr(bootstrap, "_seed_demo", fail_after_seed)
    with patch("lms_core.personal_storage.ensure_personal_bucket"), patch.object(bootstrap, "call_command"):
        with pytest.raises(CommandError, match="database bootstrap failed"):
            call_command("bootstrap_personal_demo")
    assert User.all_objects.count() == Organization.all_objects.count() == Course.all_objects.count() == 0
