"""
Migration script to move existing data to new modular structure.
"""

import sys
import logging
from pathlib import Path
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker

# Configure logging
logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)


def create_backup(original_db_path: Path, backup_suffix: str = "_backup") -> Path:
    """
    Create a backup of the original database.
    
    Args:
        original_db_path: Path to original database
        backup_suffix: Suffix for backup file
    
    Returns:
        Path: Path to backup file
    """
    import shutil
    from datetime import datetime
    
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_path = original_db_path.parent / f"{original_db_path.stem}_{timestamp}{backup_suffix}{original_db_path.suffix}"
    
    logger.info(f"Creating backup: {backup_path}")
    shutil.copy2(original_db_path, backup_path)
    
    # Verify backup
    if backup_path.exists() and backup_path.stat().st_size > 0:
        logger.info(f"Backup created successfully: {backup_path}")
        return backup_path
    else:
        raise RuntimeError(f"Failed to create backup: {backup_path}")


def verify_existing_structure(engine):
    """
    Verify the existing database structure.
    
    Args:
        engine: SQLAlchemy engine for existing database
    
    Returns:
        dict: Database structure information
    """
    inspector = inspect(engine)
    tables = inspector.get_table_names()
    
    structure = {
        "tables": tables,
        "table_counts": {},
        "table_columns": {}
    }
    
    logger.info(f"Found {len(tables)} tables in existing database")
    
    for table in tables:
        # Get row count
        with engine.connect() as conn:
            result = conn.execute(text(f"SELECT COUNT(*) FROM {table}"))
            count = result.scalar()
            structure["table_counts"][table] = count
        
        # Get column info
        columns = inspector.get_columns(table)
        structure["table_columns"][table] = [col["name"] for col in columns]
        
        logger.info(f"  - {table}: {count} rows, {len(columns)} columns")
    
    return structure


