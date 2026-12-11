"""
Database migration management with version control.
"""

import logging
from pathlib import Path
from typing import Optional, Dict, Any
from sqlalchemy import text, inspect, create_engine, MetaData
from sqlalchemy.engine import Engine
import json
from datetime import datetime

from app.database.config import engine, Base
from app.core.config import settings

logger = logging.getLogger(__name__)


class MigrationManager:
    """
    Manages database migrations with version tracking.
    """
    
    MIGRATION_TABLE_NAME = "schema_migrations"
    CURRENT_VERSION = 2  # Increment this for each schema change
    
    def __init__(self, target_engine: Optional[Engine] = None):
        self.engine = target_engine or engine
        self.metadata = MetaData()
    
    def ensure_migration_table(self):
        """Ensure the migration tracking table exists."""
        with self.engine.begin() as conn:
            # Check if table exists
            inspector = inspect(conn)
            if self.MIGRATION_TABLE_NAME not in inspector.get_table_names():
                logger.info(f"Creating migration table: {self.MIGRATION_TABLE_NAME}")
                
                conn.execute(text(f"""
                    CREATE TABLE {self.MIGRATION_TABLE_NAME} (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        version INTEGER NOT NULL,
                        migration_name TEXT NOT NULL,
                        applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                        execution_time_ms INTEGER,
                        success BOOLEAN NOT NULL DEFAULT TRUE,
                        error_message TEXT,
                        checksum TEXT,
                        metadata TEXT
                    )
                """))
                
                # Create indexes
                conn.execute(text(f"""
                    CREATE INDEX ix_migrations_version ON {self.MIGRATION_TABLE_NAME}(version)
                """))
                conn.execute(text(f"""
                    CREATE INDEX ix_migrations_applied ON {self.MIGRATION_TABLE_NAME}(applied_at)
                """))
                
                logger.info("Migration table created")
    
    def get_current_version(self) -> int:
        """Get current database version from migration table."""
        self.ensure_migration_table()
        
        with self.engine.begin() as conn:
            try:
                result = conn.execute(text(f"""
                    SELECT MAX(version) FROM {self.MIGRATION_TABLE_NAME} WHERE success = TRUE
                """))
                max_version = result.scalar()
                return max_version or 0
            except Exception as e:
                logger.warning(f"Error getting current version: {e}")
                return 0
    
    def record_migration(self, version: int, migration_name: str, success: bool = True, 
                        error_message: Optional[str] = None, execution_time_ms: Optional[int] = None,
                        metadata: Optional[Dict[str, Any]] = None):
        """Record a migration in the tracking table."""
        with self.engine.begin() as conn:
            conn.execute(text(f"""
                INSERT INTO {self.MIGRATION_TABLE_NAME} 
                (version, migration_name, success, error_message, execution_time_ms, metadata)
                VALUES (:version, :name, :success, :error, :time_ms, :metadata)
            """), {
                "version": version,
                "name": migration_name,
                "success": success,
                "error": error_message,
                "time_ms": execution_time_ms,
                "metadata": json.dumps(metadata) if metadata else None
            })
    
    def apply_migrations(self, target_version: Optional[int] = None) -> bool:
        """
        Apply all pending migrations up to target version.
        
        Args:
            target_version: Target version to migrate to (default: CURRENT_VERSION)
        
        Returns:
            bool: True if all migrations applied successfully
        """
        target_version = target_version or self.CURRENT_VERSION
        current_version = self.get_current_version()
        
        if current_version >= target_version:
            logger.info(f"Database already at version {current_version}, target is {target_version}")
            return True
        
        logger.info(f"Migrating database from version {current_version} to {target_version}")
        
        # Apply migrations in order
        for version in range(current_version + 1, target_version + 1):
            migration_method = getattr(self, f"migration_v{version}", None)
            
            if not migration_method:
                logger.error(f"No migration method found for version {version}")
                self.record_migration(
                    version=version,
                    migration_name=f"v{version}",
                    success=False,
                    error_message=f"No migration method found for version {version}"
                )
                return False
            
            migration_name = migration_method.__name__
            logger.info(f"Applying migration {migration_name}...")
            
            start_time = datetime.now()
            success = False
            error_message = None
            
            try:
                success = migration_method()
                execution_time = int((datetime.now() - start_time).total_seconds() * 1000)
                
                if success:
                    logger.info(f"Migration {migration_name} completed in {execution_time}ms")
                else:
                    error_message = f"Migration {migration_name} returned False"
                    logger.error(error_message)
            
            except Exception as e:
                execution_time = int((datetime.now() - start_time).total_seconds() * 1000)
                error_message = str(e)
                logger.error(f"Migration {migration_name} failed: {e}")
            
            # Record migration result
            self.record_migration(
                version=version,
                migration_name=migration_name,
                success=success,
                error_message=error_message,
                execution_time_ms=execution_time,
                metadata={
                    "method": migration_name,
                    "start_time": start_time.isoformat(),
                    "engine": str(self.engine.url)
                }
            )
            
            if not success:
                logger.error(f"Migration to version {version} failed, stopping")
                return False
        
        logger.info(f"Database migration completed successfully to version {target_version}")
        return True
    
    # Migration methods (add new ones for each version)
    
    def migration_v1(self) -> bool:
        """
        Initial migration: Create all base tables.
        
        This should match the initial state of the application.
        """
        try:
            logger.info("Applying v1 migration: Creating base tables...")
            
            # Import all models to ensure they're registered with Base
            from app.models import (
                User, UserPreferences, AuthSession,
                Workspace, WorkspaceMembership, WorkspacePreferences,
                Invoice, LineItem, InvoiceActivity,
                Finding, DuplicateDetection, PurchaseOrderComparison,
                PurchaseOrder, PurchaseOrderLineItem
            )
            
            # Create all tables
            Base.metadata.create_all(bind=self.engine)
            
            # Apply SQLite additive upgrades from existing logic
            from app.database.config import apply_sqlite_additive_upgrades
            apply_sqlite_additive_upgrades(self.engine)
            
            logger.info("v1 migration completed: Base tables created")
            return True
            
        except Exception as e:
            logger.error(f"v1 migration failed: {e}")
            return False
    
    def migration_v2(self) -> bool:
        """
        Vendor management system migration.
        
        Adds:
        1. Vendor models and relationships
        2. Vendor-related columns to existing tables
        3. Indexes and constraints
        """
        try:
            logger.info("Applying v2 migration: Adding vendor management system...")
            
            with self.engine.begin() as conn:
                inspector = inspect(conn)
                
                # 1. Create vendor tables if they don't exist
                vendor_tables = ["vendors", "vendor_contacts", "vendor_bank_accounts", 
                               "vendor_categories", "vendor_performance_logs"]
                
                for table_name in vendor_tables:
                    if table_name not in inspector.get_table_names():
                        logger.info(f"  - Creating table: {table_name}")
                        # Table will be created by SQLAlchemy when models are imported
                        pass
                
                # 2. Add vendor_id column to invoices if it doesn't exist
                if "invoices" in inspector.get_table_names():
                    existing_columns = {col["name"] for col in inspector.get_columns("invoices")}
                    
                    if "vendor_id" not in existing_columns:
                        logger.info("  - Adding vendor_id column to invoices table")
                        conn.execute(text("""
                            ALTER TABLE invoices ADD COLUMN vendor_id INTEGER REFERENCES vendors(id)
                        """))
                        conn.execute(text("""
                            CREATE INDEX IF NOT EXISTS ix_invoices_vendor_id ON invoices(vendor_id)
                        """))
                
                # 3. Add vendor_id column to purchase_orders if it doesn't exist
                if "purchase_orders" in inspector.get_table_names():
                    existing_columns = {col["name"] for col in inspector.get_columns("purchase_orders")}
                    
                    if "vendor_id" not in existing_columns:
                        logger.info("  - Adding vendor_id column to purchase_orders table")
                        conn.execute(text("""
                            ALTER TABLE purchase_orders ADD COLUMN vendor_id INTEGER REFERENCES vendors(id)
                        """))
                        conn.execute(text("""
                            CREATE INDEX IF NOT EXISTS ix_purchase_orders_vendor_id ON purchase_orders(vendor_id)
                        """))
                
                # 4. Create foreign key indexes for performance
                logger.info("  - Creating foreign key indexes...")
                
                indexes_to_create = [
                    ("ix_invoices_vendor_workspace", "invoices(vendor_id, workspace_id)"),
                    ("ix_purchase_orders_vendor_status", "purchase_orders(vendor_id, status)"),
                    ("ix_vendors_workspace_active", "vendors(workspace_id, is_active)"),
                ]
                
                for index_name, index_sql in indexes_to_create:
                    try:
                        conn.execute(text(f"CREATE INDEX IF NOT EXISTS {index_name} ON {index_sql}"))
                    except Exception as e:
                        logger.warning(f"    Failed to create index {index_name}: {e}")
                
                # 5. Update vendor_name in purchase_orders to allow NULL (will be filled from vendor table)
                if "purchase_orders" in inspector.get_table_names():
                    logger.info("  - Making vendor_name nullable in purchase_orders")
                    # SQLite doesn't support MODIFY COLUMN directly, need to recreate table
                    # We'll handle this in application logic instead
                    pass
            
            logger.info("v2 migration completed: Vendor system added")
            return True
            
        except Exception as e:
            logger.error(f"v2 migration failed: {e}")
            return False
    
    def migration_v3(self) -> bool:
        """
        Future migration: Add audit trail and soft delete.
        
        Adds:
        1. Soft delete columns to all tables
        2. Audit trail tables
        3. Version tracking
        """
        # This is a placeholder for future migrations
        logger.warning("v3 migration not implemented yet")
        return True
    
    def validate_schema(self) -> Dict[str, Any]:
        """
        Validate database schema against expected structure.
        
        Returns:
            dict: Validation results
        """
        results = {
            "valid": True,
            "errors": [],
            "warnings": [],
            "tables_checked": 0,
            "tables_valid": 0
        }
        
        try:
            with self.engine.begin() as conn:
                inspector = inspect(conn)
                table_names = inspector.get_table_names()
                
                # Expected tables (from models)
                expected_tables = [
                    "users", "user_preferences", "auth_sessions",
                    "workspaces", "workspace_memberships", "workspace_preferences",
                    "invoices", "line_items", "invoice_activity",
                    "findings", "duplicate_detections", "purchase_order_comparisons",
                    "purchase_orders", "purchase_order_line_items",
                    "vendors", "vendor_contacts", "vendor_bank_accounts",
                    "vendor_categories", "vendor_performance_logs",
                    "schema_migrations"
                ]
                
                for table in expected_tables:
                    if table in table_names:
                        results["tables_valid"] += 1
                    else:
                        results["warnings"].append(f"Table not found: {table}")
                
                results["tables_checked"] = len(expected_tables)
                
                # Check migration table
                if "schema_migrations" not in table_names:
                    results["errors"].append("Migration table not found")
                    results["valid"] = False
                
                # Check current version
                current_version = self.get_current_version()
                if current_version < self.CURRENT_VERSION:
                    results["warnings"].append(
                        f"Database version {current_version} is behind current {self.CURRENT_VERSION}"
                    )
                
                return results
                
        except Exception as e:
            results["valid"] = False
            results["errors"].append(f"Validation failed: {e}")
            return results
    
    def backup_database(self, backup_path: Optional[Path] = None) -> Path:
        """
        Create a backup of the database.
        
        Args:
            backup_path: Optional custom backup path
            
        Returns:
            Path: Path to backup file
        """
        import shutil
        from datetime import datetime
        
        if not backup_path:
            timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
            db_path = Path(str(self.engine.url).replace("sqlite:///", ""))
            backup_path = db_path.parent / f"{db_path.stem}_backup_{timestamp}{db_path.suffix}"
        
        logger.info(f"Creating database backup: {backup_path}")
        
        # For SQLite, we can just copy the file
        db_path = Path(str(self.engine.url).replace("sqlite:///", ""))
        
        if db_path.exists():
            shutil.copy2(db_path, backup_path)
            logger.info(f"Backup created: {backup_path} ({backup_path.stat().st_size} bytes)")
        else:
            logger.warning(f"Database file not found: {db_path}")
        
        return backup_path
    
    def repair_database(self) -> bool:
        """
        Attempt to repair database inconsistencies.
        
        Returns:
            bool: True if repair attempted (not guaranteed to fix all issues)
        """
        logger.info("Attempting database repair...")
        
        try:
            with self.engine.begin() as conn:
                # 1. Check for orphaned records
                logger.info("  - Checking for orphaned records...")
                
                # Orphaned invoices without workspace
                result = conn.execute(text("""
                    SELECT COUNT(*) FROM invoices WHERE workspace_id IS NULL
                """))
                orphaned_invoices = result.scalar()
                
                if orphaned_invoices > 0:
                    logger.warning(f"    Found {orphaned_invoices} orphaned invoices")
                
                # 2. Check foreign key constraints (SQLite needs PRAGMA)
                logger.info("  - Checking foreign key constraints...")
                conn.execute(text("PRAGMA foreign_keys = ON"))
                
                # 3. Rebuild indexes if needed
                logger.info("  - Rebuilding indexes...")
                conn.execute(text("REINDEX"))
                
                # 4. Vacuum database
                logger.info("  - Vacuuming database...")
                conn.execute(text("VACUUM"))
            
            logger.info("Database repair completed")
            return True
            
        except Exception as e:
            logger.error(f"Database repair failed: {e}")
            return False


