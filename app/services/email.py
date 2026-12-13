"""Transactional & business notification email service.

Supports:
- console (dev/test logging into email_logs)
- resend (HTTPS API via httpx)
- smtp (standard SMTP + STARTTLS or SSL, e.g., Gmail smtp.gmail.com:587)

Security invariants:
- Never attaches files or transmits uploaded invoices, financial documents,
  passwords, OTPs, or payment card secrets.
- Sanitizes all email header values against CRLF header injection.
- Never logs SMTP passwords or API keys.
"""

from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from html import escape
import logging
import re
import smtplib
import ssl
from typing import Any

import httpx
from sqlalchemy.orm import Session

from app.config import settings
from app.models import EmailLog


logger = logging.getLogger("app.services.email")

IST = timezone(timedelta(hours=5, minutes=30))

FORM_TYPE_LABELS: dict[str, str] = {
    "contact": "Contact Form",
    "demo_request": "Demo Request",
    "support": "Support Request",
    "pricing_enquiry": "Pricing Enquiry",
    "general": "General Enquiry",
    "sales": "Sales & Pricing Enquiry",
    "billing": "Billing Support",
    "security": "Security Enquiry",
}

_PLACEHOLDER_PASSWORDS = {
    "",
    "<GOOGLE_APP_PASSWORD>",
    "your-app-password",
    "change-me",
}


def _sanitize_header(value: str | None) -> str:
    if not value:
        return ""
    return re.sub(r"[\r\n\x00]+", " ", value).strip()


def _redact_sensitive_text(text: str) -> str:
    """Scrub accidental card numbers, bearer tokens, passwords, or OTP patterns."""
    cleaned = re.sub(
        r"\b(?:\d[ -]*?){13,19}\b",
        "[REDACTED_NUMBER — inspect securely in workspace dashboard]",
        text,
    )
    cleaned = re.sub(
        r"(?i)\b(bearer\s+)[A-Za-z0-9\-._~+/]+=*",
        r"\1[REDACTED_TOKEN]",
        cleaned,
    )
    cleaned = re.sub(
        r"(?i)\b(password|passcode|otp|cvv)\s*[:=]\s*\S+",
        r"\1: [REDACTED]",
        cleaned,
    )
    return cleaned


def _scrub_error_message(exc: Exception) -> str:
    """Remove any runtime secrets or sensitive patterns from logged exception text."""
    text = str(exc)
    for secret in ((settings.SMTP_PASSWORD or "").strip(), (settings.RESEND_API_KEY or "").strip()):
        if secret and secret not in _PLACEHOLDER_PASSWORDS:
            text = text.replace(secret, "[REDACTED_SECRET]")
    return _redact_sensitive_text(text)[:500]


def format_submission_timestamps(dt: datetime | None = None) -> str:
    """Format timestamp in both IST (UTC+05:30) and UTC."""
    base = dt or datetime.utcnow()
    if base.tzinfo is None:
        utc_dt = base.replace(tzinfo=timezone.utc)
    else:
        utc_dt = base.astimezone(timezone.utc)
    ist_dt = utc_dt.astimezone(IST)
    return f"{ist_dt.strftime('%d %b %Y, %I:%M %p IST')} ({utc_dt.strftime('%Y-%m-%d %H:%M:%S UTC')})"


def _sender_address(kind: str = "default") -> str:
    provider = (settings.EMAIL_PROVIDER or "console").strip().lower()
    if provider == "resend" and settings.EMAIL_FROM:
        # Resend requires a domain-verified EMAIL_FROM envelope sender; keep support/billing in Reply-To.
        return _sanitize_header(settings.EMAIL_FROM)
    if kind == "support" and settings.SUPPORT_EMAIL:
        return _sanitize_header(settings.SUPPORT_EMAIL)
    if kind == "billing" and settings.BILLING_EMAIL:
        return _sanitize_header(settings.BILLING_EMAIL)
    if settings.EMAIL_FROM:
        return _sanitize_header(settings.EMAIL_FROM)
    if settings.SMTP_USER:
        return _sanitize_header(settings.SMTP_USER)
    return "no-reply@invoicedetective.local"


