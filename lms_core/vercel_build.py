# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0
"""Optional migration/seed in one controlled Vercel build, never on requests.

Run this file directly so a build shell's interpreter need not import the Django
package (and therefore Celery) before we select Vercel's installed Python.
"""

import os
from pathlib import Path
import subprocess
import sys


def _builder_python():
    """Select the actual Vercel Python build venv, not a shell's system Python."""
    root = Path(__file__).resolve().parent.parent
    candidates = []
    # The native Vercel Python builder exports this path for custom commands.
    if venv := os.environ.get("VERCEL_PYTHON_VENV_PATH"):
        candidates.append(Path(venv) / "bin" / "python")
    # Fallbacks match the documented builder source for named and root services.
    candidates.extend([
        root / ".vercel" / "python" / "services" / "api" / ".venv" / "bin" / "python",
        root / ".vercel" / "python" / ".venv" / "bin" / "python",
        Path(sys.executable),
    ])
    for executable in dict.fromkeys(candidates):
        if not executable.is_file():
            continue
        result = subprocess.run(
            [str(executable), "-c", "import django, celery, psycopg2, storages"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
        if result.returncode == 0:
            return str(executable)
    raise SystemExit(
        "Could not find the Vercel Python build environment with installed LMS dependencies."
    )


def main():
    if os.environ.get("LMS_BOOTSTRAP_DEMO") != "1":
        print("Personal demo bootstrap not requested; database unchanged.")
        return
    if os.environ.get("VERCEL_ENV") != "production":
        raise SystemExit("Personal demo bootstrap is restricted to the dedicated production test.")
    python = _builder_python()
    environment = os.environ.copy()
    environment["DJANGO_SETTINGS_MODULE"] = "lms_core.vercel_settings"
    environment["LMS_USE_UNPOOLED_DB"] = "1"
    subprocess.run(
        [python, "manage.py", "bootstrap_personal_demo"],
        env=environment,
        check=True,
    )


if __name__ == "__main__":
    main()
