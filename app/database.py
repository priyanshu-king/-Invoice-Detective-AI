"""
Invoice Detective AI — Database Setup.

SQLAlchemy 2.0 synchronous setup with SQLite.
"""

from pathlib import Path
import sqlite3
from datetime import datetime, timezone

from alembic import command
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import Connection, Engine, make_url
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker, DeclarativeBase

from app.config import settings


def normalize_database_url(database_url: str) -> str:
    """Normalize PostgreSQL URLs (postgres:// -> postgresql://) for SQLAlchemy 2.0."""
    cleaned = database_url.strip().strip('"').strip("'").strip()
    if cleaned.startswith("postgres://"):
        return "postgresql://" + cleaned[len("postgres://"):]
    return cleaned


def _connect_args(database_url: str) -> dict[str, bool]:
    """Return only connection options supported by the configured database driver."""
    if make_url(normalize_database_url(database_url)).get_backend_name() == "sqlite":
        return {"check_same_thread": False}
    return {}


def _engine_kwargs(database_url: str) -> dict:
    backend = make_url(normalize_database_url(database_url)).get_backend_name()
    if backend == "sqlite":
        return {"connect_args": {"check_same_thread": False}}
    return {
        "pool_pre_ping": True,
        "pool_size": 5,
        "max_overflow": 10,
    }


DATABASE_URL = normalize_database_url(settings.DATABASE_URL)

engine = create_engine(DATABASE_URL, **_engine_kwargs(DATABASE_URL), echo=False)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    """Declarative base for all ORM models."""
    pass


def get_db():
    """FastAPI dependency that yields a database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def apply_sqlite_additive_upgrades(target_engine: Engine | Connection = engine) -> None:
    """Apply safe, additive SQLite column upgrades without removing stored data."""
    if target_engine.dialect.name != "sqlite":
        return

    additions = {
        "invoices": {
            "workspace_id": "INTEGER REFERENCES workspaces(id)",
            "tax_rate": "FLOAT",
            "vendor_address": "TEXT",
            "discount_amount": "NUMERIC(20, 4)",
            "extraction_method": "VARCHAR(50)",
            "processing_status": "VARCHAR(20) NOT NULL DEFAULT 'completed'",
            "processing_error": "TEXT",
        },
        "findings": {
            "suggested_action": (
                "TEXT NOT NULL DEFAULT 'Review the source invoice and supporting records. "
                "Correct inaccurate fields, then mark the finding reviewed or resolved.'"
            ),
        },
        "purchase_order_comparisons": {
            "po_currency": "VARCHAR(3)",
        },
        "purchase_orders": {
            "order_date": "DATE",
            "tax_rate": "FLOAT NOT NULL DEFAULT 0",
        },
        "purchase_order_line_items": {
            "amount": "NUMERIC(20, 4)",
        },
    }

    def apply(connection: Connection) -> None:
        inspector = inspect(connection)
        for table_name, columns in additions.items():
            if not inspector.has_table(table_name):
                continue
            existing = {column["name"] for column in inspector.get_columns(table_name)}
            for column_name, definition in columns.items():
                if column_name not in existing:
                    connection.execute(text(
                        f'ALTER TABLE "{table_name}" ADD COLUMN "{column_name}" {definition}'
                    ))
                    existing.add(column_name)
        connection.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_invoices_workspace_id ON invoices(workspace_id)"
        ))

    if isinstance(target_engine, Connection):
        apply(target_engine)
    else:
        with target_engine.begin() as connection:
            apply(connection)


def _backup_sqlite_database(target_engine: Engine, backup_dir: str | Path | None) -> Path | None:
    """Create and verify a SQLite snapshot before applying schema changes."""
    database_path = make_url(str(target_engine.url)).database
    if target_engine.dialect.name != "sqlite" or not database_path or database_path == ":memory:":
        return None

    source_path = Path(database_path).resolve()
    if not source_path.is_file():
        return None

    destination_dir = Path(backup_dir or settings.DB_BACKUP_DIR)
    if not destination_dir.is_absolute():
        destination_dir = Path(__file__).resolve().parent.parent / destination_dir
    destination_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backup_path = destination_dir / f"{source_path.stem}_{stamp}_pre_migration{source_path.suffix}"

    def snapshot_counts(path: Path) -> tuple[str, dict[str, int]]:
        with sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True) as db:
            integrity = db.execute("PRAGMA integrity_check").fetchone()[0]
            tables = [
                row[0] for row in db.execute(
                    "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
                )
            ]
            counts = {
                table: db.execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0]
                for table in tables
            }
        return integrity, counts

    before_integrity, before_counts = snapshot_counts(source_path)
    if before_integrity != "ok":
        raise RuntimeError(f"Refusing migration because SQLite integrity check failed: {before_integrity}")
    try:
        with sqlite3.connect(f"file:{source_path.as_posix()}?mode=ro", uri=True) as source:
            with sqlite3.connect(str(backup_path)) as destination:
                source.backup(destination)
        after_integrity, after_counts = snapshot_counts(backup_path)
        if after_integrity != "ok" or before_counts != after_counts:
            raise RuntimeError("Pre-migration database backup verification failed.")
    except Exception:
        backup_path.unlink(missing_ok=True)
        raise
    return backup_path


def upgrade_database(target_engine: Engine = engine, backup_dir: str | Path | None = None) -> None:
    """Run versioned, additive Alembic migrations on the supplied database engine."""
    project_root = Path(__file__).resolve().parent.parent
    config = Config(str(project_root / "alembic.ini"))
    config.set_main_option("script_location", str(project_root / "migrations"))
    config.set_main_option(
        "sqlalchemy.url",
        target_engine.url.render_as_string(hide_password=False).replace("%", "%%"),
    )
    scripts = ScriptDirectory.from_config(config)
    head = scripts.get_current_head()
    if target_engine.dialect.name == "sqlite":
        with target_engine.connect() as connection:
            current = MigrationContext.configure(connection).get_current_revision()
        if current != head:
            _backup_sqlite_database(target_engine, backup_dir)
    with target_engine.begin() as connection:
        config.attributes["connection"] = connection
        command.upgrade(config, "head")

def create_database_backup(backup_dir: str | Path | None = None) -> Path | None:
    """Create a verified SQLite backup snapshot on demand."""
    return _backup_sqlite_database(engine, backup_dir)


def init_db() -> None:
    """Run the versioned schema migrations."""
    upgrade_database(engine)
