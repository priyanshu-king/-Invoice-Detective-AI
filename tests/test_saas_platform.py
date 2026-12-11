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
