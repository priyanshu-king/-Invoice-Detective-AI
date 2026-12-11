"""
Enhanced Authentication and Security Module.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta
import hashlib
import hmac
import ipaddress
import secrets
from typing import Optional

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session
import logging

from app.core.config import settings
from app.core.exceptions import AuthenticationError, AuthorizationError
from app.database.config import get_db
from app.models import AuthSession, User, Workspace, WorkspaceMembership

logger = logging.getLogger(__name__)

# Security constants
bearer_scheme = HTTPBearer(auto_error=False)
_PASSWORD_SCRYPT_N = 2 ** settings.PASSWORD_HASH_ITERATIONS
_PASSWORD_SCRYPT_R = 8
_PASSWORD_SCRYPT_P = 1
_SESSION_EXPIRY_HOURS = settings.SESSION_EXPIRY_HOURS


@dataclass(frozen=True)
class AuthenticatedPrincipal:
    """Authenticated principal containing user and workspace information."""
    
    user_id: int
    email: str
    workspace_id: int
    workspace_name: str
    role: str
    session_id: int


def hash_session_token(token: str) -> str:
    """
    Hash a session token for storage.
    
    Args:
        token: Raw session token
    
    Returns:
        str: SHA-256 hash of the token
    """
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_session_token() -> str:
    """
    Create a new cryptographically secure session token.
    
    Returns:
        str: URL-safe session token
    """
    return secrets.token_urlsafe(32)


def create_session_expiry() -> datetime:
    """
    Create session expiry datetime.
    
    Returns:
        datetime: Expiry datetime
    """
    return datetime.utcnow() + timedelta(hours=_SESSION_EXPIRY_HOURS)


def hash_password(password: str) -> str:
    """
    Hash a password using scrypt.
    
    Args:
        password: Plain text password
    
    Returns:
        str: Hashed password string
    """
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=_PASSWORD_SCRYPT_N,
        r=_PASSWORD_SCRYPT_R,
        p=_PASSWORD_SCRYPT_P,
        dklen=64,
    )
    return f"scrypt${_PASSWORD_SCRYPT_N}${_PASSWORD_SCRYPT_R}${_PASSWORD_SCRYPT_P}${salt.hex()}${derived.hex()}"


def verify_password(password: str, encoded_hash: str) -> bool:
    """
    Verify a password against a stored hash.
    
    Args:
        password: Plain text password to verify
        encoded_hash: Stored password hash
    
    Returns:
        bool: True if password matches hash
    """
    try:
        algorithm, n, r, p, salt_hex, digest_hex = encoded_hash.split("$", 5)
        if (
            algorithm != "scrypt"
            or int(n) != _PASSWORD_SCRYPT_N
            or int(r) != _PASSWORD_SCRYPT_R
            or int(p) != _PASSWORD_SCRYPT_P
        ):
            return False
        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=bytes.fromhex(salt_hex),
            n=_PASSWORD_SCRYPT_N,
            r=_PASSWORD_SCRYPT_R,
            p=_PASSWORD_SCRYPT_P,
            dklen=len(bytes.fromhex(digest_hex)),
        )
        return hmac.compare_digest(derived, bytes.fromhex(digest_hex))
    except (ValueError, TypeError) as e:
        logger.warning(f"Password verification failed: {e}")
        return False


def require_loopback_auth_request(request: Request) -> None:
    """
    Require that authentication requests come from loopback addresses.
    
    Args:
        request: FastAPI request object
    
    Raises:
        AuthorizationError: If request is not from loopback address
    """
    if request.client is None:
        raise AuthorizationError(
            "Authentication is limited to this machine.",
            code="loopback_required"
        )
    
    try:
        client_is_loopback = ipaddress.ip_address(request.client.host).is_loopback
    except ValueError:
        client_is_loopback = False
    
    try:
        server_is_loopback = ipaddress.ip_address(settings.HOST).is_loopback
    except ValueError:
        server_is_loopback = settings.HOST == "localhost"
    
    if not client_is_loopback or not server_is_loopback:
        raise AuthorizationError(
            "Authentication is limited to this machine.",
            code="loopback_required"
        )


def get_current_principal(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> AuthenticatedPrincipal:
    """
    Get the current authenticated principal from bearer token.
    
    Args:
        credentials: HTTP authorization credentials
        db: Database session
    
    Returns:
        AuthenticatedPrincipal: Authenticated principal
    
    Raises:
        AuthenticationError: If authentication fails
    """
    # Check credentials
    if credentials is None or credentials.scheme.lower() != "bearer":
        logger.warning("Missing or invalid authorization scheme")
        raise AuthenticationError(
            "Authentication required.",
            code="missing_credentials",
            details={"scheme": credentials.scheme if credentials else None}
        )
    
    # Hash the token
    token_hash = hash_session_token(credentials.credentials)
    
    # Find session
    session = db.query(AuthSession).filter(
        AuthSession.token_hash == token_hash
    ).first()
    
    now = datetime.utcnow()
    
    # Validate session
    if session is None:
        logger.warning(f"Session not found for token hash: {token_hash[:8]}...")
        raise AuthenticationError(
            "Session is invalid or expired.",
            code="invalid_session"
        )
    
    if session.revoked_at is not None:
        logger.warning(f"Session {session.id} was revoked at {session.revoked_at}")
        raise AuthenticationError(
            "Session has been revoked.",
            code="session_revoked"
        )
    
    if session.expires_at <= now:
        logger.warning(f"Session {session.id} expired at {session.expires_at}")
        raise AuthenticationError(
            "Session has expired.",
            code="session_expired"
        )
    
    # Find user
    user = db.query(User).filter(
        User.id == session.user_id,
        User.is_active.is_(True)
    ).first()
    
    if user is None:
        logger.warning(f"User {session.user_id} not found or inactive")
        raise AuthenticationError(
            "Session is invalid or expired.",
            code="user_not_found"
        )
    
    # Find workspace membership
    membership = (
        db.query(WorkspaceMembership, Workspace)
        .join(Workspace, Workspace.id == WorkspaceMembership.workspace_id)
        .filter(
            WorkspaceMembership.user_id == user.id,
            WorkspaceMembership.workspace_id == session.user_id  # This needs fixing
        )
        .order_by(WorkspaceMembership.id)
        .first()
    )
    
    if membership is None:
        # Get first workspace membership
        membership = (
            db.query(WorkspaceMembership, Workspace)
            .join(Workspace, Workspace.id == WorkspaceMembership.workspace_id)
            .filter(WorkspaceMembership.user_id == user.id)
            .order_by(WorkspaceMembership.id)
            .first()
        )
        
        if membership is None:
            logger.error(f"User {user.id} has no workspace membership")
            raise AuthenticationError(
                "No workspace is assigned to this account.",
                code="no_workspace"
            )
    
    workspace_membership, workspace = membership
    
    logger.debug(
        f"Authenticated principal: user={user.id}, "
        f"workspace={workspace.id}, role={workspace_membership.role}"
    )
    
    return AuthenticatedPrincipal(
        user_id=user.id,
        email=user.email,
        workspace_id=workspace.id,
        workspace_name=workspace.name,
        role=workspace_membership.role,
        session_id=session.id,
    )


def get_current_workspace_id(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> int:
    """
    Get current workspace ID from authenticated principal.
    
    Args:
        principal: Authenticated principal
    
    Returns:
        int: Workspace ID
    """
    return principal.workspace_id


def create_auth_session(
    db: Session,
    user_id: int,
    workspace_id: int,
    token: Optional[str] = None,
    expires_at: Optional[datetime] = None,
) -> tuple[AuthSession, str]:
    """
    Create a new authentication session.
    
    Args:
        db: Database session
        user_id: User ID
        workspace_id: Workspace ID
        token: Optional session token (generated if not provided)
        expires_at: Optional expiry datetime
    
    Returns:
        tuple[AuthSession, str]: Session object and raw token
    """
    if token is None:
        token = create_session_token()
    
    if expires_at is None:
        expires_at = create_session_expiry()
    
    session = AuthSession(
        user_id=user_id,
        token_hash=hash_session_token(token),
        expires_at=expires_at,
        revoked_at=None,
    )
    
    db.add(session)
    db.commit()
    db.refresh(session)
    
    logger.info(f"Created session {session.id} for user {user_id}")
    
    return session, token


def revoke_session(db: Session, session_id: int) -> bool:
    """
    Revoke a session by ID.
    
    Args:
        db: Database session
        session_id: Session ID
    
    Returns:
        bool: True if session was revoked, False if not found
    """
    session = db.query(AuthSession).filter(
        AuthSession.id == session_id,
        AuthSession.revoked_at.is_(None)
    ).first()
    
    if session:
        session.revoked_at = datetime.utcnow()
        db.commit()
        logger.info(f"Revoked session {session_id}")
        return True
    
    logger.warning(f"Session {session_id} not found or already revoked")
    return False


def revoke_all_user_sessions(db: Session, user_id: int) -> int:
    """
    Revoke all active sessions for a user.
    
    Args:
        db: Database session
        user_id: User ID
    
    Returns:
        int: Number of sessions revoked
    """
    result = db.query(AuthSession).filter(
        AuthSession.user_id == user_id,
        AuthSession.revoked_at.is_(None)
    ).update(
        {"revoked_at": datetime.utcnow()},
        synchronize_session=False
    )
    
    db.commit()
    
    if result > 0:
        logger.info(f"Revoked {result} sessions for user {user_id}")
    
    return result