"""Owner-only platform admin console routes."""

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database import create_database_backup, get_db
from app.models import (
    AuditLog,
    ContactEnquiry,
    EmailLog,
    Invoice,
    PaymentTransaction,
    RefundRecord,
    User,
    Workspace,
    WorkspaceMembership,
    WorkspaceSubscription,
)
from app.schemas import AdminEnquiryUpdate, AdminSubscriptionUpdate
from app.security import AuthenticatedPrincipal, require_platform_admin
from app.services.audit import record_audit_log
from app.services.billing import PLAN_CATALOG, calculate_plan_amount_paise, get_or_create_subscription


router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_platform_admin)],
)


@router.get("/overview")
def admin_overview(db: Session = Depends(get_db)) -> dict:
    total_users = db.query(func.count(User.id)).scalar() or 0
    verified_users = db.query(func.count(User.id)).filter(User.email_verified.is_(True)).scalar() or 0
    total_workspaces = db.query(func.count(Workspace.id)).scalar() or 0
    total_invoices = db.query(func.count(Invoice.id)).scalar() or 0
    open_enquiries = (
        db.query(func.count(ContactEnquiry.id))
        .filter(ContactEnquiry.status.in_(["open", "in_progress"]))
        .scalar()
        or 0
    )

    subs_rows = (
        db.query(WorkspaceSubscription.plan_code, WorkspaceSubscription.status, func.count(WorkspaceSubscription.id))
        .group_by(WorkspaceSubscription.plan_code, WorkspaceSubscription.status)
        .all()
    )
    active_paid_subscriptions = sum(
        count for plan, st, count in subs_rows if plan != "free" and st == "active"
    )
    captured_revenue_paise = (
        db.query(func.coalesce(func.sum(PaymentTransaction.amount_paise), 0))
        .filter(PaymentTransaction.status == "captured")
        .scalar()
        or 0
    )
    failed_payments_count = (
        db.query(func.count(PaymentTransaction.id))
        .filter(PaymentTransaction.status == "failed")
        .scalar()
        or 0
    )
    refunds_count = db.query(func.count(RefundRecord.id)).scalar() or 0
    refunded_paise = (
        db.query(func.coalesce(func.sum(RefundRecord.amount_paise), 0)).scalar() or 0
    )

    return {
        "total_users": total_users,
        "verified_users": verified_users,
        "total_workspaces": total_workspaces,
        "total_invoices": total_invoices,
        "active_paid_subscriptions": active_paid_subscriptions,
        "captured_revenue_paise": int(captured_revenue_paise),
        "captured_revenue_inr": round(int(captured_revenue_paise) / 100.0, 2),
        "failed_payments_count": failed_payments_count,
        "refunds_count": refunds_count,
        "refunded_inr": round(int(refunded_paise) / 100.0, 2),
        "open_enquiries": open_enquiries,
        "subscription_breakdown": [
            {"plan_code": plan, "status": st, "count": count}
            for plan, st, count in subs_rows
        ],
    }


@router.get("/customers")
def admin_list_customers(db: Session = Depends(get_db)) -> list[dict]:
    rows = (
        db.query(User, WorkspaceMembership, Workspace)
        .join(WorkspaceMembership, WorkspaceMembership.user_id == User.id)
        .join(Workspace, Workspace.id == WorkspaceMembership.workspace_id)
        .order_by(User.created_at.desc())
        .all()
    )
    subs = {
        sub.workspace_id: sub
        for sub in db.query(WorkspaceSubscription).all()
    }
    invoice_counts = dict(
        db.query(Invoice.workspace_id, func.count(Invoice.id))
        .group_by(Invoice.workspace_id)
        .all()
    )
    return [
        {
            "user_id": user.id,
            "email": user.email,
            "email_verified": bool(user.email_verified),
            "is_platform_admin": bool(user.is_platform_admin),
            "role": membership.role,
            "workspace_id": workspace.id,
            "workspace_name": workspace.name,
            "invoice_count": invoice_counts.get(workspace.id, 0),
            "plan_code": subs[workspace.id].plan_code if workspace.id in subs else "free",
            "subscription_status": subs[workspace.id].status if workspace.id in subs else "active",
            "billing_cycle": subs[workspace.id].billing_cycle if workspace.id in subs else "monthly",
            "created_at": user.created_at.isoformat(),
        }
        for user, membership, workspace in rows
    ]


@router.get("/payments")
def admin_list_payments(db: Session = Depends(get_db)) -> dict:
    transactions = (
        db.query(PaymentTransaction)
        .order_by(PaymentTransaction.created_at.desc())
        .limit(100)
        .all()
    )
    refunds = (
        db.query(RefundRecord)
        .order_by(RefundRecord.created_at.desc())
        .limit(100)
        .all()
    )
    return {
        "transactions": [
            {
                "id": tx.id,
                "workspace_id": tx.workspace_id,
                "razorpay_order_id": tx.razorpay_order_id,
                "razorpay_payment_id": tx.razorpay_payment_id,
                "plan_code": tx.plan_code,
                "billing_cycle": tx.billing_cycle,
                "amount_paise": tx.amount_paise,
                "currency": tx.currency,
                "status": tx.status,
                "gateway_mode": tx.gateway_mode,
                "signature_verified": tx.signature_verified,
                "failure_reason": tx.failure_reason,
                "created_at": tx.created_at.isoformat(),
            }
            for tx in transactions
        ],
        "refunds": [
            {
                "id": ref.id,
                "workspace_id": ref.workspace_id,
                "razorpay_refund_id": ref.razorpay_refund_id,
                "razorpay_payment_id": ref.razorpay_payment_id,
                "amount_paise": ref.amount_paise,
                "currency": ref.currency,
                "status": ref.status,
                "reason": ref.reason,
                "created_at": ref.created_at.isoformat(),
            }
            for ref in refunds
        ],
    }


