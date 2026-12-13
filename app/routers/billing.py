"""Razorpay INR billing routes (TEST MODE ONLY) and verified webhook ingestion."""

from datetime import datetime
import json
import uuid

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import PaymentOrder, PaymentTransaction, RefundRecord
from app.schemas import BillingOrderCreate, BillingVerifyRequest
from app.security import (
    AuthenticatedPrincipal,
    get_current_principal,
    require_workspace_role,
)
from app.services.audit import record_audit_log
from app.services.billing import (
    PLAN_CATALOG,
    activate_paid_subscription,
    calculate_plan_amount_paise,
    count_monthly_invoices,
    create_razorpay_order_remote,
    format_inr_from_paise,
    get_effective_gateway_mode,
    get_effective_plan_code,
    get_or_create_subscription,
    list_public_plans,
    process_razorpay_webhook,
    verify_razorpay_payment_signature,
    verify_razorpay_webhook_signature,
)
from app.services.email import send_billing_event_emails
from app.services.rate_limit import client_ip_from_request


router = APIRouter(prefix="/billing", tags=["billing"])


@router.get("/plans")
def get_plans() -> dict:
    return list_public_plans()


@router.get("/subscription")
def get_workspace_subscription(
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
) -> dict:
    sub = get_or_create_subscription(db, principal.workspace_id)
    db.commit()
    effective_plan_code = get_effective_plan_code(sub)
    plan_def = PLAN_CATALOG.get(effective_plan_code, PLAN_CATALOG["free"])
    used_this_month = count_monthly_invoices(db, principal.workspace_id)

    transactions = (
        db.query(PaymentTransaction)
        .filter(PaymentTransaction.workspace_id == principal.workspace_id)
        .order_by(PaymentTransaction.created_at.desc())
        .limit(50)
        .all()
    )
    refunds = (
        db.query(RefundRecord)
        .filter(RefundRecord.workspace_id == principal.workspace_id)
        .order_by(RefundRecord.created_at.desc())
        .limit(50)
        .all()
    )

    return {
        "subscription": {
            "id": sub.id,
            "plan_code": sub.plan_code,
            "effective_plan_code": effective_plan_code,
            "plan_name": PLAN_CATALOG.get(sub.plan_code, PLAN_CATALOG["free"])["name"],
            "billing_cycle": sub.billing_cycle,
            "status": sub.status,
            "currency": sub.currency,
            "amount_paise": sub.amount_paise,
            "gateway": sub.gateway,
            "gateway_mode": sub.gateway_mode,
            "current_period_start": sub.current_period_start.isoformat() if sub.current_period_start else None,
            "current_period_end": sub.current_period_end.isoformat() if sub.current_period_end else None,
            "cancelled_at": sub.cancelled_at.isoformat() if sub.cancelled_at else None,
        },
        "usage": {
            "invoices_this_month": used_this_month,
            "monthly_invoice_limit": plan_def["monthly_invoice_limit"],
            "max_members": plan_def["max_members"],
        },
        "billing_mode": get_effective_gateway_mode(),
        "gateway_configured": bool(settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET),
        "transactions": [
            {
                "id": tx.id,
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
                "invoice_reference": tx.invoice_reference,
                "paid_at": tx.paid_at.isoformat() if tx.paid_at else None,
                "created_at": tx.created_at.isoformat(),
            }
            for tx in transactions
        ],
        "refunds": [
            {
                "id": ref.id,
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


@router.post("/orders", status_code=status.HTTP_201_CREATED)
def create_billing_order(
    payload: BillingOrderCreate,
    request: Request,
    principal: AuthenticatedPrincipal = Depends(require_workspace_role(["owner", "admin"])),
    db: Session = Depends(get_db),
) -> dict:
    amount_paise = calculate_plan_amount_paise(payload.plan_code, payload.billing_cycle)
    receipt = f"rcpt_ws{principal.workspace_id}_{uuid.uuid4().hex[:12]}"
    remote_order = create_razorpay_order_remote(
        amount_paise=amount_paise,
        receipt=receipt,
        notes={
            "workspace_id": str(principal.workspace_id),
            "plan_code": payload.plan_code,
            "billing_cycle": payload.billing_cycle,
        },
    )
    razorpay_order_id = str(remote_order.get("id") or "")
    if not razorpay_order_id:
        raise HTTPException(status_code=502, detail="Razorpay did not return an order ID.")

    order = PaymentOrder(
        workspace_id=principal.workspace_id,
        user_id=principal.user_id,
        plan_code=payload.plan_code,
        billing_cycle=payload.billing_cycle,
        amount_paise=amount_paise,
        currency="INR",
        gateway_mode=get_effective_gateway_mode(),
        razorpay_order_id=razorpay_order_id,
        receipt=receipt,
        status="created",
    )
    db.add(order)
    record_audit_log(
        db,
        action="billing_order_created",
        resource_type="payment_order",
        resource_id=razorpay_order_id,
        workspace_id=principal.workspace_id,
        user_id=principal.user_id,
        actor_email=principal.email,
        ip_address=client_ip_from_request(request),
        details={"plan_code": payload.plan_code, "billing_cycle": payload.billing_cycle, "amount_paise": amount_paise},
    )
    db.commit()

    # Only publishable key_id is returned to Checkout; secret key never leaves backend.
    return {
        "order_id": order.razorpay_order_id,
        "amount_paise": order.amount_paise,
        "currency": "INR",
        "key_id": settings.RAZORPAY_KEY_ID,
        "gateway_mode": order.gateway_mode,
        "plan_code": order.plan_code,
        "billing_cycle": order.billing_cycle,
    }


@router.post("/verify")
def verify_billing_payment(
    payload: BillingVerifyRequest,
    request: Request,
    principal: AuthenticatedPrincipal = Depends(require_workspace_role(["owner", "admin"])),
    db: Session = Depends(get_db),
) -> dict:
    order = (
        db.query(PaymentOrder)
        .filter(
            PaymentOrder.razorpay_order_id == payload.razorpay_order_id,
            PaymentOrder.workspace_id == principal.workspace_id,
        )
        .first()
    )
    if order is None:
        raise HTTPException(status_code=404, detail="Payment order not found for this workspace.")

    valid = verify_razorpay_payment_signature(
        payload.razorpay_order_id,
        payload.razorpay_payment_id,
        payload.razorpay_signature,
        settings.RAZORPAY_KEY_SECRET,
    )
    if not valid:
        record_audit_log(
            db,
            action="billing_signature_failed",
            resource_type="payment_order",
            resource_id=order.razorpay_order_id,
            workspace_id=principal.workspace_id,
            user_id=principal.user_id,
            actor_email=principal.email,
            ip_address=client_ip_from_request(request),
        )
        db.commit()
        raise HTTPException(status_code=400, detail="Payment signature verification failed.")

    tx = activate_paid_subscription(
        db,
        order=order,
        razorpay_payment_id=payload.razorpay_payment_id,
        signature_verified=True,
        actor_email=principal.email,
        user_id=principal.user_id,
    )
    db.commit()
    return {
        "verified": True,
        "plan_code": order.plan_code,
        "billing_cycle": order.billing_cycle,
        "payment_id": tx.razorpay_payment_id,
        "status": tx.status,
    }


@router.post("/cancel")
def cancel_subscription(
    request: Request,
    principal: AuthenticatedPrincipal = Depends(require_workspace_role(["owner", "admin"])),
    db: Session = Depends(get_db),
) -> dict:
    sub = get_or_create_subscription(db, principal.workspace_id)
    if sub.plan_code == "free" and sub.status == "active":
        raise HTTPException(status_code=400, detail="Your workspace is currently on the Free plan.")

    previous_plan = sub.plan_code
    sub.status = "cancelled"
    sub.cancelled_at = datetime.utcnow()
    record_audit_log(
        db,
        action="billing_subscription_cancelled",
        resource_type="workspace_subscription",
        resource_id=sub.id,
        workspace_id=principal.workspace_id,
        user_id=principal.user_id,
        actor_email=principal.email,
        ip_address=client_ip_from_request(request),
        details={"previous_plan": previous_plan},
    )
    send_billing_event_emails(
        db,
        customer_email=principal.email,
        workspace_name=principal.workspace_name,
        event_kind="subscription_cancelled",
        plan_label=PLAN_CATALOG.get(previous_plan, {}).get("name", previous_plan),
        amount_inr=format_inr_from_paise(sub.amount_paise),
        reference_id=f"sub-{sub.id}",
        workspace_id=principal.workspace_id,
        user_id=principal.user_id,
    )
    db.commit()
    return {"cancelled": True, "status": sub.status}


@router.post("/webhooks/razorpay")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: str = Header(default=""),
    x_razorpay_event_id: str = Header(default=""),
    db: Session = Depends(get_db),
) -> dict:
    raw_body = await request.body()
    signature_valid = verify_razorpay_webhook_signature(
        raw_body, x_razorpay_signature, settings.RAZORPAY_WEBHOOK_SECRET
    )
    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid JSON webhook payload.") from exc

    event_id = x_razorpay_event_id.strip() or str(payload.get("id") or "")
    if not event_id:
        # Derive deterministic hash fallback when Razorpay header isn't supplied in tests.
        import hashlib
        event_id = f"sha256_{hashlib.sha256(raw_body).hexdigest()[:32]}"

    return process_razorpay_webhook(
        db,
        event_id=event_id,
        payload=payload,
        raw_body=raw_body,
        signature_valid=signature_valid,
    )
