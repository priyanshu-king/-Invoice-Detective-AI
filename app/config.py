"""
Invoice Detective AI — Application Configuration.

Loads settings from .env file using Pydantic Settings.
"""

import os
from typing import Optional
from urllib.parse import urlsplit
from pydantic import Field
from pydantic_settings import BaseSettings


def _normalize_origin(raw: str) -> str:
    """Normalize an origin URL (strip quotes, spaces, trailing slashes, and paths)."""
    cleaned = raw.strip().strip('"').strip("'").rstrip("/")
    if not cleaned or cleaned == "*":
        return ""
    parsed = urlsplit(cleaned)
    if parsed.scheme in {"http", "https"} and parsed.netloc:
        return f"{parsed.scheme.lower()}://{parsed.netloc.lower()}"
    return ""


class Settings(BaseSettings):
    """Application settings loaded from environment variables / .env file."""

    # App settings
    APP_ENV: str = "development"
    APP_SECRET_KEY: str = "change-me-to-a-random-secret"
    DEBUG: bool = True
    ALLOW_PUBLIC_AUTH: bool = False
    FRONTEND_BASE_URL: str = "http://127.0.0.1:5174"
    PLATFORM_ADMIN_EMAILS: str = ""

    # Database
    DATABASE_URL: str = "sqlite:///./invoice_detective.db"
    DB_BACKUP_DIR: str = "./database_backups"
    SEED_DEMO_DATA: bool = False

    # File upload & storage (local | r2 | s3)
    STORAGE_BACKEND: str = "local"
    UPLOAD_DIR: str = "./uploads"
    CLOUDFLARE_ACCOUNT_ID: str = ""
    R2_ACCESS_KEY_ID: str = ""
    R2_SECRET_ACCESS_KEY: str = ""
    R2_BUCKET_NAME: str = ""
    R2_ENDPOINT: str = ""
    STORAGE_BUCKET: str = ""
    STORAGE_ENDPOINT_URL: str = ""
    STORAGE_REGION: str = "auto"
    STORAGE_ACCESS_KEY_ID: str = ""
    STORAGE_SECRET_ACCESS_KEY: str = ""
    STORAGE_KEY_PREFIX: str = "invoices"
    STORAGE_SIGNED_URL_TTL_SECONDS: int = Field(default=300, ge=60, le=900)
    MAX_FILE_SIZE_MB: int = 20
    MAX_UPLOAD_COUNT: int = 50
    DEFAULT_RETENTION_DAYS: int = Field(default=365, ge=30, le=3650)

    # Reports
    REPORT_DIR: str = "./reports"

    # CORS — comma-separated origins + optional regex (e.g., Vercel preview subdomains)
    CORS_ORIGINS: str = "http://localhost:5173,http://localhost:5174,http://127.0.0.1:5173,http://127.0.0.1:5174"
    CORS_ORIGIN_REGEX: str = ""

    # Rate limits (requests per minute per client IP)
    RATE_LIMIT_AUTH_PER_MINUTE: int = Field(default=30, ge=5, le=1000)
    RATE_LIMIT_CONTACT_PER_MINUTE: int = Field(default=12, ge=2, le=500)

    # Transactional Email (console | smtp | resend)
    EMAIL_PROVIDER: str = "console"
    EMAIL_FROM: str = ""
    SUPPORT_EMAIL: str = ""
    BILLING_EMAIL: str = ""
    BUSINESS_NOTIFY_EMAIL: str = ""
    ADMIN_EMAIL: str = ""
    RESEND_API_KEY: str = ""
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_SECURE: bool = False
    SMTP_USE_TLS: bool = True

    # Razorpay INR Billing (TEST MODE ONLY until explicitly approved)
    RAZORPAY_MODE: str = "test"
    RAZORPAY_LIVE_APPROVED: bool = False
    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""
    RAZORPAY_WEBHOOK_SECRET: str = ""

    # OCR (optional — set path to tesseract binary)
    TESSERACT_PATH: Optional[str] = None

    # Deterministic review-risk weights; configurable per backend environment
    RISK_WEIGHT_LOW: float = Field(default=8, ge=0, le=100)
    RISK_WEIGHT_MEDIUM: float = Field(default=22, ge=0, le=100)
    RISK_WEIGHT_HIGH: float = Field(default=40, ge=0, le=100)
    RISK_WEIGHT_CRITICAL: float = Field(default=55, ge=0, le=100)

    # Server
    HOST: str = "127.0.0.1"
    PORT: int = 8000

    @property
    def storage_backend_normalized(self) -> str:
        """Normalized storage backend selector (local | r2 | s3)."""
        return self.STORAGE_BACKEND.strip().strip('"').strip("'").lower() or "local"

    @property
    def resolved_storage_bucket(self) -> str:
        """Resolve private bucket name from R2_BUCKET_NAME or fallback STORAGE_BUCKET."""
        return self.R2_BUCKET_NAME.strip() or self.STORAGE_BUCKET.strip()

    @property
    def resolved_storage_endpoint(self) -> str:
        """Resolve R2/S3 endpoint URL, deriving Cloudflare R2 endpoint from CLOUDFLARE_ACCOUNT_ID if needed."""
        explicit = self.R2_ENDPOINT.strip() or self.STORAGE_ENDPOINT_URL.strip()
        if explicit:
            return explicit.rstrip("/")
        account_id = self.CLOUDFLARE_ACCOUNT_ID.strip()
        if account_id:
            return f"https://{account_id}.r2.cloudflarestorage.com"
        return ""

    @property
    def resolved_storage_access_key_id(self) -> str:
        """Resolve R2/S3 access key ID from R2_ACCESS_KEY_ID or fallback STORAGE_ACCESS_KEY_ID."""
        return self.R2_ACCESS_KEY_ID.strip() or self.STORAGE_ACCESS_KEY_ID.strip()

    @property
    def resolved_storage_secret_access_key(self) -> str:
        """Resolve R2/S3 secret access key from R2_SECRET_ACCESS_KEY or fallback STORAGE_SECRET_ACCESS_KEY."""
        return self.R2_SECRET_ACCESS_KEY.strip() or self.STORAGE_SECRET_ACCESS_KEY.strip()

    @property
    def is_production(self) -> bool:
        """True when APP_ENV targets production (tolerating accidental quotes/case)."""
        return self.APP_ENV.strip().strip('"').strip("'").lower() in {"production", "prod"}

    @property
    def public_auth_enabled(self) -> bool:
        """Allow non-loopback auth in production, when explicitly enabled, or on Render."""
        render_env = os.getenv("RENDER", "").strip().lower() == "true"
        render_url = bool(os.getenv("RENDER_EXTERNAL_URL", "").strip())
        return bool(self.ALLOW_PUBLIC_AUTH or self.is_production or render_env or render_url)

    @property
    def cors_origins_list(self) -> list[str]:
        """Split comma-separated CORS origins, normalize them, and include FRONTEND_BASE_URL origins."""
        origins: list[str] = []
        seen: set[str] = set()

        def _append(candidate: str) -> None:
            normalized = _normalize_origin(candidate)
            if normalized and normalized not in seen:
                seen.add(normalized)
                origins.append(normalized)

        for origin in self.CORS_ORIGINS.split(","):
            _append(origin)

        frontend_origin = _normalize_origin(self.FRONTEND_BASE_URL)
        if frontend_origin:
            _append(frontend_origin)
            parsed = urlsplit(frontend_origin)
            hostname = parsed.hostname or ""
            if parsed.scheme == "https" and "." in hostname:
                port_suffix = f":{parsed.port}" if parsed.port else ""
                if hostname.startswith("www."):
                    _append(f"https://{hostname[4:]}{port_suffix}")
                else:
                    _append(f"https://www.{hostname}{port_suffix}")

        return origins

    @property
    def platform_admin_emails_list(self) -> set[str]:
        """Normalized lowercase set of owner/platform admin email addresses."""
        return {
            email.strip().lower()
            for email in self.PLATFORM_ADMIN_EMAILS.split(",")
            if email.strip()
        }

    @property
    def max_file_size_bytes(self) -> int:
        """Maximum file size in bytes."""
        return self.MAX_FILE_SIZE_MB * 1024 * 1024

    @property
    def admin_notify_email(self) -> str:
        """Primary recipient email for admin notifications (enquiries, registrations, billing alerts)."""
        return (self.ADMIN_EMAIL or self.BUSINESS_NOTIFY_EMAIL or self.SUPPORT_EMAIL).strip()

    model_config = {
        "env_file": ".env",
        "env_file_encoding": "utf-8",
        "case_sensitive": True,
    }


settings = Settings()
