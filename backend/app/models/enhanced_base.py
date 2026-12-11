"""
Enhanced base models with soft delete, audit trail, and additional features.
"""

from datetime import datetime
from typing import Optional, Any
from sqlalchemy import Column, DateTime, Boolean, Integer, String, Text, func
from sqlalchemy.ext.declarative import declared_attr
from sqlalchemy.orm import Mapped, mapped_column
import json

from app.database.config import Base


class EnhancedBase:
    """
    Enhanced base model with common features for all models.
    """
    
    @declared_attr
    def __tablename__(cls) -> str:
        """Generate table name from class name (plural, lowercase)."""
        return cls.__name__.lower() + "s"
    
    # Common columns for all models
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, 
        default=datetime.utcnow, 
        onupdate=datetime.utcnow, 
        nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    
    # Audit trail
    created_by: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    updated_by: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    
    # Metadata
    metadata_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    def to_dict(self, include_relationships: bool = False) -> dict[str, Any]:
        """
        Convert model instance to dictionary.
        
        Args:
            include_relationships: Whether to include relationship data
            
        Returns:
            dict: Model data as dictionary
        """
        result = {}
        for column in self.__table__.columns:
            value = getattr(self, column.name)
            
            # Handle datetime serialization
            if isinstance(value, datetime):
                value = value.isoformat()
            
            result[column.name] = value
        
        if include_relationships:
            # Include relationship data (optional)
            for relationship in self.__mapper__.relationships:
                try:
                    related = getattr(self, relationship.key)
                    if related is None:
                        result[relationship.key] = None
                    elif relationship.uselist:
                        result[relationship.key] = [item.to_dict() for item in related]
                    else:
                        result[relationship.key] = related.to_dict()
                except:
                    result[relationship.key] = None
        
        return result
    
    def soft_delete(self, deleted_by: Optional[int] = None):
        """Soft delete the record."""
        self.deleted_at = datetime.utcnow()
        self.is_active = False
        if deleted_by:
            self.updated_by = deleted_by
    
    def restore(self, restored_by: Optional[int] = None):
        """Restore a soft-deleted record."""
        self.deleted_at = None
        self.is_active = True
        if restored_by:
            self.updated_by = restored_by
    
    def update_metadata(self, key: str, value: Any):
        """Update metadata JSON field."""
        metadata = self.get_metadata()
        metadata[key] = value
        self.metadata_json = json.dumps(metadata)
    
    def get_metadata(self) -> dict[str, Any]:
        """Get metadata as dictionary."""
        if self.metadata_json:
            return json.loads(self.metadata_json)
        return {}
    
    def increment_version(self):
        """Increment version for optimistic locking."""
        self.version += 1
    
    def validate(self) -> list[str]:
        """
        Validate model data.
        
        Returns:
            list[str]: List of validation errors
        """
        errors = []
        
        # Check required fields
        for column in self.__table__.columns:
            if not column.nullable and column.name not in ['id', 'created_at', 'updated_at']:
                value = getattr(self, column.name)
                if value is None:
                    errors.append(f"{column.name} is required")
        
        return errors
    
    @classmethod
    def get_active_query(cls, session):
        """Get query for active records only."""
        return session.query(cls).filter(cls.is_active.is_(True), cls.deleted_at.is_(None))


class AuditMixin:
    """Mixin for models that need full audit trail."""
    
    audit_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    audit_user_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    audit_timestamp: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    
    def add_audit_note(self, note: str, user_id: Optional[int] = None):
        """Add audit note."""
        self.audit_notes = note
        self.audit_user_id = user_id
        self.audit_timestamp = datetime.utcnow()


class TenantMixin:
    """Mixin for models that belong to a workspace/tenant."""
    
    workspace_id: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    
    @declared_attr
    def __table_args__(cls):
        """Add index on workspace_id for tenant-scoped queries."""
        return (
            Index(f"ix_{cls.__tablename__}_workspace", "workspace_id"),
        )


class SearchableMixin:
    """Mixin for models that need full-text search capabilities."""
    
    search_vector: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    
    def update_search_vector(self, fields: list[str]):
        """Update search vector from specified fields."""
        search_text = []
        for field in fields:
            value = getattr(self, field, None)
            if value:
                search_text.append(str(value))
        
        self.search_vector = " ".join(search_text) if search_text else None


# Export enhanced base classes
__all__ = ["EnhancedBase", "AuditMixin", "TenantMixin", "SearchableMixin"]