"""Public contact enquiries, workspace support tickets, RBAC members, and workspace deletion."""

from datetime import datetime, timedelta
from pathlib import Path
import time

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import (
    AuditLog,
    AuthSession,
    ContactEnquiry,
    DuplicateDetection,
    EmailLog,
    Finding,
    Invoice,
    InvoiceActivity,
    LineItem,
    PaymentOrder,
    PaymentTransaction,
    PurchaseOrder,
    PurchaseOrderComparison,
    RefundRecord,
    User,
    Workspace,
    WorkspaceMembership,
    WorkspacePreferences,
    WorkspaceSubscription,
)
from app.schemas import (
    ContactEnquiryCreate,
    WorkspaceDeleteRequest,
    WorkspaceMemberRoleUpdate,
)
from app.security import (
    AuthenticatedPrincipal,
    get_current_principal,
    require_workspace_role,
)
from app.services.audit import record_audit_log
from app.services.email import send_contact_notifications
from app.services.rate_limit import client_ip_from_request, enforce_rate_limit
from app.services.storage import StorageError, get_storage_adapter


router = APIRouter(tags=["support-and-workspace"])


def _enforce_spam_and_dedupe_guards(
    db: Session,
    request: Request,
    *,
    email: str,
    category: str,
    subject: str,
    website: str | None,
    form_started_at: int | None,
    workspace_id: int | None = None,
    user_id: int | None = None,
) -> None:
    if (website or "").strip():
        record_audit_log(
            db,
            action="contact_spam_blocked",
            resource_type="contact_enquiry",
            workspace_id=workspace_id,
            user_id=user_id,
            actor_email=email,
            ip_address=client_ip_from_request(request),
            details={"reason": "honeypot_filled", "category": category},
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Submission rejected by spam protection.",
        )

    if form_started_at is not None:
        now_ms = int(time.time() * 1000)
        elapsed_ms = now_ms - form_started_at
        if 0 <= elapsed_ms < 1500:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Form submitted too quickly. Please review your details and try again.",
            )

    cutoff = datetime.utcnow() - timedelta(seconds=120)
    dupe_query = db.query(ContactEnquiry.id).filter(
        ContactEnquiry.email == email,
        ContactEnquiry.category == category,
        ContactEnquiry.subject == subject,
        ContactEnquiry.created_at >= cutoff,
    )
    if dupe_query.first() is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="A matching enquiry was already submitted recently. Please wait a couple of minutes before resubmitting.",
        )


def _format_stored_message(payload: ContactEnquiryCreate) -> str:
    extra: list[str] = []
    if (payload.plan_interest or "").strip():
        extra.append(f"Plan Interest: {payload.plan_interest.strip()}")
    if (payload.monthly_invoice_volume or "").strip():
        extra.append(f"Estimated Monthly Invoices: {payload.monthly_invoice_volume.strip()}")
    if not extra:
        return payload.message
    return f"{payload.message}\n\n[" + " | ".join(extra) + "]"


@router.post("/contact", status_code=status.HTTP_201_CREATED)
def submit_public_contact(
    payload: ContactEnquiryCreate,
    request: Request,
    db: Session = Depends(get_db),
) -> dict:
    enforce_rate_limit(request, "public_contact", settings.RATE_LIMIT_CONTACT_PER_MINUTE)
    _enforce_spam_and_dedupe_guards(
        db,
        request,
        email=payload.email,
        category=payload.category,
        subject=payload.subject,
        website=payload.website,
        form_started_at=payload.form_started_at,
    )
    enquiry = ContactEnquiry(
        name=payload.name,
        email=payload.email,
        company=(payload.company or "").strip() or None,
        category=payload.category,
        subject=payload.subject,
        message=_format_stored_message(payload),
        status="open",
    )
    db.add(enquiry)
    db.flush()
    delivery = send_contact_notifications(
        db,
        sender_name=enquiry.name,
        sender_email=enquiry.email,
        subject=enquiry.subject,
        message=payload.message,
        enquiry_id=enquiry.id,
        form_type=enquiry.category,
        company=enquiry.company,
        plan_interest=(payload.plan_interest or "").strip() or None,
        monthly_invoice_volume=(payload.monthly_invoice_volume or "").strip() or None,
        submitted_at=enquiry.created_at,
    )
    record_audit_log(
        db,
        action="contact_enquiry_submitted",
        resource_type="contact_enquiry",
        resource_id=enquiry.id,
        actor_email=enquiry.email,
        ip_address=client_ip_from_request(request),
        details={
            "category": enquiry.category,
            "subject": enquiry.subject,
            "admin_email_status": delivery["admin_status"],
            "customer_email_status": delivery["customer_status"],
        },
    )
    db.commit()
    both_sent = (
        delivery["customer_status"] == "sent" and delivery["admin_status"] == "sent"
    )
    return {
        "id": enquiry.id,
        "status": enquiry.status,
        "message": (
            "Your enquiry has been saved and confirmation email was delivered."
            if both_sent
            else "Your enquiry has been saved. Email notification is pending SMTP configuration."
        ),
        "email_delivery": {
            "customer_status": delivery["customer_status"],
            "admin_status": delivery["admin_status"],
        },
    }


