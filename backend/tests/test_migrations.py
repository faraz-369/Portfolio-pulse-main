import importlib.util
from pathlib import Path

import app.models  # noqa: F401
import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from app.db.base import Base
from sqlalchemy import create_engine, text

_migration_path = (
    Path(__file__).resolve().parents[1]
    / "alembic"
    / "versions"
    / "0004_reporting_lifecycle.py"
)
_migration_spec = importlib.util.spec_from_file_location(
    "portfolio_pulse_0004_reporting_lifecycle", _migration_path
)
assert _migration_spec is not None
assert _migration_spec.loader is not None
_migration = importlib.util.module_from_spec(_migration_spec)
_migration_spec.loader.exec_module(_migration)


@pytest.mark.parametrize(
    "existing_tables",
    [
        ("reporting_templates",),
        ("template_metrics",),
    ],
)
def test_reporting_migration_rejects_partial_lifecycle_table_set(existing_tables):
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        for table in existing_tables:
            connection.execute(
                text(f"CREATE TABLE {table} (id VARCHAR(36) PRIMARY KEY)")
            )

    with engine.connect() as connection:
        context = MigrationContext.configure(connection)
        with Operations.context(context):
            with pytest.raises(
                RuntimeError, match="partial reporting lifecycle schema"
            ):
                _migration.upgrade()

    engine.dispose()


def test_reporting_migration_rejects_incomplete_schema_with_all_table_names():
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        for table in (
            "reporting_templates",
            "template_metrics",
            "submission_events",
        ):
            connection.execute(
                text(f"CREATE TABLE {table} (id VARCHAR(36) PRIMARY KEY)")
            )

    with engine.connect() as connection:
        context = MigrationContext.configure(connection)
        with Operations.context(context):
            with pytest.raises(RuntimeError, match="does not match SQLAlchemy"):
                _migration.upgrade()

    engine.dispose()


def test_reporting_migration_accepts_schema_created_from_model_metadata():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)

    with engine.connect() as connection:
        context = MigrationContext.configure(connection)
        with Operations.context(context):
            _migration.upgrade()

    engine.dispose()
