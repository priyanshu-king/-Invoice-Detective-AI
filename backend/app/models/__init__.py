"""
Invoice Detective AI — Database Models Package.
"""

# Import base models
from app.models.base import Base, BaseModel, TimestampMixin

# Import all models
from app.models.user import User, UserPreferences, AuthSession
from app.models.workspace import Workspace, WorkspaceMembership, WorkspacePreferences
from app.models.invoice import Invoice, LineItem, InvoiceActivity
from app.models.audit import Finding, DuplicateDetection, PurchaseOrderComparison
from app.models.purchase_order import PurchaseOrder, PurchaseOrderLineItem

# Export all models
__all__ = [
    # Base
    "Base",
    "BaseModel",
    "TimestampMixin",
    
    # User
    "User",
    "UserPreferences",
    "AuthSession",
    
    # Workspace
    "Workspace",
    "WorkspaceMembership",
    "WorkspacePreferences",
    
    # Invoice
    "Invoice",
    "LineItem",
    "InvoiceActivity",
    
    # Audit
    "Finding",
    "DuplicateDetection",
    "PurchaseOrderComparison",
    
    # Purchase Order
    "PurchaseOrder",
    "PurchaseOrderLineItem",
]