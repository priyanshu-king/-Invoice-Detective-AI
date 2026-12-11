from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import (
    AuthSession,
    EmailVerificationToken,
    Invoice,
    PasswordResetToken,
    User,
    Workspace,
    WorkspaceMembership,
)
from app.schemas import (
    AuthResponse,
    AuthenticatedUserResponse,
    AuthenticatedWorkspaceResponse,
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    VerifyEmailRequest,
)
from app.security import (
    AuthenticatedPrincipal,
    create_session_token,
    get_current_principal,
    hash_password,
    hash_session_token,
    require_loopback_auth_request,
    verify_password,
)
from app.services.audit import record_audit_log
from app.services.billing import get_or_create_subscription
from app.services.email import send_password_reset_email, send_welcome_and_verification
from app.services.rate_limit import client_ip_from_request, enforce_rate_limit


router = APIRouter(prefix="/auth", tags=["authentication"])
SESSION_LIFETIME = timedelta(hours=12)
EMAIL_VERIFY_LIFETIME = timedelta(hours=24)
PASSWORD_RESET_LIFETIME = timedelta(hours=1)


def _is_admin_user(user: User) -> bool:
    return bool(user.is_platform_admin) or (
        user.email.lower() in settings.platform_admin_emails_list
    )


def _issue_session(
    db: Session,
    user: User,
    workspace: Workspace,
    role: str,
    plan_code: str = "free",
    subscription_status: str = "active",
) -> AuthResponse:
    raw_token = create_session_token()
    expires_at = datetime.utcnow() + SESSION_LIFETIME
    db.add(AuthSession(
        user_id=user.id,
        token_hash=hash_session_token(raw_token),
        expires_at=expires_at,
    ))
    db.commit()
    return AuthResponse(
        access_token=raw_token,
        expires_at=expires_at,
        user=AuthenticatedUserResponse(
            id=user.id,
            email=user.email,
            role=role,
            email_verified=bool(user.email_verified),
            is_platform_admin=_is_admin_user(user),
        ),
        workspace=AuthenticatedWorkspaceResponse(
            id=workspace.id,
            name=workspace.name,
            plan_code=plan_code,
            subscription_status=subscription_status,
        ),
    )


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    request: Request,
    local_request: None = Depends(require_loopback_auth_request),
    db: Session = Depends(get_db),
) -> AuthResponse:
    enforce_rate_limit(request, "auth_register", settings.RATE_LIMIT_AUTH_PER_MINUTE)

    if db.bind is not None and db.bind.dialect.name == "sqlite":
        db.execute(text("BEGIN IMMEDIATE"))

    if db.query(User.id).filter(User.email == payload.email).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    is_first_account = db.query(User.id).first() is None
    is_admin = payload.email.lower() in settings.platform_admin_emails_list
    user = User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        email_verified=False,
        is_platform_admin=is_admin,
    )
    workspace = Workspace(name=payload.workspace_name.strip())
    db.add_all([user, workspace])
    db.flush()
    membership = WorkspaceMembership(user_id=user.id, workspace_id=workspace.id, role="owner")
    db.add(membership)
    subscription = get_or_create_subscription(db, workspace.id)

    if is_first_account:
        db.query(Invoice).filter(Invoice.workspace_id.is_(None)).update(
            {Invoice.workspace_id: workspace.id},
            synchronize_session=False,
        )

    raw_verify_token = create_session_token()
    db.add(EmailVerificationToken(
        user_id=user.id,
        token_hash=hash_session_token(raw_verify_token),
        expires_at=datetime.utcnow() + EMAIL_VERIFY_LIFETIME,
    ))
    send_welcome_and_verification(
        db,
        recipient_email=user.email,
        workspace_name=workspace.name,
        verification_token=raw_verify_token,
        user_id=user.id,
        workspace_id=workspace.id,
    )
    record_audit_log(
        db,
        action="user_registered",
        resource_type="user",
        resource_id=user.id,
        workspace_id=workspace.id,
        user_id=user.id,
        actor_email=user.email,
        ip_address=client_ip_from_request(request),
        details={"workspace_name": workspace.name},
    )

    db.flush()
    return _issue_session(
        db,
        user,
        workspace,
        membership.role,
        plan_code=subscription.plan_code,
        subscription_status=subscription.status,
    )


@router.post("/login", response_model=AuthResponse)
def login(
    payload: LoginRequest,
    request: Request,
    local_request: None = Depends(require_loopback_auth_request),
    db: Session = Depends(get_db),
) -> AuthResponse:
    enforce_rate_limit(request, "auth_login", settings.RATE_LIMIT_AUTH_PER_MINUTE)

    user = db.query(User).filter(User.email == payload.email).first()
    if user is None or not user.is_active or not verify_password(payload.password, user.password_hash):
        record_audit_log(
            db,
            action="auth_login_failed",
            resource_type="user",
            actor_email=payload.email,
            ip_address=client_ip_from_request(request),
        )
        db.commit()
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    membership = (
        db.query(WorkspaceMembership, Workspace)
        .join(Workspace, Workspace.id == WorkspaceMembership.workspace_id)
        .filter(WorkspaceMembership.user_id == user.id)
        .order_by(WorkspaceMembership.id)
        .first()
    )
    if membership is None:
        raise HTTPException(status_code=403, detail="No workspace is assigned to this account.")

    workspace_membership, workspace = membership
    subscription = get_or_create_subscription(db, workspace.id)
    record_audit_log(
        db,
        action="auth_login_succeeded",
        resource_type="user",
        resource_id=user.id,
        workspace_id=workspace.id,
        user_id=user.id,
        actor_email=user.email,
        ip_address=client_ip_from_request(request),
    )
    return _issue_session(
        db,
        user,
        workspace,
        workspace_membership.role,
        plan_code=subscription.plan_code,
        subscription_status=subscription.status,
    )


