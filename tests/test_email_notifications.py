import ssl
import time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import settings
from app.database import Base, get_db
from app.main import app
from app.models import AuditLog, EmailLog
from app.security import require_loopback_auth_request
from app.services.email import send_transactional_email, validate_email_configuration_on_startup
from app.services.rate_limit import reset_rate_limits


class FakeSMTPServer:
    sent_messages = []
    starttls_calls = 0
    starttls_contexts = []
    login_calls = []

    def __init__(self, host, port, timeout=15):
        self.host = host
        self.port = port
        self.timeout = timeout

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def ehlo(self):
        return (250, b"ok")

    def starttls(self, context=None):
        FakeSMTPServer.starttls_calls += 1
        FakeSMTPServer.starttls_contexts.append(context)
        return (220, b"ready")

    def login(self, user, password):
        FakeSMTPServer.login_calls.append((self.host, self.port, user, password))
        return (235, b"ok")

    def send_message(self, msg):
        FakeSMTPServer.sent_messages.append(msg)
        return {}


@pytest.fixture
def gmail_smtp_env(monkeypatch):
    reset_rate_limits()
    FakeSMTPServer.sent_messages = []
    FakeSMTPServer.starttls_calls = 0
    FakeSMTPServer.starttls_contexts = []
    FakeSMTPServer.login_calls = []

    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=test_engine)
    SessionMaker = sessionmaker(bind=test_engine)

    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "smtp")
    monkeypatch.setattr(settings, "SMTP_HOST", "smtp.gmail.com")
    monkeypatch.setattr(settings, "SMTP_PORT", 587)
    monkeypatch.setattr(settings, "SMTP_SECURE", False)
    monkeypatch.setattr(settings, "SMTP_USE_TLS", True)
    monkeypatch.setattr(settings, "SMTP_USER", "invoiceai85@gmail.com")
    monkeypatch.setattr(settings, "SMTP_PASSWORD", "test_app_pwd_only")
    monkeypatch.setattr(settings, "EMAIL_FROM", "invoiceai85@gmail.com")
    monkeypatch.setattr(settings, "ADMIN_EMAIL", "invoiceai85@gmail.com")
    monkeypatch.setattr(settings, "BUSINESS_NOTIFY_EMAIL", "invoiceai85@gmail.com")
    monkeypatch.setattr(settings, "SUPPORT_EMAIL", "invoiceai85@gmail.com")
    monkeypatch.setattr("app.services.email.smtplib.SMTP", FakeSMTPServer)

    def override_get_db():
        db = SessionMaker()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[require_loopback_auth_request] = lambda: None
    client = TestClient(app)
    try:
        yield client, SessionMaker
    finally:
        client.close()
        app.dependency_overrides.pop(get_db, None)
        app.dependency_overrides.pop(require_loopback_auth_request, None)
        Base.metadata.drop_all(bind=test_engine)
        test_engine.dispose()
        reset_rate_limits()


@pytest.mark.parametrize(
    ("category", "expected_label"),
    [
        ("contact", "Contact Form"),
        ("demo_request", "Demo Request"),
        ("pricing_enquiry", "Pricing Enquiry"),
    ],
)
def test_public_forms_send_admin_and_customer_emails_via_gmail_smtp(gmail_smtp_env, category, expected_label):
    client, SessionMaker = gmail_smtp_env
    started_ms = int(time.time() * 1000) - 5000

    res = client.post(
        "/api/contact",
        json={
            "name": "Ananya Verma",
            "email": "ananya@clientcorp.in",
            "company": "ClientCorp Pvt Ltd",
            "category": category,
            "subject": f"{expected_label} inquiry",
            "message": "We process 320 GST invoices monthly and want audit automation.",
            "plan_interest": "finance_team",
            "monthly_invoice_volume": "250-1500",
            "website": "",
            "form_started_at": started_ms,
        },
    )
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["email_delivery"] == {"customer_status": "sent", "admin_status": "sent"}
    assert "delivered" in body["message"].lower()

    assert FakeSMTPServer.starttls_calls == 2
    assert all(isinstance(ctx, ssl.SSLContext) for ctx in FakeSMTPServer.starttls_contexts)
    assert len(FakeSMTPServer.login_calls) == 2
    assert FakeSMTPServer.login_calls[0] == ("smtp.gmail.com", 587, "invoiceai85@gmail.com", "test_app_pwd_only")
    assert len(FakeSMTPServer.sent_messages) == 2

    customer_msg, admin_msg = FakeSMTPServer.sent_messages
    assert customer_msg["To"] == "ananya@clientcorp.in"
    assert customer_msg["From"] == "invoiceai85@gmail.com"
    assert expected_label in customer_msg["Subject"]
    assert not customer_msg.is_multipart() or all(
        part.get_content_disposition() != "attachment" for part in customer_msg.walk()
    )

    assert admin_msg["To"] == "invoiceai85@gmail.com"
    assert admin_msg["From"] == "invoiceai85@gmail.com"
    assert admin_msg["Reply-To"] == "ananya@clientcorp.in"
    assert expected_label in admin_msg["Subject"]

    admin_text = admin_msg.get_body(preferencelist=("plain",)).get_content()
    assert expected_label in admin_text
    assert "ananya@clientcorp.in" in admin_text
    assert "ClientCorp Pvt Ltd" in admin_text
    assert "IST (" in admin_text
    assert "/#admin" in admin_text

    with SessionMaker() as db:
        logs = db.query(EmailLog).order_by(EmailLog.id).all()
        assert len(logs) == 2
        assert all(row.status == "sent" and row.provider == "smtp" for row in logs)


