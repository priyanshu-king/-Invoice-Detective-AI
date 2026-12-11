"""
Database Configuration and Connection Management.
"""

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker, DeclarativeBase, Session
from typing import Generator
import logging

from app.core.config import settings

logger = logging.getLogger(__name__)


def _connect_args(database_url: str) -> dict[str, bool]:
    """Return only connection options supported by the configured database driver."""
    url = make_url(database_url)
    backend_name = url.get_backend_name()
    
    if backend_name == "sqlite":
        return {
            "check_same_thread": False,
            "timeout": 30.0,  # SQLite timeout in seconds
        }
    elif backend_name == "postgresql":
        return {
            "connect_timeout": 10,
            "application_name": "invoice_detective",
        }
    elif backend_name == "mysql":
        return {
            "connect_timeout": 10,
            "charset": "utf8mb4",
        }
    return {}


def _engine_options(database_url: str) -> dict:
    """Return engine creation options."""
    url = make_url(database_url)
    backend_name = url.get_backend_name()
    
    options = {
        "echo": settings.DEBUG,
        "future": True,  # SQLAlchemy 2.0 style
    }
    
    # Connection pool settings
    if backend_name != "sqlite":
        options.update({
            "pool_size": 5,
            "max_overflow": 10,
            "pool_timeout": 30,
            "pool_recycle": 3600,  # Recycle connections every hour
            "pool_pre_ping": True,  # Verify connections before using
        })
    
    return options


# Create engine with connection pooling
engine = create_engine(
    settings.DATABASE_URL,
    connect_args=_connect_args(settings.DATABASE_URL),
    **_engine_options(settings.DATABASE_URL)
)

# Session factory
SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
    class_=Session,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    """Declarative base for all ORM models."""
    pass


def get_db() -> Generator[Session, None, None]:
    """
    FastAPI dependency that yields a database session.
    
    Yields:
        Session: Database session
    """
    db = SessionLocal()
    try:
        yield db
        db.commit()
    except Exception as e:
        db.rollback()
        logger.error(f"Database session error: {e}")
        raise
    finally:
        db.close()


def apply_sqlite_additive_upgrades(target_engine=engine) -> None:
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

    with target_engine.begin() as connection:
        inspector = inspect(connection)
        for table_name, columns in additions.items():
            if not inspector.has_table(table_name):
                continue
            existing = {column["name"] for column in inspector.get_columns(table_name)}
            for column_name, definition in columns.items():
                if column_name not in existing:
                    logger.info(f"Adding column {column_name} to table {table_name}")
                    connection.execute(text(
                        f'ALTER TABLE "{table_name}" ADD COLUMN "{column_name}" {definition}'
                    ))
                    existing.add(column_name)
        
        # Create indexes if they don't exist
        indexes = [
            ("ix_invoices_workspace_id", "invoices(workspace_id)"),
            ("ix_invoices_created_at", "invoices(created_at)"),
            ("ix_findings_invoice_id", "findings(invoice_id)"),
            ("ix_findings_severity", "findings(severity)"),
            ("ix_users_email", "users(email)"),
            ("ix_auth_sessions_token_hash", "auth_sessions(token_hash)"),
        ]
        
        for index_name, index_sql in indexes:
            try:
                connection.execute(text(f"CREATE INDEX IF NOT EXISTS {index_name} ON {index_sql}"))
            except Exception as e:
                logger.warning(f"Failed to create index {index_name}: {e}")


def init_db() -> None:
    """Initialize database with migrations."""
    logger.info("Initializing database...")
    
    try:
        # Import all models to ensure they're registered
        from app.models import *
        
        # Run migrations
        from app.database.migrations import run_migrations
        success = run_migrations()
        
        if not success:
            raise RuntimeError("Database migrations failed")
        
        logger.info("Database initialization completed with migrations")
        
    except Exception as e:
        logger.error(f"Database initialization failed: {e}")
        raise


def close_db_connections() -> None:
    """Close all database connections."""
    logger.info("Closing database connections...")
    engine.dispose()
    logger.info("Database connections closed")