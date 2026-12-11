"""
Report endpoints for API v1.
"""

from fastapi import APIRouter

router = APIRouter()


@router.get("/test")
async def reports_test():
    """Test endpoint for reports."""
    return {"message": "Reports endpoint working"}