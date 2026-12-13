"""INR SaaS plan catalog, usage quotas, and Razorpay (TEST MODE) billing helpers."""

from datetime import datetime, timedelta
import hashlib
import hmac
import json
from typing import Any

import httpx
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.config import settings
from app.models import (
    BillingWebhookEvent,
    Invoice,
    PaymentOrder,
    PaymentTransaction,
    RefundRecord,
    User,
    Workspace,
    WorkspaceMembership,
    WorkspaceSubscription,
)
from app.services.audit import record_audit_log
from app.services.email import send_billing_event_emails


PLAN_CATALOG: dict[str, dict[str, Any]] = {
    "free": {
        "code": "free",
        "name": "Free",
        "description": "For individual proprietors evaluating automated invoice checks.",
        "monthly_price_inr": 0,
        "yearly_price_inr": 0,
        "monthly_invoice_limit": 25,
        "max_members": 1,
        "features": [
            "Up to 25 invoices / month",
            "PDF & image extraction + audit checks",
            "SHA-256 duplicate protection",
            "CSV & print-to-PDF reports",
        ],
    },
    "starter": {
        "code": "starter",
        "name": "Starter",
        "description": "For growing sole proprietors managing recurring vendor bills.",
        "monthly_price_inr": 999,
        "yearly_price_inr": 9590,
        "monthly_invoice_limit": 250,
        "max_members": 2,
        "features": [
            "Up to 250 invoices / month",
            "Purchase order matching & variance alerts",
            "Vendor risk & price-drift analytics",
            "Priority email support",
        ],
    },
    "finance_team": {
        "code": "finance_team",
        "name": "Finance Team",
        "description": "For finance teams coordinating multi-reviewer invoice controls.",
        "monthly_price_inr": 2999,
        "yearly_price_inr": 28790,
        "monthly_invoice_limit": 1500,
        "max_members": 8,
        "features": [
            "Up to 1,500 invoices / month",
            "Up to 8 workspace members with RBAC",
            "Full audit logs & retention governance",
            "Filtered multi-currency financial reports",
        ],
    },
    "business": {
        "code": "business",
        "name": "Business",
        "description": "High-volume B2B invoice auditing and reconciliation controls.",
        "monthly_price_inr": 7999,
        "yearly_price_inr": 76790,
        "monthly_invoice_limit": 10000,
        "max_members": 25,
        "features": [
            "Up to 10,000 invoices / month",
            "Up to 25 workspace members with RBAC",
            "Dedicated retention & backup controls",
            "Priority billing & technical onboarding",
        ],
    },
}


def get_effective_gateway_mode() -> str:
    mode = (settings.RAZORPAY_MODE or "test").strip().lower()
    if mode == "live" and settings.RAZORPAY_LIVE_APPROVED:
        return "live"
    return "test"


def list_public_plans() -> dict[str, Any]:
    return {
        "currency": "INR",
        "billing_mode": get_effective_gateway_mode(),
        "gateway": "razorpay",
        "live_payments_enabled": get_effective_gateway_mode() == "live",
        "plans": list(PLAN_CATALOG.values()),
    }


def get_plan_definition(plan_code: str) -> dict[str, Any]:
    plan = PLAN_CATALOG.get(plan_code)
    if plan is None:
        raise HTTPException(status_code=400, detail="Unknown subscription plan.")
    return plan


def calculate_plan_amount_paise(plan_code: str, billing_cycle: str) -> int:
    plan = get_plan_definition(plan_code)
    if billing_cycle not in {"monthly", "yearly"}:
        raise HTTPException(status_code=400, detail="Billing cycle must be monthly or yearly.")
    inr_amount = plan["yearly_price_inr"] if billing_cycle == "yearly" else plan["monthly_price_inr"]
    return int(inr_amount) * 100


def format_inr_from_paise(amount_paise: int) -> str:
    rupees = amount_paise / 100.0
    return f"INR {rupees:,.2f}"


def get_or_create_subscription(db: Session, workspace_id: int) -> WorkspaceSubscription:
    sub = (
        db.query(WorkspaceSubscription)
        .filter(WorkspaceSubscription.workspace_id == workspace_id)
        .first()
    )
    if sub is None:
        sub = WorkspaceSubscription(
            workspace_id=workspace_id,
            plan_code="free",
            billing_cycle="monthly",
            status="active",
            currency="INR",
            amount_paise=0,
            gateway="razorpay",
            gateway_mode=get_effective_gateway_mode(),
        )
        db.add(sub)
        db.flush()
    return sub


