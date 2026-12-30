# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0
"""Manual Chromium acceptance: build first, install Python playwright + Chromium.
Run from any directory: python frontend/tests/public_preview_browser.py
Optional PLAYWRIGHT_CHROMIUM_EXECUTABLE points to an installed Chromium binary.
Always uses a loopback static server, never a production backend.
"""
import os
from pathlib import Path
import socket
import subprocess
import time
import urllib.error
import urllib.request

from playwright.sync_api import sync_playwright

FRONTEND = Path(__file__).resolve().parents[1]


def main():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    origin = f"http://127.0.0.1:{port}"
    server = subprocess.Popen(
        ["npm", "run", "preview", "--", "--host", "127.0.0.1", "--port", str(port), "--strictPort"],
        cwd=FRONTEND,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        for attempt in range(60):
            try:
                urllib.request.urlopen(origin + "/lms/preview", timeout=1).close()
                break
            except (urllib.error.URLError, TimeoutError):
                time.sleep(0.25)
        else:
            raise RuntimeError("Preview static server did not start")
        options = {"headless": True}
        if os.environ.get("PLAYWRIGHT_CHROMIUM_EXECUTABLE"):
            options["executable_path"] = os.environ["PLAYWRIGHT_CHROMIUM_EXECUTABLE"]

        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(**options)
            context = browser.new_context(viewport={"width": 1280, "height": 850})
            page = context.new_page()
            requests = []
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))

            def intercept(route):
                url = route.request.url
                if "/lms/api/" in url:
                    requests.append(url)
                    route.abort()
                elif not url.startswith(origin + "/"):
                    route.abort()
                else:
                    route.continue_()

            page.route("**/*", intercept)
            page.goto(origin + "/lms/preview")
            page.get_by_role("heading", name="Platform Overview").wait_for()
            page.get_by_role("button", name="Organizations", exact=True).click()
            page.get_by_role("textbox", name="Search organizations").fill("Cedar")
            assert page.get_by_text("Cedar Skills Academy", exact=True).is_visible()
            assert not page.get_by_text("Northstar Learning Lab", exact=True).is_visible()
            page.get_by_role("button", name="Admin", exact=True).click()
            page.get_by_role("heading", name="Organization Dashboard").wait_for()
            page.get_by_role("button", name="Batches", exact=True).click()
            assert page.get_by_text("DSF-01", exact=True).is_visible()
            page.get_by_role("button", name="Course Progress & Review", exact=True).click()
            assert page.get_by_text("Python Essentials", exact=True).is_visible()
            page.reload()
            page.get_by_role("heading", name="Course Progress & Review", exact=True).first.wait_for()
            assert page.evaluate("localStorage.length === 0 && sessionStorage.length === 0")
            assert not context.cookies()
            assert not requests, requests

            page.set_viewport_size({"width": 390, "height": 844})
            page.get_by_role("button", name="Super Admin", exact=True).click()
            page.get_by_role("heading", name="Platform Overview").wait_for()
            assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
            page.get_by_role("button", name="Admin", exact=True).click()
            page.get_by_role("heading", name="Organization Dashboard").wait_for()
            assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
            assert not errors, errors
            assert not requests, requests

            for target in ("/lms/super-admin/home", "/lms/org-admin/home"):
                page.goto(origin + target)
                page.get_by_role("button", name="Sign in", exact=True).wait_for()
                assert page.url.endswith("/lms/login")
            assert page.evaluate("localStorage.getItem('lms-token') === null")
            browser.close()
        print("PASS: anonymous desktop/mobile UI, two views, filters, local navigation, zero preview API calls/storage/cookies, protected real routes redirect.")
    finally:
        server.terminate()
        server.wait(timeout=10)


if __name__ == "__main__":
    main()
