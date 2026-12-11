"""
Custom exceptions for the Invoice Detective AI application.
"""

from typing import Optional, Any
from fastapi import HTTPException, status


class InvoiceDetectiveError(Exception):
    """Base exception for all application errors."""
    
    def __init__(self, message: str, code: Optional[str] = None, details: Optional[Any] = None):
        self.message = message
        self.code = code
        self.details = details
        super().__init__(message)


class AuthenticationError(InvoiceDetectiveError):
    """Authentication related errors."""
    pass


class AuthorizationError(InvoiceDetectiveError):
    """Authorization related errors."""
    pass


class ValidationError(InvoiceDetectiveError):
    """Data validation errors."""
    pass


class NotFoundError(InvoiceDetectiveError):
    """Resource not found errors."""
    pass


class BusinessError(InvoiceDetectiveError):
    """Business logic errors."""
    pass


class DatabaseError(InvoiceDetectiveError):
    """Database related errors."""
    pass


class FileProcessingError(InvoiceDetectiveError):
    """File processing errors."""
    pass


class ExternalServiceError(InvoiceDetectiveError):
    """External service errors."""
    pass


# HTTP Exceptions
def http_exception_from_error(error: InvoiceDetectiveError) -> HTTPException:
    """Convert application error to HTTPException."""
    
    status_code = status.HTTP_500_INTERNAL_SERVER_ERROR
    error_code = error.code or "internal_error"
    
    if isinstance(error, AuthenticationError):
        status_code = status.HTTP_401_UNAUTHORIZED
        error_code = error.code or "authentication_error"
    elif isinstance(error, AuthorizationError):
        status_code = status.HTTP_403_FORBIDDEN
        error_code = error.code or "authorization_error"
    elif isinstance(error, ValidationError):
        status_code = status.HTTP_400_BAD_REQUEST
        error_code = error.code or "validation_error"
    elif isinstance(error, NotFoundError):
        status_code = status.HTTP_404_NOT_FOUND
        error_code = error.code or "not_found"
    elif isinstance(error, BusinessError):
        status_code = status.HTTP_422_UNPROCESSABLE_ENTITY
        error_code = error.code or "business_error"
    
    return HTTPException(
        status_code=status_code,
        detail={
            "message": error.message,
            "code": error_code,
            "details": error.details,
        }
    )