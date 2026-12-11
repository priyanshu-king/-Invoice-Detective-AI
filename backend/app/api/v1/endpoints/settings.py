"""
Settings endpoints for API v1.
"""

from fastapi import APIRouter

router = APIRouter()


@router.get("/test")
async def settings_test():
    """Test endpoint for settings."""
    return {"message": "Settings endpoint working"}