def get_email_configuration_status() -> dict[str, Any]:
    """Return non-secret validation summary of backend email configuration."""
    provider = (settings.EMAIL_PROVIDER or "console").strip().lower()
    missing_fields: list[str] = []

    if provider == "smtp":
        if not (settings.SMTP_HOST or "").strip():
            missing_fields.append("SMTP_HOST")
        if not (settings.SMTP_USER or "").strip():
            missing_fields.append("SMTP_USER")
        if (settings.SMTP_PASSWORD or "").strip() in _PLACEHOLDER_PASSWORDS:
            missing_fields.append("SMTP_PASSWORD")
        if not (settings.EMAIL_FROM or "").strip():
            missing_fields.append("EMAIL_FROM")
        if not settings.admin_notify_email:
            missing_fields.append("ADMIN_EMAIL")
    elif provider == "resend":
        if not (settings.RESEND_API_KEY or "").strip():
            missing_fields.append("RESEND_API_KEY")
        if not (settings.EMAIL_FROM or "").strip():
            missing_fields.append("EMAIL_FROM")
        if not settings.admin_notify_email:
            missing_fields.append("ADMIN_EMAIL")

    return {
        "provider": provider,
        "ready": len(missing_fields) == 0,
        "missing_fields": missing_fields,
        "smtp_host": settings.SMTP_HOST or None,
        "smtp_port": settings.SMTP_PORT,
        "smtp_secure": bool(settings.SMTP_SECURE),
        "smtp_use_tls": bool(settings.SMTP_USE_TLS),
        "admin_email_configured": bool(settings.admin_notify_email),
    }


def validate_email_configuration_on_startup() -> dict[str, Any]:
    """Safely log email delivery readiness at startup without exposing secrets or crashing."""
    status_info = get_email_configuration_status()
    if status_info["provider"] in {"smtp", "resend"} and not status_info["ready"]:
        logger.warning(
            "Email delivery provider=%s is incomplete; missing=%s. Forms will save enquiries cleanly while SMTP delivery waits for configuration.",
            status_info["provider"],
            ", ".join(status_info["missing_fields"]),
        )
    else:
        logger.info(
            "Email delivery initialized provider=%s ready=%s",
            status_info["provider"],
            status_info["ready"],
        )
    return status_info


