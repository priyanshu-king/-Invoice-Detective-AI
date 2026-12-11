"""
Test script to verify the new backend structure.
"""

import sys
import logging
from pathlib import Path

# Add backend to Python path
backend_path = Path(__file__).parent
sys.path.insert(0, str(backend_path))

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)


def test_imports():
    """Test that all modules can be imported."""
    logger.info("Testing module imports...")
    
    modules_to_test = [
        "app.core.config",
        "app.core.exceptions",
        "app.core.dependencies",
        "app.core.responses",
        "app.database.config",
        "app.models",
        "app.security",
        "app.main",
    ]
    
    for module_name in modules_to_test:
        try:
            __import__(module_name)
            logger.info(f"  ✓ {module_name}")
        except ImportError as e:
            logger.error(f"  ✗ {module_name}: {e}")
            return False
    
    logger.info("All imports successful!")
    return True


def test_configuration():
    """Test configuration loading."""
    logger.info("Testing configuration...")
    
    try:
        from app.core.config import settings
        
        logger.info(f"  APP_NAME: {settings.APP_NAME}")
        logger.info(f"  APP_VERSION: {settings.APP_VERSION}")
        logger.info(f"  APP_ENV: {settings.APP_ENV}")
        logger.info(f"  DATABASE_URL: {settings.DATABASE_URL}")
        logger.info(f"  CORS_ORIGINS: {settings.CORS_ORIGINS}")
        
        # Test properties
        logger.info(f"  cors_origins_list: {settings.cors_origins_list}")
        logger.info(f"  max_file_size_bytes: {settings.max_file_size_bytes}")
        logger.info(f"  is_production: {settings.is_production}")
        logger.info(f"  is_development: {settings.is_development}")
        
        logger.info("Configuration test successful!")
        return True
        
    except Exception as e:
        logger.error(f"Configuration test failed: {e}")
        return False


def test_database_config():
    """Test database configuration."""
    logger.info("Testing database configuration...")
    
    try:
        from app.database.config import engine, SessionLocal, Base, get_db
        
        logger.info(f"  Engine: {engine}")
        logger.info(f"  SessionLocal: {SessionLocal}")
        logger.info(f"  Base: {Base}")
        
        # Test connection
        from sqlalchemy import text
        with engine.connect() as conn:
            result = conn.execute(text("SELECT 1"))
            logger.info(f"  Database connection test: {result.scalar()}")
        
        logger.info("Database configuration test successful!")
        return True
        
    except Exception as e:
        logger.error(f"Database configuration test failed: {e}")
        return False


def test_models():
    """Test model imports and structure."""
    logger.info("Testing models...")
    
    try:
        from app.models import (
            Base, BaseModel, TimestampMixin,
            User, UserPreferences, AuthSession,
            Workspace, WorkspaceMembership, WorkspacePreferences,
            Invoice, LineItem, InvoiceActivity,
            Finding, DuplicateDetection, PurchaseOrderComparison,
            PurchaseOrder, PurchaseOrderLineItem,
        )
        
        models = [
            ("Base", Base),
            ("BaseModel", BaseModel),
            ("TimestampMixin", TimestampMixin),
            ("User", User),
            ("UserPreferences", UserPreferences),
            ("AuthSession", AuthSession),
            ("Workspace", Workspace),
            ("WorkspaceMembership", WorkspaceMembership),
            ("WorkspacePreferences", WorkspacePreferences),
            ("Invoice", Invoice),
            ("LineItem", LineItem),
            ("InvoiceActivity", InvoiceActivity),
            ("Finding", Finding),
            ("DuplicateDetection", DuplicateDetection),
            ("PurchaseOrderComparison", PurchaseOrderComparison),
            ("PurchaseOrder", PurchaseOrder),
            ("PurchaseOrderLineItem", PurchaseOrderLineItem),
        ]
        
        for name, model in models:
            logger.info(f"  ✓ {name}: {model}")
        
        logger.info(f"Total models: {len(models)}")
        logger.info("Models test successful!")
        return True
        
    except Exception as e:
        logger.error(f"Models test failed: {e}")
        return False


def test_security():
    """Test security module."""
    logger.info("Testing security module...")
    
    try:
        from app.security import (
            AuthenticatedPrincipal,
            hash_session_token,
            create_session_token,
            hash_password,
            verify_password,
            get_current_principal,
            create_auth_session,
            revoke_session,
        )
        
        # Test token functions
        token = create_session_token()
        token_hash = hash_session_token(token)
        
        logger.info(f"  Token generated: {token[:16]}...")
        logger.info(f"  Token hash: {token_hash[:16]}...")
        
        # Test password functions
        password = "test_password_123"
        hashed = hash_password(password)
        verified = verify_password(password, hashed)
        
        logger.info(f"  Password hash test: {verified}")
        
        logger.info("Security module test successful!")
        return True
        
    except Exception as e:
        logger.error(f"Security module test failed: {e}")
        return False


def test_api_structure():
    """Test API structure."""
    logger.info("Testing API structure...")
    
    try:
        from app.api.v1 import api_router
        from app.api.v1.endpoints.health import router as health_router
        
        logger.info(f"  API Router: {api_router}")
        logger.info(f"  Health Router: {health_router}")
        
        # Check router paths
        logger.info(f"  API routes prefix: /api/v1")
        
        logger.info("API structure test successful!")
        return True
        
    except Exception as e:
        logger.error(f"API structure test failed: {e}")
        return False


def main():
    """Run all tests."""
    logger.info("=" * 60)
    logger.info("Invoice Detective AI — Backend Structure Test")
    logger.info("=" * 60)
    
    tests = [
        ("Module Imports", test_imports),
        ("Configuration", test_configuration),
        ("Database Config", test_database_config),
        ("Models", test_models),
        ("Security", test_security),
        ("API Structure", test_api_structure),
    ]
    
    results = []
    
    for test_name, test_func in tests:
        logger.info(f"\n[{test_name}]")
        try:
            success = test_func()
            results.append((test_name, success))
        except Exception as e:
            logger.error(f"Test '{test_name}' crashed: {e}")
            results.append((test_name, False))
    
    # Summary
    logger.info("\n" + "=" * 60)
    logger.info("TEST SUMMARY")
    logger.info("=" * 60)
    
    passed = 0
    total = len(results)
    
    for test_name, success in results:
        status = "✓ PASS" if success else "✗ FAIL"
        logger.info(f"{status} - {test_name}")
        if success:
            passed += 1
    
    logger.info(f"\nTotal: {passed}/{total} tests passed")
    
    if passed == total:
        logger.info("\n✅ All tests passed! Backend structure is ready.")
        return 0
    else:
        logger.info(f"\n❌ {total - passed} tests failed. Check logs for details.")
        return 1


if __name__ == "__main__":
    sys.exit(main())