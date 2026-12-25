# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

"""One-time bootstrap for an isolated, synthetic personal-demo database."""

import os
import re
import sys
from contextlib import suppress
from datetime import timedelta
from urllib.parse import urlsplit

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import (
    DataError, DatabaseError, IntegrityError, InterfaceError, InternalError,
    NotSupportedError, OperationalError, ProgrammingError, connection, transaction,
)
from django.utils import timezone

from accounts.models import User
from curriculum.completion import reconcile_node_completion
from curriculum.models import (
    Assessment, Chapter, Course, DiscussionReply, DiscussionThread,
    LearningMaterial, Module, Node, Quiz, QuizOption, QuizQuestion, Task,
    TaskSubmission,
)
from gamification.models import CertificateTemplate
from organizations.models import Batch, BatchStudent, Organization, OrganizationMember
from rbac.models import Role, UserRole


DEMO_SLUG = "lms-personal-demo"
DEMO_NAME = "Personal Demo Academy"
DEMO_DOMAIN = "lms-demo.test"
# None denotes the separate platform superadmin, not an organization member.
DEMO_ACCOUNTS = {
    "superadmin": None,
    "admin": "org_admin",
    "teacher": "teacher",
    "student": "student",
    "sample": "student",
}
BOOTSTRAP_LOCK = 0x4C4D535044454D4F  # Stable, database-local PostgreSQL session lock.


_DB_PHASES = {
    "connect", "advisory-lock", "preflight", "storage", "migrate",
    "post-migrate-preflight", "seed", "commit", "unlock",
}
_DB_ERROR_CLASSES = (
    DataError, IntegrityError, InterfaceError, InternalError, NotSupportedError,
    OperationalError, ProgrammingError, DatabaseError,
)


def _safe_database_failure(error, phase):
    """Report only fixed diagnostic labels and a validated PostgreSQL SQLSTATE."""
    phase = phase if phase in _DB_PHASES else "unknown"
    error_class = next(
        (kind.__name__ for kind in _DB_ERROR_CLASSES if isinstance(error, kind)),
        "DatabaseError",
    )
    # Inspect the driver cause locally, never print its message, args, SQL or
    # diagnostic detail. Connection errors often have no SQLSTATE.
    cause = error.__cause__
    sqlstate = None
    for candidate in (getattr(cause, "pgcode", None), getattr(cause, "sqlstate", None),
                      getattr(error, "pgcode", None), getattr(error, "sqlstate", None)):
        if isinstance(candidate, str) and re.fullmatch(r"[0-9A-Z]{5}", candidate):
            sqlstate = candidate
            break
    message = str(cause if cause is not None else error).lower()
    if "channel binding" in message:
        category = "tls-channel-binding"
    elif any(token in message for token in (
        "certificate verify failed", "certificate verification failed", "certificate validation failed",
        "root certificate file", "could not load root certificate", "self-signed certificate",
        "certificate does not match host name", "ssl certificate",
    )):
        category = "tls-certificate"
    elif (sqlstate and sqlstate.startswith("28")) or "password authentication failed" in message:
        category = "authentication"
    elif sqlstate == "3D000":
        category = "database-name"
    elif sqlstate == "42501" or "permission denied" in message:
        category = "database-permission"
    elif sqlstate == "53300" or "too many connections" in message:
        category = "connection-limit"
    elif any(token in message for token in (
        "could not translate host name", "name or service not known", "temporary failure in name resolution",
        "nodename nor servname provided",
    )):
        category = "dns"
    elif any(token in message for token in (
        "connection timed out", "timeout expired", "connection timeout", "connection refused",
        "network is unreachable", "no route to host", "server closed the connection unexpectedly",
    )):
        category = "network"
    elif "invalid connection option" in message or "invalid sslmode" in message:
        category = "driver-configuration"
    elif "no pg_hba.conf entry" in message:
        category = "access-policy"
    elif "ssl error" in message or "ssl syscall" in message or "tls error" in message:
        category = "tls"
    elif sqlstate and sqlstate.startswith("08"):
        category = "connection"
    elif phase == "connect":
        category = "connection-unspecified"
    else:
        category = "database"
    return (
        "Personal-demo database bootstrap failed; "
        f"phase={phase}, class={error_class}, SQLSTATE={sqlstate or 'none'}, "
        f"category={category}. No database credentials or raw error details logged."
    )


def _demo_email(name):
    return f"{name}@{DEMO_DOMAIN}"


