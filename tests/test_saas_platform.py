import hashlib
import hmac
import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import settings
from app.database import Base, get_db
from app.main import app
from app.models import (
    AuditLog,
    EmailLog,
    EmailVerificationToken,
    PasswordResetToken,
    PaymentOrder,
    User,
    WorkspaceMembership,
    WorkspaceSubscription,
)
from app.security import create_session_token, hash_session_token, require_loopback_auth_request
from app.services.rate_limit import reset_rate_limits


@pytest.fixture
def saas_env(tmp_path, monkeypatch):
    reset_rate_limits()
    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=test_engine)
    SessionMaker = sessionmaker(bind=test_engine)
    upload_dir = tmp_path / "uploads"
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(upload_dir))
    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "console")
    monkeypatch.setattr(settings, "ADMIN_EMAIL", "")
    monkeypatch.setattr(settings, "BUSINESS_NOTIFY_EMAIL", "owner-notify@invoicedetective.test")
    monkeypatch.setattr(settings, "RAZORPAY_MODE", "test")
    monkeypatch.setattr(settings, "RAZORPAY_LIVE_APPROVED", False)
    monkeypatch.setattr(settings, "RAZORPAY_KEY_ID", "rzp_test_key123")
    monkeypatch.setattr(settings, "RAZORPAY_KEY_SECRET", "rzp_test_secret_abc")
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", "whsec_test_xyz")
    monkeypatch.setattr(settings, "PLATFORM_ADMIN_EMAILS", "platform-owner@invoicedetective.test")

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


def test_email_verification_and_password_reset_flow(saas_env):
    client, SessionMaker = saas_env
    reg = client.post(
        "/api/auth/register",
        json={
            "email": "customer@example.test",
            "password": "StrongPassword2026!",
            "workspace_name": "Customer Alpha",
        },
    )
    assert reg.status_code == 201, reg.text
    token = reg.json()["access_token"]
    assert reg.json()["user"]["email_verified"] is False
    assert reg.json()["workspace"]["plan_code"] == "free"

    # Verify welcome + business registration emails were logged
    with SessionMaker() as db:
        logs = db.query(EmailLog).all()
        templates = {entry.template_name for entry in logs}
        assert "welcome_verification" in templates
        assert "business_new_registration" in templates

        user = db.query(User).filter(User.email == "customer@example.test").first()
        verify_raw = create_session_token()
        db.add(EmailVerificationToken(
            user_id=user.id,
            token_hash=hash_session_token(verify_raw),
            expires_at=user.created_at.replace(year=user.created_at.year + 1),
        ))
        reset_raw = create_session_token()
        db.add(PasswordResetToken(
            user_id=user.id,
            token_hash=hash_session_token(reset_raw),
            expires_at=user.created_at.replace(year=user.created_at.year + 1),
        ))
        db.commit()

    verify_resp = client.post("/api/auth/verify-email", json={"token": verify_raw})
    assert verify_resp.status_code == 200
    assert verify_resp.json()["verified"] is True

    me_resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_resp.status_code == 200
    assert me_resp.json()["user"]["email_verified"] is True

    # Forgot password returns generic success even for unknown email
    forgot_unknown = client.post("/api/auth/forgot-password", json={"email": "nobody@example.test"})
    assert forgot_unknown.status_code == 200

    # Reset password revokes prior session
    reset_resp = client.post(
        "/api/auth/reset-password",
        json={"token": reset_raw, "new_password": "UpdatedPassword2026!"},
    )
    assert reset_resp.status_code == 200
    old_session = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert old_session.status_code == 401

    login_new = client.post(
        "/api/auth/login",
        json={"email": "customer@example.test", "password": "UpdatedPassword2026!"},
    )
    assert login_new.status_code == 200


def test_contact_enquiry_persists_and_logs_emails(saas_env):
    client, SessionMaker = saas_env
    resp = client.post(
        "/api/contact",
        json={
            "name": "Aarav Mehta",
            "email": "aarav@acme.in",
            "company": "Acme Logistics",
            "category": "sales",
            "subject": "Question on Finance Team INR plan",
            "message": "We process around 800 vendor invoices per month and need PO matching.",
        },
    )
    assert resp.status_code == 201, resp.text
    with SessionMaker() as db:
        templates = {row.template_name for row in db.query(EmailLog).all()}
        assert "contact_confirmation" in templates
        assert "business_contact_enquiry" in templates


