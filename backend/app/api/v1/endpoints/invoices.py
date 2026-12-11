"""
Invoice endpoints for API v1.
"""

from fastapi import APIRouter

router = APIRouter()


@router.get("/test")
async def invoices_test():
    """Test endpoint for invoices."""
    return {"message": "Invoices endpoint working"}