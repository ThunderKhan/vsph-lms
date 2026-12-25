# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0
"""Fail-closed media storage and explicitly guarded Neon bucket setup."""

import os

from django.conf import settings
from django.core.files.storage import Storage
from django.core.management.base import CommandError
from rest_framework.exceptions import APIException


class PersonalMediaUnavailable(APIException):
    status_code = 503
    default_detail = "Persistent media storage is not configured for this personal test."
    default_code = "media_storage_unavailable"


class UnavailablePersonalMediaStorage(Storage):
    """Never report a successful write to an ephemeral filesystem."""

    def _open(self, name, mode="rb"):
        raise FileNotFoundError("Persistent media is unavailable.")

    def _save(self, name, content):
        raise PersonalMediaUnavailable()

    def exists(self, name):
        return False

    def delete(self, name):
        raise PersonalMediaUnavailable()

    def url(self, name):
        # No development media files are served by this deployment.
        raise PersonalMediaUnavailable()


def ensure_personal_bucket():
    """Inspect/create only the dedicated private bucket during explicit bootstrap."""
    if not (
        getattr(settings, "LMS_PERSONAL_TEST", False)
        and getattr(settings, "LMS_USE_UNPOOLED_DB", False)
        and os.environ.get("LMS_BOOTSTRAP_DEMO") == "1"
        and os.environ.get("VERCEL_ENV") == "production"
    ):
        raise CommandError("Storage setup requires the explicit personal-test bootstrap.")
    bucket = getattr(settings, "LMS_PERSONAL_BUCKET_NAME", "")
    if not bucket:
        return  # intentionally configured without persistent media
    if bucket != "vsph-lms-personal-test" or not getattr(settings, "LMS_PERSONAL_STORAGE_CONFIGURED", False):
        raise CommandError("Personal-test bucket or Neon storage integration configuration is missing.")

    import boto3
    from botocore.config import Config
    from botocore.exceptions import BotoCoreError, ClientError

    options = settings.STORAGES["default"]["OPTIONS"]
    try:
        client = boto3.client(
            "s3",
            endpoint_url=options["endpoint_url"],
            aws_access_key_id=options["access_key"],
            aws_secret_access_key=options["secret_key"],
            region_name=options["region_name"],
            config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
                connect_timeout=5,
                read_timeout=15,
                retries={"max_attempts": 1, "mode": "standard"},
            ),
        )
        try:
            client.head_bucket(Bucket=bucket)
        except ClientError as exc:
            if exc.response.get("ResponseMetadata", {}).get("HTTPStatusCode") != 404:
                raise
            # Neon guarantees buckets created through the S3 wire API are private.
            client.create_bucket(Bucket=bucket)

        # Never accept a pre-existing bucket with publicly granted ACLs.
        acl = client.get_bucket_acl(Bucket=bucket)
        if any(
            grant.get("Grantee", {}).get("Type") == "Group"
            for grant in acl.get("Grants", [])
        ):
            raise CommandError("The personal bucket has group/public grants; use a private bucket.")
        # Uploads pass through the authenticated Django API. Browsers only read
        # signed objects, from this exact personal application's origin.
        client.put_bucket_cors(
            Bucket=bucket,
            CORSConfiguration={
                "CORSRules": [{
                    "AllowedOrigins": [settings.FRONTEND_URL],
                    "AllowedMethods": ["GET", "HEAD"],
                    "AllowedHeaders": ["*"],
                    "ExposeHeaders": ["Content-Type", "Content-Length", "ETag", "Accept-Ranges"],
                    "MaxAgeSeconds": 300,
                }],
            },
        )
    except (BotoCoreError, ClientError):
        raise CommandError(
            "Could not check/create/configure the designated private Neon bucket. "
            "Verify the integration's bucket permission or create the private bucket in Neon."
        ) from None
