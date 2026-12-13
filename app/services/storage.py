"""Private workspace-scoped invoice file storage (local disk and Cloudflare R2 / S3-compatible).

Security & privacy invariants:
- Objects are strictly private; public ACLs are never sent.
- Keys are validated against path traversal and workspace prefix mismatches.
- Storage credentials are never logged or surfaced in HTTP error messages.
"""

from datetime import datetime, timezone
import hashlib
import hmac
import logging
from pathlib import Path
import posixpath
from typing import Any, Protocol
from urllib.parse import quote, urlencode, urlsplit

import httpx

from app.config import settings
from app.utils.file_handler import delete_stored_file, get_safe_file_path


logger = logging.getLogger("app.services.storage")

OBJECT_STORAGE_BACKENDS = {"r2", "s3"}
EMPTY_PAYLOAD_SHA256 = hashlib.sha256(b"").hexdigest()


class StorageError(RuntimeError):
    """Base exception for storage configuration or backend failures."""


class StorageConfigurationError(StorageError):
    """Raised when object storage configuration is incomplete or invalid."""


class StorageUnavailableError(StorageError):
    """Raised when the remote object storage service fails or is unreachable."""


class StorageAdapter(Protocol):
    """Common storage contract shared by local filesystem and S3/R2 adapters."""

    def put_bytes(
        self,
        stored_filename: str,
        data: bytes,
        content_type: str = "application/octet-stream",
        *,
        expected_workspace_id: int | None = None,
    ) -> None:
        ...

    def get_bytes(
        self,
        stored_filename: str,
        *,
        expected_workspace_id: int | None = None,
    ) -> bytes | None:
        ...

    def delete(
        self,
        stored_filename: str,
        *,
        expected_workspace_id: int | None = None,
    ) -> bool:
        ...

    def exists(
        self,
        stored_filename: str,
        *,
        expected_workspace_id: int | None = None,
    ) -> bool:
        ...

    def generate_presigned_get_url(
        self,
        stored_filename: str,
        expires_in: int | None = None,
        *,
        expected_workspace_id: int | None = None,
    ) -> str | None:
        ...


def validate_storage_key(
    stored_filename: str, expected_workspace_id: int | None = None
) -> str:
    """Validate stored object key safety and optional workspace ownership prefix."""
    cleaned = (stored_filename or "").strip()
    if (
        not cleaned
        or cleaned.startswith("/")
        or "\\" in cleaned
        or "\x00" in cleaned
        or any(ord(ch) < 32 for ch in cleaned)
    ):
        raise ValueError("Invalid stored file key.")

    segments = cleaned.split("/")
    if any(seg in {"", ".", ".."} for seg in segments):
        raise ValueError("Invalid path segment in stored file key.")

    normalized = posixpath.normpath(cleaned)
    if normalized.startswith("..") or normalized.startswith("/"):
        raise ValueError("Invalid stored file key traversal.")

    if expected_workspace_id is not None and normalized.startswith("ws_"):
        expected_prefix = f"ws_{expected_workspace_id}/"
        if not normalized.startswith(expected_prefix):
            raise PermissionError("Stored file key does not belong to the active workspace.")

    return normalized


def _scrub_storage_error(exc: Exception | str) -> str:
    text = str(exc)
    for secret in (
        (settings.R2_ACCESS_KEY_ID or "").strip(),
        (settings.R2_SECRET_ACCESS_KEY or "").strip(),
        (settings.STORAGE_ACCESS_KEY_ID or "").strip(),
        (settings.STORAGE_SECRET_ACCESS_KEY or "").strip(),
        settings.resolved_storage_access_key_id,
        settings.resolved_storage_secret_access_key,
    ):
        if secret:
            text = text.replace(secret, "[REDACTED_STORAGE_CREDENTIAL]")
    return text[:400]


