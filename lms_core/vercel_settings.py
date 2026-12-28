# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0
"""Settings for the isolated, noncommercial Vercel Hobby demonstration only."""

import os
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import certifi
from django.core.exceptions import ImproperlyConfigured

LMS_PERSONAL_TEST = True
PERSONAL_HOST = "vsph-lms-personal-test.vercel.app"
PERSONAL_CANONICAL_HOST = "vsph-lms.vercel.app"
PERSONAL_BUCKET = "vsph-lms-personal-test"


def _required(name):
    value = os.environ.get(name, "").strip()
    if not value:
        raise ImproperlyConfigured(f"{name} must be configured for the personal test.")
    return value


def _url(value, name):
    try:
        return urlsplit(value)
    except ValueError:
        raise ImproperlyConfigured(f"{name} is not a valid URL.") from None


def _database_url(name):
    value = _required(name)
    parts = _url(value, name)
    if (
        parts.scheme not in {"postgres", "postgresql"}
        or not parts.hostname
        or not parts.hostname.endswith(".neon.tech")
        or not parts.username
        or not parts.path.lstrip("/")
    ):
        raise ImproperlyConfigured(f"{name} must be the isolated Neon PostgreSQL URL.")
    query = dict(parse_qsl(parts.query, keep_blank_values=True))
    # Use the installed Mozilla public CA bundle explicitly: bundled libpq/OpenSSL
    # can have a different default trust-store path on Vercel than Python does.
    # Keep full certificate AND hostname verification and SCRAM channel binding.
    ca_bundle = certifi.where()
    if not os.path.isfile(ca_bundle):
        raise ImproperlyConfigured("The Python trusted CA bundle is unavailable.")
    query.update(
        sslmode="verify-full",
        sslrootcert=ca_bundle,
        channel_binding="require",
        connect_timeout="10",
    )
    return urlunsplit(parts._replace(query=urlencode(query))), parts


def _redis_url():
    parts = _url(_required("REDIS_URL"), "REDIS_URL")
    if parts.scheme not in {"redis", "rediss"} or not parts.hostname:
        raise ImproperlyConfigured("REDIS_URL must be a Redis TCP endpoint.")
    query = dict(parse_qsl(parts.query, keep_blank_values=True))
    query.update(ssl_cert_reqs="required", ssl_check_hostname="True")
    # Never fall back to plaintext Redis, even if a provider omits the TLS scheme.
    return urlunsplit(parts._replace(scheme="rediss", query=urlencode(query)))


SECRET_KEY = _required("SECRET_KEY")
if len(SECRET_KEY) < 32 or SECRET_KEY.startswith("django-insecure"):
    raise ImproperlyConfigured("Use a strong, unique SECRET_KEY for the personal test.")

FRONTEND_URL = _required("LMS_PERSONAL_TEST_ORIGIN").rstrip("/")
if FRONTEND_URL != f"https://{PERSONAL_HOST}":
    raise ImproperlyConfigured("The personal test origin must match its dedicated Vercel domain.")

# No preview database or company/custom domain is used by this deployment.
if os.environ.get("VERCEL_ENV") not in (None, "", "production"):
    raise ImproperlyConfigured("This personal demonstration is configured for production only.")

LMS_USE_UNPOOLED_DB = os.environ.get("LMS_USE_UNPOOLED_DB") == "1"
pooled, pooled_parts = _database_url("DATABASE_URL")
if LMS_USE_UNPOOLED_DB:
    if (
        os.environ.get("LMS_BOOTSTRAP_DEMO") != "1"
        or os.environ.get("VERCEL_ENV") != "production"
    ):
        raise ImproperlyConfigured("The unpooled connection is restricted to the explicit bootstrap.")
    direct, direct_parts = _database_url("DATABASE_URL_UNPOOLED")
    if (
        "-pooler." in direct_parts.hostname
        or pooled_parts.hostname.replace("-pooler.", ".", 1) != direct_parts.hostname
        or pooled_parts.path != direct_parts.path
        or pooled_parts.username != direct_parts.username
    ):
        raise ImproperlyConfigured("The direct and pooled URLs must target the same isolated Neon database.")
    os.environ["DATABASE_URL"] = direct
else:
    os.environ["DATABASE_URL"] = pooled

