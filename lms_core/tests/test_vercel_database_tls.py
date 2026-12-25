# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

"""Exercise the hosted settings in a fresh process, without a database connection."""

import os
from pathlib import Path
import subprocess
import sys

import pytest


@pytest.mark.parametrize("direct", [False, True])
def test_hosted_database_settings_use_verified_python_ca_bundle(direct):
    # These are intentionally fictional Neon-shaped URLs. django.setup() loads
    # the configuration only; it does not connect to either endpoint.
    root = Path(__file__).resolve().parents[2]
    environment = {
        "PATH": os.environ.get("PATH", ""),
        "HOME": os.environ.get("HOME", ""),
        "DJANGO_SETTINGS_MODULE": "lms_core.vercel_settings",
        "VERCEL_ENV": "production",
        "LMS_PERSONAL_TEST_ORIGIN": "https://vsph-lms-personal-test.vercel.app",
        "SECRET_KEY": "fictional-local-test-key-only-for-configuration-smoke",
        "DATABASE_URL": (
            "postgresql://fixture:fixture@ep-fixture-pooler.us-east-2.aws.neon.tech/fixture"
            "?sslmode=disable&sslrootcert=/untrusted.pem&channel_binding=disable"
        ),
        "DATABASE_URL_UNPOOLED": (
            "postgresql://fixture:fixture@ep-fixture.us-east-2.aws.neon.tech/fixture"
            "?sslmode=disable&sslrootcert=/untrusted.pem&channel_binding=disable"
        ),
        "REDIS_URL": "rediss://fixture:fixture@redis-fixture.invalid:6379/0",
        "AWS_EC2_METADATA_DISABLED": "true",
        "LMS_USE_UNPOOLED_DB": "1" if direct else "0",
        "LMS_BOOTSTRAP_DEMO": "1" if direct else "0",
    }
    code = """
import os
import certifi
import django
django.setup()
from django.conf import settings
database = settings.DATABASES["default"]
options = database["OPTIONS"]
assert options["sslmode"] == "verify-full"
assert options["sslrootcert"] == certifi.where()
assert os.path.isfile(options["sslrootcert"])
assert options["channel_binding"] == "require"
assert "-pooler." not in database["HOST"] if settings.LMS_USE_UNPOOLED_DB else "-pooler." in database["HOST"]
"""
    result = subprocess.run(
        [sys.executable, "-c", code], cwd=root, env=environment,
        capture_output=True, text=True, check=False,
    )
    assert result.returncode == 0, result.stderr
