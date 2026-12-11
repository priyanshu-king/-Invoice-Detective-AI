"""
Purchase order endpoints for API v1.
"""

from fastapi import APIRouter

router = APIRouter()


@router.get("/test")
async def purchase_orders_test():
    """Test endpoint for purchase orders."""
    return {"message": "Purchase orders endpoint working"}