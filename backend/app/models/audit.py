"""
Audit findings and duplicate detection models.
"""

from datetime import datetime
from sqlalchemy import Column, Integer, String, Float, Text, DateTime, ForeignKey, Numeric, Index
from sqlalchemy.orm import relationship

from app.models.base import Base, TimestampMixin


class Finding(Base, TimestampMixin):
    """An audit finding / issue detected on an invoice."""

    __tablename__ = "findings"
    
    __table_args__ = (
        Index("ix_findings_invoice_severity", "invoice_id", "severity"),
        Index("ix_findings_type_status", "finding_type", "review_status"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    invoice_id = Column(Integer, ForeignKey("invoices.id", ondelete="CASCADE"), nullable=False, index=True)
    related_invoice_id = Column(Integer, ForeignKey("invoices.id"), nullable=True)

    finding_type = Column(String(50), nullable=False, index=True)
    severity = Column(String(20), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=False)
    suggested_action = Column(
        Text,
        default="Review the source invoice and supporting records. Correct inaccurate fields, then mark the finding reviewed or resolved.",
        nullable=False,
    )
    affected_fields = Column(Text, nullable=True)  # JSON string of field names
    evidence = Column(Text, nullable=True)  # JSON string of evidence details

    review_status = Column(String(20), default="needs_review", nullable=False, index=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    invoice = relationship("Invoice", back_populates="findings", foreign_keys=[invoice_id])
    related_invoice = relationship("Invoice", foreign_keys=[related_invoice_id])


class DuplicateDetection(Base, TimestampMixin):
    """Persisted duplicate match, including rejected exact-duplicate uploads."""

    __tablename__ = "duplicate_detections"
    
    __table_args__ = (
        Index("ix_duplicate_detections_matched", "matched_invoice_id", "match_type"),
        Index("ix_duplicate_detections_confidence", "confidence"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    source_invoice_id = Column(Integer, ForeignKey("invoices.id"), nullable=True, index=True)
    matched_invoice_id = Column(Integer, ForeignKey("invoices.id"), nullable=False, index=True)
    attempted_file_hash = Column(String(64), nullable=True, index=True)
    match_type = Column(String(50), nullable=False)
    confidence = Column(Float, nullable=False)
    evidence = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    source_invoice = relationship("Invoice", foreign_keys=[source_invoice_id], back_populates="duplicate_detections_source")
    matched_invoice = relationship("Invoice", foreign_keys=[matched_invoice_id], back_populates="duplicate_detections_matched")


class PurchaseOrderComparison(Base, TimestampMixin):
    """Purchase order comparison result for an invoice."""

    __tablename__ = "purchase_order_comparisons"

    id = Column(Integer, primary_key=True, autoincrement=True)
    invoice_id = Column(Integer, ForeignKey("invoices.id", ondelete="CASCADE"), nullable=False, index=True)
    po_number = Column(String(100), nullable=True)
    po_vendor = Column(String(255), nullable=True)
    po_currency = Column(String(3), nullable=True)
    po_total = Column(Numeric(20, 4), nullable=True)
    po_line_items = Column(Text, nullable=True)  # JSON
    comparison_result = Column(Text, nullable=True)  # JSON
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    # Relationship
    invoice = relationship("Invoice", back_populates="purchase_order_comparisons")