"""
Dependency injection for FastAPI application.
"""

from typing import Generator
from fastapi import Depends
from sqlalchemy.orm import Session
import logging

from app.database.config import get_db
from app.core.config import settings
from app.core.exceptions import AuthenticationError, AuthorizationError
from app.models import User, Workspace, WorkspaceMembership, AuthSession
from app.security import get_current_principal, AuthenticatedPrincipal

logger = logging.getLogger(__name__)


# Database dependency
def get_database() -> Generator[Session, None, None]:
    """
    Get database session dependency.
    
    Yields:
        Session: Database session
    """
    db = next(get_db())
    try:
        yield db
    finally:
        db.close()


# Authentication dependencies
def get_current_user(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_database),
) -> User:
    """
    Get current authenticated user.
    
    Args:
        principal: Authenticated principal from security module
        db: Database session
    
    Returns:
        User: Authenticated user
    
    Raises:
        AuthenticationError: If user not found or inactive
    """
    user = db.query(User).filter(
        User.id == principal.user_id,
        User.is_active.is_(True)
    ).first()
    
    if not user:
        logger.warning(f"User {principal.user_id} not found or inactive")
        raise AuthenticationError("User not found or inactive")
    
    return user


def get_current_workspace(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_database),
) -> Workspace:
    """
    Get current workspace.
    
    Args:
        principal: Authenticated principal from security module
        db: Database session
    
    Returns:
        Workspace: Current workspace
    
    Raises:
        NotFoundError: If workspace not found
    """
    workspace = db.query(Workspace).filter(
        Workspace.id == principal.workspace_id
    ).first()
    
    if not workspace:
        logger.error(f"Workspace {principal.workspace_id} not found")
        raise NotFoundError("Workspace not found")
    
    return workspace


def require_role(required_role: str):
    """
    Dependency to require specific role for endpoint access.
    
    Args:
        required_role: Required role
    
    Returns:
        Callable: Dependency function
    """
    def role_dependency(
        principal: AuthenticatedPrincipal = Depends(get_current_principal),
        db: Session = Depends(get_database),
    ) -> AuthenticatedPrincipal:
        """
        Check if user has required role.
        
        Args:
            principal: Authenticated principal
            db: Database session
        
        Returns:
            AuthenticatedPrincipal: Principal if role matches
        
        Raises:
            AuthorizationError: If user doesn't have required role
        """
        membership = db.query(WorkspaceMembership).filter(
            WorkspaceMembership.user_id == principal.user_id,
            WorkspaceMembership.workspace_id == principal.workspace_id,
            WorkspaceMembership.role == required_role,
        ).first()
        
        if not membership:
            logger.warning(
                f"User {principal.user_id} attempted to access {required_role} "
                f"resource in workspace {principal.workspace_id}"
            )
            raise AuthorizationError(
                f"Role '{required_role}' required",
                code="insufficient_permissions"
            )
        
        return principal
    
    return role_dependency


# Common roles
require_owner = require_role("owner")
require_admin = require_role("admin")
require_member = require_role("member")
require_viewer = require_role("viewer")


def validate_session(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_database),
) -> AuthSession:
    """
    Validate and return current session.
    
    Args:
        principal: Authenticated principal
        db: Database session
    
    Returns:
        AuthSession: Valid session
    
    Raises:
        AuthenticationError: If session is invalid
    """
    session = db.query(AuthSession).filter(
        AuthSession.id == principal.session_id,
        AuthSession.revoked_at.is_(None),
    ).first()
    
    if not session:
        logger.warning(f"Session {principal.session_id} not found or revoked")
        raise AuthenticationError("Session invalid or expired")
    
    return session


# Service dependencies (to be implemented in services)
def get_invoice_service():
    """Get invoice service instance."""
    # This would be implemented with actual service injection
    pass


def get_audit_service():
    """Get audit service instance."""
    # This would be implemented with actual service injection
    pass


def get_report_service():
    """Get report service instance."""
    # This would be implemented with actual service injection
    pass


# Configuration dependencies
def get_settings():
    """Get application settings."""
    return settings