@router.post("/verify-email")
def verify_email(
    payload: VerifyEmailRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> dict:
    enforce_rate_limit(request, "auth_verify_email", settings.RATE_LIMIT_AUTH_PER_MINUTE)
    token_hash = hash_session_token(payload.token.strip())
    record = (
        db.query(EmailVerificationToken)
        .filter(EmailVerificationToken.token_hash == token_hash)
        .first()
    )
    now = datetime.utcnow()
    if record is None or record.used_at is not None or record.expires_at <= now:
        raise HTTPException(status_code=400, detail="Verification link is invalid or has expired.")

    user = db.query(User).filter(User.id == record.user_id).first()
    if user is None:
        raise HTTPException(status_code=404, detail="Account not found.")

    record.used_at = now
    user.email_verified = True
    user.email_verified_at = now
    record_audit_log(
        db,
        action="email_verified",
        resource_type="user",
        resource_id=user.id,
        user_id=user.id,
        actor_email=user.email,
        ip_address=client_ip_from_request(request),
    )
    db.commit()
    return {"verified": True, "email": user.email}


@router.post("/resend-verification")
def resend_verification(
    request: Request,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict:
    enforce_rate_limit(request, "auth_resend_verify", settings.RATE_LIMIT_AUTH_PER_MINUTE)
    user = db.query(User).filter(User.id == principal.user_id).first()
    if user is None:
        raise HTTPException(status_code=404, detail="Account not found.")
    if user.email_verified:
        return {"sent": False, "already_verified": True}

    raw_verify_token = create_session_token()
    db.add(EmailVerificationToken(
        user_id=user.id,
        token_hash=hash_session_token(raw_verify_token),
        expires_at=datetime.utcnow() + EMAIL_VERIFY_LIFETIME,
    ))
    send_welcome_and_verification(
        db,
        recipient_email=user.email,
        workspace_name=principal.workspace_name,
        verification_token=raw_verify_token,
        user_id=user.id,
        workspace_id=principal.workspace_id,
    )
    db.commit()
    return {"sent": True, "already_verified": False}


@router.post("/forgot-password")
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> dict:
    enforce_rate_limit(request, "auth_forgot_password", settings.RATE_LIMIT_AUTH_PER_MINUTE)
    user = db.query(User).filter(User.email == payload.email, User.is_active.is_(True)).first()
    if user is not None:
        raw_reset_token = create_session_token()
        db.add(PasswordResetToken(
            user_id=user.id,
            token_hash=hash_session_token(raw_reset_token),
            expires_at=datetime.utcnow() + PASSWORD_RESET_LIFETIME,
        ))
        send_password_reset_email(
            db,
            recipient_email=user.email,
            reset_token=raw_reset_token,
            user_id=user.id,
        )
        record_audit_log(
            db,
            action="password_reset_requested",
            resource_type="user",
            resource_id=user.id,
            user_id=user.id,
            actor_email=user.email,
            ip_address=client_ip_from_request(request),
        )
        db.commit()
    return {
        "requested": True,
        "message": "If an account exists for that email address, a password reset link has been queued.",
    }


@router.post("/reset-password")
def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> dict:
    enforce_rate_limit(request, "auth_reset_password", settings.RATE_LIMIT_AUTH_PER_MINUTE)
    token_hash = hash_session_token(payload.token.strip())
    record = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.token_hash == token_hash)
        .first()
    )
    now = datetime.utcnow()
    if record is None or record.used_at is not None or record.expires_at <= now:
        raise HTTPException(status_code=400, detail="Password reset link is invalid or has expired.")

    user = db.query(User).filter(User.id == record.user_id, User.is_active.is_(True)).first()
    if user is None:
        raise HTTPException(status_code=404, detail="Account not found.")

    record.used_at = now
    user.password_hash = hash_password(payload.new_password)
    # Revoke all existing active sessions after password reset.
    db.query(AuthSession).filter(
        AuthSession.user_id == user.id,
        AuthSession.revoked_at.is_(None),
    ).update({AuthSession.revoked_at: now}, synchronize_session=False)

    record_audit_log(
        db,
        action="password_reset_completed",
        resource_type="user",
        resource_id=user.id,
        user_id=user.id,
        actor_email=user.email,
        ip_address=client_ip_from_request(request),
    )
    db.commit()
    return {"reset": True}


@router.get("/me")
def get_me(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict:
    subscription = get_or_create_subscription(db, principal.workspace_id)
    db.commit()
    return {
        "user": {
            "id": principal.user_id,
            "email": principal.email,
            "role": principal.role,
            "email_verified": principal.email_verified,
            "is_platform_admin": principal.is_platform_admin,
        },
        "workspace": {
            "id": principal.workspace_id,
            "name": principal.workspace_name,
            "plan_code": subscription.plan_code,
            "subscription_status": subscription.status,
        },
    }


@router.post("/logout")
def logout(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict:
    session = db.query(AuthSession).filter(AuthSession.id == principal.session_id).first()
    if session is not None and session.revoked_at is None:
        session.revoked_at = datetime.utcnow()
        db.commit()
    return {"logged_out": True}