def test_razorpay_inr_order_verification_webhooks_and_idempotency(saas_env, monkeypatch):
    client, SessionMaker = saas_env
    reg = client.post(
        "/api/auth/register",
        json={
            "email": "buyer@example.test",
            "password": "StrongPassword2026!",
            "workspace_name": "Buyer Org",
        },
    )
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    plans_resp = client.get("/api/billing/plans")
    assert plans_resp.status_code == 200
    assert plans_resp.json()["currency"] == "INR"
    assert plans_resp.json()["billing_mode"] == "test"
    assert plans_resp.json()["live_payments_enabled"] is False
    plan_codes = [p["code"] for p in plans_resp.json()["plans"]]
    assert plan_codes == ["free", "starter", "finance_team", "business"]

    # Mock remote Razorpay order API
    monkeypatch.setattr(
        "app.routers.billing.create_razorpay_order_remote",
        lambda **kwargs: {"id": "order_test_999", "amount": kwargs["amount_paise"], "currency": "INR"},
    )
    order_resp = client.post(
        "/api/billing/orders",
        headers=headers,
        json={"plan_code": "starter", "billing_cycle": "monthly"},
    )
    assert order_resp.status_code == 201, order_resp.text
    assert order_resp.json()["amount_paise"] == 99900
    assert order_resp.json()["order_id"] == "order_test_999"
    assert "key_secret" not in order_resp.json()

    # Invalid signature must NOT activate plan
    bad_verify = client.post(
        "/api/billing/verify",
        headers=headers,
        json={
            "razorpay_order_id": "order_test_999",
            "razorpay_payment_id": "pay_test_111",
            "razorpay_signature": "0" * 64,
        },
    )
    assert bad_verify.status_code == 400
    sub_before = client.get("/api/billing/subscription", headers=headers).json()
    assert sub_before["subscription"]["plan_code"] == "free"

    # Valid HMAC signature activates Starter plan
    sig = hmac.new(
        b"rzp_test_secret_abc",
        b"order_test_999|pay_test_111",
        hashlib.sha256,
    ).hexdigest()
    good_verify = client.post(
        "/api/billing/verify",
        headers=headers,
        json={
            "razorpay_order_id": "order_test_999",
            "razorpay_payment_id": "pay_test_111",
            "razorpay_signature": sig,
        },
    )
    assert good_verify.status_code == 200, good_verify.text
    assert good_verify.json()["plan_code"] == "starter"

    sub_after = client.get("/api/billing/subscription", headers=headers).json()
    assert sub_after["subscription"]["plan_code"] == "starter"
    assert len(sub_after["transactions"]) == 1
    assert sub_after["transactions"][0]["amount_paise"] == 99900

    # Webhook signature verification + refund + duplicate idempotency
    refund_payload = json.dumps({
        "event": "refund.processed",
        "payload": {
            "refund": {
                "entity": {
                    "id": "rfnd_test_555",
                    "payment_id": "pay_test_111",
                    "amount": 99900,
                    "notes": "Customer requested refund",
                }
            }
        },
    }).encode("utf-8")

    bad_wh = client.post(
        "/api/billing/webhooks/razorpay",
        content=refund_payload,
        headers={"X-Razorpay-Signature": "invalid", "X-Razorpay-Event-Id": "evt_refund_1"},
    )
    assert bad_wh.status_code == 400

    wh_sig = hmac.new(b"whsec_test_xyz", refund_payload, hashlib.sha256).hexdigest()
    good_wh = client.post(
        "/api/billing/webhooks/razorpay",
        content=refund_payload,
        headers={"X-Razorpay-Signature": wh_sig, "X-Razorpay-Event-Id": "evt_refund_2"},
    )
    assert good_wh.status_code == 200
    assert good_wh.json()["status"] == "processed"

    dup_wh = client.post(
        "/api/billing/webhooks/razorpay",
        content=refund_payload,
        headers={"X-Razorpay-Signature": wh_sig, "X-Razorpay-Event-Id": "evt_refund_2"},
    )
    assert dup_wh.status_code == 200
    assert dup_wh.json()["status"] == "duplicate_ignored"

    sub_refunded = client.get("/api/billing/subscription", headers=headers).json()
    assert sub_refunded["subscription"]["plan_code"] == "free"
    assert sub_refunded["subscription"]["status"] == "refunded"
    assert len(sub_refunded["refunds"]) == 1


