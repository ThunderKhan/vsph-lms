# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

from unittest.mock import patch

import pytest
from botocore.exceptions import ClientError
from django.core.files.base import ContentFile
from django.core.management.base import CommandError

from lms_core.personal_storage import (
    PersonalMediaUnavailable,
    UnavailablePersonalMediaStorage,
    ensure_personal_bucket,
)


@pytest.fixture
def personal_storage(settings, monkeypatch):
    monkeypatch.setenv("VERCEL_ENV", "production")
    monkeypatch.setenv("LMS_BOOTSTRAP_DEMO", "1")
    settings.LMS_PERSONAL_TEST = True
    settings.LMS_USE_UNPOOLED_DB = True
    settings.LMS_PERSONAL_STORAGE_CONFIGURED = True
    settings.LMS_PERSONAL_BUCKET_NAME = "vsph-lms-personal-test"
    settings.FRONTEND_URL = "https://vsph-lms-personal-test.vercel.app"
    settings.STORAGES = {
        "default": {
            "BACKEND": "storages.backends.s3.S3Storage",
            "OPTIONS": {
                "endpoint_url": "https://fixture.storage.c-0.us-east-2.aws.neon.tech",
                "access_key": "synthetic",
                "secret_key": "synthetic",
                "region_name": "us-east-2",
            },
        },
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
    }


def _error(code):
    return ClientError({"Error": {"Code": str(code)}, "ResponseMetadata": {"HTTPStatusCode": code}}, "HeadBucket")


def test_missing_guard_makes_no_external_storage_calls(personal_storage, monkeypatch):
    monkeypatch.delenv("LMS_BOOTSTRAP_DEMO")
    with patch("boto3.client") as client, pytest.raises(CommandError):
        ensure_personal_bucket()
    client.assert_not_called()


def test_only_personal_private_bucket_created_and_exact_cors(personal_storage):
    with patch("boto3.client") as boto:
        client = boto.return_value
        client.head_bucket.side_effect = _error(404)
        client.get_bucket_acl.return_value = {"Grants": [{"Grantee": {"Type": "CanonicalUser"}}]}
        ensure_personal_bucket()
        client.create_bucket.assert_called_once_with(Bucket="vsph-lms-personal-test")
        rules = client.put_bucket_cors.call_args.kwargs["CORSConfiguration"]["CORSRules"]
        assert rules[0]["AllowedOrigins"] == ["https://vsph-lms-personal-test.vercel.app"]
        assert rules[0]["AllowedMethods"] == ["GET", "HEAD"]


def test_permission_denial_never_creates_bucket(personal_storage):
    with patch("boto3.client") as boto:
        client = boto.return_value
        client.head_bucket.side_effect = _error(403)
        with pytest.raises(CommandError, match="private Neon bucket"):
            ensure_personal_bucket()
        client.create_bucket.assert_not_called()
        client.put_bucket_cors.assert_not_called()


def test_existing_public_group_grant_refused(personal_storage):
    with patch("boto3.client") as boto:
        client = boto.return_value
        client.get_bucket_acl.return_value = {"Grants": [{"Grantee": {"Type": "Group"}}]}
        with pytest.raises(CommandError, match="group/public"):
            ensure_personal_bucket()
        client.create_bucket.assert_not_called()
        client.put_bucket_cors.assert_not_called()


def test_unconfigured_media_fails_without_ephemeral_write():
    storage = UnavailablePersonalMediaStorage()
    with pytest.raises(PersonalMediaUnavailable):
        storage.save("synthetic.txt", ContentFile(b"demo"))
    assert not storage.exists("synthetic.txt")