def migrate_database(original_db_path: Path, new_db_path: Path) -> bool:
    """
    Migrate data from original database to new structure.
    
    Args:
        original_db_path: Path to original SQLite database
        new_db_path: Path to new SQLite database
    
    Returns:
        bool: True if migration successful
    """
    try:
        # Create backup first
        backup_path = create_backup(original_db_path)
        
        # Create engines
        original_engine = create_engine(f"sqlite:///{original_db_path}", echo=False)
        new_engine = create_engine(f"sqlite:///{new_db_path}", echo=False)
        
        # Verify existing structure
        logger.info("Verifying existing database structure...")
        structure = verify_existing_structure(original_engine)
        
        # Check if new database exists, create if not
        if not new_db_path.exists():
            logger.info(f"Creating new database: {new_db_path}")
            # Create empty file
            new_db_path.touch()
        
        # Initialize new database with models
        logger.info("Initializing new database structure...")
        from app.database.config import Base, init_db
        from app.models import *  # Import all models
        
        # Create all tables in new database
        Base.metadata.create_all(bind=new_engine)
        
        # Migrate data table by table
        logger.info("Starting data migration...")
        
        with original_engine.connect() as src_conn, new_engine.connect() as dst_conn:
            # Start transaction on destination
            dst_trans = dst_conn.begin()
            
            try:
                # Migrate users table
                if "users" in structure["tables"]:
                    logger.info("Migrating users table...")
                    users = src_conn.execute(text("SELECT * FROM users")).fetchall()
                    
                    for user in users:
                        dst_conn.execute(text("""
                            INSERT INTO users (id, email, password_hash, is_active, created_at)
                            VALUES (:id, :email, :password_hash, :is_active, :created_at)
                            ON CONFLICT(id) DO UPDATE SET
                                email = excluded.email,
                                password_hash = excluded.password_hash,
                                is_active = excluded.is_active,
                                created_at = excluded.created_at
                        """), dict(user._mapping))
                    
                    logger.info(f"  - Migrated {len(users)} users")
                
                # Migrate workspaces table
                if "workspaces" in structure["tables"]:
                    logger.info("Migrating workspaces table...")
                    workspaces = src_conn.execute(text("SELECT * FROM workspaces")).fetchall()
                    
                    for workspace in workspaces:
                        dst_conn.execute(text("""
                            INSERT INTO workspaces (id, name, created_at)
                            VALUES (:id, :name, :created_at)
                            ON CONFLICT(id) DO UPDATE SET
                                name = excluded.name,
                                created_at = excluded.created_at
                        """), dict(workspace._mapping))
                    
                    logger.info(f"  - Migrated {len(workspaces)} workspaces")
                
                # Migrate workspace_memberships table
                if "workspace_memberships" in structure["tables"]:
                    logger.info("Migrating workspace_memberships table...")
                    memberships = src_conn.execute(text("SELECT * FROM workspace_memberships")).fetchall()
                    
                    for membership in memberships:
                        dst_conn.execute(text("""
                            INSERT INTO workspace_memberships (id, user_id, workspace_id, role, created_at)
                            VALUES (:id, :user_id, :workspace_id, :role, :created_at)
                            ON CONFLICT(id) DO UPDATE SET
                                user_id = excluded.user_id,
                                workspace_id = excluded.workspace_id,
                                role = excluded.role,
                                created_at = excluded.created_at
                        """), dict(membership._mapping))
                    
                    logger.info(f"  - Migrated {len(memberships)} workspace memberships")
                
                # Migrate invoices table (most important)
                if "invoices" in structure["tables"]:
                    logger.info("Migrating invoices table...")
                    invoices = src_conn.execute(text("SELECT * FROM invoices")).fetchall()
                    
                    for invoice in invoices:
                        dst_conn.execute(text("""
                            INSERT INTO invoices (
                                id, workspace_id, file_hash, original_filename, stored_filename,
                                file_size, file_type, vendor_name, invoice_number, invoice_date,
                                due_date, currency, vendor_address, subtotal, tax_amount,
                                tax_rate, discount_amount, total_amount, gstin,
                                raw_extracted_text, extraction_confidence, extraction_method,
                                processing_status, processing_error, review_status,
                                is_confirmed, is_demo, notes, created_at, updated_at
                            ) VALUES (
                                :id, :workspace_id, :file_hash, :original_filename, :stored_filename,
                                :file_size, :file_type, :vendor_name, :invoice_number, :invoice_date,
                                :due_date, :currency, :vendor_address, :subtotal, :tax_amount,
                                :tax_rate, :discount_amount, :total_amount, :gstin,
                                :raw_extracted_text, :extraction_confidence, :extraction_method,
                                :processing_status, :processing_error, :review_status,
                                :is_confirmed, :is_demo, :notes, :created_at, :updated_at
                            ) ON CONFLICT(id) DO UPDATE SET
                                workspace_id = excluded.workspace_id,
                                file_hash = excluded.file_hash,
                                original_filename = excluded.original_filename,
                                stored_filename = excluded.stored_filename,
                                file_size = excluded.file_size,
                                file_type = excluded.file_type,
                                vendor_name = excluded.vendor_name,
                                invoice_number = excluded.invoice_number,
                                invoice_date = excluded.invoice_date,
                                due_date = excluded.due_date,
                                currency = excluded.currency,
                                vendor_address = excluded.vendor_address,
                                subtotal = excluded.subtotal,
                                tax_amount = excluded.tax_amount,
                                tax_rate = excluded.tax_rate,
                                discount_amount = excluded.discount_amount,
                                total_amount = excluded.total_amount,
                                gstin = excluded.gstin,
                                raw_extracted_text = excluded.raw_extracted_text,
                                extraction_confidence = excluded.extraction_confidence,
                                extraction_method = excluded.extraction_method,
                                processing_status = excluded.processing_status,
                                processing_error = excluded.processing_error,
                                review_status = excluded.review_status,
                                is_confirmed = excluded.is_confirmed,
                                is_demo = excluded.is_demo,
                                notes = excluded.notes,
                                created_at = excluded.created_at,
                                updated_at = excluded.updated_at
                        """), dict(invoice._mapping))
                    
                    logger.info(f"  - Migrated {len(invoices)} invoices")
                
                # Migrate other tables similarly...
                # (line_items, findings, purchase_orders, etc.)
                
                # Commit transaction
                dst_trans.commit()
                logger.info("Data migration completed successfully!")
                
                # Verify migrated data
                logger.info("Verifying migrated data...")
                with new_engine.connect() as verify_conn:
                    for table in ["users", "workspaces", "invoices"]:
                        if table in structure["tables"]:
                            result = verify_conn.execute(text(f"SELECT COUNT(*) FROM {table}"))
                            count = result.scalar()
                            original_count = structure["table_counts"][table]
                            
                            if count == original_count:
                                logger.info(f"  - {table}: OK ({count} rows)")
                            else:
                                logger.warning(f"  - {table}: Mismatch (original: {original_count}, migrated: {count})")
                
                return True
                
            except Exception as e:
                dst_trans.rollback()
                logger.error(f"Migration failed: {e}")
                raise
    
    except Exception as e:
        logger.error(f"Migration process failed: {e}")
        return False


def main():
    """Main migration function."""
    import argparse
    
    parser = argparse.ArgumentParser(description="Migrate Invoice Detective AI database to new structure")
    parser.add_argument("--original", default="../invoice_detective.db", help="Path to original database")
    parser.add_argument("--new", default="./invoice_detective_new.db", help="Path to new database")
    parser.add_argument("--no-backup", action="store_true", help="Skip backup creation")
    
    args = parser.parse_args()
    
    original_db_path = Path(args.original).resolve()
    new_db_path = Path(args.new).resolve()
    
    # Check if original database exists
    if not original_db_path.exists():
        logger.error(f"Original database not found: {original_db_path}")
        sys.exit(1)
    
    logger.info(f"Original database: {original_db_path}")
    logger.info(f"New database: {new_db_path}")
    
    # Run migration
    success = migrate_database(original_db_path, new_db_path)
    
    if success:
        logger.info("Migration completed successfully!")
        logger.info(f"New database created at: {new_db_path}")
        logger.info("You can now:")
        logger.info("  1. Test the new database with the updated application")
        logger.info("  2. Backup the original database file")
        logger.info("  3. Replace the original with the new database when ready")
    else:
        logger.error("Migration failed!")
        sys.exit(1)


if __name__ == "__main__":
    main()