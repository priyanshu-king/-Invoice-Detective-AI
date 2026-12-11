"""
Purchase order models.
"""

from datetime import datetime, date as date_type
from sqlalchemy import (
    Column, Integer, String, Numeric, Date, DateTime, ForeignKey,
    UniqueConstraint, Index
)
from sqlalchemy.orm import relationship

from app.models.base import Base, TimestampMixin


class PurchaseOrder(Base, TimestampMixin):
    """Workspace-scoped purchase order."""

    __tablename__ = "purchase_orders"
    __table_args__ = (
        UniqueConstraint("workspace_id", "po_number", name="uq_purchase_order_workspace_number"),
        Index("ix_purchase_orders_vendor_status", "vendor_name", "status"),
        Index("ix_purchase_orders_date", "order_date"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    workspace_id = Column(Integer, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    vendor_id = Column(Integer, ForeignKey("vendors.id"), nullable=True, index=True)
    po_number = Column(String(100), nullable=False)
    vendor_name = Column(String(255), nullable=False)  # Kept for backward compatibility
    currency = Column(String(3), nullable=False, default="INR")
    total_amount = Column(Numeric(20, 4), nullable=False, default=0)
    order_date = Column(Date, nullable=True)
    expected_delivery_date = Column(Date, nullable=True)
    tax_rate = Column(Numeric(7, 4), nullable=False, default=0)
    status = Column(String(20), nullable=False, default="open", index=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    # Relationships
    workspace = relationship("Workspace", back_populates="purchase_orders")
    vendor = relationship("Vendor", back_populates="purchase_orders")
    line_items = relationship(
        "PurchaseOrderLineItem",
        back_populates="purchase_order",
        cascade="all, delete-orphan",
        order_by="PurchaseOrderLineItem.item_order",
    )


class PurchaseOrderLineItem(Base, TimestampMixin):
    """A line item belonging to a saved purchase order."""

    __tablename__ = "purchase_order_line_items"
    
    __table_args__ = (
        Index("ix_po_line_items_po", "purchase_order_id"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    purchase_order_id = Column(
        Integer, ForeignKey("purchase_orders.id", ondelete="CASCADE"), nullable=False, index=True
    )
    description = Column(String(500), nullable=False)
    quantity = Column(Numeric(20, 6), nullable=False)
    unit_price = Column(Numeric(20, 4), nullable=False)
    amount = Column(Numeric(20, 4), nullable=False)
    item_order = Column(Integer, nullable=False, default=0)

    # Relationship
    purchase_order = relationship("PurchaseOrder", back_populates="line_items")