def count_monthly_invoices(db: Session, workspace_id: int) -> int:
    now = datetime.utcnow()
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    return (
        db.query(Invoice.id)
        .filter(Invoice.workspace_id == workspace_id, Invoice.created_at >= month_start)
        .count()
    )


def get_effective_plan_code(
    sub: WorkspaceSubscription, now: datetime | None = None
) -> str:
    """Return effective plan code, revoking paid access when inactive or expired."""
    if sub.status not in {"active", "trialing"}:
        return "free"
    check_time = now or datetime.utcnow()
    if (
        sub.plan_code != "free"
        and sub.current_period_end is not None
        and sub.current_period_end <= check_time
    ):
        return "free"
    return sub.plan_code


def enforce_workspace_invoice_quota(db: Session, workspace_id: int) -> None:
    sub = get_or_create_subscription(db, workspace_id)
    effective_plan = get_effective_plan_code(sub)
    plan = PLAN_CATALOG.get(effective_plan, PLAN_CATALOG["free"])
    used = count_monthly_invoices(db, workspace_id)
    limit = int(plan["monthly_invoice_limit"])
    if used >= limit:
        raise HTTPException(
            status_code=403,
            detail=(
                f"Monthly invoice limit reached for the {plan['name']} plan ({used}/{limit}). "
                "Upgrade your plan in Billing to upload more invoices this month."
            ),
        )


def verify_razorpay_payment_signature(
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: str,
    secret: str,
) -> bool:
    if not secret:
        return False
    payload = f"{razorpay_order_id}|{razorpay_payment_id}".encode("utf-8")
    expected = hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, razorpay_signature.strip())


def verify_razorpay_webhook_signature(raw_body: bytes, signature_header: str, secret: str) -> bool:
    if not secret or not signature_header:
        return False
    expected = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature_header.strip())


def create_razorpay_order_remote(
    *,
    amount_paise: int,
    receipt: str,
    notes: dict[str, str],
) -> dict[str, Any]:
    """Create a Razorpay order via REST API using server-side test credentials only."""
    if get_effective_gateway_mode() != "test" and not settings.RAZORPAY_LIVE_APPROVED:
        raise HTTPException(
            status_code=403,
            detail="Live Razorpay mode is disabled until merchant credentials are approved.",
        )
    if not settings.RAZORPAY_KEY_ID or not settings.RAZORPAY_KEY_SECRET:
        raise HTTPException(
            status_code=503,
            detail=(
                "Razorpay test credentials are not configured on the backend yet. "
                "Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in your server environment."
            ),
        )
    if get_effective_gateway_mode() == "test" and settings.RAZORPAY_KEY_ID.startswith("rzp_live_"):
        raise HTTPException(
            status_code=400,
            detail="Refusing live Razorpay key while billing is locked to test mode.",
        )

    with httpx.Client(timeout=12.0) as client:
        response = client.post(
            "https://api.razorpay.com/v1/orders",
            auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET),
            json={
                "amount": amount_paise,
                "currency": "INR",
                "receipt": receipt,
                "notes": notes,
            },
        )
    if response.status_code >= 400:
        raise HTTPException(
            status_code=502,
            detail=f"Razorpay order creation failed ({response.status_code}).",
        )
    return response.json()


def _workspace_owner_email(db: Session, workspace_id: int) -> tuple[str | None, int | None, str]:
    workspace = db.query(Workspace).filter(Workspace.id == workspace_id).first()
    workspace_name = workspace.name if workspace else f"Workspace #{workspace_id}"
    row = (
        db.query(User.email, User.id)
        .join(WorkspaceMembership, WorkspaceMembership.user_id == User.id)
        .filter(WorkspaceMembership.workspace_id == workspace_id)
        .order_by(WorkspaceMembership.id)
        .first()
    )
    if row is None:
        return None, None, workspace_name
    return row[0], row[1], workspace_name


