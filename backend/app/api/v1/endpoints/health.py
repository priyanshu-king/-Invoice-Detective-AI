"""
Health check endpoints for API v1.
"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.dependencies import get_database
from app.core.responses import HealthResponse

router = APIRouter()


@router.get("", response_model=HealthResponse)
async def health_check(db: Session = Depends(get_database)):
    """
    Health check endpoint for API v1.
    
    Returns:
        HealthResponse: Health status with database connection check
    """
    from app.database.config import engine
    
    # Check database connection
    db_status = "unknown"
    try:
        with engine.connect() as conn:
            conn.execute("SELECT 1")
            db_status = "connected"
    except Exception:
        db_status = "disconnected"
    
    return HealthResponse(
        status="healthy",
        version="2.0.0",
        environment="development",
        database_status=db_status,
    )