def send_transactional_email(
    db: Session,
    *,
    recipient_email: str,
    template_name: str,
    subject: str,
    text_body: str,
    html_body: str | None = None,
    reply_to: str | None = None,
    sender_kind: str = "default",
    user_id: int | None = None,
    workspace_id: int | None = None,
    dedupe_window_seconds: int = 60,
) -> EmailLog:
    """Dispatch an email via configured provider and log delivery status to email_logs."""
    provider = (settings.EMAIL_PROVIDER or "console").strip().lower()
    from_addr = _sender_address(sender_kind)
    clean_recipient = _sanitize_header(recipient_email)
    clean_subject = _sanitize_header(subject)[:255]
    clean_reply_to = _sanitize_header(reply_to)
    if provider == "resend" and not clean_reply_to:
        if sender_kind == "support" and settings.SUPPORT_EMAIL:
            clean_reply_to = _sanitize_header(settings.SUPPORT_EMAIL)
        elif sender_kind == "billing" and settings.BILLING_EMAIL:
            clean_reply_to = _sanitize_header(settings.BILLING_EMAIL)
    status = "logged"
    message_id: str | None = None
    error_message: str | None = None

    try:
        if (
            not clean_recipient
            or ".." in clean_recipient
            or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[a-z]{2,}", clean_recipient, flags=re.IGNORECASE)
        ):
            raise ValueError("Invalid recipient email address.")

        if dedupe_window_seconds > 0:
            cutoff = datetime.utcnow() - timedelta(seconds=dedupe_window_seconds)
            recent_sent = (
                db.query(EmailLog.id)
                .filter(
                    EmailLog.recipient_email == clean_recipient,
                    EmailLog.template_name == template_name,
                    EmailLog.subject == clean_subject,
                    EmailLog.status == "sent",
                    EmailLog.created_at >= cutoff,
                )
                .first()
            )
            if recent_sent is not None:
                status = "deduplicated"
                logger.info(
                    "Email deduplicated template=%s provider=%s recipient=%s",
                    template_name,
                    provider,
                    clean_recipient,
                )
                log_entry = EmailLog(
                    user_id=user_id,
                    workspace_id=workspace_id,
                    recipient_email=clean_recipient,
                    template_name=template_name,
                    subject=clean_subject,
                    provider=provider,
                    status=status,
                    provider_message_id=None,
                    error_message=None,
                )
                db.add(log_entry)
                return log_entry

        if provider == "resend":
            if not settings.RESEND_API_KEY:
                raise RuntimeError("RESEND_API_KEY is not configured.")
            payload: dict[str, Any] = {
                "from": from_addr,
                "to": [clean_recipient],
                "subject": clean_subject,
                "text": text_body,
            }
            if html_body:
                payload["html"] = html_body
            if clean_reply_to:
                payload["reply_to"] = clean_reply_to
            with httpx.Client(timeout=10.0) as client:
                resp = client.post(
                    "https://api.resend.com/emails",
                    headers={"Authorization": f"Bearer {settings.RESEND_API_KEY}"},
                    json=payload,
                )
            if resp.status_code >= 400:
                raise RuntimeError(f"Resend error {resp.status_code}: {resp.text[:300]}")
            data = resp.json()
            message_id = str(data.get("id") or "")
            status = "sent"
        elif provider == "smtp":
            smtp_host = _sanitize_header(settings.SMTP_HOST)
            smtp_user = _sanitize_header(settings.SMTP_USER)
            smtp_password = (settings.SMTP_PASSWORD or "").strip()
            if not smtp_host:
                raise RuntimeError("SMTP_HOST is not configured.")
            if not smtp_user:
                raise RuntimeError("SMTP_USER is not configured.")
            if smtp_password in _PLACEHOLDER_PASSWORDS:
                raise RuntimeError("SMTP_PASSWORD is not configured (provide Google App Password in .env).")

            msg = EmailMessage()
            msg["Subject"] = clean_subject
            msg["From"] = from_addr
            msg["To"] = clean_recipient
            if clean_reply_to and "@" in clean_reply_to:
                msg["Reply-To"] = clean_reply_to
            msg.set_content(text_body)
            if html_body:
                msg.add_alternative(html_body, subtype="html")

            tls_context = ssl.create_default_context()
            if settings.SMTP_SECURE:
                with smtplib.SMTP_SSL(smtp_host, settings.SMTP_PORT, timeout=15, context=tls_context) as server:
                    server.ehlo()
                    server.login(smtp_user, smtp_password)
                    server.send_message(msg)
            else:
                with smtplib.SMTP(smtp_host, settings.SMTP_PORT, timeout=15) as server:
                    server.ehlo()
                    if settings.SMTP_USE_TLS:
                        server.starttls(context=tls_context)
                        server.ehlo()
                    server.login(smtp_user, smtp_password)
                    server.send_message(msg)
            status = "sent"
            message_id = msg.get("Message-ID")
        else:
            # Local/test mode: recorded safely in email_logs without external dispatch.
            status = "logged"

        logger.info(
            "Email %s template=%s provider=%s recipient=%s",
            status,
            template_name,
            provider,
            clean_recipient,
        )
    except Exception as exc:
        status = "failed"
        error_message = _scrub_error_message(exc)
        logger.warning(
            "Email failed template=%s provider=%s recipient=%s error=%s",
            template_name,
            provider,
            clean_recipient,
            error_message,
        )

    log_entry = EmailLog(
        user_id=user_id,
        workspace_id=workspace_id,
        recipient_email=clean_recipient or recipient_email[:254],
        template_name=template_name,
        subject=clean_subject,
        provider=provider,
        status=status,
        provider_message_id=message_id,
        error_message=error_message,
    )
    db.add(log_entry)
    return log_entry


def notify_business_owner(
    db: Session,
    *,
    template_name: str,
    subject: str,
    text_body: str,
    html_body: str | None = None,
    reply_to: str | None = None,
    user_id: int | None = None,
    workspace_id: int | None = None,
) -> EmailLog | None:
    """Send internal admin alert when ADMIN_EMAIL / BUSINESS_NOTIFY_EMAIL / SUPPORT_EMAIL is set."""
    target = settings.admin_notify_email
    if not target:
        return None
    return send_transactional_email(
        db,
        recipient_email=target,
        template_name=template_name,
        subject=subject,
        text_body=text_body,
        html_body=html_body,
        reply_to=reply_to,
        sender_kind="support",
        user_id=user_id,
        workspace_id=workspace_id,
    )