def activate_paid_subscription(
    db: Session,
    *,
    order: PaymentOrder,
    razorpay_payment_id: str,
    signature_verified: bool,
    actor_email: str | None = None,
    user_id: int | None = None,
) -> PaymentTransaction:
    existing_tx = (
        db.query(PaymentTransaction)
        .filter(PaymentTransaction.razorpay_payment_id == razorpay_payment_id)
        .first()
    )
    if existing_tx is not None:
        return existing_tx

    now = datetime.utcnow()
    duration = timedelta(days=365 if order.billing_cycle == "yearly" else 30)
    order.status = "paid"

    sub = get_or_create_subscription(db, order.workspace_id)
    sub.plan_code = order.plan_code
    sub.billing_cycle = order.billing_cycle
    sub.status = "active"
    sub.currency = "INR"
    sub.amount_paise = order.amount_paise
    sub.gateway_mode = order.gateway_mode
    sub.current_period_start = now
    sub.current_period_end = now + duration
    sub.cancelled_at = None

    tx = PaymentTransaction(
        workspace_id=order.workspace_id,
        order_id=order.id,
        razorpay_order_id=order.razorpay_order_id,
        razorpay_payment_id=razorpay_payment_id,
        plan_code=order.plan_code,
        billing_cycle=order.billing_cycle,
        amount_paise=order.amount_paise,
        currency="INR",
        status="captured",
        gateway_mode=order.gateway_mode,
        signature_verified=signature_verified,
        invoice_reference=f"INV-BILL-{order.id:05d}",
        paid_at=now,
    )
    db.add(tx)
    db.flush()

    record_audit_log(
        db,
        action="billing_payment_verified",
        resource_type="workspace_subscription",
        resource_id=sub.id,
        workspace_id=order.workspace_id,
        user_id=user_id,
        actor_email=actor_email,
        details={
            "plan_code": order.plan_code,
            "billing_cycle": order.billing_cycle,
            "amount_paise": order.amount_paise,
            "razorpay_payment_id": razorpay_payment_id,
            "gateway_mode": order.gateway_mode,
        },
    )

    owner_email, owner_id, workspace_name = _workspace_owner_email(db, order.workspace_id)
    recipient = actor_email or owner_email
    if recipient:
        plan_name = PLAN_CATALOG.get(order.plan_code, {}).get("name", order.plan_code)
        send_billing_event_emails(
            db,
            customer_email=recipient,
            workspace_name=workspace_name,
            event_kind="payment_succeeded",
            plan_label=f"{plan_name} ({order.billing_cycle})",
            amount_inr=format_inr_from_paise(order.amount_paise),
            reference_id=razorpay_payment_id,
            workspace_id=order.workspace_id,
            user_id=user_id or owner_id,
        )
    return tx


