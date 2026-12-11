"""
Vendor endpoints for API v1.
"""

from fastapi import APIRouter

router = APIRouter()


@router.get("/test")
async def vendors_test():
    """Test endpoint for vendors."""
    return {"message": "Vendors endpoint working"}