def test_owner_admin_authorization_and_rbac(saas_env):
    client, SessionMaker = saas_env
    user_reg = client.post(
        "/api/auth/register",
        json={
            "email": "ordinary@example.test",
            "password": "StrongPassword2026!",
            "workspace_name": "Ordinary Co",
        },
    )
    ordinary_headers = {"Authorization": f"Bearer {user_reg.json()['access_token']}"}
    assert client.get("/api/admin/overview", headers=ordinary_headers).status_code == 403
    assert client.get("/api/admin/customers", headers=ordinary_headers).status_code == 403
    assert client.get("/api/admin/payments", headers=ordinary_headers).status_code == 403

    # Downgrade ordinary user to viewer and confirm RBAC blocks PO creation
    with SessionMaker() as db:
        membership = (
            db.query(WorkspaceMembership)
            .join(User, User.id == WorkspaceMembership.user_id)
            .filter(User.email == "ordinary@example.test")
            .first()
        )
        membership.role = "viewer"
        db.commit()

    viewer_po = client.post(
        "/api/purchase-orders",
        headers=ordinary_headers,
        json={
            "po_number": "PO-VIEWER",
            "vendor_name": "Vendor",
            "currency": "INR",
            "order_date": "2026-11-01",
            "tax_rate": 18,
            "line_items": [{"description": "Item", "quantity": 1, "unit_price": 100}],
        },
    )
    assert viewer_po.status_code == 403

    # Platform admin access
    admin_reg = client.post(
        "/api/auth/register",
        json={
            "email": "platform-owner@invoicedetective.test",
            "password": "StrongPassword2026!",
            "workspace_name": "Owner HQ",
        },
    )
    assert admin_reg.status_code == 201
    assert admin_reg.json()["user"]["is_platform_admin"] is True
    admin_headers = {"Authorization": f"Bearer {admin_reg.json()['access_token']}"}

    overview = client.get("/api/admin/overview", headers=admin_headers)
    assert overview.status_code == 200
    assert overview.json()["total_users"] == 2
    assert overview.json()["total_workspaces"] == 2
    assert len(client.get("/api/admin/customers", headers=admin_headers).json()) == 2
    assert len(client.get("/api/admin/audit-logs", headers=admin_headers).json()) >= 2


def test_rate_limiting_returns_429_when_exceeded(saas_env, monkeypatch):
    client, _ = saas_env
    monkeypatch.setattr(settings, "RATE_LIMIT_CONTACT_PER_MINUTE", 2)
    base_payload = {
        "name": "Tester",
        "email": "tester@example.test",
        "category": "general",
        "message": "Testing rate limiter enforcement on public contact.",
    }
    assert client.post("/api/contact", json={**base_payload, "subject": "Rate limit check 1"}).status_code == 201
    assert client.post("/api/contact", json={**base_payload, "subject": "Rate limit check 2"}).status_code == 201
    third = client.post("/api/contact", json={**base_payload, "subject": "Rate limit check 3"})
    assert third.status_code == 429


def test_normalize_database_url_for_postgres_and_sqlite():
    from app.database import normalize_database_url

    assert (
        normalize_database_url('  "postgres://user:pass@ep-cool.neon.tech:5432/neondb?sslmode=require"  ')
        == "postgresql://user:pass@ep-cool.neon.tech:5432/neondb?sslmode=require"
    )
    assert (
        normalize_database_url("postgresql://user:pass@localhost:5432/db")
        == "postgresql://user:pass@localhost:5432/db"
    )
    assert normalize_database_url("sqlite:///./invoice_detective.db") == "sqlite:///./invoice_detective.db"


