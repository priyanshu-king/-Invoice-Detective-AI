"""
API v1 Router Configuration.
"""

from fastapi import APIRouter

from app.api.v1.endpoints import (
    auth,
    invoices,
    vendors,
    purchase_orders,
    reports,
    settings,
    health,
)

# Create main API router
api_router = APIRouter()

# Include all endpoint routers
api_router.include_router(auth.router, prefix="/auth", tags=["authentication"])
api_router.include_router(invoices.router, prefix="/invoices", tags=["invoices"])
api_router.include_router(vendors.router, prefix="/vendors", tags=["vendors"])
api_router.include_router(purchase_orders.router, prefix="/purchase-orders", tags=["purchase-orders"])
api_router.include_router(reports.router, prefix="/reports", tags=["reports"])
api_router.include_router(settings.router, prefix="/settings", tags=["settings"])
api_router.include_router(health.router, prefix="/health", tags=["health"])

__all__ = ["api_router"]