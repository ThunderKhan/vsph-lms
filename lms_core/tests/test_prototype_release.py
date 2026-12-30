# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

"""Opt-in: run the actual pilot release hook against a fresh, loopback-only PostgreSQL.

Run with LMS_TEST_LOCAL_PG_PORT set to a disposable local server port. Creates
and removes only a randomly named local test database; never consumes DATABASE_URL.
"""
import os
import subprocess
import sys
import uuid

import pytest

from lms_core.tests.test_prototype import ENV, ROOT


@pytest.mark.skipif(not os.getenv("LMS_TEST_LOCAL_PG_PORT"), reason="requires explicitly opted-in local PostgreSQL")
def test_empty_bootstrap_and_lock():
    import psycopg2
    from psycopg2 import sql

    port = int(os.environ["LMS_TEST_LOCAL_PG_PORT"])
    db = "test_lms_pilot_" + uuid.uuid4().hex
    kwargs = dict(host="127.0.0.1", port=port, user=os.getenv("LMS_TEST_LOCAL_PG_USER", "postgres"),
                  password=os.getenv("LMS_TEST_LOCAL_PG_PASSWORD", "postgres"), dbname="postgres", connect_timeout=2)
    control = psycopg2.connect(**kwargs)
    control.autocommit = True
    with control.cursor() as cur:
        cur.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(db)))
    from urllib.parse import quote
    uri = f"postgresql://{quote(kwargs['user'], safe='')}:{quote(kwargs['password'], safe='')}@127.0.0.1:{port}/{db}?sslmode=require"
    env = {**ENV, "LMS_PILOT_DB_NAME": db, "DATABASE_URL": uri}
    try:
        result = subprocess.run([sys.executable, "-c", _RELEASE_SCENARIOS], cwd=ROOT, env=env,
                                capture_output=True, timeout=150, text=True)
        assert result.returncode == 0, result.stderr
    finally:
        with control.cursor() as cur:
            cur.execute(sql.SQL("DROP DATABASE {}").format(sql.Identifier(db)))
        control.close()


_RELEASE_SCENARIOS = """
import os
import django
django.setup()
from django.db import connection
from django.conf import settings
from django.test import Client
from lms_core.prototype_release import check_database, PilotReleaseError, LOCK_KEY
# Local fixture is initialized without TLS and cannot be addressed remotely.
assert connection.settings_dict['HOST'] == '127.0.0.1'
assert connection.settings_dict['NAME'].startswith('test_lms_pilot_')
connection.settings_dict['OPTIONS'] = {'sslmode': 'disable'}
messages=[]
def report(fmt, *args):
    messages.append(fmt % args)
def denied(message):
    try:
        check_database(report)
    except PilotReleaseError as error:
        assert message in str(error), str(error)
    else:
        raise AssertionError("Unexpectedly approved the database")
denied('bootstrap is off')
digest = messages[-1].split('plan=')[1]
with connection.cursor() as cur:
    cur.execute("SELECT to_regclass('public.django_migrations')")
    assert cur.fetchone()[0] is None
os.environ['LMS_PILOT_BOOTSTRAP'] = '1'
os.environ['LMS_PILOT_BOOTSTRAP_PLAN'] = 'wrong'
denied('bootstrap is off')
os.environ['LMS_PILOT_BOOTSTRAP_PLAN'] = digest
with connection.cursor() as cur:
    cur.execute('CREATE TABLE non_lms_marker(i integer)')
    denied('not an empty')
    cur.execute('DROP TABLE non_lms_marker')
    cur.execute('SELECT pg_advisory_lock(%s)', [LOCK_KEY])
    denied('busy')
    cur.execute('SELECT pg_advisory_unlock(%s)', [LOCK_KEY])
check_database(report)
assert any('initialized' in m for m in messages)
del os.environ['LMS_PILOT_BOOTSTRAP']
check_database(report)
assert 'pending=0' in messages[-1]
del os.environ['LMS_PILOT_BOOTSTRAP_PLAN']
# Simulate an initialized LMS from its owner, not a database created by this
# release. Fixture-only catalog mutation; adoption itself must not write.
with connection.cursor() as cur:
    cur.execute('DROP TABLE vsph_lms_synthetic_pilot_v1')
denied('not an empty')
os.environ['LMS_PILOT_ADOPT_EXISTING'] = '1'
os.environ['LMS_PILOT_BOOTSTRAP'] = '1'
denied('mutually exclusive')
del os.environ['LMS_PILOT_BOOTSTRAP']
check_database(report)
assert 'schema verified:' in messages[-1] and 'no changes' in messages[-1]
with connection.cursor() as cur:
    cur.execute("SELECT to_regclass('public.vsph_lms_synthetic_pilot_v1')")
    assert cur.fetchone()[0] is None
    cur.execute("INSERT INTO django_migrations (app,name,applied) VALUES ('test_unknown','9999',now())")
denied('history differs')
with connection.cursor() as cur:
    cur.execute("DELETE FROM django_migrations WHERE app='test_unknown'")
    cur.execute("ALTER TABLE django_session RENAME COLUMN session_data TO test_missing")
denied('application columns')
with connection.cursor() as cur:
    cur.execute("ALTER TABLE django_session RENAME COLUMN test_missing TO session_data")
    cur.execute("ALTER TABLE django_session DROP CONSTRAINT django_session_pkey")
denied('primary keys')
with connection.cursor() as cur:
    cur.execute("ALTER TABLE django_session ADD PRIMARY KEY (session_key)")
check_database(report)
assert 'schema verified:' in messages[-1]
from django.contrib.auth import get_user_model
assert get_user_model().objects.count() == 0
# No real data/accounts needed; DB-backed Django request through pilot ingress.
client = Client(HTTP_HOST='vsph-lms-api.onrender.com', HTTP_X_LMS_EDGE_TOKEN=settings.LMS_EDGE_TOKEN,
                HTTP_X_LMS_CLIENT_IP='127.0.0.1')
assert client.get('/lms/api/users/').status_code == 401
assert client.post('/lms/api/quizzes/1/submit/', data={}, content_type='application/json').status_code == 401
connection.close()
"""
