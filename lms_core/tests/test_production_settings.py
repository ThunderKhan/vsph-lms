# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

"""Exercise production configuration in fresh processes without contacting services."""
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]


def production_env():
    return {
        "DJANGO_SETTINGS_MODULE": "lms_core.production_settings",
        "AWS_EC2_METADATA_DISABLED": "true",
        "SECRET_KEY": "only-for-test-" + "abc123-" * 8,
        "DEBUG": "False",
        "ALLOWED_HOSTS": "app.vsph.in",
        "FRONTEND_URL": "https://app.vsph.in",
        "BACKEND_PUBLIC_URL": "https://app.vsph.in",
        "DB_HOST": "127.0.0.1",
        "DATABASE_URL": "postgresql://user:synthetic@127.0.0.1:1/lms?sslmode=verify-full",
        "REDIS_URL": "rediss://:synthetic@127.0.0.1:1/1",
        "CELERY_BROKER_URL": "rediss://:synthetic@127.0.0.1:1/0?ssl_cert_reqs=required",
        "USE_S3": "True",
        "AWS_S3_ACCESS_KEY_ID": "synthetic",
        "AWS_S3_SECRET_ACCESS_KEY": "synthetic",
        "AWS_STORAGE_BUCKET_NAME": "lms-test-only",
        "EMAIL_BACKEND": "django.core.mail.backends.smtp.EmailBackend",
        "EMAIL_HOST": "smtp.example.invalid",
        "EMAIL_HOST_USER": "lms@example.invalid",
        "EMAIL_HOST_PASSWORD": "synthetic",
        "DEFAULT_FROM_EMAIL": "lms@example.invalid",
    }


def run_settings(code, **overrides):
    env = production_env()
    env.update(overrides)
    return subprocess.run(
        [sys.executable, "-c", code],
        cwd=ROOT, env=env, capture_output=True, text=True, timeout=90,
    )


def test_production_settings_are_safe_and_namespaced():
    result = run_settings("""
import django
django.setup()
from django.conf import settings
from django.core.management import call_command
from django.urls import resolve, Resolver404
from lms_core.email_utils import build_frontend_url
assert settings.CORS_ALLOWED_ORIGINS == ['https://app.vsph.in']
assert settings.CSRF_TRUSTED_ORIGINS == ['https://app.vsph.in']
assert settings.SESSION_COOKIE_SECURE and settings.CSRF_COOKIE_SECURE
assert settings.SESSION_COOKIE_PATH == settings.CSRF_COOKIE_PATH == '/lms/'
assert settings.AWS_QUERYSTRING_AUTH
assert not settings.CACHES['default']['OPTIONS']['IGNORE_EXCEPTIONS']
assert build_frontend_url('/lms/reset-password') == 'https://app.vsph.in/lms/reset-password'
resolve('/lms/api/auth/login/')
try:
    resolve('/lms/media/private.txt')
except Resolver404:
    pass
else:
    raise AssertionError('Local media URL was exposed with S3 enabled')
from django.core.checks import run_checks
assert {x.id for x in run_checks(tags=['security'], include_deployment_checks=True)} <= {'security.W004'}
call_command('check', deploy=True, tags=['security', 'urls'], fail_level='ERROR')
""")
    assert result.returncode == 0, result.stdout + result.stderr


@pytest.mark.parametrize(("key", "value"), [
    ("FRONTEND_URL", "https://app.vsph.in/lms"),
    ("BACKEND_PUBLIC_URL", "https://app.vsph.in/lms/api"),
    ("SECRET_KEY", "django-insecure-default"),
    ("ALLOWED_HOSTS", "*"),
    ("DEBUG", "True"),
    ("CORS_ALLOW_ALL_ORIGINS", "True"),
    ("DATABASE_URL", ""),
    ("DATABASE_URL", "postgresql://user@127.0.0.1:1/lms"),
    ("REDIS_URL", "memory://"),
    ("REDIS_URL", "redis://127.0.0.1:1/1"),
    ("CELERY_BROKER_URL", "memory://"),
    ("CELERY_TASK_ALWAYS_EAGER", "True"),
    ("USE_S3", "False"),
    ("EMAIL_BACKEND", "django.core.mail.backends.console.EmailBackend"),
])
def test_production_rejects_unsafe_configuration(key, value):
    result = run_settings("import lms_core.production_settings", **{key: value})
    assert result.returncode != 0
    assert key in result.stderr