def test_0001_additive_non_sqlite_branch_skips_existing_workspace_index(tmp_path, saas_env):
    import importlib
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    from sqlalchemy import inspect as sa_inspect
    from app.database import upgrade_database

    client, _ = saas_env
    api_health = client.get("/api/health")
    assert api_health.status_code == 200
    assert api_health.json()["database"] == "sqlite"

    migration_0001 = importlib.import_module("migrations.versions.0001_additive_schema_baseline")
    db_path = tmp_path / "pg-branch-sim.db"
    test_engine = create_engine(f"sqlite:///{db_path}")
    try:
        # Step 1: full upgrade from empty DB to head twice cleanly
        upgrade_database(test_engine, backup_dir=tmp_path / "backups")
        upgrade_database(test_engine, backup_dir=tmp_path / "backups")

        # Step 2: invoke 0001_additive non-SQLite branch against a schema where
        # Base.metadata.create_all already created ix_invoices_workspace_id
        with test_engine.begin() as conn:
            original_name = conn.dialect.name
            conn.dialect.name = "postgresql"
            try:
                ctx = MigrationContext.configure(conn)
                with Operations.context(ctx):
                    migration_0001.upgrade()
            finally:
                conn.dialect.name = original_name

            index_names = {idx["name"] for idx in sa_inspect(conn).get_indexes("invoices")}
            assert "ix_invoices_workspace_id" in index_names
    finally:
        test_engine.dispose()


def _make_sample_pdf_bytes(text_body: str = "Invoice No: INV-SAAS-1\nTotal: INR 1180.00") -> bytes:
    import fitz

    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), text_body)
    data = doc.tobytes()
    doc.close()
    return data


def test_resend_uses_email_from_and_routes_support_reply_to(saas_env, monkeypatch):
    import httpx
    from app.services.email import send_transactional_email

    _, SessionMaker = saas_env
    captured_requests: list[dict] = []

    class FakeResp:
        def __init__(self, status_code: int, payload: dict, text: str = ""):
            self.status_code = status_code
            self._payload = payload
            self.text = text

        def json(self):
            return self._payload

    def fake_post(self, url, *, headers=None, json=None):
        captured_requests.append({"url": url, "headers": headers, "json": json})
        if len(captured_requests) == 1:
            return FakeResp(200, {"id": "re_msg_123"})
        return FakeResp(403, {}, f"Forbidden token {settings.RESEND_API_KEY}")

    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "resend")
    monkeypatch.setattr(settings, "EMAIL_FROM", "noreply@invoiceaihub.com")
    monkeypatch.setattr(settings, "SUPPORT_EMAIL", "invoiceai85@gmail.com")
    monkeypatch.setattr(settings, "RESEND_API_KEY", "re_test_secret_12345")
    monkeypatch.setattr(httpx.Client, "post", fake_post)

    with SessionMaker() as db:
        ok_log = send_transactional_email(
            db,
            recipient_email="customer@example.test",
            template_name="support_confirmation",
            subject="Support confirmation",
            text_body="Ticket logged.",
            sender_kind="support",
        )
        assert ok_log.status == "sent"
        assert ok_log.provider_message_id == "re_msg_123"
        assert captured_requests[0]["json"]["from"] == "noreply@invoiceaihub.com"
        assert captured_requests[0]["json"]["reply_to"] == "invoiceai85@gmail.com"

        err_log = send_transactional_email(
            db,
            recipient_email="customer@example.test",
            template_name="support_confirmation_2",
            subject="Support failure redaction",
            text_body="Should fail safely.",
            sender_kind="support",
        )
        assert err_log.status == "failed"
        assert "re_test_secret_12345" not in (err_log.error_message or "")
        assert "[REDACTED_SECRET]" in (err_log.error_message or "")