def _validate_configuration():
    if not (
        getattr(settings, "LMS_PERSONAL_TEST", False) is True
        and os.environ.get("LMS_BOOTSTRAP_DEMO") == "1"
        and os.environ.get("VERCEL_ENV") == "production"
        and getattr(settings, "LMS_USE_UNPOOLED_DB", False) is True
        and connection.vendor == "postgresql"
    ):
        raise CommandError("Personal-demo bootstrap requires explicit authorization and a direct PostgreSQL connection.")

    password = os.environ.get("DEMO_PASSWORD", "")
    if len(password) < 16 or password != password.strip():
        raise CommandError("Set DEMO_PASSWORD to at least 16 characters without surrounding whitespace.")
    for name in DEMO_ACCOUNTS:
        candidate = User(email=_demo_email(name), first_name=name.capitalize(), last_name="Demo")
        try:
            validate_password(password, user=candidate)
        except ValidationError:
            # Never echo the credential (including from custom validators).
            raise CommandError("DEMO_PASSWORD does not satisfy the configured password validators.") from None

    frontend_url = getattr(settings, "FRONTEND_URL", "").rstrip("/")
    try:
        parsed = urlsplit(frontend_url)
        valid_origin = (
            parsed.scheme == "https" and bool(parsed.hostname)
            and not parsed.username and not parsed.password
            and not parsed.path and not parsed.query and not parsed.fragment
            and parsed.hostname not in {"localhost", "127.0.0.1", "::1"}
            and not parsed.hostname.endswith(".localhost")
        )
    except ValueError:
        valid_origin = False
    if not valid_origin:
        raise CommandError("Configure FRONTEND_URL as the personal deployment's HTTPS origin.")
    return password, frontend_url


def _verified_existing_demo(users, organizations):
    """Recognize only the complete original demo identity layout; never repair it."""
    expected = {_demo_email(name): role for name, role in DEMO_ACCOUNTS.items()}
    if len(users) != len(expected) or {user.email for user in users} != set(expected):
        return False
    if len(organizations) != 1:
        return False
    org = organizations[0]
    if (
        org.slug != DEMO_SLUG or org.name != DEMO_NAME
        or org.contact_email != _demo_email("admin")
        or org.is_deleted or not org.is_active or org.custom_subdomain
    ):
        return False

    expected_memberships = {}
    superadmin = None
    for user in users:
        role = expected[user.email]
        is_platform_admin = role is None
        if (
            user.is_deleted or not user.is_active or user.status != User.STATUS_ACTIVE
            or user.is_superuser != is_platform_admin or user.is_staff != is_platform_admin
        ):
            return False
        if is_platform_admin:
            superadmin = user
        else:
            expected_memberships[user.pk] = role

    # Include deleted and inactive extra membership rows in the preflight.
    memberships = list(OrganizationMember.all_objects.select_related("role")[:5])
    if len(memberships) != len(expected_memberships):
        return False
    actual_memberships = {}
    for member in memberships:
        if (
            member.is_deleted or not member.is_active or member.organization_id != org.pk
            or member.role.is_deleted
            or list(member.roles.values_list("name", flat=True)) != [member.role.name]
        ):
            return False
        actual_memberships[member.user_id] = member.role.name
    if actual_memberships != expected_memberships:
        return False

    global_roles = list(UserRole.all_objects.select_related("role")[:2])
    return (
        len(global_roles) == 1 and global_roles[0].user_id == superadmin.pk
        and global_roles[0].role.name == "superadmin"
        and not global_roles[0].is_deleted and not global_roles[0].role.is_deleted
    )


def _preflight_database():
    """Return True for an already-seeded database; reject ambiguous or foreign data."""
    tables = set(connection.introspection.table_names())
    identity_tables = {User._meta.db_table, Organization._meta.db_table}
    if not identity_tables <= tables:
        if tables:
            raise CommandError("Refusing to bootstrap a partial or unrecognized database schema.")
        return False

    # Do not rely on soft-delete-filtered managers for this safety check.
    users = list(User.all_objects.all()[:len(DEMO_ACCOUNTS) + 1])
    organizations = list(Organization.all_objects.all()[:2])
    if not users and not organizations:
        return False
    if _verified_existing_demo(users, organizations):
        return True
    raise CommandError("Refusing to bootstrap a database containing existing or modified accounts or organizations.")


