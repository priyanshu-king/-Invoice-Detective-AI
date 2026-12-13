"""Tests for private R2/S3 object storage adapter and invoice/workspace file lifecycle."""

import fitz
import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import settings
from app.database import Base, get_db
from app.main import app
from app.models import Invoice
from app.routers import invoices as invoices_router_module
from app.services.rate_limit import reset_rate_limits
from app.services.storage import (
    S3CompatibleStorageAdapter,
    StorageConfigurationError,
    get_storage_configuration_status,
    validate_storage_key,
)


def _sample_pdf(text: str = "Vendor: Cloud Supply Pvt Ltd\nInvoice Number: INV-R2-100\nSubtotal: 1000\nTax: 180\nTotal: 1180") -> bytes:
    doc = fitz.open()
    doc.new_page().insert_text((72, 72), text)
    data = doc.tobytes()
    doc.close()
    return data


@pytest.fixture
def r2_env(tmp_path, monkeypatch):
    reset_rate_limits()
    bucket_objects: dict[str, tuple[bytes, str]] = {}
    recorded_requests: list[dict] = []
    injected_error: dict[str, str | None] = {"mode": None}

    class FakeResponse:
        def __init__(self, status_code: int, content: bytes = b"", text: str = ""):
            self.status_code = status_code
            self.content = content
            self.text = text

    orig_request = httpx.Client.request

    def fake_request(self, method, url, *args, headers=None, content=b"", **kwargs):
        url_str = str(url)
        if "r2.cloudflarestorage.com" not in url_str:
            return orig_request(self, method, url, *args, headers=headers, content=content, **kwargs)

        recorded_requests.append({"method": method, "url": url_str, "headers": dict(headers or {})})
        mode = injected_error["mode"]
        if mode == "put_500" and method == "PUT":
            return FakeResponse(500, text=f"Upstream error key={settings.R2_SECRET_ACCESS_KEY}")
        if mode == "put_network" and method == "PUT":
            raise httpx.ConnectError(f"Network down secret={settings.R2_ACCESS_KEY_ID}")

        if method == "PUT":
            bucket_objects[url_str] = (bytes(content), (headers or {}).get("Content-Type", "application/octet-stream"))
            return FakeResponse(200)
        if method == "HEAD":
            if url_str not in bucket_objects:
                return FakeResponse(404)
            return FakeResponse(200)
        if method == "GET":
            item = bucket_objects.get(url_str)
            if item is None:
                return FakeResponse(404, text="NoSuchKey")
            return FakeResponse(200, content=item[0])
        if method == "DELETE":
            bucket_objects.pop(url_str, None)
            return FakeResponse(204)
        return FakeResponse(405)

    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=test_engine)
    SessionMaker = sessionmaker(bind=test_engine)

    monkeypatch.setattr(httpx.Client, "request", fake_request)
    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(settings, "ALLOW_PUBLIC_AUTH", True)
    monkeypatch.setattr(settings, "STORAGE_BACKEND", "r2")
    monkeypatch.setattr(settings, "CLOUDFLARE_ACCOUNT_ID", "acct123")
    monkeypatch.setattr(settings, "R2_BUCKET_NAME", "invoice-detective-private")
    monkeypatch.setattr(settings, "R2_ENDPOINT", "https://acct123.r2.cloudflarestorage.com")
    monkeypatch.setattr(settings, "R2_ACCESS_KEY_ID", "r2_access_key_test_123")
    monkeypatch.setattr(settings, "R2_SECRET_ACCESS_KEY", "r2_secret_key_test_456")
    monkeypatch.setattr(settings, "STORAGE_BUCKET", "")
    monkeypatch.setattr(settings, "STORAGE_ENDPOINT_URL", "")
    monkeypatch.setattr(settings, "STORAGE_REGION", "auto")
    monkeypatch.setattr(settings, "STORAGE_ACCESS_KEY_ID", "")
    monkeypatch.setattr(settings, "STORAGE_SECRET_ACCESS_KEY", "")
    monkeypatch.setattr(settings, "STORAGE_KEY_PREFIX", "invoices")
    monkeypatch.setattr(settings, "STORAGE_SIGNED_URL_TTL_SECONDS", 180)
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path / "ephemeral_local"))
    monkeypatch.setattr(settings, "REPORT_DIR", str(tmp_path / "reports"))
    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "console")
    monkeypatch.setattr(settings, "ADMIN_EMAIL", "")
    monkeypatch.setattr(settings, "BUSINESS_NOTIFY_EMAIL", "")

    def override_get_db():
        db = SessionMaker()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)
    try:
        yield client, SessionMaker, tmp_path, bucket_objects, recorded_requests, injected_error
    finally:
        client.close()
        app.dependency_overrides.pop(get_db, None)
        Base.metadata.drop_all(bind=test_engine)
        test_engine.dispose()
        reset_rate_limits()


