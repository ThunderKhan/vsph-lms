# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

"""Run a reviewed migration plan on an explicitly pinned, empty pilot DB only."""
from contextlib import closing
from hashlib import sha256
from io import StringIO
import os

from django.core.management import call_command
from django.db import connection
from django.db.migrations.executor import MigrationExecutor

LOCK_KEY = 0x565350484C4D53
MARKER = "vsph_lms_synthetic_pilot_v1"


class PilotReleaseError(RuntimeError):
    pass


def plan_signature(plan):
    lines = [f"{migration.app_label}.{migration.name}" for migration, backwards in plan if not backwards]
    if len(lines) != len(plan):
        raise PilotReleaseError("Pilot never applies reverse migrations")
    return sha256("\n".join(lines).encode()).hexdigest()


def check_database(report):
    if os.environ.get("DJANGO_SETTINGS_MODULE") != "lms_core.prototype_settings":
        raise PilotReleaseError("Pilot database preflight requires the pilot profile")
    if connection.vendor != "postgresql":
        raise PilotReleaseError("Pilot database must use PostgreSQL")
    # A dedicated transaction holds the lock even when a pooled connection is
    # used. Django migrations get their usual per-migration transaction on a
    # second connection; an interrupted first bootstrap cannot silently resume.
    with closing(connection.Database.connect(**connection.get_connection_params())) as lock_db:
        with lock_db, lock_db.cursor() as cur:
            cur.execute("SELECT current_database(), current_schema(), pg_try_advisory_xact_lock(%s)", [LOCK_KEY])
            name, schema, locked = cur.fetchone()
            if not locked or schema != "public" or name != os.environ.get("LMS_PILOT_DB_NAME") or (
                connection.settings_dict["HOST"] != os.environ.get("LMS_PILOT_DB_HOST")
            ):
                raise PilotReleaseError("Pilot database is busy or does not match its pinned target")
            cur.execute("SELECT to_regclass(%s) IS NOT NULL", [f"public.{MARKER}"])
            marker_exists = cur.fetchone()[0]
            executor = MigrationExecutor(connection)
            executor.loader.check_consistent_history(connection)
            plan = executor.migration_plan(executor.loader.graph.leaf_nodes())
            digest = plan_signature(plan)
            report("Pilot migration preflight: pending=%d plan=%s", len(plan), digest)
            if marker_exists:
                if plan:
                    raise PilotReleaseError("Existing pilot database has pending migrations; review an explicit upgrade")
                return
            # Reject any pre-existing application relations, not merely a
            # matching DB name, and don't use --fake-initial or seed accounts.
            cur.execute("""SELECT EXISTS (
                SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname NOT IN ('pg_catalog','information_schema')
                AND left(n.nspname, 3) <> 'pg_'
                AND c.relkind IN ('r','p','v','m','S','f')
            )""")
            if cur.fetchone()[0] or not plan:
                raise PilotReleaseError("Database is not an empty new pilot; nothing was modified")
            if os.getenv("LMS_PILOT_BOOTSTRAP") != "1" or os.getenv("LMS_PILOT_BOOTSTRAP_PLAN") != digest:
                raise PilotReleaseError("Pilot bootstrap is off or migration plan has not been approved")
            call_command("migrate", interactive=False, verbosity=0, stdout=StringIO())
            verify = MigrationExecutor(connection)
            if verify.migration_plan(verify.loader.graph.leaf_nodes()):
                raise PilotReleaseError("Database still has pending migrations; origin stays unavailable")
            cur.execute("CREATE TABLE public.vsph_lms_synthetic_pilot_v1 (reserved boolean)")
            report("Pilot database initialized: applied=%d", len(plan))