os.environ["REDIS_URL"] = _redis_url()
os.environ["CELERY_BROKER_URL"] = os.environ["REDIS_URL"]
# Override unsafe development defaults and disable all real mail/secrets access.
os.environ.update(
    DEBUG="False",
    USE_AWS_SECRETS="False",
    USE_S3="False",
    AWS_EC2_METADATA_DISABLED="true",
    AWS_SES_ACCESS_KEY_ID="",
    AWS_SES_SECRET_ACCESS_KEY="",
    EMAIL_BACKEND="django.core.mail.backends.dummy.EmailBackend",
    FRONTEND_URL=FRONTEND_URL,
    BACKEND_PUBLIC_URL=FRONTEND_URL,
    CELERY_TASK_ALWAYS_EAGER="False",
    CELERY_RESULT_BACKEND="django-db",
)

# The ordinary Docker settings are unchanged; only this explicitly selected module
# overrides their defaults. Import after setting required environment variables.
from . import settings as _base  # noqa: E402

for _name in dir(_base):
    if _name.isupper():
        globals()[_name] = getattr(_base, _name)

DEBUG = False
LMS_PERSONAL_TEST = True
ALLOWED_HOSTS = [PERSONAL_HOST, PERSONAL_CANONICAL_HOST]
# Exact hostnames supplied by Vercel for this project, never a wildcard.
for _variable in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
    _host = os.environ.get(_variable, "")
    if (
        _host.startswith("vsph-lms-personal-test-")
        and _host.endswith(".vercel.app")
        and "/" not in _host
        and ":" not in _host
        and _host not in ALLOWED_HOSTS
    ):
        ALLOWED_HOSTS.append(_host)
CSRF_TRUSTED_ORIGINS = [f"https://{host}" for host in ALLOWED_HOSTS]
CORS_ALLOWED_ORIGINS = CSRF_TRUSTED_ORIGINS[:]
CORS_ALLOW_ALL_ORIGINS = False
CORS_ALLOW_PRIVATE_NETWORK = False
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_SSL_REDIRECT = True
STATIC_URL = "/static/"
DATABASES["default"]["CONN_MAX_AGE"] = 0
DATABASES["default"]["DISABLE_SERVER_SIDE_CURSORS"] = not LMS_USE_UNPOOLED_DB
DJANGO_REDIS_IGNORE_EXCEPTIONS = False
CACHES["default"]["OPTIONS"]["IGNORE_EXCEPTIONS"] = False
CACHES["default"]["KEY_PREFIX"] = "vsph-lms-personal-test"
CELERY_BROKER_TRANSPORT_OPTIONS = {"global_keyprefix": "vsph-lms-personal-test:"}

# Neon Object Storage is private, path-style S3. No ephemeral media writes.
_storage_vars = {
    "endpoint_url": os.environ.get("AWS_ENDPOINT_URL_S3", "").strip(),
    "access_key": os.environ.get("AWS_ACCESS_KEY_ID", "").strip(),
    "secret_key": os.environ.get("AWS_SECRET_ACCESS_KEY", "").strip(),
    "region_name": os.environ.get("AWS_REGION", "").strip(),
    "bucket_name": os.environ.get("AWS_STORAGE_BUCKET_NAME", "").strip(),
}
if _storage_vars["bucket_name"] and _storage_vars["bucket_name"] != PERSONAL_BUCKET:
    raise ImproperlyConfigured("Use only the designated personal-test storage bucket.")
LMS_PERSONAL_STORAGE_CONFIGURED = all(_storage_vars.values())
LMS_PERSONAL_BUCKET_NAME = _storage_vars["bucket_name"]
if LMS_PERSONAL_STORAGE_CONFIGURED:
    _endpoint = _url(_storage_vars["endpoint_url"], "AWS_ENDPOINT_URL_S3")
    if (
        _endpoint.scheme != "https"
        or not _endpoint.hostname
        or not _endpoint.hostname.endswith(".neon.tech")
        or _endpoint.username
        or _endpoint.password
        or _endpoint.path not in ("", "/")
        or _endpoint.query
        or _endpoint.fragment
    ):
        raise ImproperlyConfigured("Object storage must use the trusted HTTPS Neon branch endpoint.")
    USE_S3 = True
    STORAGES = {
        "default": {
            "BACKEND": "storages.backends.s3.S3Storage",
            "OPTIONS": {
                **_storage_vars,
                "location": "media",
                "addressing_style": "path",
                "signature_version": "s3v4",
                "default_acl": None,
                "querystring_auth": True,
                "querystring_expire": 900,
                "file_overwrite": False,
                "verify": True,
                "object_parameters": {"CacheControl": "private, no-store"},
            },
        },
        "staticfiles": _base.STORAGES["staticfiles"],
    }
else:
    USE_S3 = False
    STORAGES = {
        "default": {"BACKEND": "lms_core.personal_storage.UnavailablePersonalMediaStorage"},
        "staticfiles": _base.STORAGES["staticfiles"],
    }
