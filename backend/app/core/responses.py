"""
Standard response models for consistent API responses.
"""

from typing import Any, Generic, TypeVar, Optional, List
from datetime import datetime
from pydantic import BaseModel, Field
from pydantic.generics import GenericModel

T = TypeVar("T")


class ErrorResponse(BaseModel):
    """Standard error response format."""
    
    message: str = Field(..., description="Error message")
    code: str = Field(..., description="Error code")
    details: Optional[Any] = Field(None, description="Additional error details")
    timestamp: datetime = Field(default_factory=datetime.utcnow, description="Error timestamp")


class SuccessResponse(BaseModel):
    """Standard success response."""
    
    message: str = Field(..., description="Success message")
    data: Optional[Any] = Field(None, description="Response data")


class PaginatedResponse(GenericModel, Generic[T]):
    """Standard paginated response."""
    
    items: List[T] = Field(..., description="List of items")
    total: int = Field(..., description="Total number of items")
    page: int = Field(..., description="Current page number")
    page_size: int = Field(..., description="Number of items per page")
    total_pages: int = Field(..., description="Total number of pages")
    has_next: bool = Field(..., description="Whether there is a next page")
    has_previous: bool = Field(..., description="Whether there is a previous page")


class HealthResponse(BaseModel):
    """Health check response."""
    
    status: str = Field(..., description="Service status")
    version: str = Field(..., description="Application version")
    environment: str = Field(..., description="Environment name")
    timestamp: datetime = Field(default_factory=datetime.utcnow, description="Check timestamp")
    uptime: Optional[float] = Field(None, description="Service uptime in seconds")
    database_status: Optional[str] = Field(None, description="Database connection status")
    disk_usage: Optional[dict] = Field(None, description="Disk usage statistics")


class StatisticsResponse(BaseModel):
    """Statistics response."""
    
    total_invoices: int = Field(0, description="Total number of invoices")
    total_findings: int = Field(0, description="Total number of findings")
    total_vendors: int = Field(0, description="Total number of vendors")
    total_purchase_orders: int = Field(0, description="Total number of purchase orders")
    total_amount: Optional[float] = Field(None, description="Total invoice amount")
    avg_processing_time: Optional[float] = Field(None, description="Average processing time in seconds")
    success_rate: Optional[float] = Field(None, description="Processing success rate")


class MetadataResponse(BaseModel):
    """Metadata response for files and resources."""
    
    id: int = Field(..., description="Resource ID")
    filename: str = Field(..., description="File name")
    size: int = Field(..., description="File size in bytes")
    mime_type: str = Field(..., description="MIME type")
    created_at: datetime = Field(..., description="Creation timestamp")
    updated_at: datetime = Field(..., description="Last update timestamp")
    metadata: Optional[dict] = Field(None, description="Additional metadata")


# Common response examples
ERROR_RESPONSE_EXAMPLES = {
    400: {
        "description": "Bad Request",
        "content": {
            "application/json": {
                "example": {
                    "message": "Invalid request parameters",
                    "code": "validation_error",
                    "details": {"field": "email", "error": "Invalid email format"},
                    "timestamp": "2024-01-01T00:00:00Z"
                }
            }
        }
    },
    401: {
        "description": "Unauthorized",
        "content": {
            "application/json": {
                "example": {
                    "message": "Authentication required",
                    "code": "authentication_error",
                    "details": None,
                    "timestamp": "2024-01-01T00:00:00Z"
                }
            }
        }
    },
    403: {
        "description": "Forbidden",
        "content": {
            "application/json": {
                "example": {
                    "message": "Insufficient permissions",
                    "code": "authorization_error",
                    "details": {"required_role": "admin"},
                    "timestamp": "2024-01-01T00:00:00Z"
                }
            }
        }
    },
    404: {
        "description": "Not Found",
        "content": {
            "application/json": {
                "example": {
                    "message": "Resource not found",
                    "code": "not_found",
                    "details": {"resource_id": 123, "resource_type": "invoice"},
                    "timestamp": "2024-01-01T00:00:00Z"
                }
            }
        }
    },
    422: {
        "description": "Unprocessable Entity",
        "content": {
            "application/json": {
                "example": {
                    "message": "Business validation failed",
                    "code": "business_error",
                    "details": {"constraint": "duplicate_invoice"},
                    "timestamp": "2024-01-01T00:00:00Z"
                }
            }
        }
    },
    500: {
        "description": "Internal Server Error",
        "content": {
            "application/json": {
                "example": {
                    "message": "An unexpected error occurred",
                    "code": "internal_error",
                    "details": None,
                    "timestamp": "2024-01-01T00:00:00Z"
                }
            }
        }
    }
}