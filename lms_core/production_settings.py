# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

"""Settings for the same-origin LMS behind a trusted HTTPS gateway.

Use explicitly in production. Local development and tests retain settings.py.
"""
from urllib.parse import urlsplit

from django.core.exceptions import ImproperlyConfigured

from . import settings as base
from .settings import *  # noqa: F403


def require(condition, variable):
    if not condition:
        raise ImproperlyConfigured(f"Production requires a valid {variable}")


require(not base.DEBUG, "DEBUG=False")
require(
    len(base.SECRET_KEY) >= 50
    and len(set(base.SECRET_KEY)) >= 5
    and not base.SECRET_KEY.startswith("django-insecure-"),
    "SECRET_KEY",
)
require(base.FRONTEND_URL == "https://app.vsph.in", "FRONTEND_URL (HTTPS origin, not /lms)")
require(base.BACKEND_PUBLIC_URL == base.FRONTEND_URL, "BACKEND_PUBLIC_URL (same HTTPS origin)")
require(base.ALLOWED_HOSTS == ["app.vsph.in"], "ALLOWED_HOSTS")
require(not base.CORS_ALLOW_ALL_ORIGINS, "CORS_ALLOW_ALL_ORIGINS=False")

require(bool(base.get_secret("DATABASE_URL", default="")), "DATABASE_URL")
database = base.DATABASES["default"]
require(
    database["ENGINE"] == "django.db.backends.postgresql"
    and all(database.get(key) for key in ("HOST", "NAME", "USER", "PASSWORD")),
    "DATABASE_URL (PostgreSQL)",
)
for name, url in (
    ("REDIS_URL", base.CACHES["default"]["LOCATION"]),
    ("CELERY_BROKER_URL", base.CELERY_BROKER_URL),
):
    parsed = urlsplit(url)
    require(parsed.scheme in ("redis", "rediss") and bool(parsed.hostname and parsed.password), name)
require(not base.CELERY_TASK_ALWAYS_EAGER, "CELERY_TASK_ALWAYS_EAGER=False")

# Browser clients use bearer JWT; local session-authenticated media is not a
# suitable production file service. Use an approved private AWS S3 bucket.
require(base.USE_S3, "USE_S3=True")
require(bool(base.AWS_ACCESS_KEY_ID), "AWS_S3_ACCESS_KEY_ID")
require(bool(base.AWS_SECRET_ACCESS_KEY), "AWS_S3_SECRET_ACCESS_KEY")
require(bool(base.AWS_STORAGE_BUCKET_NAME), "AWS_STORAGE_BUCKET_NAME")
AWS_DEFAULT_ACL = None

# The existing mail helper may use SES; its fallback must also send real mail.
require(
    base.EMAIL_BACKEND == "django.core.mail.backends.smtp.EmailBackend",
    "EMAIL_BACKEND (SMTP)",
)
require(
    bool(base.EMAIL_HOST and base.EMAIL_HOST_USER and base.EMAIL_HOST_PASSWORD),
    "EMAIL_HOST, EMAIL_HOST_USER and EMAIL_HOST_PASSWORD",
)
require(base.EMAIL_USE_TLS, "EMAIL_USE_TLS=True")
require(bool(base.DEFAULT_FROM_EMAIL) and base.DEFAULT_FROM_EMAIL != "noreply@lms.com", "DEFAULT_FROM_EMAIL")

CORS_ALLOWED_ORIGINS = [base.FRONTEND_URL]
CSRF_TRUSTED_ORIGINS = [base.FRONTEND_URL]
CORS_ALLOW_PRIVATE_NETWORK = False
SESSION_COOKIE_PATH = CSRF_COOKIE_PATH = "/lms/"
SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = True
SECURE_SSL_REDIRECT = True
# The private origin proxy sets Host and this header, never trusts client values.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
USE_X_FORWARDED_HOST = False
REST_FRAMEWORK = {**base.REST_FRAMEWORK, "NUM_PROXIES": 1}
# HSTS belongs to the shared app.vsph.in HTTPS edge, not one path-mounted app.

# Do not silently disable login throttling when the Redis cache is unavailable.
DJANGO_REDIS_IGNORE_EXCEPTIONS = False
CACHES = {
    "default": {
        **base.CACHES["default"],
        "OPTIONS": {**base.CACHES["default"]["OPTIONS"], "IGNORE_EXCEPTIONS": False},
    },
}