def send_welcome_and_verification(
    db: Session,
    *,
    recipient_email: str,
    workspace_name: str,
    verification_token: str,
    user_id: int,
    workspace_id: int,
) -> None:
    verify_url = f"{settings.FRONTEND_BASE_URL.rstrip('/')}/#verify-email?token={verification_token}"
    admin_dashboard_url = f"{settings.FRONTEND_BASE_URL.rstrip('/')}/#admin"
    timestamp_str = format_submission_timestamps()

    send_transactional_email(
        db,
        recipient_email=recipient_email,
        template_name="welcome_verification",
        subject="Welcome to Invoice Detective — Verify your email",
        text_body=(
            f"Welcome to Invoice Detective!\n\n"
            f"Your workspace '{workspace_name}' is ready.\n"
            f"Please verify your email address using the link below (valid for 24 hours):\n"
            f"{verify_url}\n\n"
            "For security, invoice PDFs, financial documents, passwords, and OTPs are never attached or sent via email."
        ),
        html_body=(
            "<div style=\"font-family:Segoe UI,Arial,sans-serif;max-width:600px;color:#0f172a;line-height:1.6\">"
            "<h2 style=\"margin:0 0 12px;color:#065f46\">Welcome to Invoice Detective</h2>"
            f"<p>Your workspace <strong>{escape(workspace_name)}</strong> is ready.</p>"
            "<p>Please verify your email address (valid for 24 hours):</p>"
            f"<p><a href=\"{escape(verify_url)}\" style=\"display:inline-block;padding:10px 18px;background:#10b981;color:#fff;text-decoration:none;border-radius:8px;font-weight:600\">Verify Email Address</a></p>"
            "<p style=\"font-size:12px;color:#64748b\">For your security, uploaded invoices, passwords, and financial documents are never emailed.</p>"
            "</div>"
        ),
        sender_kind="default",
        user_id=user_id,
        workspace_id=workspace_id,
    )

    notify_business_owner(
        db,
        template_name="business_new_registration",
        subject=f"[Invoice Detective] New customer registered: {workspace_name}",
        text_body=(
            "A new customer workspace has been registered.\n\n"
            f"Customer Email: {recipient_email}\n"
            f"Workspace Name: {workspace_name}\n"
            f"Workspace ID: #{workspace_id}\n"
            f"Registered At: {timestamp_str}\n"
            f"Dashboard Reference: {admin_dashboard_url}\n"
        ),
        html_body=(
            "<div style=\"font-family:Segoe UI,Arial,sans-serif;max-width:600px;color:#0f172a;line-height:1.6\">"
            "<h2 style=\"margin:0 0 12px;color:#065f46\">New Customer Registration</h2>"
            "<table style=\"border-collapse:collapse;width:100%;font-size:14px\">"
            f"<tr><td style=\"padding:6px 0;color:#475569\">Customer Email</td><td><strong>{escape(recipient_email)}</strong></td></tr>"
            f"<tr><td style=\"padding:6px 0;color:#475569\">Workspace</td><td>{escape(workspace_name)} (#{workspace_id})</td></tr>"
            f"<tr><td style=\"padding:6px 0;color:#475569\">Registered At</td><td>{escape(timestamp_str)}</td></tr>"
            "</table>"
            f"<p style=\"margin-top:14px\"><a href=\"{escape(admin_dashboard_url)}\">Open Owner Admin Dashboard</a></p>"
            "</div>"
        ),
        reply_to=recipient_email,
        user_id=user_id,
        workspace_id=workspace_id,
    )


def send_password_reset_email(
    db: Session,
    *,
    recipient_email: str,
    reset_token: str,
    user_id: int,
) -> None:
    reset_url = f"{settings.FRONTEND_BASE_URL.rstrip('/')}/#reset-password?token={reset_token}"
    send_transactional_email(
        db,
        recipient_email=recipient_email,
        template_name="password_reset",
        subject="Invoice Detective — Password reset request",
        text_body=(
            "We received a request to reset your Invoice Detective password.\n\n"
            f"Reset link (valid for 1 hour): {reset_url}\n\n"
            "If you did not request this, you can safely ignore this email."
        ),
        sender_kind="support",
        user_id=user_id,
    )


