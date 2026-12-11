"""
Workspace and workspace membership models.
"""

from datetime import datetime
from sqlalchemy import Boolean, Column, Integer, String, DateTime, ForeignKey, UniqueConstraint, Float
from sqlalchemy.orm import relationship

from app.models.base import Base, TimestampMixin


class Workspace(Base, TimestampMixin):
    """Tenant boundary for invoices and related records."""

    __tablename__ = "workspaces"
    __table_args__ = {"extend_existing": True}

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(100), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    members = relationship("WorkspaceMembership", back_populates="workspace", cascade="all, delete-orphan")
    preferences = relationship("WorkspacePreferences", back_populates="workspace", uselist=False, cascade="all, delete-orphan")
    invoices = relationship("Invoice", back_populates="workspace", cascade="all, delete-orphan")
    purchase_orders = relationship("PurchaseOrder", back_populates="workspace", cascade="all, delete-orphan")
    activities = relationship("InvoiceActivity", back_populates="workspace", cascade="all, delete-orphan")
    vendors = relationship("Vendor", back_populates="workspace", cascade="all, delete-orphan")
    vendor_categories = relationship("VendorCategory", back_populates="workspace", cascade="all, delete-orphan")


class WorkspaceMembership(Base, TimestampMixin):
    """A user's role in a workspace."""

    __tablename__ = "workspace_memberships"
    __table_args__ = (
        UniqueConstraint("user_id", "workspace_id", name="uq_membership_user_workspace"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    workspace_id = Column(Integer, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    role = Column(String(30), default="owner", nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    user = relationship("User", back_populates="memberships")
    workspace = relationship("Workspace", back_populates="members")


class WorkspacePreferences(Base, TimestampMixin):
    """Persisted invoice and workspace defaults for a single workspace."""

    __tablename__ = "workspace_preferences"

    id = Column(Integer, primary_key=True, autoincrement=True)
    workspace_id = Column(
        Integer, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    business_name = Column(String(255), default="", nullable=False)
    default_currency = Column(String(3), default="INR", nullable=False)
    date_format = Column(String(20), default="YYYY-MM-DD", nullable=False)
    time_zone = Column(String(64), default="Asia/Kolkata", nullable=False)
    language = Column(String(10), default="en", nullable=False)
    default_tax_rate = Column(Float, nullable=True)
    invoice_number_prefix = Column(String(32), default="", nullable=False)
    default_review_status = Column(String(20), default="needs_review", nullable=False)
    notify_audit_completion = Column(Boolean, default=True, nullable=False)
    notify_duplicate_detection = Column(Boolean, default=True, nullable=False)
    notify_failed_upload = Column(Boolean, default=True, nullable=False)
    notify_review_reminders = Column(Boolean, default=False, nullable=False)

    # Relationships
    workspace = relationship("Workspace", back_populates="preferences")