"""
Invoice and line item models.
"""

from datetime import datetime, date as date_type
from sqlalchemy import (
    Column, Integer, String, Float, Numeric, Boolean, Text, Date, DateTime,
    ForeignKey, Index
)
from sqlalchemy.orm import relationship

from app.models.base import Base, TimestampMixin


class Invoice(Base, TimestampMixin):
    """Represents an uploaded invoice document."""

    __tablename__ = "invoices"
    __table_args__ = {"extend_existing": True}
    
    # Additional indexes
    __table_args__ = (
        Index("ix_invoices_workspace_status", "workspace_id", "review_status"),
        Index("ix_invoices_vendor_date", "vendor_name", "invoice_date"),
        Index("ix_invoices_file_hash", "file_hash"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    workspace_id = Column(Integer, ForeignKey("workspaces.id"), nullable=True, index=True)
    vendor_id = Column(Integer, ForeignKey("vendors.id"), nullable=True, index=True)
    file_hash = Column(String(64), index=True, nullable=False)
    original_filename = Column(String(255), nullable=False)
    stored_filename = Column(String(255), unique=True, nullable=False)
    file_size = Column(Integer, nullable=False)
    file_type = Column(String(50), nullable=False)

    # Extracted / user-edited fields
    vendor_name = Column(String(255), nullable=True, index=True)
    invoice_number = Column(String(100), nullable=True, index=True)
    invoice_date = Column(Date, nullable=True, index=True)
    due_date = Column(Date, nullable=True)
    currency = Column(String(10), default="INR", nullable=False)
    vendor_address = Column(Text, nullable=True)
    subtotal = Column(Numeric(20, 4), nullable=True)
    tax_amount = Column(Numeric(20, 4), nullable=True)
    tax_rate = Column(Numeric(7, 4), nullable=True)
    discount_amount = Column(Numeric(20, 4), nullable=True)
    total_amount = Column(Numeric(20, 4), nullable=True, index=True)
    gstin = Column(String(15), nullable=True)

    # Raw text
    raw_extracted_text = Column(Text, nullable=True)
    extraction_confidence = Column(String(20), default="low", nullable=False)
    extraction_method = Column(String(50), nullable=True)
    processing_status = Column(String(20), default="completed", nullable=False)
    processing_error = Column(Text, nullable=True)

    # Review workflow
    review_status = Column(String(20), default="needs_review", nullable=False, index=True)
    is_confirmed = Column(Boolean, default=False, nullable=False)
    is_demo = Column(Boolean, default=False, nullable=False)
    notes = Column(Text, nullable=True)

    # Timestamps
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False, index=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    # Relationships
    workspace = relationship("Workspace", back_populates="invoices")
    vendor = relationship("Vendor", back_populates="invoices")
    line_items = relationship("LineItem", back_populates="invoice", cascade="all, delete-orphan")
    findings = relationship(
        "Finding",
        back_populates="invoice",
        foreign_keys="Finding.invoice_id",
        cascade="all, delete-orphan",
    )
    purchase_order_comparisons = relationship(
        "PurchaseOrderComparison", back_populates="invoice", cascade="all, delete-orphan"
    )
    activity_entries = relationship(
        "InvoiceActivity", back_populates="invoice", cascade="all, delete-orphan"
    )
    duplicate_detections_source = relationship(
        "DuplicateDetection",
        foreign_keys="DuplicateDetection.source_invoice_id",
        back_populates="source_invoice",
    )
    duplicate_detections_matched = relationship(
        "DuplicateDetection",
        foreign_keys="DuplicateDetection.matched_invoice_id",
        back_populates="matched_invoice",
    )


class LineItem(Base, TimestampMixin):
    """A single line item on an invoice."""

    __tablename__ = "line_items"

    id = Column(Integer, primary_key=True, autoincrement=True)
    invoice_id = Column(Integer, ForeignKey("invoices.id", ondelete="CASCADE"), nullable=False, index=True)
    description = Column(String(500), nullable=True)
    quantity = Column(Numeric(20, 6), nullable=True)
    unit_price = Column(Numeric(20, 4), nullable=True)
    amount = Column(Numeric(20, 4), nullable=True)
    item_order = Column(Integer, default=0, nullable=False)

    # Relationship
    invoice = relationship("Invoice", back_populates="line_items")


class InvoiceActivity(Base, TimestampMixin):
    """Workspace-scoped record of review actions on an invoice."""

    __tablename__ = "invoice_activity"
    
    __table_args__ = (
        Index("ix_invoice_activity_workspace_event", "workspace_id", "event_type"),
        Index("ix_invoice_activity_created", "created_at"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    workspace_id = Column(
        Integer, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True
    )
    invoice_id = Column(
        Integer, ForeignKey("invoices.id", ondelete="CASCADE"), nullable=False, index=True
    )
    event_type = Column(String(40), nullable=False)
    summary = Column(String(255), nullable=False)
    changed_fields = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    invoice = relationship("Invoice", back_populates="activity_entries")
    workspace = relationship("Workspace", back_populates="activities")