def send_contact_notifications(
    db: Session,
    *,
    sender_name: str,
    sender_email: str,
    subject: str,
    message: str,
    enquiry_id: int,
    form_type: str = "contact",
    company: str | None = None,
    plan_interest: str | None = None,
    monthly_invoice_volume: str | None = None,
    submitted_at: datetime | None = None,
    workspace_id: int | None = None,
    user_id: int | None = None,
) -> dict[str, str | None]:
    form_label = FORM_TYPE_LABELS.get(form_type, form_type.replace("_", " ").title())
    timestamp_str = format_submission_timestamps(submitted_at)
    safe_subject = _redact_sensitive_text(subject)
    safe_message = _redact_sensitive_text(message)
    admin_dashboard_url = f"{settings.FRONTEND_BASE_URL.rstrip('/')}/#admin"

    customer_log = send_transactional_email(
        db,
        recipient_email=sender_email,
        template_name="contact_confirmation",
        subject=f"Invoice Detective — {form_label} Received (#{enquiry_id})",
        text_body=(
            f"Hi {sender_name},\n\n"
            f"Thank you for contacting Invoice Detective. We have received your {form_label}.\n\n"
            f"Reference ID: #{enquiry_id}\n"
            f"Form Type: {form_label}\n"
            f"Subject: {safe_subject}\n"
            f"Submitted At: {timestamp_str}\n\n"
            "Our team will review your enquiry and follow up via email.\n"
            "Note: For your protection, please do not reply with passwords, OTPs, payment card details, or confidential invoice files."
        ),
        html_body=(
            "<div style=\"font-family:Segoe UI,Arial,sans-serif;max-width:600px;color:#0f172a;line-height:1.6\">"
            f"<h2 style=\"margin:0 0 12px;color:#065f46\">{escape(form_label)} Confirmation</h2>"
            f"<p>Hi {escape(sender_name)},</p>"
            f"<p>Thank you for reaching out to Invoice Detective. Your <strong>{escape(form_label)}</strong> has been logged.</p>"
            "<table style=\"border-collapse:collapse;width:100%;font-size:14px;background:#f8fafc;border:1px solid #e2e8f0\">"
            f"<tr><td style=\"padding:8px 12px;color:#475569\">Reference ID</td><td style=\"padding:8px 12px\"><strong>#{enquiry_id}</strong></td></tr>"
            f"<tr><td style=\"padding:8px 12px;color:#475569\">Form Type</td><td style=\"padding:8px 12px\">{escape(form_label)}</td></tr>"
            f"<tr><td style=\"padding:8px 12px;color:#475569\">Subject</td><td style=\"padding:8px 12px\">{escape(safe_subject)}</td></tr>"
            f"<tr><td style=\"padding:8px 12px;color:#475569\">Submitted At</td><td style=\"padding:8px 12px\">{escape(timestamp_str)}</td></tr>"
            "</table>"
            "<p style=\"margin-top:14px\">We will review your request and follow up by email.</p>"
            "<p style=\"font-size:12px;color:#64748b\">Security reminder: never send passwords, OTPs, payment details, or uploaded invoices by email.</p>"
            "</div>"
        ),
        sender_kind="support",
        user_id=user_id,
        workspace_id=workspace_id,
    )

    detail_lines = [
        f"Form Type: {form_label} ({form_type})",
        f"Reference ID: #{enquiry_id}",
        f"Submitter Name: {sender_name}",
        f"Submitter Email: {sender_email}",
    ]
    if company:
        detail_lines.append(f"Company / Workspace: {company}")
    if plan_interest:
        detail_lines.append(f"Plan Interest: {plan_interest}")
    if monthly_invoice_volume:
        detail_lines.append(f"Estimated Monthly Invoices: {monthly_invoice_volume}")
    if workspace_id:
        detail_lines.append(f"Workspace ID: #{workspace_id}")
    detail_lines.extend([
        f"Subject: {safe_subject}",
        f"Submitted At: {timestamp_str}",
        "",
        "Message:",
        safe_message,
        "",
        f"Secure Dashboard Reference: {admin_dashboard_url}",
    ])

    optional_rows = ""
    if company:
        optional_rows += f"<tr><td style=\"padding:6px 10px;color:#475569\">Company</td><td style=\"padding:6px 10px\">{escape(company)}</td></tr>"
    if plan_interest:
        optional_rows += f"<tr><td style=\"padding:6px 10px;color:#475569\">Plan Interest</td><td style=\"padding:6px 10px\">{escape(plan_interest)}</td></tr>"
    if monthly_invoice_volume:
        optional_rows += f"<tr><td style=\"padding:6px 10px;color:#475569\">Monthly Volume</td><td style=\"padding:6px 10px\">{escape(monthly_invoice_volume)}</td></tr>"
    if workspace_id:
        optional_rows += f"<tr><td style=\"padding:6px 10px;color:#475569\">Workspace ID</td><td style=\"padding:6px 10px\">#{workspace_id}</td></tr>"

    admin_log = notify_business_owner(
        db,
        template_name="business_contact_enquiry",
        subject=f"[Invoice Detective · {form_label}] #{enquiry_id}: {safe_subject}",
        text_body="\n".join(detail_lines),
        html_body=(
            "<div style=\"font-family:Segoe UI,Arial,sans-serif;max-width:620px;color:#0f172a;line-height:1.6\">"
            f"<h2 style=\"margin:0 0 12px;color:#065f46\">New {escape(form_label)} (#{enquiry_id})</h2>"
            "<table style=\"border-collapse:collapse;width:100%;font-size:14px;border:1px solid #e2e8f0\">"
            f"<tr><td style=\"padding:6px 10px;color:#475569\">Form Type</td><td style=\"padding:6px 10px\"><strong>{escape(form_label)}</strong></td></tr>"
            f"<tr><td style=\"padding:6px 10px;color:#475569\">Name</td><td style=\"padding:6px 10px\">{escape(sender_name)}</td></tr>"
            f"<tr><td style=\"padding:6px 10px;color:#475569\">User Email</td><td style=\"padding:6px 10px\"><a href=\"mailto:{escape(sender_email)}\">{escape(sender_email)}</a></td></tr>"
            f"{optional_rows}"
            f"<tr><td style=\"padding:6px 10px;color:#475569\">Subject</td><td style=\"padding:6px 10px\">{escape(safe_subject)}</td></tr>"
            f"<tr><td style=\"padding:6px 10px;color:#475569\">Submitted At</td><td style=\"padding:6px 10px\">{escape(timestamp_str)}</td></tr>"
            "</table>"
            "<div style=\"margin-top:14px;padding:12px;background:#f8fafc;border-left:3px solid #10b981;white-space:pre-wrap\">"
            f"{escape(safe_message)}"
            "</div>"
            f"<p style=\"margin-top:14px\"><a href=\"{escape(admin_dashboard_url)}\">Open Owner Admin Dashboard Reference</a></p>"
            "</div>"
        ),
        reply_to=sender_email,
        user_id=user_id,
        workspace_id=workspace_id,
    )

    return {
        "customer_status": customer_log.status,
        "admin_status": admin_log.status if admin_log else "skipped",
        "admin_recipient": settings.admin_notify_email or None,
    }


