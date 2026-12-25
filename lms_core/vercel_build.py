# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0
"""Optional migration/seed in one controlled Vercel build, never on requests."""

import os
import subprocess
import sys


def main():
    if os.environ.get("LMS_BOOTSTRAP_DEMO") != "1":
        print("Personal demo bootstrap not requested; database unchanged.")
        return
    if os.environ.get("VERCEL_ENV") != "production":
        raise SystemExit("Personal demo bootstrap is restricted to the dedicated production test.")
    environment = os.environ.copy()
    environment["DJANGO_SETTINGS_MODULE"] = "lms_core.vercel_settings"
    environment["LMS_USE_UNPOOLED_DB"] = "1"
    subprocess.run(
        [sys.executable, "manage.py", "bootstrap_personal_demo"],
        env=environment,
        check=True,
    )


if __name__ == "__main__":
    main()