def _register(client: TestClient, email: str, workspace: str) -> tuple[dict[str, str], dict]:
    res = client.post(
        "/api/auth/register",
        json={"email": email, "password": "StorageStrongPass2026!", "workspace_name": workspace},
    )
    assert res.status_code == 201, res.text
    body = res.json()
    return {"Authorization": f"Bearer {body['access_token']}"}, body


def test_storage_key_validation_and_sigv4_signing():
    with pytest.raises(ValueError):
        validate_storage_key("../secret.pdf")
    with pytest.raises(ValueError):
        validate_storage_key("/abs/secret.pdf")
    with pytest.raises(PermissionError):
        validate_storage_key("ws_1/abc.pdf", expected_workspace_id=2)

    assert validate_storage_key("ws_2/abc.pdf", expected_workspace_id=2) == "ws_2/abc.pdf"

    with pytest.raises(StorageConfigurationError):
        S3CompatibleStorageAdapter(
            bucket="",
            endpoint_url="https://acct.r2.cloudflarestorage.com",
            region="auto",
            access_key_id="k",
            secret_access_key="s",
        )

    adapter = S3CompatibleStorageAdapter(
        bucket="priv-bucket",
        endpoint_url="https://acct.r2.cloudflarestorage.com/",
        region="auto",
        access_key_id="AKIA_TEST",
        secret_access_key="SECRET_TEST",
        key_prefix="invoices",
        default_ttl_seconds=120,
    )
    signed = adapter.generate_presigned_get_url("ws_7/doc.pdf", expires_in=30, expected_workspace_id=7)
    assert signed.startswith("https://acct.r2.cloudflarestorage.com/priv-bucket/invoices/ws_7/doc.pdf?")
    assert "X-Amz-Algorithm=AWS4-HMAC-SHA256" in signed
    # Clamped minimum TTL is 60s
    assert "X-Amz-Expires=60" in signed
    assert "X-Amz-Signature=" in signed

    # Bucket-suffixed R2_ENDPOINT (copied from Cloudflare bucket S3 API field) is normalized cleanly
    suffixed_adapter = S3CompatibleStorageAdapter(
        bucket="priv-bucket",
        endpoint_url="https://acct.r2.cloudflarestorage.com/priv-bucket/",
        region="auto",
        access_key_id="AKIA_TEST",
        secret_access_key="SECRET_TEST",
        key_prefix="invoices",
    )
    suffixed_signed = suffixed_adapter.generate_presigned_get_url("ws_7/doc.pdf", expected_workspace_id=7)
    assert suffixed_signed.startswith("https://acct.r2.cloudflarestorage.com/priv-bucket/invoices/ws_7/doc.pdf?")
    assert "/priv-bucket/priv-bucket/" not in suffixed_signed


