"""
Invoice Detective AI — Enhanced Application Configuration.

Loads settings from .env file using Pydantic Settings with validation.
"""

import logging
from typing import Optional, List
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Application settings loaded from environment variables / .env file."""

    # App settings
    APP_ENV: str = Field("development", description="Application environment")
    APP_NAME: str = Field("Invoice Detective AI", description="Application name")
    APP_VERSION: str = Field("2.0.0", description="Application version")
    APP_SECRET_KEY: str = Field("change-me-to-a-random-secret", description="Secret key for signing")
    DEBUG: bool = Field(True, description="Debug mode")
    API_V1_PREFIX: str = Field("/api/v1", description="API v1 prefix")
    
    # Logging
    LOG_LEVEL: str = Field("INFO", description="Logging level")
    LOG_FORMAT: str = Field("%(asctime)s - %(name)s - %(levelname)s - %(message)s", description="Log format")
    
    # Database
    DATABASE_URL: str = Field("sqlite:///./invoice_detective.db", description="Database connection URL")
    SEED_DEMO_DATA: bool = Field(False, description="Seed demo data on startup")
    
    # File upload
    UPLOAD_DIR: str = Field("./uploads", description="Upload directory")
    MAX_FILE_SIZE_MB: int = Field(20, description="Maximum file size in MB")
    MAX_UPLOAD_COUNT: int = Field(50, description="Maximum upload count per batch")
    ALLOWED_FILE_TYPES: List[str] = Field(["image/jpeg", "image/png", "application/pdf"], description="Allowed file types")
    
    # Reports
    REPORT_DIR: str = Field("./reports", description="Report directory")
    
    # CORS — comma-separated origins
    CORS_ORIGINS: str = Field("http://localhost:5173,http://localhost:5174,http://127.0.0.1:5173,http://127.0.0.1:5174", description="Comma-separated CORS origins")
    
    # OCR (optional — set path to tesseract binary)
    TESSERACT_PATH: Optional[str] = Field(None, description="Path to Tesseract OCR binary")
    
    # Server
    HOST: str = Field("127.0.0.1", description="Server host")
    PORT: int = Field(8000, description="Server port")
    
    # Security
    SESSION_EXPIRY_HOURS: int = Field(12, description="Session expiry in hours")
    PASSWORD_HASH_ITERATIONS: int = Field(14, description="Password hash iterations (2^n)")
    
    # Worker (future use)
    ENABLE_BACKGROUND_WORKERS: bool = Field(False, description="Enable background workers")
    WORKER_MAX_JOBS: int = Field(10, description="Maximum concurrent worker jobs")

    @field_validator("APP_ENV")
    @classmethod
    def validate_app_env(cls, v: str) -> str:
        allowed = ["development", "testing", "staging", "production"]
        if v not in allowed:
            raise ValueError(f"APP_ENV must be one of {allowed}")
        return v

    @field_validator("LOG_LEVEL")
    @classmethod
    def validate_log_level(cls, v: str) -> str:
        allowed = ["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"]
        if v.upper() not in allowed:
            raise ValueError(f"LOG_LEVEL must be one of {allowed}")
        return v.upper()

    @field_validator("MAX_FILE_SIZE_MB")
    @classmethod
    def validate_max_file_size(cls, v: int) -> int:
        if v < 1 or v > 100:
            raise ValueError("MAX_FILE_SIZE_MB must be between 1 and 100 MB")
        return v

    @property
    def cors_origins_list(self) -> List[str]:
        """Split comma-separated CORS origins into a list."""
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def max_file_size_bytes(self) -> int:
        """Maximum file size in bytes."""
        return self.MAX_FILE_SIZE_MB * 1024 * 1024

    @property
    def is_production(self) -> bool:
        """Check if running in production environment."""
        return self.APP_ENV == "production"

    @property
    def is_development(self) -> bool:
        """Check if running in development environment."""
        return self.APP_ENV == "development"

    model_config = {
        "env_file": ".env",
        "env_file_encoding": "utf-8",
        "case_sensitive": True,
    }


settings = Settings()


def setup_logging():
    """Configure logging based on settings."""
    logging_level = getattr(logging, settings.LOG_LEVEL)
    
    logging.basicConfig(
        level=logging_level,
        format=settings.LOG_FORMAT,
        datefmt="%Y-%m-%d %H:%M:%S",
    )
    
    # Reduce noise from third-party libraries
    logging.getLogger("sqlalchemy.engine").setLevel(logging.WARNING if settings.is_production else logging.INFO)
    logging.getLogger("uvicorn.access").setLevel(logging.WARNING if settings.is_production else logging.INFO)
    
    return logging.getLogger(__name__)