@router.post("/support", status_code=status.HTTP_201_CREATED)
def submit_workspace_support(
    payload: ContactEnquiryCreate,
    request: Request,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict:
    enforce_rate_limit(request, "workspace_support", settings.RATE_LIMIT_CONTACT_PER_MINUTE)
    _enforce_spam_and_dedupe_guards(
        db,
        request,
        email=principal.email,
        category=payload.category,
        subject=payload.subject,
        website=payload.website,
        form_started_at=payload.form_started_at,
        workspace_id=principal.workspace_id,
        user_id=principal.user_id,
    )
    enquiry = ContactEnquiry(
        workspace_id=principal.workspace_id,
        user_id=principal.user_id,
        name=payload.name,
        email=principal.email,
        company=(payload.company or "").strip() or principal.workspace_name,
        category=payload.category,
        subject=payload.subject,
        message=_format_stored_message(payload),
        status="open",
    )
    db.add(enquiry)
    db.flush()
    delivery = send_contact_notifications(
        db,
        sender_name=enquiry.name,
        sender_email=principal.email,
        subject=enquiry.subject,
        message=payload.message,
        enquiry_id=enquiry.id,
        form_type=enquiry.category,
        company=enquiry.company,
        plan_interest=(payload.plan_interest or "").strip() or None,
        monthly_invoice_volume=(payload.monthly_invoice_volume or "").strip() or None,
        submitted_at=enquiry.created_at,
        workspace_id=principal.workspace_id,
        user_id=principal.user_id,
    )
    record_audit_log(
        db,
        action="support_ticket_created",
        resource_type="contact_enquiry",
        resource_id=enquiry.id,
        workspace_id=principal.workspace_id,
        user_id=principal.user_id,
        actor_email=principal.email,
        ip_address=client_ip_from_request(request),
        details={
            "category": enquiry.category,
            "admin_email_status": delivery["admin_status"],
            "customer_email_status": delivery["customer_status"],
        },
    )
    db.commit()
    return {
        "id": enquiry.id,
        "status": enquiry.status,
        "created_at": enquiry.created_at.isoformat(),
        "email_delivery": {
            "customer_status": delivery["customer_status"],
            "admin_status": delivery["admin_status"],
        },
    }


@router.get("/support")
def list_workspace_support(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> list[dict]:
    rows = (
        db.query(ContactEnquiry)
        .filter(ContactEnquiry.workspace_id == principal.workspace_id)
        .order_by(ContactEnquiry.created_at.desc())
        .limit(50)
        .all()
    )
    return [
        {
            "id": row.id,
            "category": row.category,
            "subject": row.subject,
            "message": row.message,
            "status": row.status,
            "created_at": row.created_at.isoformat(),
        }
        for row in rows
    ]


@router.get("/workspace/members")
def list_workspace_members(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> list[dict]:
    rows = (
        db.query(WorkspaceMembership, User)
        .join(User, User.id == WorkspaceMembership.user_id)
        .filter(WorkspaceMembership.workspace_id == principal.workspace_id)
        .order_by(WorkspaceMembership.id)
        .all()
    )
    return [
        {
            "id": membership.id,
            "user_id": user.id,
            "email": user.email,
            "role": membership.role,
            "email_verified": bool(user.email_verified),
            "created_at": membership.created_at.isoformat(),
        }
        for membership, user in rows
    ]


@router.patch("/workspace/members/{membership_id}")
def update_workspace_member_role(
    membership_id: int,
    payload: WorkspaceMemberRoleUpdate,
    principal: AuthenticatedPrincipal = Depends(require_workspace_role(["owner", "admin"])),
    db: Session = Depends(get_db),
) -> dict:
    membership = (
        db.query(WorkspaceMembership)
        .filter(
            WorkspaceMembership.id == membership_id,
            WorkspaceMembership.workspace_id == principal.workspace_id,
        )
        .first()
    )
    if membership is None:
        raise HTTPException(status_code=404, detail="Workspace member not found.")
    if membership.user_id == principal.user_id and payload.role != "owner":
        raise HTTPException(status_code=400, detail="You cannot demote your own owner role.")
    membership.role = payload.role
    record_audit_log(
        db,
        action="workspace_member_role_updated",
        resource_type="workspace_membership",
        resource_id=membership.id,
        workspace_id=principal.workspace_id,
        user_id=principal.user_id,
        actor_email=principal.email,
        details={"target_user_id": membership.user_id, "new_role": payload.role},
    )
    db.commit()
    return {"id": membership.id, "role": membership.role}


@router.delete("/workspace")
def delete_workspace(
    payload: WorkspaceDeleteRequest,
    request: Request,
    principal: AuthenticatedPrincipal = Depends(require_workspace_role(["owner"])),
    db: Session = Depends(get_db),
) -> dict:
    workspace = db.query(Workspace).filter(Workspace.id == principal.workspace_id).first()
    if workspace is None:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    if payload.confirm_workspace_name.strip() != workspace.name:
        raise HTTPException(
            status_code=400,
            detail="Confirmation name does not match the workspace name.",
        )

    workspace_id = workspace.id
    workspace_name = workspace.name
    invoices = db.query(Invoice).filter(Invoice.workspace_id == workspace_id).all()
    invoice_ids = [inv.id for inv in invoices]
    if invoice_ids:
        db.query(DuplicateDetection).filter(
            (DuplicateDetection.matched_invoice_id.in_(invoice_ids))
            | (DuplicateDetection.source_invoice_id.in_(invoice_ids))
        ).delete(synchronize_session=False)
        db.query(Finding).filter(
            (Finding.related_invoice_id.in_(invoice_ids))
            | (Finding.invoice_id.in_(invoice_ids))
        ).delete(synchronize_session=False)
        db.query(InvoiceActivity).filter(
            InvoiceActivity.invoice_id.in_(invoice_ids)
        ).delete(synchronize_session=False)
        db.query(LineItem).filter(
            LineItem.invoice_id.in_(invoice_ids)
        ).delete(synchronize_session=False)
        db.query(PurchaseOrderComparison).filter(
            PurchaseOrderComparison.invoice_id.in_(invoice_ids)
        ).delete(synchronize_session=False)
        try:
            storage = get_storage_adapter()
            for inv in invoices:
                storage.delete(inv.stored_filename, expected_workspace_id=workspace_id)
        except StorageError as exc:
            raise HTTPException(
                status_code=503,
                detail="Invoice storage is temporarily unavailable. Please try again.",
            ) from exc
        db.query(Invoice).filter(Invoice.id.in_(invoice_ids)).delete(synchronize_session=False)
        db.flush()

    now = datetime.utcnow()
    member_user_ids = [
        row[0]
        for row in db.query(WorkspaceMembership.user_id)
        .filter(WorkspaceMembership.workspace_id == workspace_id)
        .all()
    ]
    if member_user_ids:
        db.query(AuthSession).filter(
            AuthSession.user_id.in_(member_user_ids),
            AuthSession.revoked_at.is_(None),
        ).update({AuthSession.revoked_at: now}, synchronize_session=False)

    # Detach retained audit/email/enquiry records before deleting workspace (PostgreSQL FK-safe)
    db.query(AuditLog).filter(AuditLog.workspace_id == workspace_id).update(
        {AuditLog.workspace_id: None}, synchronize_session=False
    )
    db.query(EmailLog).filter(EmailLog.workspace_id == workspace_id).update(
        {EmailLog.workspace_id: None}, synchronize_session=False
    )
    db.query(ContactEnquiry).filter(ContactEnquiry.workspace_id == workspace_id).update(
        {ContactEnquiry.workspace_id: None}, synchronize_session=False
    )

    # Explicitly delete workspace-owned rows in dependency order before deleting workspace
    for po in db.query(PurchaseOrder).filter(PurchaseOrder.workspace_id == workspace_id).all():
        db.delete(po)
    db.query(RefundRecord).filter(RefundRecord.workspace_id == workspace_id).delete(
        synchronize_session=False
    )
    db.query(PaymentTransaction).filter(PaymentTransaction.workspace_id == workspace_id).delete(
        synchronize_session=False
    )
    db.query(PaymentOrder).filter(PaymentOrder.workspace_id == workspace_id).delete(
        synchronize_session=False
    )
    db.query(WorkspaceSubscription).filter(
        WorkspaceSubscription.workspace_id == workspace_id
    ).delete(synchronize_session=False)
    db.query(WorkspacePreferences).filter(
        WorkspacePreferences.workspace_id == workspace_id
    ).delete(synchronize_session=False)
    db.query(WorkspaceMembership).filter(
        WorkspaceMembership.workspace_id == workspace_id
    ).delete(synchronize_session=False)
    db.flush()

    db.delete(workspace)
    db.flush()

    record_audit_log(
        db,
        action="workspace_deleted",
        resource_type="workspace",
        resource_id=workspace_id,
        workspace_id=None,
        user_id=principal.user_id,
        actor_email=principal.email,
        ip_address=client_ip_from_request(request),
        details={
            "deleted_workspace_id": workspace_id,
            "workspace_name": workspace_name,
            "deleted_invoices": len(invoices),
        },
    )
    db.commit()
    return {"deleted": True, "workspace_name": workspace_name}