def test_r2_upload_preview_retry_missing_object_and_delete(r2_env):
    client, SessionMaker, tmp_path, bucket_objects, recorded_requests, _ = r2_env
    h1, body1 = _register(client, "r2-owner@example.test", "R2 Workspace")
    ws_id = body1["workspace"]["id"]
    pdf_bytes = _sample_pdf()

    # Upload stores in private R2 bucket (zero public ACL, zero files written locally)
    up = client.post(
        "/api/invoices/upload",
        headers=h1,
        files={"file": ("r2_inv.pdf", pdf_bytes, "application/pdf")},
    )
    assert up.status_code == 200, up.text
    inv = up.json()
    inv_id = inv["id"]
    assert inv["processing_status"] == "completed"
    assert len(bucket_objects) == 1
    obj_url = next(iter(bucket_objects.keys()))
    assert f"/invoice-detective-private/invoices/ws_{ws_id}/" in obj_url
    assert not (tmp_path / "ephemeral_local").exists()

    put_req = next(r for r in recorded_requests if r["method"] == "PUT")
    assert put_req["headers"]["Authorization"].startswith("AWS4-HMAC-SHA256 Credential=")
    assert "x-amz-acl" not in {k.lower() for k in put_req["headers"]}

    # Preview / download streams exact bytes with private cache & security headers
    dl = client.get(f"/api/invoices/{inv_id}/file", headers=h1)
    assert dl.status_code == 200
    assert dl.content == pdf_bytes
    assert dl.headers.get("cache-control") == "no-store"
    assert dl.headers.get("x-content-type-options") == "nosniff"

    # Short-lived presigned URL endpoint returns private signed GET URL without caching
    url_res = client.get(f"/api/invoices/{inv_id}/file-url", headers=h1)
    assert url_res.status_code == 200, url_res.text
    assert url_res.headers.get("cache-control") == "no-store"
    url_body = url_res.json()
    assert url_body["invoice_id"] == inv_id
    assert url_body["direct_presigned"] is True
    assert url_body["storage_backend"] == "r2"
    assert url_body["expires_in_seconds"] == 180
    assert url_body["url"].startswith(
        f"https://acct123.r2.cloudflarestorage.com/invoice-detective-private/invoices/ws_{ws_id}/"
    )
    assert "X-Amz-Algorithm=AWS4-HMAC-SHA256" in url_body["url"]
    assert "X-Amz-Expires=180" in url_body["url"]
    assert "X-Amz-Signature=" in url_body["url"]
    assert "r2_secret_key_test_456" not in url_body["url"]

    # Privacy endpoint reports workspace-scoped private object storage without leaking endpoint/secrets
    priv = client.get("/api/privacy", headers=h1).json()
    assert priv["uploads"]["path"] == f"private object storage (ws_{ws_id})"
    assert priv["uploads"]["file_count"] == 1
    assert priv["uploads"]["size_bytes"] == len(pdf_bytes)
    assert "r2.cloudflarestorage.com" not in priv["storage_location"]
    assert "r2_secret_key" not in str(priv)

    # Simulate extraction failure row -> retry succeeds directly from R2 object
    with SessionMaker() as db:
        row = db.query(Invoice).filter(Invoice.id == inv_id).first()
        row.processing_status = "failed"
        row.vendor_name = None
        db.commit()

    retry_res = client.post(f"/api/invoices/{inv_id}/retry-extraction", headers=h1)
    assert retry_res.status_code == 200
    assert retry_res.json()["processing_status"] == "completed"
    assert retry_res.json()["processing_attempts"] == 2
    assert "Cloud Supply" in (retry_res.json()["vendor_name"] or "")

    # Simulate missing remote object -> /file, /file-url, and /retry-extraction cleanly return 404
    saved_obj = bucket_objects.pop(obj_url)
    assert client.get(f"/api/invoices/{inv_id}/file", headers=h1).status_code == 404
    assert client.get(f"/api/invoices/{inv_id}/file-url", headers=h1).status_code == 404
    with SessionMaker() as db:
        row = db.query(Invoice).filter(Invoice.id == inv_id).first()
        row.processing_status = "failed"
        db.commit()
    assert client.post(f"/api/invoices/{inv_id}/retry-extraction", headers=h1).status_code == 404

    # Restore object and confirm DELETE removes object from R2 and DB
    bucket_objects[obj_url] = saved_obj
    del_res = client.delete(f"/api/invoices/{inv_id}", headers=h1)
    assert del_res.status_code == 200
    assert del_res.json()["file_removed"] is True
    assert len(bucket_objects) == 0