def _hmac_sha256(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def _sigv4_signing_key(secret_key: str, date_stamp: str, region: str, service: str = "s3") -> bytes:
    k_date = _hmac_sha256(("AWS4" + secret_key).encode("utf-8"), date_stamp)
    k_region = _hmac_sha256(k_date, region)
    k_service = _hmac_sha256(k_region, service)
    return _hmac_sha256(k_service, "aws4_request")


class LocalStorageAdapter:
    """Local filesystem storage adapter for development and local single-node runs."""

    def __init__(self, upload_dir: str | Path):
        self.upload_dir = str(Path(upload_dir).resolve())

    def put_bytes(
        self,
        stored_filename: str,
        data: bytes,
        content_type: str = "application/octet-stream",
        *,
        expected_workspace_id: int | None = None,
    ) -> None:
        safe_key = validate_storage_key(stored_filename, expected_workspace_id=expected_workspace_id)
        base_path = Path(self.upload_dir).resolve()
        target_path = (base_path / safe_key).resolve()
        try:
            target_path.relative_to(base_path)
        except ValueError as exc:
            raise ValueError("Invalid upload target path.") from exc
        target_path.parent.mkdir(parents=True, exist_ok=True)
        target_path.write_bytes(data)

    def get_bytes(
        self,
        stored_filename: str,
        *,
        expected_workspace_id: int | None = None,
    ) -> bytes | None:
        safe_key = validate_storage_key(stored_filename, expected_workspace_id=expected_workspace_id)
        file_path = get_safe_file_path(safe_key, self.upload_dir)
        if file_path is None or not file_path.is_file():
            return None
        return file_path.read_bytes()

    def delete(
        self,
        stored_filename: str,
        *,
        expected_workspace_id: int | None = None,
    ) -> bool:
        safe_key = validate_storage_key(stored_filename, expected_workspace_id=expected_workspace_id)
        return delete_stored_file(safe_key, self.upload_dir)

    def exists(
        self,
        stored_filename: str,
        *,
        expected_workspace_id: int | None = None,
    ) -> bool:
        safe_key = validate_storage_key(stored_filename, expected_workspace_id=expected_workspace_id)
        file_path = get_safe_file_path(safe_key, self.upload_dir)
        return file_path is not None and file_path.is_file()

    def generate_presigned_get_url(
        self,
        stored_filename: str,
        expires_in: int | None = None,
        *,
        expected_workspace_id: int | None = None,
    ) -> str | None:
        validate_storage_key(stored_filename, expected_workspace_id=expected_workspace_id)
        return None


class S3CompatibleStorageAdapter:
    """Private S3-compatible / Cloudflare R2 object storage adapter using AWS SigV4."""

    def __init__(
        self,
        *,
        bucket: str,
        endpoint_url: str,
        region: str,
        access_key_id: str,
        secret_access_key: str,
        key_prefix: str = "invoices",
        default_ttl_seconds: int = 300,
    ) -> None:
        self.bucket = bucket.strip().strip("/")
        self.endpoint_url = endpoint_url.strip().rstrip("/")
        self.region = (region or "auto").strip() or "auto"
        self.access_key_id = access_key_id.strip()
        self.secret_access_key = secret_access_key.strip()
        self.key_prefix = key_prefix.strip().strip("/")
        self.default_ttl_seconds = max(60, min(900, int(default_ttl_seconds)))

        if (
            not self.bucket
            or not self.endpoint_url
            or not self.access_key_id
            or not self.secret_access_key
        ):
            raise StorageConfigurationError(
                "Object storage is incomplete; set R2_BUCKET_NAME, R2_ENDPOINT (or CLOUDFLARE_ACCOUNT_ID), "
                "R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY (or equivalent STORAGE_* variables)."
            )

        parsed = urlsplit(self.endpoint_url)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise StorageConfigurationError("R2_ENDPOINT / STORAGE_ENDPOINT_URL must be a valid http/https URL.")
        self.scheme = parsed.scheme
        self.host = parsed.netloc
        base_path = parsed.path.rstrip("/")
        if base_path.strip("/") == self.bucket:
            base_path = ""
        self.base_path = base_path

    def full_object_key(
        self, stored_filename: str, *, expected_workspace_id: int | None = None
    ) -> str:
        safe_key = validate_storage_key(stored_filename, expected_workspace_id=expected_workspace_id)
        if self.key_prefix:
            return f"{self.key_prefix}/{safe_key}"
        return safe_key

    def _canonical_uri_and_url(
        self, stored_filename: str, *, expected_workspace_id: int | None = None
    ) -> tuple[str, str]:
        object_key = self.full_object_key(
            stored_filename, expected_workspace_id=expected_workspace_id
        )
        encoded_bucket = quote(self.bucket, safe="-_.~")
        encoded_key = quote(object_key, safe="/-_.~")
        base_prefix = quote(self.base_path, safe="/-_.~") if self.base_path else ""
        canonical_uri = f"{base_prefix}/{encoded_bucket}/{encoded_key}"
        url = f"{self.scheme}://{self.host}{canonical_uri}"
        return canonical_uri, url

    def _signed_headers(
        self,
        *,
        method: str,
        canonical_uri: str,
        payload_sha256: str,
        content_type: str | None = None,
        now: datetime | None = None,
    ) -> dict[str, str]:
        utc_now = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
        amz_date = utc_now.strftime("%Y%m%dT%H%M%SZ")
        date_stamp = utc_now.strftime("%Y%m%d")
        credential_scope = f"{date_stamp}/{self.region}/s3/aws4_request"

        header_map: dict[str, str] = {
            "host": self.host,
            "x-amz-content-sha256": payload_sha256,
            "x-amz-date": amz_date,
        }
        if content_type:
            header_map["content-type"] = content_type

        sorted_keys = sorted(header_map.keys())
        canonical_headers = "".join(f"{k}:{header_map[k]}\n" for k in sorted_keys)
        signed_headers = ";".join(sorted_keys)

        canonical_request = "\n".join([
            method.upper(),
            canonical_uri,
            "",
            canonical_headers,
            signed_headers,
            payload_sha256,
        ])
        string_to_sign = "\n".join([
            "AWS4-HMAC-SHA256",
            amz_date,
            credential_scope,
            hashlib.sha256(canonical_request.encode("utf-8")).hexdigest(),
        ])
        signing_key = _sigv4_signing_key(self.secret_access_key, date_stamp, self.region, "s3")
        signature = hmac.new(
            signing_key, string_to_sign.encode("utf-8"), hashlib.sha256
        ).hexdigest()

        auth_header = (
            f"AWS4-HMAC-SHA256 Credential={self.access_key_id}/{credential_scope}, "
            f"SignedHeaders={signed_headers}, Signature={signature}"
        )
        out_headers = {
            "Authorization": auth_header,
            "x-amz-content-sha256": payload_sha256,
            "x-amz-date": amz_date,
        }
        if content_type:
            out_headers["Content-Type"] = content_type
        return out_headers

    def put_bytes(
        self,
        stored_filename: str,
        data: bytes,
        content_type: str = "application/octet-stream",
        *,
        expected_workspace_id: int | None = None,
    ) -> None:
        canonical_uri, url = self._canonical_uri_and_url(
            stored_filename, expected_workspace_id=expected_workspace_id
        )
        payload_hash = hashlib.sha256(data).hexdigest()
        headers = self._signed_headers(
            method="PUT",
            canonical_uri=canonical_uri,
            payload_sha256=payload_hash,
            content_type=content_type,
        )
        try:
            with httpx.Client(timeout=20.0) as client:
                resp = client.request("PUT", url, headers=headers, content=data)
        except Exception as exc:
            logger.warning("Object storage PUT transport failure: %s", _scrub_storage_error(exc))
            raise StorageUnavailableError("Unable to store invoice document in object storage.") from exc

        if resp.status_code not in {200, 201, 204}:
            logger.warning(
                "Object storage PUT rejected status=%s detail=%s",
                resp.status_code,
                _scrub_storage_error(resp.text),
            )
            raise StorageUnavailableError(
                f"Object storage upload failed ({resp.status_code})."
            )

    def get_bytes(
        self,
        stored_filename: str,
        *,
        expected_workspace_id: int | None = None,
    ) -> bytes | None:
        canonical_uri, url = self._canonical_uri_and_url(
            stored_filename, expected_workspace_id=expected_workspace_id
        )
        headers = self._signed_headers(
            method="GET",
            canonical_uri=canonical_uri,
            payload_sha256=EMPTY_PAYLOAD_SHA256,
        )
        try:
            with httpx.Client(timeout=20.0) as client:
                resp = client.request("GET", url, headers=headers)
        except Exception as exc:
            logger.warning("Object storage GET transport failure: %s", _scrub_storage_error(exc))
            raise StorageUnavailableError("Unable to retrieve invoice document from object storage.") from exc

        if resp.status_code == 404:
            return None
        if resp.status_code != 200:
            logger.warning(
                "Object storage GET failed status=%s detail=%s",
                resp.status_code,
                _scrub_storage_error(resp.text),
            )
            raise StorageUnavailableError(
                f"Object storage retrieval failed ({resp.status_code})."
            )
        return resp.content

    def delete(
        self,
        stored_filename: str,
        *,
        expected_workspace_id: int | None = None,
    ) -> bool:
        canonical_uri, url = self._canonical_uri_and_url(
            stored_filename, expected_workspace_id=expected_workspace_id
        )
        headers = self._signed_headers(
            method="DELETE",
            canonical_uri=canonical_uri,
            payload_sha256=EMPTY_PAYLOAD_SHA256,
        )
        try:
            with httpx.Client(timeout=20.0) as client:
                resp = client.request("DELETE", url, headers=headers)
        except Exception as exc:
            logger.warning("Object storage DELETE transport failure: %s", _scrub_storage_error(exc))
            raise StorageUnavailableError("Unable to delete invoice document from object storage.") from exc

        if resp.status_code == 404:
            return False
        if resp.status_code not in {200, 202, 204}:
            logger.warning(
                "Object storage DELETE failed status=%s detail=%s",
                resp.status_code,
                _scrub_storage_error(resp.text),
            )
            raise StorageUnavailableError(
                f"Object storage delete failed ({resp.status_code})."
            )
        return True

    def exists(
        self,
        stored_filename: str,
        *,
        expected_workspace_id: int | None = None,
    ) -> bool:
        canonical_uri, url = self._canonical_uri_and_url(
            stored_filename, expected_workspace_id=expected_workspace_id
        )
        headers = self._signed_headers(
            method="HEAD",
            canonical_uri=canonical_uri,
            payload_sha256=EMPTY_PAYLOAD_SHA256,
        )
        try:
            with httpx.Client(timeout=15.0) as client:
                resp = client.request("HEAD", url, headers=headers)
        except Exception as exc:
            logger.warning("Object storage HEAD transport failure: %s", _scrub_storage_error(exc))
            raise StorageUnavailableError("Unable to check invoice document in object storage.") from exc

        if resp.status_code == 404:
            return False
        if resp.status_code != 200:
            logger.warning(
                "Object storage HEAD failed status=%s detail=%s",
                resp.status_code,
                _scrub_storage_error(resp.text),
            )
            raise StorageUnavailableError(
                f"Object storage check failed ({resp.status_code})."
            )
        return True

    def generate_presigned_get_url(
        self,
        stored_filename: str,
        expires_in: int | None = None,
        *,
        expected_workspace_id: int | None = None,
        now: datetime | None = None,
    ) -> str:
        ttl = max(60, min(900, int(expires_in or self.default_ttl_seconds)))
        canonical_uri, url = self._canonical_uri_and_url(
            stored_filename, expected_workspace_id=expected_workspace_id
        )
        utc_now = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
        amz_date = utc_now.strftime("%Y%m%dT%H%M%SZ")
        date_stamp = utc_now.strftime("%Y%m%d")
        credential_scope = f"{date_stamp}/{self.region}/s3/aws4_request"

        query_params = {
            "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
            "X-Amz-Credential": f"{self.access_key_id}/{credential_scope}",
            "X-Amz-Date": amz_date,
            "X-Amz-Expires": str(ttl),
            "X-Amz-SignedHeaders": "host",
        }
        canonical_querystring = urlencode(sorted(query_params.items()), quote_via=quote)
        canonical_request = "\n".join([
            "GET",
            canonical_uri,
            canonical_querystring,
            f"host:{self.host}\n",
            "host",
            "UNSIGNED-PAYLOAD",
        ])
        string_to_sign = "\n".join([
            "AWS4-HMAC-SHA256",
            amz_date,
            credential_scope,
            hashlib.sha256(canonical_request.encode("utf-8")).hexdigest(),
        ])
        signing_key = _sigv4_signing_key(self.secret_access_key, date_stamp, self.region, "s3")
        signature = hmac.new(
            signing_key, string_to_sign.encode("utf-8"), hashlib.sha256
        ).hexdigest()
        return f"{url}?{canonical_querystring}&X-Amz-Signature={signature}"


def is_object_storage_enabled() -> bool:
    return settings.storage_backend_normalized in OBJECT_STORAGE_BACKENDS


def get_storage_configuration_status() -> dict[str, Any]:
    backend = settings.storage_backend_normalized
    missing_fields: list[str] = []
    if backend in OBJECT_STORAGE_BACKENDS:
        if not settings.resolved_storage_bucket:
            missing_fields.append("R2_BUCKET_NAME" if backend == "r2" else "STORAGE_BUCKET")
        if not settings.resolved_storage_endpoint:
            missing_fields.append(
                "R2_ENDPOINT or CLOUDFLARE_ACCOUNT_ID" if backend == "r2" else "STORAGE_ENDPOINT_URL"
            )
        if not settings.resolved_storage_access_key_id:
            missing_fields.append("R2_ACCESS_KEY_ID" if backend == "r2" else "STORAGE_ACCESS_KEY_ID")
        if not settings.resolved_storage_secret_access_key:
            missing_fields.append(
                "R2_SECRET_ACCESS_KEY" if backend == "r2" else "STORAGE_SECRET_ACCESS_KEY"
            )
    elif backend != "local":
        missing_fields.append(f"Unsupported STORAGE_BACKEND={backend}")

    return {
        "backend": backend,
        "ready": len(missing_fields) == 0,
        "missing_fields": missing_fields,
        "object_storage": backend in OBJECT_STORAGE_BACKENDS,
    }


def validate_storage_configuration_on_startup() -> dict[str, Any]:
    status_info = get_storage_configuration_status()
    if status_info["backend"] == "local" and settings.is_production:
        logger.warning(
            "STORAGE_BACKEND=local is active in production; container restarts will clear local uploads unless persistent disk or R2/S3 is configured."
        )
    elif not status_info["ready"]:
        logger.warning(
            "Storage backend=%s is incomplete; missing=%s.",
            status_info["backend"],
            ", ".join(status_info["missing_fields"]),
        )
    else:
        logger.info(
            "Invoice storage initialized backend=%s object_storage=%s",
            status_info["backend"],
            status_info["object_storage"],
        )
    return status_info


def get_storage_adapter() -> StorageAdapter:
    backend = settings.storage_backend_normalized
    if backend in OBJECT_STORAGE_BACKENDS:
        return S3CompatibleStorageAdapter(
            bucket=settings.resolved_storage_bucket,
            endpoint_url=settings.resolved_storage_endpoint,
            region=settings.STORAGE_REGION,
            access_key_id=settings.resolved_storage_access_key_id,
            secret_access_key=settings.resolved_storage_secret_access_key,
            key_prefix=settings.STORAGE_KEY_PREFIX,
            default_ttl_seconds=settings.STORAGE_SIGNED_URL_TTL_SECONDS,
        )
    if backend != "local":
        raise StorageConfigurationError(f"Unsupported STORAGE_BACKEND '{backend}'.")
    return LocalStorageAdapter(settings.UPLOAD_DIR)
