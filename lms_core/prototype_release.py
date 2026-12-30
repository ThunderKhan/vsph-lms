# SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
# SPDX-License-Identifier: Apache-2.0

"""Verify an explicitly pinned pilot DB; migrate only a reviewed, empty DB."""
from contextlib import closing
from hashlib import sha256
from io import StringIO
import os

from django.apps import apps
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


def verify_existing_schema(cur, executor):
    # Migration history alone cannot prove that actual application tables
    # remain intact. Check PostgreSQL catalog metadata, not application rows
    # (Django's get_table_description issues SELECT * LIMIT 1).
    if set(executor.loader.applied_migrations) != set(executor.loader.graph.nodes):
        raise PilotReleaseError("Existing pilot migration history differs from this release")
    # The externally applied, now reconstructed accounts.0010 schema was
    # independently verified as a boolean, NOT NULL, without a DB default.
    # Require that exact observed shape before admitting an existing pilot.
    cur.execute("""
        SELECT a.atttypid = 'boolean'::regtype, a.attnotnull, NOT a.atthasdef
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_attribute a ON a.attrelid = c.oid
        WHERE n.nspname = 'public' AND c.relname = 'accounts_user'
        AND a.attname = 'must_change_password' AND NOT a.attisdropped
    """)
    if cur.fetchone() != (True, True, True):
        raise PilotReleaseError("Existing pilot has incompatible password-change column")
    cur.execute("""
        SELECT c.relname, a.attname, a.attnotnull
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_attribute a ON a.attrelid = c.oid
        WHERE n.nspname = 'public' AND c.relkind IN ('r','p')
        AND pg_table_is_visible(c.oid) AND a.attnum > 0 AND NOT a.attisdropped
    """)
    columns = {}
    for table, field, required in cur.fetchall():
        columns.setdefault(table, {})[field] = required
    cur.execute("""
        SELECT c.relname, constraint_row.contype,
               ARRAY(SELECT a.attname
                     FROM unnest(constraint_row.conkey) WITH ORDINALITY k(num, ord)
                     JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.num
                     ORDER BY k.ord)
        FROM pg_constraint constraint_row
        JOIN pg_class c ON c.oid = constraint_row.conrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND pg_table_is_visible(c.oid)
        AND constraint_row.contype IN ('p','u') AND constraint_row.convalidated
    """)
    constraints = {}
    for table, kind, fields in cur.fetchall():
        constraints.setdefault(table, set()).add((kind, tuple(fields)))
    count = 0
    for model in apps.get_models(include_auto_created=True):
        opts = model._meta
        if not opts.can_migrate(connection):
            continue
        table = opts.db_table
        fields = [field for field in opts.local_concrete_fields if field.column]
        found = columns.get(table, {})
        if not found or any(field.column not in found or (not field.null and not found[field.column])
                            for field in fields):
            raise PilotReleaseError("Existing pilot has missing or incompatible application columns")
        actual = constraints.get(table, set())
        pk_fields = getattr(opts.pk, "fields", None) or [opts.pk]
        pk = tuple(field.column for field in pk_fields)
        if ("p", pk) not in actual:
            raise PilotReleaseError("Existing pilot has incompatible primary keys")
        for field in fields:
            if field.unique and not field.primary_key and ("u", (field.column,)) not in actual:
                raise PilotReleaseError("Existing pilot has missing field uniqueness")
        count += 1
    return count


def check_database(report):
    if os.environ.get("DJANGO_SETTINGS_MODULE") != "lms_core.prototype_settings":
        raise PilotReleaseError("Pilot database preflight requires the pilot profile")
    if connection.vendor != "postgresql":
        raise PilotReleaseError("Pilot database must use PostgreSQL")
    adopt = os.getenv("LMS_PILOT_ADOPT_EXISTING") == "1"
    if adopt and (os.getenv("LMS_PILOT_BOOTSTRAP") or os.getenv("LMS_PILOT_BOOTSTRAP_PLAN")):
        raise PilotReleaseError("Existing pilot adoption and new database bootstrap are mutually exclusive")
    # A dedicated transaction holds the lock even when a pooled connection is
    # used. Django migrations get their usual per-migration transaction on a
    # second connection; an interrupted first bootstrap cannot silently resume.
    with closing(connection.Database.connect(**connection.get_connection_params())) as lock_db:
        if adopt:
            lock_db.set_session(readonly=True)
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
            if adopt:
                if plan:
                    raise PilotReleaseError("Existing pilot adoption requires zero pending migrations")
                count = verify_existing_schema(cur, executor)
                report("Existing pilot schema verified: tables=%d migrations=%d; no changes", count,
                       len(executor.loader.applied_migrations))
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
