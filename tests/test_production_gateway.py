# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

"""Opt-in HTTP smoke test of the production NGINX config and actual Vite build."""
import http.client
import json
import os
import re
import shutil
import socket
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]


class FakeAPI(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def do_GET(self):
        status = 401 if self.path == "/lms/api/users/" else 404
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(b'{"detail":"synthetic response"}')

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        payload = {
            "path": self.path,
            "body": body.decode(),
            "authorization": self.headers.get("Authorization"),
            "host": self.headers.get("Host"),
            "proto": self.headers.get("X-Forwarded-Proto"),
            "forwarded_host": self.headers.get("X-Forwarded-Host"),
            "forwarded_for": self.headers.get("X-Forwarded-For"),
        }
        self.send_response(201)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(payload).encode())


@pytest.mark.skipif(not os.getenv("LMS_NGINX_BIN"), reason="requires a local NGINX executable and production build")
def test_production_gateway(tmp_path):
    nginx = os.environ["LMS_NGINX_BIN"]
    mime = os.environ["LMS_NGINX_MIME_TYPES"]
    dist = ROOT / "frontend" / "dist"
    assert (dist / "index.html").is_file(), "Run the production frontend build first"
    html = tmp_path / "html"
    shutil.copytree(dist, html / "lms")
    static = html / "lms" / "static" / "admin" / "css"
    static.mkdir(parents=True)
    (static / "base.css").write_text("body { color: black }")

    api = ThreadingHTTPServer(("127.0.0.1", 0), FakeAPI)
    threading.Thread(target=api.serve_forever, daemon=True).start()
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]

    try:
        # Retain the production route directives; substitute only test endpoints
        # and the physical folder for the disposable proxy, never real hosts.
        server = (ROOT / "frontend" / "nginx.conf").read_text()
        server = server.replace("listen 80", f"listen 127.0.0.1:{port}")
        server = server.replace("/usr/share/nginx/html", str(html))
        server = server.replace("http://backend:8000", f"http://127.0.0.1:{api.server_port}")
        config = tmp_path / "nginx.conf"
        config.write_text(f"""
worker_processes 1;
pid {tmp_path}/nginx.pid;
error_log {tmp_path}/error.log;
events {{ worker_connections 128; }}
http {{
    include {mime};
    access_log off;
    client_body_temp_path {tmp_path}/body;
    proxy_temp_path {tmp_path}/proxy;
    fastcgi_temp_path {tmp_path}/fastcgi;
    uwsgi_temp_path {tmp_path}/uwsgi;
    scgi_temp_path {tmp_path}/scgi;
    {server}
}}
""")
        command = [nginx, "-p", str(tmp_path), "-c", str(config)]
        subprocess.run(command + ["-t"], check=True, capture_output=True, timeout=10)
        proc = subprocess.Popen(command + ["-g", "daemon off;"], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        try:
            def request(path, method="GET", body=None, headers=None, host="app.vsph.in"):
                conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
                try:
                    conn.request(method, path, body, {"Host": host, **(headers or {})})
                    response = conn.getresponse()
                    return response.status, dict((k.lower(), v) for k, v in response.getheaders()), response.read()
                finally:
                    conn.close()

            for _ in range(50):
                try:
                    assert request("/lms/")[0] == 200
                    break
                except OSError:
                    time.sleep(0.1)
            else:
                pytest.fail("NGINX did not start")

            status, headers, _ = request("/lms?token=a%2Bb")
            assert (status, headers["location"]) == (307, "/lms/?token=a%2Bb")
            index = (dist / "index.html").read_bytes()
            for path in ("/lms/", "/lms/login", "/lms/student/home?x=1"):
                assert request(path)[::2] == (200, index)
            asset = re.search(rb'src="(/lms/assets/[^"]+\.js)"', index).group(1).decode()
            status, headers, data = request(asset)
            assert status == 200 and "javascript" in headers["content-type"] and data
            assert "immutable" in headers["cache-control"]
            assert request("/lms/branding/vsph-mark.svg")[0] == 200
            assert request("/lms/static/admin/css/base.css")[0] == 200
            for path in ("/", "/crm/", "/lms-other", "/api/users/", "/admin/", "/lms/api",
                         "/lms/assets/missing.js", "/lms/static/missing.css", "/lms/media/private"):
                assert request(path)[0] == 404, path
            assert request("/lms/", host="wrong.example.invalid")[0] == 404
            assert request("/lms", method="POST")[0] == 404
            status, headers, data = request("/lms/api/users/")
            assert status == 401 and "application/json" in headers["content-type"]
            assert "no-store" in headers["cache-control"]
            status, headers, data = request(
                "/lms/api/upload/?name=a%2Bb", method="POST", body='{"x":1}',
                headers={"Authorization": "Bearer synthetic", "X-Forwarded-Host": "untrusted",
                         "X-Forwarded-Proto": "http", "X-Forwarded-For": "untrusted",
                         "X-Real-IP": "198.51.100.10"},
            )
            assert status == 201 and "no-store" in headers["cache-control"]
            assert json.loads(data) == {
                "path": "/lms/api/upload/?name=a%2Bb", "body": '{"x":1}',
                "authorization": "Bearer synthetic", "host": "app.vsph.in",
                "proto": "https", "forwarded_host": None,
                "forwarded_for": "198.51.100.10",
            }
        finally:
            proc.terminate()
            proc.wait(timeout=10)
    finally:
        api.shutdown()
        api.server_close()