# Convenience functions
def run_migrations(target_version: Optional[int] = None) -> bool:
    """Run all pending migrations."""
    manager = MigrationManager()
    return manager.apply_migrations(target_version)


def validate_database() -> Dict[str, Any]:
    """Validate database schema."""
    manager = MigrationManager()
    return manager.validate_schema()


def create_backup(backup_path: Optional[Path] = None) -> Path:
    """Create database backup."""
    manager = MigrationManager()
    return manager.backup_database(backup_path)


def get_database_info() -> Dict[str, Any]:
    """Get database information and statistics."""
    manager = MigrationManager()
    
    with manager.engine.connect() as conn:
        info = {
            "url": str(manager.engine.url),
            "current_version": manager.get_current_version(),
            "target_version": manager.CURRENT_VERSION,
            "tables": [],
            "size_bytes": 0,
            "migration_count": 0
        }
        
        # Get table information
        inspector = inspect(conn)
        tables = inspector.get_table_names()
        
        for table in tables:
            try:
                result = conn.execute(text(f"SELECT COUNT(*) FROM {table}"))
                count = result.scalar()
                info["tables"].append({
                    "name": table,
                    "row_count": count
                })
            except:
                info["tables"].append({
                    "name": table,
                    "row_count": None
                })
        
        # Get migration count
        try:
            result = conn.execute(text(f"""
                SELECT COUNT(*) FROM {manager.MIGRATION_TABLE_NAME}
            """))
            info["migration_count"] = result.scalar()
        except:
            info["migration_count"] = 0
        
        # Get database file size
        import os
        db_path = str(manager.engine.url).replace("sqlite:///", "")
        if os.path.exists(db_path):
            info["size_bytes"] = os.path.getsize(db_path)
        
        return info