def test_viewer_role_cannot_mutate_invoices_or_findings(saas_env):
    client, SessionMaker = saas_env
    reg = client.post(
        "/api/auth/register",
        json={
            "email": "viewer-test-owner@example.test",
            "password": "StrongPassword2026!",
            "workspace_name": "RBAC Workspace",
        },
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    upload = client.post(
        "/api/invoices/upload",
        headers=headers,
        files={"file": ("rbac.pdf", _make_sample_pdf_bytes("Vendor: Test Supply\nInvoice Number: INV-RBAC-1\nTotal: 500"), "application/pdf")},
    )
    assert upload.status_code == 200
    inv = upload.json()
    invoice_id = inv["id"]
    finding_id = inv["findings"][0]["id"] if inv.get("findings") else None

    with SessionMaker() as db:
        membership = (
            db.query(WorkspaceMembership)
            .join(User, User.id == WorkspaceMembership.user_id)
            .filter(User.email == "viewer-test-owner@example.test")
            .first()
        )
        membership.role = "viewer"
        db.commit()

    assert client.post(
        "/api/invoices/upload",
        headers=headers,
        files={"file": ("rbac2.pdf", _make_sample_pdf_bytes("Invoice Number: INV-RBAC-2"), "application/pdf")},
    ).status_code == 403
    assert client.patch(
        f"/api/invoices/{invoice_id}",
        headers=headers,
        json={"vendor_name": "Viewer Tamper"},
    ).status_code == 403
    assert client.post(
        f"/api/invoices/{invoice_id}/reanalyse",
        headers=headers,
    ).status_code == 403
    if finding_id is not None:
        assert client.post(
            f"/api/invoices/{invoice_id}/findings/{finding_id}/review",
            headers=headers,
            json={"review_status": "resolved"},
        ).status_code == 403


def test_privacy_endpoint_isolates_uploads_in_production(saas_env, monkeypatch):
    client, _ = saas_env
    reg1 = client.post(
        "/api/auth/register",
        json={
            "email": "tenant1@example.test",
            "password": "StrongPassword2026!",
            "workspace_name": "Tenant One",
        },
    )
    reg2 = client.post(
        "/api/auth/register",
        json={
            "email": "tenant2@example.test",
            "password": "StrongPassword2026!",
            "workspace_name": "Tenant Two",
        },
    )
    h1 = {"Authorization": f"Bearer {reg1.json()['access_token']}"}
    h2 = {"Authorization": f"Bearer {reg2.json()['access_token']}"}
    ws1_id = reg1.json()["workspace"]["id"]

    assert client.post(
        "/api/invoices/upload",
        headers=h1,
        files={"file": ("t1.pdf", _make_sample_pdf_bytes("Tenant 1 Inv A"), "application/pdf")},
    ).status_code == 200
    assert client.post(
        "/api/invoices/upload",
        headers=h2,
        files={"file": ("t2a.pdf", _make_sample_pdf_bytes("Tenant 2 Inv A"), "application/pdf")},
    ).status_code == 200
    assert client.post(
        "/api/invoices/upload",
        headers=h2,
        files={"file": ("t2b.pdf", _make_sample_pdf_bytes("Tenant 2 Inv B"), "application/pdf")},
    ).status_code == 200

    monkeypatch.setattr(settings, "APP_ENV", "production")
    privacy = client.get("/api/privacy", headers=h1)
    assert privacy.status_code == 200
    body = privacy.json()
    assert body["uploads"]["file_count"] == 1
    assert body["uploads"]["path"] == f"workspace-scoped storage (ws_{ws1_id})"
    assert body["reports"]["path"] == "managed reports storage"
    assert str(settings.UPLOAD_DIR) not in body["storage_location"]


def test_cors_origins_normalization_and_frontend_base_url_derivation():
    from app.config import Settings

    cfg = Settings(
        CORS_ORIGINS=' "https://invoice-detective-dash.vercel.app/" , *, http://localhost:5174/ ',
        FRONTEND_BASE_URL="https://invoiceaihub.com/",
    )
    origins = cfg.cors_origins_list
    assert "*" not in origins
    assert "https://invoice-detective-dash.vercel.app" in origins
    assert "http://localhost:5174" in origins
    assert "https://invoiceaihub.com" in origins
    assert "https://www.invoiceaihub.com" in origins
    assert len(origins) == len(set(origins))


def test_signup_workspace_logout_and_relogin_lifecycle(saas_env):
    client, SessionMaker = saas_env
    password = "ProdSignupTestPassword2026!"

    reg = client.post(
        "/api/auth/register",
        json={
            "email": "e2e-signup@example.test",
            "password": password,
            "workspace_name": "E2E Signup Workspace",
        },
    )
    assert reg.status_code == 201
    token_1 = reg.json()["access_token"]
    h1 = {"Authorization": f"Bearer {token_1}"}

    me = client.get("/api/auth/me", headers=h1)
    assert me.status_code == 200
    assert me.json()["workspace"]["name"] == "E2E Signup Workspace"

    logout_res = client.post("/api/auth/logout", headers=h1)
    assert logout_res.status_code == 200
    assert client.get("/api/auth/me", headers=h1).status_code == 401

    login_res = client.post(
        "/api/auth/login",
        json={"email": "e2e-signup@example.test", "password": password},
    )
    assert login_res.status_code == 200
    token_2 = login_res.json()["access_token"]
    assert token_2 != token_1

    dash = client.get("/api/dashboard", headers={"Authorization": f"Bearer {token_2}"})
    assert dash.status_code == 200
    assert dash.json()["total_invoices"] == 0

    with SessionMaker() as db:
        user = db.query(User).filter(User.email == "e2e-signup@example.test").first()
        assert user is not None
        assert user.password_hash.startswith("scrypt$")
        assert password not in user.password_hash
        for entry in db.query(AuditLog).all():
            assert password not in (entry.details or "")
        for email_row in db.query(EmailLog).all():
            assert password not in (email_row.subject or "")
            assert password not in (email_row.error_message or "")


def test_loopback_auth_guard_modes(monkeypatch):
    from types import SimpleNamespace
    from fastapi import HTTPException
    from app.security import require_loopback_auth_request

    monkeypatch.delenv("RENDER", raising=False)
    monkeypatch.delenv("RENDER_EXTERNAL_URL", raising=False)
    monkeypatch.setattr(settings, "HOST", "127.0.0.1")
    monkeypatch.setattr(settings, "APP_ENV", "development")
    monkeypatch.setattr(settings, "ALLOW_PUBLIC_AUTH", False)

    remote_request = SimpleNamespace(client=SimpleNamespace(host="203.0.113.15"))
    with pytest.raises(HTTPException) as exc_info:
        require_loopback_auth_request(remote_request)
    assert exc_info.value.status_code == 403
    assert exc_info.value.detail == "Authentication is limited to this machine."

    # Quoted / mixed-case APP_ENV=production or prod allows remote clients
    monkeypatch.setattr(settings, "APP_ENV", ' "Production" ')
    require_loopback_auth_request(remote_request)

    monkeypatch.setattr(settings, "APP_ENV", "prod")
    require_loopback_auth_request(remote_request)

    # Explicit ALLOW_PUBLIC_AUTH=True allows remote clients even in development
    monkeypatch.setattr(settings, "APP_ENV", "development")
    monkeypatch.setattr(settings, "ALLOW_PUBLIC_AUTH", True)
    require_loopback_auth_request(remote_request)

    # Render platform marker allows remote clients even if APP_ENV was omitted
    monkeypatch.setattr(settings, "ALLOW_PUBLIC_AUTH", False)
    monkeypatch.setenv("RENDER", "true")
    require_loopback_auth_request(remote_request)


def test_production_public_auth_register_verify_login_and_dashboard(tmp_path, monkeypatch):
    from app.routers import auth as auth_router_module

    reset_rate_limits()
    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=test_engine)
    SessionMaker = sessionmaker(bind=test_engine)

    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(settings, "ALLOW_PUBLIC_AUTH", False)
    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "console")
    monkeypatch.setattr(settings, "ADMIN_EMAIL", "")
    monkeypatch.setattr(settings, "BUSINESS_NOTIFY_EMAIL", "")
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path / "uploads"))

    captured_tokens: list[str] = []
    real_send_welcome = auth_router_module.send_welcome_and_verification

    def _recording_send_welcome(db, **kwargs):
        captured_tokens.append(kwargs["verification_token"])
        return real_send_welcome(db, **kwargs)

    monkeypatch.setattr(auth_router_module, "send_welcome_and_verification", _recording_send_welcome)

    def override_get_db():
        db = SessionMaker()
        try:
            yield db
        finally:
            db.close()

    # Deliberately do NOT override require_loopback_auth_request so production guard executes.
    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)
    try:
        password = "ProdAuthTestPass2026!"
        reg1 = client.post(
            "/api/auth/register",
            json={
                "email": "prod-user1@example.test",
                "password": password,
                "workspace_name": "Prod WS One",
            },
        )
        assert reg1.status_code == 201
        assert reg1.json()["user"]["email_verified"] is False
        assert len(captured_tokens) == 1

        verify_res = client.post(
            "/api/auth/verify-email",
            json={"token": captured_tokens[0]},
        )
        assert verify_res.status_code == 200
        assert verify_res.json()["verified"] is True

        # Protected dashboard rejects unauthenticated requests
        assert client.get("/api/dashboard").status_code == 401

        login_res = client.post(
            "/api/auth/login",
            json={"email": "prod-user1@example.test", "password": password},
        )
        assert login_res.status_code == 200
        assert login_res.json()["user"]["email_verified"] is True
        h1 = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

        dash1 = client.get("/api/dashboard", headers=h1)
        assert dash1.status_code == 200
        assert dash1.json()["total_invoices"] == 0

        up1 = client.post(
            "/api/invoices/upload",
            headers=h1,
            files={"file": ("ws1.pdf", _make_sample_pdf_bytes("WS1 Inv"), "application/pdf")},
        )
        assert up1.status_code == 200
        ws1_inv_id = up1.json()["id"]

        reg2 = client.post(
            "/api/auth/register",
            json={
                "email": "prod-user2@example.test",
                "password": password,
                "workspace_name": "Prod WS Two",
            },
        )
        assert reg2.status_code == 201
        h2 = {"Authorization": f"Bearer {reg2.json()['access_token']}"}
        assert client.get("/api/dashboard", headers=h2).json()["total_invoices"] == 0
        assert client.get(f"/api/invoices/{ws1_inv_id}", headers=h2).status_code == 404
    finally:
        client.close()
        app.dependency_overrides.pop(get_db, None)
        Base.metadata.drop_all(bind=test_engine)
        test_engine.dispose()
        reset_rate_limits()