def _seed_demo(password, frontend_url):
    """Create complete new sample data atomically: no upserts or existing-account edits."""
    today = timezone.localdate()
    org = Organization.objects.create(
        slug=DEMO_SLUG, name=DEMO_NAME, contact_email=_demo_email("admin"), is_active=True,
    )
    members = {}
    for name, role_name in DEMO_ACCOUNTS.items():
        create_user = User.objects.create_superuser if role_name is None else User.objects.create_user
        user = create_user(
            email=_demo_email(name), password=password, first_name=name.capitalize(),
            last_name="Demo", status=User.STATUS_ACTIVE, is_active=True,
        )
        if role_name is not None:
            members[name] = OrganizationMember.objects.create(
                user=user, organization=org, role=Role.objects.get(name=role_name), is_active=True,
            )

    batch = Batch.objects.create(
        organization=org, name="Demo Batch", start_date=today - timedelta(days=1),
        end_date=today + timedelta(days=365), is_active=True,
    )
    course = Course.objects.create(
        organization=org, title="Web API Fundamentals", status="Published",
        description="Practice requests, status codes, and permissions.",
    )
    batch.courses.add(course)
    trainer = members["teacher"]
    trainer.batches.add(batch)
    course.teachers.add(trainer)
    for name, number in (("student", "DEMO-001"), ("sample", "DEMO-002")):
        member = members[name]
        member.batches.add(batch)
        BatchStudent.objects.create(
            batch=batch, student=member, course=course, student_id_number=number, is_active=True,
        )

    module = Module.objects.create(course=course, title="HTTP Basics", sequence_order=1)
    chapter = Chapter.objects.create(module=module, title="Requests and Responses", sequence_order=1)
    reading = Node.objects.create(
        module=module, chapter=chapter, title="Read: API documentation", sequence_order=1,
        focus_areas="HTTP methods and status codes",
        quick_outline="Open the demo API documentation and explore available endpoints.",
    )
    LearningMaterial.objects.create(
        node=reading, content_type="Link", content_url=f"{frontend_url}/api/docs/",
    )
    practice = Node.objects.create(
        module=module, chapter=chapter, title="Practice: HTTP status codes", sequence_order=2,
        prerequisite_node=reading,
    )
    quiz = Quiz.objects.create(node=practice, name="HTTP Quiz", passing_percentage=50)
    question = QuizQuestion.objects.create(quiz=quiz, question_text="Which HTTP status means OK?")
    QuizOption.objects.bulk_create([
        QuizOption(question=question, option_text=label, is_correct=correct)
        for label, correct in (("200", True), ("404", False), ("500", False))
    ])
    task = Task.objects.create(
        node=practice, title="Explain an HTTP response",
        description="Explain the difference between 200 and 404.", allow_paragraph=True,
    )
    legacy = Node.objects.create(
        module=module, chapter=chapter, title="Practice: assignment grader", sequence_order=3,
        prerequisite_node=practice,
    )
    Assessment.objects.create(
        node=legacy, assignment_type="MCQ", prompt="Which status means Not Found?",
        max_attempts=3, passing_score_percentage=50,
        expected_answer_schema={"points": 10, "correct_option_id": 404},
    )
    CertificateTemplate.objects.create(organization=org, name="Demo Certificate")
    thread = DiscussionThread.objects.create(
        course=course, author=trainer, title="Welcome to the course",
        body="Try the reading, quiz and task, then ask a question here.",
    )
    sample = members["sample"]
    DiscussionReply.objects.create(thread=thread, author=sample, body="Ready to learn how HTTP responses work.")
    reconcile_node_completion(sample, reading, manual=True)
    TaskSubmission.objects.create(
        student=sample, task=task, status="Pending",
        payload={"paragraph": "200 means success. 404 means the requested resource was not found."},
    )
    reconcile_node_completion(sample, practice)


class Command(BaseCommand):
    help = "Migrate and seed an explicitly authorized, isolated personal-demo database once."
    requires_system_checks = []
    requires_migrations_checks = False

    def handle(self, *args, **options):
        password, frontend_url = _validate_configuration()
        phase = "connect"
        acquired = False
        try:
            connection.ensure_connection()
            # Session advisory locking spans migration DDL and the seed transaction.
            # The unpooled connection guard above is essential for session ownership.
            phase = "advisory-lock"
            with connection.cursor() as cursor:
                cursor.execute("SELECT pg_try_advisory_lock(%s)", [BOOTSTRAP_LOCK])
                acquired = cursor.fetchone()[0]
            if not acquired:
                raise CommandError("Another personal-demo bootstrap is already running.")
            phase = "preflight"
            already_seeded = _preflight_database()
            from lms_core.personal_storage import ensure_personal_bucket

            phase = "storage"
            ensure_personal_bucket()
            if already_seeded:
                self.stdout.write("Existing synthetic demo database verified; left unchanged.")
                return
            phase = "migrate"
            call_command("migrate", interactive=False, verbosity=0)
            phase = "post-migrate-preflight"
            with transaction.atomic():
                # Recheck after migration, before creating a single user.
                if _preflight_database():
                    self.stdout.write("Existing synthetic demo database verified; left unchanged.")
                    return
                phase = "seed"
                _seed_demo(password, frontend_url)
                phase = "commit"
        except (DatabaseError, InterfaceError) as error:
            raise CommandError(_safe_database_failure(error, phase)) from None
        finally:
            if acquired:
                # A broken connection during cleanup must not hide the original
                # error. Closing the session also relinquishes its advisory lock.
                original_failure = sys.exc_info()[0] is not None
                try:
                    with connection.cursor() as cursor:
                        cursor.execute("SELECT pg_advisory_unlock(%s)", [BOOTSTRAP_LOCK])
                except (DatabaseError, InterfaceError) as error:
                    with suppress(DatabaseError, InterfaceError):
                        connection.close()
                    if not original_failure:
                        raise CommandError(_safe_database_failure(error, "unlock")) from None
        self.stdout.write(self.style.SUCCESS("Personal demo ready: five synthetic accounts, one batch and course."))
