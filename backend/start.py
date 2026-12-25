"""Render startup: apply pending migrations before accepting requests."""

import os
from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import inspect


class MigrationCheckError(RuntimeError):
    """A migration check failed with a message safe for deployment logs."""


def migrate_database() -> None:
    from app.database import Base, engine
    import app.models  # noqa: F401 - register all model tables

    config = Config(str(Path(__file__).resolve().with_name("alembic.ini")))
    required_tables = set(Base.metadata.tables)
    with engine.connect() as connection:
        existing_tables = set(inspect(connection).get_table_names())
        revisions = MigrationContext.configure(connection).get_current_heads()
        if not revisions and existing_tables.intersection(required_tables):
            raise MigrationCheckError("Unversioned application tables exist; migration stopped.")

    command.upgrade(config, "head")

    with engine.connect() as connection:
        tables = set(inspect(connection).get_table_names())
        revisions = set(MigrationContext.configure(connection).get_current_heads())
        expected = set(ScriptDirectory.from_config(config).get_heads())
        if required_tables - tables or revisions != expected:
            raise MigrationCheckError("Database migration verification failed.")

    print("Database migrations and required tables verified.", flush=True)


if __name__ == "__main__":
    try:
        migrate_database()
    except MigrationCheckError as error:
        print(f"Database startup failed: {error}", flush=True)
        raise SystemExit(1) from None
    except Exception as error:
        # Database exceptions can contain connection details. Keep logs safe.
        print(f"Database startup failed ({type(error).__name__}).", flush=True)
        raise SystemExit(1) from None

    import uvicorn

    uvicorn.run("app.main:app", host="0.0.0.0", port=int(os.environ.get("PORT", "8000")))