def test_r2_failed_upload_rollback_cross_tenant_and_workspace_delete(r2_env, monkeypatch):
    client, SessionMaker, _, bucket_objects, _, injected_error = r2_env
    h1, body1 = _register(client, "r2-t1@example.test", "R2 Tenant One")
    h2, _ = _register(client, "r2-t2@example.test", "R2 Tenant Two")

    # 1. Remote 500 or network error on PUT returns 503, writes 0 DB rows, leaks 0 secrets
    for mode in ("put_500", "put_network"):
        injected_error["mode"] = mode
        fail_up = client.post(
            "/api/invoices/upload",
            headers=h1,
            files={"file": ("fail.pdf", _sample_pdf("Fail Inv"), "application/pdf")},
        )
        assert fail_up.status_code == 503
        assert "r2_secret_key" not in fail_up.text
        assert "r2_access_key" not in fail_up.text
        with SessionMaker() as db:
            assert db.query(Invoice).count() == 0
    injected_error["mode"] = None

    # 2. If DB commit fails after successful R2 upload, orphaned R2 object is cleaned up automatically
    original_run_all = invoices_router_module.run_all_checks

    def _boom_checks(*_args, **_kwargs):
        raise RuntimeError("Simulated DB failure after R2 upload")

    monkeypatch.setattr(invoices_router_module, "run_all_checks", _boom_checks)
    crash_client = TestClient(app, raise_server_exceptions=False)
    try:
        res_500 = crash_client.post(
            "/api/invoices/upload",
            headers=h1,
            files={"file": ("rollback.pdf", _sample_pdf("Rollback Inv"), "application/pdf")},
        )
        assert res_500.status_code == 500
    finally:
        crash_client.close()
    assert len(bucket_objects) == 0
    monkeypatch.setattr(invoices_router_module, "run_all_checks", original_run_all)

    # 3. Upload succeeds in Tenant 1; Tenant 2 gets 404 on preview, retry, and delete
    up_ok = client.post(
        "/api/invoices/upload",
        headers=h1,
        files={"file": ("t1.pdf", _sample_pdf("Tenant 1 Doc"), "application/pdf")},
    )
    assert up_ok.status_code == 200
    inv1_id = up_ok.json()["id"]
    assert len(bucket_objects) == 1

    assert client.get(f"/api/invoices/{inv1_id}/file", headers=h2).status_code == 404
    assert client.get(f"/api/invoices/{inv1_id}/file-url", headers=h2).status_code == 404
    assert client.post(f"/api/invoices/{inv1_id}/retry-extraction", headers=h2).status_code == 404
    assert client.delete(f"/api/invoices/{inv1_id}", headers=h2).status_code == 404
    assert len(bucket_objects) == 1

    # 4. Deleting Tenant 1 workspace removes all workspace objects from R2
    del_ws = client.request(
        "DELETE",
        "/api/workspace",
        headers=h1,
        json={"confirm_workspace_name": body1["workspace"]["name"]},
    )
    assert del_ws.status_code == 200
    assert len(bucket_objects) == 0


def test_r2_env_resolution_endpoint_derivation_and_local_file_url(r2_env, monkeypatch):
    client, _, tmp_path, _, _, _ = r2_env

    # Endpoint auto-derives from CLOUDFLARE_ACCOUNT_ID when R2_ENDPOINT is omitted
    monkeypatch.setattr(settings, "R2_ENDPOINT", "")
    monkeypatch.setattr(settings, "STORAGE_ENDPOINT_URL", "")
    monkeypatch.setattr(settings, "CLOUDFLARE_ACCOUNT_ID", "cf_acct_999")
    assert settings.resolved_storage_endpoint == "https://cf_acct_999.r2.cloudflarestorage.com"

    # Missing R2 fields report exact R2_* names
    monkeypatch.setattr(settings, "R2_SECRET_ACCESS_KEY", "")
    status_info = get_storage_configuration_status()
    assert status_info["ready"] is False
    assert "R2_SECRET_ACCESS_KEY" in status_info["missing_fields"]

    # Local storage backend supports /file-url returning the authenticated API file path
    monkeypatch.setattr(settings, "STORAGE_BACKEND", "local")
    local_dir = tmp_path / "ephemeral_local"
    local_dir.mkdir(parents=True, exist_ok=True)
    h1, body1 = _register(client, "local-url@example.test", "Local File Url Workspace")
    up = client.post(
        "/api/invoices/upload",
        headers=h1,
        files={"file": ("local.pdf", _sample_pdf("Local URL Test"), "application/pdf")},
    )
    assert up.status_code == 200, up.text
    inv_id = up.json()["id"]
    url_res = client.get(f"/api/invoices/{inv_id}/file-url", headers=h1)
    assert url_res.status_code == 200
    assert url_res.json() == {
        "invoice_id": inv_id,
        "url": f"/api/invoices/{inv_id}/file",
        "expires_in_seconds": None,
        "storage_backend": "local",
        "direct_presigned": False,
    }
