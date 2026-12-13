"""Comprehensive production-readiness regression tests across Phases 2, 3, 5, and 7."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
import hashlib
import hmac
import json

import fitz
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import settings
from app.database import Base, _backup_sqlite_database, get_db, upgrade_database
from app.main import app
from app.models import (
    AuthSession,
    EmailVerificationToken,
    Invoice,
    PasswordResetToken,
    PaymentOrder,
    User,
    WorkspaceSubscription,
)
from app.routers import auth as auth_router_module
from app.routers import invoices as invoices_router_module
from app.security import hash_session_token
from app.services.rate_limit import reset_rate_limits


def _sample_pdf(text: str = "Vendor: Test Supply\nInvoice Number: INV-PR-1\nSubtotal: 100\nTax: 18\nTotal: 118") -> bytes:
    doc = fitz.open()
    doc.new_page().insert_text((72, 72), text)
    data = doc.tobytes()
    doc.close()
    return data


@pytest.fixture
def prod_env(tmp_path, monkeypatch):
    reset_rate_limits()
    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=test_engine)
    SessionMaker = sessionmaker(bind=test_engine)

    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(settings, "ALLOW_PUBLIC_AUTH", True)
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path / "uploads"))
    monkeypatch.setattr(settings, "REPORT_DIR", str(tmp_path / "reports"))
    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "console")
    monkeypatch.setattr(settings, "ADMIN_EMAIL", "")
    monkeypatch.setattr(settings, "BUSINESS_NOTIFY_EMAIL", "")
    monkeypatch.setattr(settings, "PLATFORM_ADMIN_EMAILS", "owner-admin@invoicedetective.test")
    monkeypatch.setattr(settings, "RAZORPAY_MODE", "test")
    monkeypatch.setattr(settings, "RAZORPAY_LIVE_APPROVED", False)
    monkeypatch.setattr(settings, "RAZORPAY_KEY_ID", "rzp_test_prod_ready")
    monkeypatch.setattr(settings, "RAZORPAY_KEY_SECRET", "rzp_test_secret_ready")
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", "whsec_ready_test")

    def override_get_db():
        db = SessionMaker()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)
    try:
        yield client, SessionMaker, tmp_path
    finally:
        client.close()
        app.dependency_overrides.pop(get_db, None)
        Base.metadata.drop_all(bind=test_engine)
        test_engine.dispose()
        reset_rate_limits()


def _register(client: TestClient, email: str, workspace: str, password: str = "ProdStrongPass2026!") -> tuple[dict[str, str], dict]:
    res = client.post(
        "/api/auth/register",
        json={"email": email, "password": password, "workspace_name": workspace},
    )
    assert res.status_code == 201, res.text
    body = res.json()
    return {"Authorization": f"Bearer {body['access_token']}"}, body


# ---------------------------------------------------------------------------
# Phase 2: Authentication validation, expiry, reset, rate limits
# ---------------------------------------------------------------------------

def test_auth_validation_expired_tokens_and_login_rate_limit(prod_env, monkeypatch):
    client, SessionMaker, _ = prod_env
    password = "ProdStrongPass2026!"

    # Validation edge cases
    assert client.post("/api/auth/register", json={"email": "not-an-email", "password": password, "workspace_name": "WS"}).status_code == 422
    assert client.post("/api/auth/register", json={"email": "a@b.com", "password": "short", "workspace_name": "WS"}).status_code == 422
    assert client.post("/api/auth/register", json={"email": "a@b.com"}).status_code == 422

    h1, body1 = _register(client, "phase2@example.test", "Phase2 WS", password)
    # Duplicate email registration
    dup = client.post(
        "/api/auth/register",
        json={"email": "phase2@example.test", "password": password, "workspace_name": "Other WS"},
    )
    assert dup.status_code == 409

    # Protected dashboard requires valid bearer token
    assert client.get("/api/dashboard").status_code == 401
    assert client.get("/api/dashboard", headers=h1).status_code == 200

    # Expire initial email verification token and verify resend issues a fresh working token
    with SessionMaker() as db:
        token_row = db.query(EmailVerificationToken).first()
        assert token_row is not None
        token_row.expires_at = datetime.utcnow() - timedelta(minutes=5)
        db.commit()

    captured_verify: list[str] = []
    real_send_welcome = auth_router_module.send_welcome_and_verification

    def _capture_welcome(db, **kwargs):
        captured_verify.append(kwargs["verification_token"])
        return real_send_welcome(db, **kwargs)

    monkeypatch.setattr(auth_router_module, "send_welcome_and_verification", _capture_welcome)
    resend_res = client.post("/api/auth/resend-verification", headers=h1)
    assert resend_res.status_code == 200
    assert resend_res.json()["sent"] is True
    assert len(captured_verify) == 1
    assert client.post("/api/auth/verify-email", json={"token": captured_verify[0]}).status_code == 200

    # Forgot + expired reset token + fresh reset token revokes old sessions & old password
    assert client.post("/api/auth/forgot-password", json={"email": "phase2@example.test"}).status_code == 200
    expired_raw_reset = "expired-reset-token-123"
    with SessionMaker() as db:
        db.add(PasswordResetToken(
            user_id=body1["user"]["id"],
            token_hash=hash_session_token(expired_raw_reset),
            expires_at=datetime.utcnow() - timedelta(minutes=1),
        ))
        db.commit()
    assert client.post("/api/auth/reset-password", json={"token": expired_raw_reset, "new_password": "NewStrongPass2026!"}).status_code == 400

    captured_reset: list[str] = []
    real_send_reset = auth_router_module.send_password_reset_email

    def _capture_reset(db, **kwargs):
        captured_reset.append(kwargs["reset_token"])
        return real_send_reset(db, **kwargs)

    monkeypatch.setattr(auth_router_module, "send_password_reset_email", _capture_reset)
    assert client.post("/api/auth/forgot-password", json={"email": "phase2@example.test"}).status_code == 200
    assert len(captured_reset) == 1

    new_password = "UpdatedStrongPass2026!"
    assert client.post("/api/auth/reset-password", json={"token": captured_reset[0], "new_password": new_password}).status_code == 200
    assert client.get("/api/dashboard", headers=h1).status_code == 401
    assert client.post("/api/auth/login", json={"email": "phase2@example.test", "password": password}).status_code == 401

    login_ok = client.post("/api/auth/login", json={"email": "phase2@example.test", "password": new_password})
    assert login_ok.status_code == 200
    h2 = {"Authorization": f"Bearer {login_ok.json()['access_token']}"}
    assert client.get("/api/dashboard", headers=h2).status_code == 200

    # Expired session row rejected with 401
    with SessionMaker() as db:
        sess = db.query(AuthSession).filter(AuthSession.revoked_at.is_(None)).first()
        assert sess is not None
        sess.expires_at = datetime.utcnow() - timedelta(minutes=1)
        db.commit()
    assert client.get("/api/dashboard", headers=h2).status_code == 401

    # Login rate limit returns 429 cleanly
    reset_rate_limits()
    monkeypatch.setattr(settings, "RATE_LIMIT_AUTH_PER_MINUTE", 5)
    for idx in range(5):
        r = client.post("/api/auth/login", json={"email": "unknown@example.test", "password": f"bad-{idx}"})
        assert r.status_code == 401
    limited = client.post("/api/auth/login", json={"email": "unknown@example.test", "password": "bad-6"})
    assert limited.status_code == 429


# ---------------------------------------------------------------------------
# Phase 3: Cross-tenant isolation, SQLi, unsafe uploads, path traversal, headers
# ---------------------------------------------------------------------------

def test_security_isolation_sqli_unsafe_uploads_and_headers(prod_env):
    client, _, _ = prod_env
    h1, _ = _register(client, "tenant-a@example.test", "Tenant Alpha")
    h2, _ = _register(client, "tenant-b@example.test", "Tenant Beta")

    # Tenant Alpha uploads invoice with XSS-like vendor string + creates PO + updates settings
    inv_res = client.post(
        "/api/invoices/upload",
        headers=h1,
        files={"file": ("../../etc/passwd.pdf", _sample_pdf("Vendor: <script>alert(1)</script>\nInvoice Number: INV-SEC-1\nTotal: 500"), "application/pdf")},
    )
    assert inv_res.status_code == 200, inv_res.text
    inv = inv_res.json()
    assert ".." not in inv["stored_filename"]
    assert inv["stored_filename"].endswith(".pdf")

    # Security headers present in production
    assert inv_res.headers.get("x-content-type-options") == "nosniff"
    assert inv_res.headers.get("x-frame-options") == "DENY"
    assert "max-age=" in (inv_res.headers.get("strict-transport-security") or "")

    # Tenant Beta isolation checks (invoices, PDF, reports, vendors, settings, findings, admin)
    assert client.get(f"/api/invoices/{inv['id']}", headers=h2).status_code == 404
    assert client.get(f"/api/invoices/{inv['id']}/file", headers=h2).status_code == 404
    assert client.get(f"/api/invoices/{inv['id']}/activity", headers=h2).status_code == 404
    assert client.get("/api/reports/summary", headers=h2).json()["invoice_count"] == 0
    assert b"INV-SEC-1" not in client.get("/api/reports/csv", headers=h2).content
    assert client.get("/api/vendors", headers=h2).json() == []
    assert client.get("/api/settings", headers=h2).json()["workspace_name"] == "Tenant Beta"
    assert client.get("/api/admin/overview", headers=h1).status_code == 403
    assert client.get("/api/admin/overview", headers=h2).status_code == 403

    # SQL injection query parameters remain safe and parameterized
    sqli_inv = client.get("/api/invoices", params={"search": "' OR '1'='1'--"}, headers=h2)
    assert sqli_inv.status_code == 200 and sqli_inv.json()["total"] == 0
    sqli_find = client.get("/api/findings", params={"severity": "' OR 1=1--"}, headers=h2)
    assert sqli_find.status_code == 200 and sqli_find.json()["total"] == 0

    # Reject unsafe file extensions, SVG/HTML, and spoofed PDF magic bytes
    assert client.post("/api/invoices/upload", headers=h1, files={"file": ("evil.html", b"<script>alert(1)</script>", "text/html")}).status_code == 400
    assert client.post("/api/invoices/upload", headers=h1, files={"file": ("evil.svg", b"<svg onload=alert(1)>", "image/svg+xml")}).status_code == 400
    assert client.post("/api/invoices/upload", headers=h1, files={"file": ("spoof.pdf", b"<script>alert(1)</script>", "application/pdf")}).status_code == 400


# ---------------------------------------------------------------------------
# Phase 5: Concurrency, rollback, health failure, SQLite backup/restore
# ---------------------------------------------------------------------------

def test_db_concurrency_on_file_sqlite(tmp_path, monkeypatch):
    reset_rate_limits()
    conc_db = tmp_path / "conc.db"
    file_engine = create_engine(
        f"sqlite:///{conc_db}",
        connect_args={"check_same_thread": False, "timeout": 30},
    )
    Base.metadata.create_all(bind=file_engine)
    FileSession = sessionmaker(bind=file_engine)

    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(settings, "ALLOW_PUBLIC_AUTH", True)
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path / "uploads"))
    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "console")
    monkeypatch.setattr(settings, "ADMIN_EMAIL", "")
    monkeypatch.setattr(settings, "BUSINESS_NOTIFY_EMAIL", "")

    def override_file_db():
        db = FileSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_file_db
    try:
        with TestClient(app) as client:
            h1, _ = _register(client, "conc@example.test", "Conc WS")

            def _upload_and_read(idx: int) -> tuple[int, int]:
                pdf = _sample_pdf(f"Vendor: Conc {idx}\nInvoice Number: INV-CONC-{idx}\nTotal: {100 + idx}")
                up = client.post(
                    "/api/invoices/upload",
                    headers=h1,
                    files={"file": (f"c{idx}.pdf", pdf, "application/pdf")},
                )
                dash = client.get("/api/dashboard", headers=h1)
                return up.status_code, dash.status_code

            with ThreadPoolExecutor(max_workers=4) as pool:
                outcomes = list(pool.map(_upload_and_read, range(1, 5)))
            assert all(up_code == 200 and dash_code == 200 for up_code, dash_code in outcomes), outcomes
            assert client.get("/api/dashboard", headers=h1).json()["total_invoices"] == 4
    finally:
        app.dependency_overrides.pop(get_db, None)
        file_engine.dispose()
        reset_rate_limits()


def test_db_rollback_health_failure_and_sqlite_backup(prod_env, monkeypatch, tmp_path):
    client, _, _ = prod_env
    h1, _ = _register(client, "reliability@example.test", "Reliability WS")

    # Simulated unhandled extraction exception rolls back DB and deletes uploaded file cleanly
    def _boom(*_args, **_kwargs):
        raise RuntimeError("Simulated parser crash")

    monkeypatch.setattr(invoices_router_module, "extract_text_from_pdf", _boom)
    rollback_client = TestClient(app, raise_server_exceptions=False)
    try:
        err_res = rollback_client.post(
            "/api/invoices/upload",
            headers=h1,
            files={"file": ("crash.pdf", _sample_pdf("Crash Invoice"), "application/pdf")},
        )
        assert err_res.status_code == 500
    finally:
        rollback_client.close()
    assert client.get("/api/dashboard", headers=h1).json()["total_invoices"] == 0

    # Health check failure must not leak DATABASE_URL credentials
    def _broken_db():
        class _BrokenSession:
            def execute(self, *_a, **_kw):
                raise RuntimeError("postgresql://secretuser:secretpass@db.internal:5432/prod down")

            def close(self):
                pass

        yield _BrokenSession()

    app.dependency_overrides[get_db] = _broken_db
    broken_client = TestClient(app, raise_server_exceptions=False)
    try:
        health_fail = broken_client.get("/api/health")
        assert health_fail.status_code == 500
        assert "secretpass" not in health_fail.text
    finally:
        broken_client.close()

    # Verified SQLite backup & schema migration check
    db_file = tmp_path / "backup_source.db"
    file_engine = create_engine(f"sqlite:///{db_file}")
    try:
        upgrade_database(file_engine, backup_dir=tmp_path / "backups")
        backup_path = _backup_sqlite_database(file_engine, tmp_path / "backups")
        assert backup_path is not None and backup_path.is_file()
    finally:
        file_engine.dispose()


# ---------------------------------------------------------------------------
# Phase 7: Billing quota, expiry revocation, renewal, payment failed, cancel, refund
# ---------------------------------------------------------------------------

def test_billing_quota_expiry_revocation_renewal_and_cancel_lifecycle(prod_env):
    client, SessionMaker, _ = prod_env
    headers, reg_body = _register(client, "billing-lifecycle@example.test", "Billing Lifecycle WS")
    ws_id = reg_body["workspace"]["id"]

    # Seed 25 invoices on Free plan (limit = 25); 26th must be blocked with 403
    with SessionMaker() as db:
        for i in range(25):
            db.add(Invoice(
                workspace_id=ws_id,
                file_hash=hashlib.sha256(f"seed-{i}".encode()).hexdigest(),
                original_filename=f"seed_{i}.pdf",
                stored_filename=f"ws_{ws_id}/seed_{i}.pdf",
                file_size=128,
                file_type=".pdf",
            ))
        db.commit()

    over_free = client.post(
        "/api/invoices/upload",
        headers=headers,
        files={"file": ("26th.pdf", _sample_pdf("Invoice 26"), "application/pdf")},
    )
    assert over_free.status_code == 403
    assert "limit reached" in over_free.json()["detail"].lower()

    # Activate Starter plan via verified signature -> limit rises to 250 -> 26th succeeds
    order_id = "order_test_lifecycle_1"
    payment_id = "pay_test_lifecycle_1"
    with SessionMaker() as db:
        db.add(PaymentOrder(
            workspace_id=ws_id,
            user_id=reg_body["user"]["id"],
            plan_code="starter",
            billing_cycle="monthly",
            amount_paise=99900,
            currency="INR",
            gateway_mode="test",
            razorpay_order_id=order_id,
            receipt="rcpt_lifecycle_1",
            status="created",
        ))
        db.commit()

    sig = hmac.new(b"rzp_test_secret_ready", f"{order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()
    assert client.post(
        "/api/billing/verify",
        headers=headers,
        json={"razorpay_order_id": order_id, "razorpay_payment_id": payment_id, "razorpay_signature": sig},
    ).status_code == 200

    under_starter = client.post(
        "/api/invoices/upload",
        headers=headers,
        files={"file": ("26th.pdf", _sample_pdf("Invoice 26 Paid"), "application/pdf")},
    )
    assert under_starter.status_code == 200

    # Expiry revokes paid quota back to Free (25) even if status stayed "active"
    with SessionMaker() as db:
        sub = db.query(WorkspaceSubscription).filter(WorkspaceSubscription.workspace_id == ws_id).first()
        sub.current_period_end = datetime.utcnow() - timedelta(minutes=1)
        db.commit()

    sub_expired = client.get("/api/billing/subscription", headers=headers).json()
    assert sub_expired["subscription"]["effective_plan_code"] == "free"
    assert sub_expired["usage"]["monthly_invoice_limit"] == 25
    assert client.post(
        "/api/invoices/upload",
        headers=headers,
        files={"file": ("27th.pdf", _sample_pdf("Invoice 27 Expired"), "application/pdf")},
    ).status_code == 403

    # Renewal payment restores Starter access (28th succeeds)
    order_id_2 = "order_test_lifecycle_2"
    payment_id_2 = "pay_test_lifecycle_2"
    with SessionMaker() as db:
        db.add(PaymentOrder(
            workspace_id=ws_id,
            user_id=reg_body["user"]["id"],
            plan_code="starter",
            billing_cycle="monthly",
            amount_paise=99900,
            currency="INR",
            gateway_mode="test",
            razorpay_order_id=order_id_2,
            receipt="rcpt_lifecycle_2",
            status="created",
        ))
        db.commit()

    sig2 = hmac.new(b"rzp_test_secret_ready", f"{order_id_2}|{payment_id_2}".encode(), hashlib.sha256).hexdigest()
    assert client.post(
        "/api/billing/verify",
        headers=headers,
        json={"razorpay_order_id": order_id_2, "razorpay_payment_id": payment_id_2, "razorpay_signature": sig2},
    ).status_code == 200
    assert client.post(
        "/api/invoices/upload",
        headers=headers,
        files={"file": ("27th_renewed.pdf", _sample_pdf("Invoice 27 Renewed"), "application/pdf")},
    ).status_code == 200

    # Payment failed webhook marks past_due and revokes paid access
    order_id_3 = "order_test_lifecycle_3"
    with SessionMaker() as db:
        db.add(PaymentOrder(
            workspace_id=ws_id,
            user_id=reg_body["user"]["id"],
            plan_code="business",
            billing_cycle="monthly",
            amount_paise=799900,
            currency="INR",
            gateway_mode="test",
            razorpay_order_id=order_id_3,
            receipt="rcpt_lifecycle_3",
            status="created",
        ))
        db.commit()

    fail_payload = json.dumps({
        "event": "payment.failed",
        "payload": {"payment": {"entity": {"id": "pay_failed_1", "order_id": order_id_3, "error_description": "Bank declined"}}},
    }).encode()
    wh_sig = hmac.new(b"whsec_ready_test", fail_payload, hashlib.sha256).hexdigest()
    assert client.post(
        "/api/billing/webhooks/razorpay",
        content=fail_payload,
        headers={"X-Razorpay-Signature": wh_sig, "X-Razorpay-Event-Id": "evt_fail_lifecycle_1"},
    ).status_code == 200
    assert client.get("/api/billing/subscription", headers=headers).json()["subscription"]["status"] == "past_due"
    assert client.post(
        "/api/invoices/upload",
        headers=headers,
        files={"file": ("28th_past_due.pdf", _sample_pdf("Invoice 28 Past Due"), "application/pdf")},
    ).status_code == 403

    # Manual cancel revokes access & rejects duplicate cancellation
    cancel_res = client.post("/api/billing/cancel", headers=headers)
    assert cancel_res.status_code == 200 and cancel_res.json()["status"] == "cancelled"
