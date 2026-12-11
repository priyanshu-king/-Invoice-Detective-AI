"""
Authentication endpoints for API v1.
"""

from fastapi import APIRouter

router = APIRouter()


@router.get("/test")
async def auth_test():
    """Test endpoint for authentication."""
    return {"message": "Auth endpoint working"}