def test_delete_workspace_cascades_cleanly_under_foreign_keys(tmp_path, monkeypatch):
    from sqlalchemy import event

    reset_rate_limits()
    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(test_engine, "connect")
    def _enable_fk(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=test_engine)
    SessionMaker = sessionmaker(bind=test_engine)

    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "console")
    monkeypatch.setattr(settings, "ADMIN_EMAIL", "")
    monkeypatch.setattr(settings, "BUSINESS_NOTIFY_EMAIL", "")
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path / "uploads"))

    def override_get_db():
        db = SessionMaker()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)
    try:
        reg = client.post(
            "/api/auth/register",
            json={
                "email": "fk-delete-owner@example.test",
                "password": "StrongPassword2026!",
                "workspace_name": "FK Cascade Workspace",
            },
        )
        assert reg.status_code == 201
        headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

        pdf1 = _make_sample_pdf_bytes("Vendor: Acme\nInvoice Number: INV-DEL-1\nSubtotal: 100\nTax: 18\nTotal: 130")
        pdf2 = _make_sample_pdf_bytes("Vendor: Acme\nInvoice Number: INV-DEL-1\nNote: Copy\nSubtotal: 100\nTax: 18\nTotal: 118")
        assert client.post("/api/invoices/upload", headers=headers, files={"file": ("d1.pdf", pdf1, "application/pdf")}).status_code == 200
        assert client.post("/api/invoices/upload", headers=headers, files={"file": ("d1.pdf", pdf1, "application/pdf")}).status_code == 409
        assert client.post("/api/invoices/upload", headers=headers, files={"file": ("d2.pdf", pdf2, "application/pdf")}).status_code == 200

        assert client.post(
            "/api/purchase-orders",
            headers=headers,
            json={
                "po_number": "PO-DEL-1",
                "vendor_name": "Acme",
                "currency": "INR",
                "order_date": "2026-12-01",
                "tax_rate": 18,
                "line_items": [{"description": "Service", "quantity": 1, "unit_price": 100}],
            },
        ).status_code == 201

        del_res = client.request(
            "DELETE",
            "/api/workspace",
            headers=headers,
            json={"confirm_workspace_name": "FK Cascade Workspace"},
        )
        assert del_res.status_code == 200
        assert del_res.json()["deleted"] is True
        assert client.get("/api/auth/me", headers=headers).status_code == 401

        with SessionMaker() as db:
            deleted_log = db.query(AuditLog).filter(AuditLog.action == "workspace_deleted").first()
            assert deleted_log is not None
            assert deleted_log.workspace_id is None
    finally:
        client.close()
        app.dependency_overrides.pop(get_db, None)
        Base.metadata.drop_all(bind=test_engine)
        test_engine.dispose()
        reset_rate_limits()