def process_razorpay_webhook(
    db: Session,
    *,
    event_id: str,
    payload: dict[str, Any],
    raw_body: bytes,
    signature_valid: bool,
) -> dict[str, Any]:
    existing = (
        db.query(BillingWebhookEvent)
        .filter(BillingWebhookEvent.event_id == event_id)
        .first()
    )
    if existing is not None:
        return {"status": "duplicate_ignored", "event_id": event_id}

    event_type = str(payload.get("event") or "unknown")
    webhook_row = BillingWebhookEvent(
        gateway="razorpay",
        event_id=event_id,
        event_type=event_type[:80],
        signature_valid=signature_valid,
        payload_json=raw_body.decode("utf-8", errors="replace"),
        processing_status="processed" if signature_valid else "rejected",
    )
    db.add(webhook_row)
    if not signature_valid:
        db.commit()
        raise HTTPException(status_code=400, detail="Invalid Razorpay webhook signature.")

    payment_entity = (
        payload.get("payload", {}).get("payment", {}).get("entity", {})
        if isinstance(payload.get("payload"), dict)
        else {}
    )
    refund_entity = (
        payload.get("payload", {}).get("refund", {}).get("entity", {})
        if isinstance(payload.get("payload"), dict)
        else {}
    )
    subscription_entity = (
        payload.get("payload", {}).get("subscription", {}).get("entity", {})
        if isinstance(payload.get("payload"), dict)
        else {}
    )

    if event_type in {"payment.captured", "order.paid"}:
        order_id = str(payment_entity.get("order_id") or "")
        payment_id = str(payment_entity.get("id") or "")
        if order_id and payment_id:
            order = (
                db.query(PaymentOrder)
                .filter(PaymentOrder.razorpay_order_id == order_id)
                .first()
            )
            if order is not None:
                activate_paid_subscription(
                    db,
                    order=order,
                    razorpay_payment_id=payment_id,
                    signature_verified=True,
                )

    elif event_type == "payment.failed":
        order_id = str(payment_entity.get("order_id") or "")
        payment_id = str(payment_entity.get("id") or f"failed_{event_id}")
        order = (
            db.query(PaymentOrder)
            .filter(PaymentOrder.razorpay_order_id == order_id)
            .first()
        )
        if order is not None and not (
            db.query(PaymentTransaction)
            .filter(PaymentTransaction.razorpay_payment_id == payment_id)
            .first()
        ):
            order.status = "failed"
            reason = str(payment_entity.get("error_description") or "Payment failed")
            tx = PaymentTransaction(
                workspace_id=order.workspace_id,
                order_id=order.id,
                razorpay_order_id=order.razorpay_order_id,
                razorpay_payment_id=payment_id,
                plan_code=order.plan_code,
                billing_cycle=order.billing_cycle,
                amount_paise=order.amount_paise,
                currency="INR",
                status="failed",
                gateway_mode=order.gateway_mode,
                signature_verified=True,
                failure_reason=reason,
            )
            db.add(tx)
            sub = get_or_create_subscription(db, order.workspace_id)
            if sub.plan_code != "free":
                sub.status = "past_due"
            owner_email, owner_id, workspace_name = _workspace_owner_email(db, order.workspace_id)
            if owner_email:
                send_billing_event_emails(
                    db,
                    customer_email=owner_email,
                    workspace_name=workspace_name,
                    event_kind="payment_failed",
                    plan_label=f"{order.plan_code} ({order.billing_cycle})",
                    amount_inr=format_inr_from_paise(order.amount_paise),
                    reference_id=payment_id,
                    workspace_id=order.workspace_id,
                    user_id=owner_id,
                )

    elif event_type in {"subscription.cancelled", "subscription.halted"}:
        sub_id = str(subscription_entity.get("id") or "")
        if sub_id:
            sub = (
                db.query(WorkspaceSubscription)
                .filter(WorkspaceSubscription.razorpay_subscription_id == sub_id)
                .first()
            )
            if sub is not None:
                sub.status = "cancelled" if event_type == "subscription.cancelled" else "past_due"
                sub.cancelled_at = datetime.utcnow()

    elif event_type == "refund.processed":
        refund_id = str(refund_entity.get("id") or f"rfnd_{event_id}")
        payment_id = str(refund_entity.get("payment_id") or "")
        tx = (
            db.query(PaymentTransaction)
            .filter(PaymentTransaction.razorpay_payment_id == payment_id)
            .first()
        )
        if tx is not None and not (
            db.query(RefundRecord).filter(RefundRecord.razorpay_refund_id == refund_id).first()
        ):
            refund_amount = int(refund_entity.get("amount") or tx.amount_paise)
            tx.status = "refunded"
            refund = RefundRecord(
                workspace_id=tx.workspace_id,
                payment_transaction_id=tx.id,
                razorpay_refund_id=refund_id,
                razorpay_payment_id=payment_id,
                amount_paise=refund_amount,
                currency="INR",
                status="processed",
                reason=str(refund_entity.get("notes") or "Refund processed"),
            )
            db.add(refund)
            sub = get_or_create_subscription(db, tx.workspace_id)
            sub.plan_code = "free"
            sub.amount_paise = 0
            sub.status = "refunded"
            owner_email, owner_id, workspace_name = _workspace_owner_email(db, tx.workspace_id)
            if owner_email:
                send_billing_event_emails(
                    db,
                    customer_email=owner_email,
                    workspace_name=workspace_name,
                    event_kind="refund_processed",
                    plan_label=tx.plan_code,
                    amount_inr=format_inr_from_paise(refund_amount),
                    reference_id=refund_id,
                    workspace_id=tx.workspace_id,
                    user_id=owner_id,
                )

    db.commit()
    return {"status": "processed", "event_id": event_id, "event": event_type}
