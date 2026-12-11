"""
Vendor management models for tracking supplier information.
"""

from datetime import datetime
from typing import Optional
from decimal import Decimal
from sqlalchemy import (
    Column, Integer, String, Text, DateTime, Boolean, Numeric,
    ForeignKey, Index, UniqueConstraint, Date, Float, CheckConstraint
)
from sqlalchemy.orm import relationship, validates
import re

from app.models.base import Base, TimestampMixin
from app.models.enhanced_base import TenantMixin


class Vendor(Base, TimestampMixin, TenantMixin):
    """
    Vendor/supplier information with contact details and performance metrics.
    """
    
    __tablename__ = "vendors"
    __table_args__ = (
        UniqueConstraint("workspace_id", "vendor_code", name="uq_vendor_workspace_code"),
        UniqueConstraint("workspace_id", "email", name="uq_vendor_workspace_email"),
        Index("ix_vendors_category_status", "category", "is_active"),
        Index("ix_vendors_rating", "performance_rating"),
        CheckConstraint("performance_rating >= 0 AND performance_rating <= 5", name="ck_vendor_rating_range"),
        {"extend_existing": True}
    )
    
    id = Column(Integer, primary_key=True, autoincrement=True)
    workspace_id = Column(Integer, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    
    # Basic information
    vendor_name = Column(String(255), nullable=False, index=True)
    vendor_code = Column(String(50), nullable=False)
    legal_name = Column(String(255), nullable=True)
    tax_id = Column(String(50), nullable=True)  # GSTIN/PAN/TIN
    registration_number = Column(String(100), nullable=True)
    
    # Contact information
    email = Column(String(254), nullable=True)
    phone = Column(String(20), nullable=True)
    website = Column(String(255), nullable=True)
    
    # Address
    address_line1 = Column(String(255), nullable=True)
    address_line2 = Column(String(255), nullable=True)
    city = Column(String(100), nullable=True)
    state = Column(String(100), nullable=True)
    country = Column(String(100), nullable=True, default="India")
    postal_code = Column(String(20), nullable=True)
    
    # Business details
    business_type = Column(String(50), nullable=True)  # Manufacturer, Distributor, Service Provider, etc.
    category = Column(String(100), nullable=True)  # IT, Office Supplies, Raw Materials, etc.
    industry = Column(String(100), nullable=True)
    
    # Financial information
    currency_preference = Column(String(3), default="INR", nullable=False)
    payment_terms = Column(String(100), nullable=True)  # Net 30, Net 60, etc.
    credit_limit = Column(Numeric(20, 4), nullable=True)
    current_balance = Column(Numeric(20, 4), default=0, nullable=False)
    
    # Performance metrics
    performance_rating = Column(Float, default=0.0, nullable=False)  # 0-5 scale
    on_time_delivery_rate = Column(Float, nullable=True)  # Percentage
    quality_rating = Column(Float, nullable=True)  # 0-5 scale
    response_time_hours = Column(Float, nullable=True)  # Average response time
    
    # Status and flags
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    is_verified = Column(Boolean, default=False, nullable=False)
    is_preferred = Column(Boolean, default=False, nullable=False)
    is_blacklisted = Column(Boolean, default=False, nullable=False)
    
    # Audit information
    verified_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    verified_at = Column(DateTime, nullable=True)
    blacklist_reason = Column(Text, nullable=True)
    blacklisted_at = Column(DateTime, nullable=True)
    blacklisted_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    
    # Metadata
    notes = Column(Text, nullable=True)
    tags = Column(Text, nullable=True)  # JSON array of tags
    
    # Relationships
    workspace = relationship("Workspace", back_populates="vendors")
    invoices = relationship("Invoice", back_populates="vendor")
    purchase_orders = relationship("PurchaseOrder", back_populates="vendor")
    contacts = relationship("VendorContact", back_populates="vendor", cascade="all, delete-orphan")
    bank_accounts = relationship("VendorBankAccount", back_populates="vendor", cascade="all, delete-orphan")
    
    @validates('email')
    def validate_email(self, key, email):
        """Validate email format if provided."""
        if email and email.strip():
            if not re.match(r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$', email):
                raise ValueError("Invalid email format")
        return email
    
    @validates('phone')
    def validate_phone(self, key, phone):
        """Validate phone number format if provided."""
        if phone and phone.strip():
            # Remove non-digit characters
            digits = re.sub(r'\D', '', phone)
            if len(digits) < 10:
                raise ValueError("Phone number must have at least 10 digits")
        return phone
    
    @validates('tax_id')
    def validate_tax_id(self, key, tax_id):
        """Validate GSTIN format for Indian vendors."""
        if tax_id and tax_id.strip() and self.country == "India":
            # Basic GSTIN validation: 15 characters, alphanumeric
            if not re.match(r'^[0-9A-Z]{15}$', tax_id.upper()):
                raise ValueError("Invalid GSTIN format. Must be 15 characters alphanumeric.")
        return tax_id
    
    def calculate_performance_rating(self):
        """Calculate performance rating based on metrics."""
        weights = {
            'on_time_delivery': 0.4,
            'quality': 0.3,
            'response_time': 0.2,
            'invoice_accuracy': 0.1
        }
        
        rating = 0.0
        factors = 0
        
        if self.on_time_delivery_rate is not None:
            rating += (self.on_time_delivery_rate / 100) * 5 * weights['on_time_delivery']
            factors += 1
        
        if self.quality_rating is not None:
            rating += self.quality_rating * weights['quality']
            factors += 1
        
        if self.response_time_hours is not None:
            # Convert response time to rating (lower is better)
            response_rating = max(0, 5 - (self.response_time_hours / 24))
            rating += response_rating * weights['response_time']
            factors += 1
        
        # Default rating if no factors
        if factors == 0:
            return 3.0
        
        return round(rating, 2)
    
    def update_balance(self, amount: Decimal):
        """Update vendor balance."""
        if self.current_balance is None:
            self.current_balance = Decimal('0')
        
        self.current_balance += amount
        
        # Check credit limit
        if self.credit_limit and abs(self.current_balance) > self.credit_limit:
            # Log warning or trigger alert
            pass
    
    def to_summary_dict(self):
        """Return vendor summary for API responses."""
        return {
            "id": self.id,
            "vendor_name": self.vendor_name,
            "vendor_code": self.vendor_code,
            "email": self.email,
            "phone": self.phone,
            "is_active": self.is_active,
            "is_preferred": self.is_preferred,
            "performance_rating": self.performance_rating,
            "current_balance": float(self.current_balance) if self.current_balance else 0.0,
            "invoice_count": len(self.invoices) if hasattr(self, 'invoices') else 0,
        }


class VendorContact(Base, TimestampMixin):
    """
    Contact persons for vendors.
    """
    
    __tablename__ = "vendor_contacts"
    __table_args__ = (
        UniqueConstraint("vendor_id", "email", name="uq_vendor_contact_email"),
        Index("ix_vendor_contacts_vendor", "vendor_id", "is_primary"),
        {"extend_existing": True}
    )
    
    id = Column(Integer, primary_key=True, autoincrement=True)
    vendor_id = Column(Integer, ForeignKey("vendors.id", ondelete="CASCADE"), nullable=False, index=True)
    
    # Contact information
    contact_name = Column(String(255), nullable=False)
    job_title = Column(String(100), nullable=True)
    department = Column(String(100), nullable=True)
    
    # Communication
    email = Column(String(254), nullable=False)
    phone = Column(String(20), nullable=True)
    mobile = Column(String(20), nullable=True)
    
    # Status
    is_primary = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    
    # Notes
    notes = Column(Text, nullable=True)
    
    # Relationships
    vendor = relationship("Vendor", back_populates="contacts")
    
    @validates('email')
    def validate_email(self, key, email):
        """Validate email format."""
        if not email or not email.strip():
            raise ValueError("Email is required")
        
        if not re.match(r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$', email):
            raise ValueError("Invalid email format")
        
        return email


class VendorBankAccount(Base, TimestampMixin):
    """
    Bank account information for vendors.
    """
    
    __tablename__ = "vendor_bank_accounts"
    __table_args__ = (
        UniqueConstraint("vendor_id", "account_number", name="uq_vendor_account"),
        Index("ix_vendor_accounts_vendor", "vendor_id", "is_primary"),
        {"extend_existing": True}
    )
    
    id = Column(Integer, primary_key=True, autoincrement=True)
    vendor_id = Column(Integer, ForeignKey("vendors.id", ondelete="CASCADE"), nullable=False, index=True)
    
    # Bank information
    bank_name = Column(String(255), nullable=False)
    branch_name = Column(String(255), nullable=True)
    branch_code = Column(String(50), nullable=True)
    
    # Account information
    account_number = Column(String(50), nullable=False)
    account_name = Column(String(255), nullable=False)
    account_type = Column(String(50), nullable=True)  # Savings, Current, etc.
    ifsc_code = Column(String(20), nullable=True)  # For Indian banks
    swift_code = Column(String(20), nullable=True)  # For international transfers
    
    # Status
    is_primary = Column(Boolean, default=False, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    verified = Column(Boolean, default=False, nullable=False)
    
    # Verification
    verified_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    verified_at = Column(DateTime, nullable=True)
    
    # Notes
    notes = Column(Text, nullable=True)
    
    # Relationships
    vendor = relationship("Vendor", back_populates="bank_accounts")
    
    @validates('ifsc_code')
    def validate_ifsc_code(self, key, ifsc_code):
        """Validate IFSC code format for Indian banks."""
        if ifsc_code and ifsc_code.strip():
            # IFSC code format: 11 characters, alphanumeric
            if not re.match(r'^[A-Z]{4}0[A-Z0-9]{6}$', ifsc_code.upper()):
                raise ValueError("Invalid IFSC code format. Must be 11 characters alphanumeric.")
        return ifsc_code


class VendorCategory(Base, TimestampMixin, TenantMixin):
    """
    Vendor categorization for better organization.
    """
    
    __tablename__ = "vendor_categories"
    __table_args__ = (
        UniqueConstraint("workspace_id", "category_code", name="uq_vendor_category_code"),
        UniqueConstraint("workspace_id", "category_name", name="uq_vendor_category_name"),
        {"extend_existing": True}
    )
    
    id = Column(Integer, primary_key=True, autoincrement=True)
    workspace_id = Column(Integer, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    
    # Category information
    category_name = Column(String(100), nullable=False)
    category_code = Column(String(50), nullable=False)
    description = Column(Text, nullable=True)
    
    # Hierarchy
    parent_category_id = Column(Integer, ForeignKey("vendor_categories.id"), nullable=True)
    
    # Metadata
    sort_order = Column(Integer, default=0, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    
    # Relationships
    workspace = relationship("Workspace")
    parent_category = relationship("VendorCategory", remote_side=[id], backref="subcategories")
    vendors = relationship("Vendor", backref="category_ref")


class VendorPerformanceLog(Base, TimestampMixin):
    """
    Historical performance logs for vendors.
    """
    
    __tablename__ = "vendor_performance_logs"
    __table_args__ = (
        Index("ix_vendor_perf_vendor_date", "vendor_id", "log_date"),
        Index("ix_vendor_perf_metric", "metric_name"),
        {"extend_existing": True}
    )
    
    id = Column(Integer, primary_key=True, autoincrement=True)
    vendor_id = Column(Integer, ForeignKey("vendors.id", ondelete="CASCADE"), nullable=False, index=True)
    
    # Performance metrics
    log_date = Column(Date, nullable=False, index=True)
    metric_name = Column(String(100), nullable=False)  # on_time_delivery, quality_rating, etc.
    metric_value = Column(Float, nullable=False)
    target_value = Column(Float, nullable=True)
    
    # Context
    reference_type = Column(String(50), nullable=True)  # invoice, purchase_order, etc.
    reference_id = Column(Integer, nullable=True)
    notes = Column(Text, nullable=True)
    
    # Relationships
    vendor = relationship("Vendor")
    
    def is_meeting_target(self) -> bool:
        """Check if metric meets target."""
        if self.target_value is None:
            return True
        
        # For metrics where higher is better (like on_time_delivery_rate)
        if self.metric_name in ['on_time_delivery_rate', 'quality_rating']:
            return self.metric_value >= self.target_value
        # For metrics where lower is better (like response_time_hours)
        elif self.metric_name in ['response_time_hours']:
            return self.metric_value <= self.target_value
        
        return True