@router.get("/enquiries")
def admin_list_enquiries(db: Session = Depends(get_db)) -> list[dict]:
    rows = db.query(ContactEnquiry).order_by(ContactEnquiry.created_at.desc()).limit(100).all()
    return [
        {
            "id": row.id,
            "workspace_id": row.workspace_id,
            "name": row.name,
            "email": row.email,
            "company": row.company,
            "category": row.category,
            "subject": row.subject,
            "message": row.message,
            "status": row.status,
            "admin_note": row.admin_note,
            "created_at": row.created_at.isoformat(),
        }
        for row in rows
    ]


@router.patch("/enquiries/{enquiry_id}")
def admin_update_enquiry(
    enquiry_id: int,
    payload: AdminEnquiryUpdate,
    principal: AuthenticatedPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> dict:
    enquiry = db.query(ContactEnquiry).filter(ContactEnquiry.id == enquiry_id).first()
    if enquiry is None:
        raise HTTPException(status_code=404, detail="Enquiry not found.")
    enquiry.status = payload.status
    if payload.admin_note is not None:
        enquiry.admin_note = payload.admin_note.strip() or None
    record_audit_log(
        db,
        action="admin_enquiry_updated",
        resource_type="contact_enquiry",
        resource_id=enquiry.id,
        user_id=principal.user_id,
        actor_email=principal.email,
        details={"status": enquiry.status},
    )
    db.commit()
    return {"id": enquiry.id, "status": enquiry.status, "admin_note": enquiry.admin_note}


@router.patch("/subscriptions/{workspace_id}")
def admin_update_subscription(
    workspace_id: int,
    payload: AdminSubscriptionUpdate,
    principal: AuthenticatedPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> dict:
    workspace = db.query(Workspace).filter(Workspace.id == workspace_id).first()
    if workspace is None:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    sub = get_or_create_subscription(db, workspace_id)
    sub.plan_code = payload.plan_code
    sub.billing_cycle = payload.billing_cycle
    sub.status = payload.status
    sub.amount_paise = calculate_plan_amount_paise(payload.plan_code, payload.billing_cycle)
    if payload.status == "cancelled":
        sub.cancelled_at = datetime.utcnow()
    record_audit_log(
        db,
        action="admin_subscription_updated",
        resource_type="workspace_subscription",
        resource_id=sub.id,
        workspace_id=workspace_id,
        user_id=principal.user_id,
        actor_email=principal.email,
        details={
            "plan_code": sub.plan_code,
            "billing_cycle": sub.billing_cycle,
            "status": sub.status,
        },
    )
    db.commit()
    return {
        "workspace_id": workspace_id,
        "plan_code": sub.plan_code,
        "plan_name": PLAN_CATALOG[sub.plan_code]["name"],
        "billing_cycle": sub.billing_cycle,
        "status": sub.status,
    }


@router.get("/audit-logs")
def admin_list_audit_logs(
    limit: int = Query(default=100, ge=1, le=200),
    db: Session = Depends(get_db),
) -> list[dict]:
    rows = db.query(AuditLog).order_by(AuditLog.created_at.desc(), AuditLog.id.desc()).limit(limit).all()
    return [
        {
            "id": row.id,
            "workspace_id": row.workspace_id,
            "user_id": row.user_id,
            "actor_email": row.actor_email,
            "action": row.action,
            "resource_type": row.resource_type,
            "resource_id": row.resource_id,
            "ip_address": row.ip_address,
            "details": row.details,
            "created_at": row.created_at.isoformat(),
        }
        for row in rows
    ]


@router.get("/email-logs")
def admin_list_email_logs(
    limit: int = Query(default=100, ge=1, le=200),
    db: Session = Depends(get_db),
) -> list[dict]:
    rows = db.query(EmailLog).order_by(EmailLog.created_at.desc(), EmailLog.id.desc()).limit(limit).all()
    return [
        {
            "id": row.id,
            "workspace_id": row.workspace_id,
            "recipient_email": row.recipient_email,
            "template_name": row.template_name,
            "subject": row.subject,
            "provider": row.provider,
            "status": row.status,
            "error_message": row.error_message,
            "created_at": row.created_at.isoformat(),
        }
        for row in rows
    ]


@router.post("/backups")
def admin_create_backup(
    principal: AuthenticatedPrincipal = Depends(require_platform_admin),
    db: Session = Depends(get_db),
) -> dict:
    backup_path = create_database_backup()
    record_audit_log(
        db,
        action="admin_database_backup",
        resource_type="database",
        user_id=principal.user_id,
        actor_email=principal.email,
        details={"backup_file": str(backup_path) if backup_path else "non_sqlite_or_memory"},
    )
    db.commit()
    return {
        "created": backup_path is not None,
        "backup_file": backup_path.name if backup_path else None,
    }