def send_billing_event_emails(
    db: Session,
    *,
    customer_email: str,
    workspace_name: str,
    event_kind: str,
    plan_label: str,
    amount_inr: str,
    reference_id: str,
    workspace_id: int,
    user_id: int | None = None,
) -> None:
    subjects = {
        "payment_succeeded": f"Invoice Detective — Payment confirmed ({amount_inr})",
        "payment_failed": f"Invoice Detective — Payment failed ({plan_label})",
        "subscription_cancelled": f"Invoice Detective — Subscription cancelled ({plan_label})",
        "refund_processed": f"Invoice Detective — Refund processed ({amount_inr})",
    }
    subject = subjects.get(event_kind, f"Invoice Detective — Billing update ({plan_label})")
    dashboard_url = f"{settings.FRONTEND_BASE_URL.rstrip('/')}/#billing"
    send_transactional_email(
        db,
        recipient_email=customer_email,
        template_name=f"billing_{event_kind}",
        subject=subject,
        text_body=(
            f"Workspace: {workspace_name}\n"
            f"Plan: {plan_label}\n"
            f"Amount: {amount_inr}\n"
            f"Reference: {reference_id}\n\n"
            f"View billing history securely in your dashboard: {dashboard_url}"
        ),
        sender_kind="billing",
        user_id=user_id,
        workspace_id=workspace_id,
    )
    notify_business_owner(
        db,
        template_name=f"business_billing_{event_kind}",
        subject=f"[Invoice Detective Billing] {event_kind.replace('_', ' ')} — {workspace_name}",
        text_body=(
            f"Customer: {customer_email}\n"
            f"Workspace: {workspace_name}\n"
            f"Event: {event_kind}\n"
            f"Plan: {plan_label}\n"
            f"Amount: {amount_inr}\n"
            f"Reference: {reference_id}"
        ),
        reply_to=customer_email,
        user_id=user_id,
        workspace_id=workspace_id,
    )