def test_registration_and_workspace_support_send_gmail_notifications(gmail_smtp_env):
    client, SessionMaker = gmail_smtp_env

    reg = client.post(
        "/api/auth/register",
        json={
            "email": "founder@newclient.in",
            "password": "VeryStrongPassword2026!",
            "workspace_name": "NewClient Finance",
        },
    )
    assert reg.status_code == 201, reg.text
    token = reg.json()["access_token"]

    assert len(FakeSMTPServer.sent_messages) == 2
    welcome_msg, admin_reg_msg = FakeSMTPServer.sent_messages
    assert welcome_msg["To"] == "founder@newclient.in"
    assert admin_reg_msg["To"] == "invoiceai85@gmail.com"
    assert admin_reg_msg["Reply-To"] == "founder@newclient.in"

    welcome_text = welcome_msg.get_body(preferencelist=("plain",)).get_content()
    admin_reg_text = admin_reg_msg.get_body(preferencelist=("plain",)).get_content()
    assert "VeryStrongPassword2026!" not in welcome_text
    assert "VeryStrongPassword2026!" not in admin_reg_text
    assert "NewClient Finance" in admin_reg_text

    FakeSMTPServer.sent_messages.clear()

    support = client.post(
        "/api/support",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "name": "Founder User",
            "email": "founder@newclient.in",
            "category": "support",
            "subject": "Need PO reconciliation rule clarification",
            "message": "Please explain tolerance thresholds for tax rounding discrepancies.",
            "form_started_at": int(time.time() * 1000) - 4000,
        },
    )
    assert support.status_code == 201, support.text
    assert support.json()["email_delivery"] == {"customer_status": "sent", "admin_status": "sent"}
    assert len(FakeSMTPServer.sent_messages) == 2
    assert FakeSMTPServer.sent_messages[1]["To"] == "invoiceai85@gmail.com"
    assert "Support Request" in FakeSMTPServer.sent_messages[1]["Subject"]


def test_spam_protection_validation_and_sensitive_redaction(gmail_smtp_env):
    client, SessionMaker = gmail_smtp_env
    started_ms = int(time.time() * 1000) - 5000

    # 1. Honeypot blocks bot and sends 0 emails
    spam = client.post(
        "/api/contact",
        json={
            "name": "Bot User",
            "email": "bot@spam.example",
            "category": "contact",
            "subject": "Buy cheap links",
            "message": "Automated spam message submission test.",
            "website": "https://spam.example",
            "form_started_at": started_ms,
        },
    )
    assert spam.status_code == 400
    assert len(FakeSMTPServer.sent_messages) == 0

    with SessionMaker() as db:
        blocked = db.query(AuditLog).filter(AuditLog.action == "contact_spam_blocked").first()
        assert blocked is not None

    # 2. Fast submission timing rejected
    too_fast = client.post(
        "/api/contact",
        json={
            "name": "Fast Bot",
            "email": "fast@bot.example",
            "category": "contact",
            "subject": "Instant submit",
            "message": "Submitted faster than human typing speed.",
            "form_started_at": int(time.time() * 1000) - 200,
        },
    )
    assert too_fast.status_code == 400

    # 3. Excessive links rejected at validation layer
    link_spam = client.post(
        "/api/contact",
        json={
            "name": "Link Spammer",
            "email": "links@example.com",
            "category": "contact",
            "subject": "Too many URLs",
            "message": " ".join(f"https://example.com/{i}" for i in range(6)),
        },
    )
    assert link_spam.status_code == 422

    # 4. Header injection rejected
    header_inject = client.post(
        "/api/contact",
        json={
            "name": "Bad\r\nName",
            "email": "valid@example.com",
            "category": "contact",
            "subject": "Normal subject",
            "message": "Valid message length cleanly over ten chars.",
        },
    )
    assert header_inject.status_code == 422

    # 5. Sensitive card numbers & Bearer tokens scrubbed from admin preview, duplicate throttled
    ok = client.post(
        "/api/contact",
        json={
            "name": "Priya Nair",
            "email": "priya@example.in",
            "category": "contact",
            "subject": "Billing check",
            "message": "My card 4111 2222 3333 4444 and Bearer secretTokenValue99 had an error.",
            "form_started_at": started_ms,
        },
    )
    assert ok.status_code == 201
    admin_body = FakeSMTPServer.sent_messages[1].get_body(preferencelist=("plain",)).get_content()
    assert "4111 2222 3333 4444" not in admin_body
    assert "secretTokenValue99" not in admin_body
    assert "[REDACTED_NUMBER" in admin_body

    # Duplicate exact submission within 120s returns 429
    dupe = client.post(
        "/api/contact",
        json={
            "name": "Priya Nair",
            "email": "priya@example.in",
            "category": "contact",
            "subject": "Billing check",
            "message": "Repeating exact same request immediately.",
            "form_started_at": started_ms,
        },
    )
    assert dupe.status_code == 429


