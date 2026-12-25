# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from lms_core import vercel_build


def test_build_prefers_installed_builder_interpreter(tmp_path, monkeypatch):
    python = tmp_path / "bin" / "python"
    python.parent.mkdir()
    python.touch()
    monkeypatch.setenv("VERCEL_PYTHON_VENV_PATH", str(tmp_path))

    with patch.object(vercel_build.subprocess, "run", return_value=SimpleNamespace(returncode=0)) as run:
        assert vercel_build._builder_python() == str(python)
    assert run.call_args.args[0][0] == str(python)


def test_unflagged_build_never_resolves_interpreter_or_runs_bootstrap(monkeypatch):
    monkeypatch.delenv("LMS_BOOTSTRAP_DEMO", raising=False)
    with patch.object(vercel_build, "_builder_python") as resolve:
        vercel_build.main()
    resolve.assert_not_called()


def test_production_bootstrap_uses_selected_python(monkeypatch):
    monkeypatch.setenv("LMS_BOOTSTRAP_DEMO", "1")
    monkeypatch.setenv("VERCEL_ENV", "production")
    interpreter = str(Path("/synthetic/builder/bin/python"))
    with patch.object(vercel_build, "_builder_python", return_value=interpreter), \
         patch.object(vercel_build.subprocess, "run") as run:
        vercel_build.main()
    cmd = run.call_args.args[0]
    assert cmd == [interpreter, "manage.py", "bootstrap_personal_demo"]
    assert run.call_args.kwargs["env"]["LMS_USE_UNPOOLED_DB"] == "1"


def test_preview_bootstrap_refused_before_interpreter_resolution(monkeypatch):
    monkeypatch.setenv("LMS_BOOTSTRAP_DEMO", "1")
    monkeypatch.setenv("VERCEL_ENV", "preview")
    with patch.object(vercel_build, "_builder_python") as resolve, pytest.raises(SystemExit):
        vercel_build.main()
    resolve.assert_not_called()