def test_missing_smtp_password_logs_clean_failure_without_crashing_endpoint(gmail_smtp_env, monkeypatch):
    client, SessionMaker = gmail_smtp_env
    monkeypatch.setattr(settings, "SMTP_PASSWORD", "")

    res = client.post(
        "/api/contact",
        json={
            "name": "Karan Singh",
            "email": "karan@example.in",
            "category": "demo_request",
            "subject": "Demo inquiry",
            "message": "Checking error handling when SMTP password is empty.",
            "form_started_at": int(time.time() * 1000) - 5000,
        },
    )
    assert res.status_code == 201
    assert res.json()["email_delivery"] == {"customer_status": "failed", "admin_status": "failed"}
    assert "pending smtp" in res.json()["message"].lower()

    with SessionMaker() as db:
        logs = db.query(EmailLog).all()
        assert len(logs) == 2
        assert all(row.status == "failed" and "SMTP_PASSWORD" in (row.error_message or "") for row in logs)


def test_startup_validation_and_duplicate_email_prevention(gmail_smtp_env, monkeypatch):
    _, SessionMaker = gmail_smtp_env

    ready_status = validate_email_configuration_on_startup()
    assert ready_status["provider"] == "smtp"
    assert ready_status["ready"] is True
    assert ready_status["missing_fields"] == []
    assert "test_app_pwd_only" not in str(ready_status)

    monkeypatch.setattr(settings, "SMTP_PASSWORD", "")
    missing_status = validate_email_configuration_on_startup()
    assert missing_status["ready"] is False
    assert missing_status["missing_fields"] == ["SMTP_PASSWORD"]

    monkeypatch.setattr(settings, "SMTP_PASSWORD", "test_app_pwd_only")
    with SessionMaker() as db:
        first = send_transactional_email(
            db,
            recipient_email="invoiceai85@gmail.com",
            template_name="business_contact_enquiry",
            subject="Duplicate notification prevention check",
            text_body="First attempt body",
        )
        db.commit()
        assert first.status == "sent"

        second = send_transactional_email(
            db,
            recipient_email="invoiceai85@gmail.com",
            template_name="business_contact_enquiry",
            subject="Duplicate notification prevention check",
            text_body="Second immediate retry",
        )
        db.commit()
        assert second.status == "deduplicated"
        assert len(FakeSMTPServer.sent_messages) == 1


def test_smtp_secret_scrubbing_and_subject_redaction(gmail_smtp_env, monkeypatch):
    client, SessionMaker = gmail_smtp_env

    # Subject sensitive pattern redaction
    started_ms = int(time.time() * 1000) - 5000
    res = client.post(
        "/api/contact",
        json={
            "name": "Ravi Shah",
            "email": "ravi@example.in",
            "category": "contact",
            "subject": "Help with otp=998877 issue",
            "message": "Testing that OTP values inside subject lines are scrubbed cleanly.",
            "form_started_at": started_ms,
        },
    )
    assert res.status_code == 201
    assert "998877" not in FakeSMTPServer.sent_messages[1]["Subject"]

    # SMTP error echoing secret must not persist literal secret into EmailLog.error_message
    class FailingSMTP(FakeSMTPServer):
        def login(self, user, password):
            raise RuntimeError(f"535 Authentication failed for {password}")

    monkeypatch.setattr("app.services.email.smtplib.SMTP", FailingSMTP)
    with SessionMaker() as db:
        failed = send_transactional_email(
            db,
            recipient_email="invoiceai85@gmail.com",
            template_name="smtp_error_test",
            subject="Error scrubbing check",
            text_body="Body text",
        )
        db.commit()
        assert failed.status == "failed"
        assert "test_app_pwd_only" not in (failed.error_message or "")
        assert "[REDACTED_SECRET]" in (failed.error_message or "")
