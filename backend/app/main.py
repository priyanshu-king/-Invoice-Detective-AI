"""
Invoice Detective AI — Main FastAPI Application.
"""

import time
from pathlib import Path
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from starlette.middleware.base import BaseHTTPMiddleware
import logging

from app.core.config import settings, setup_logging
from app.core.exceptions import InvoiceDetectiveError, http_exception_from_error
from app.core.responses import ErrorResponse, HealthResponse, ERROR_RESPONSE_EXAMPLES
from app.database.config import init_db, close_db_connections
from app.api.v1 import api_router

# Setup logging
logger = setup_logging()


class LoggingMiddleware(BaseHTTPMiddleware):
    """Middleware for logging HTTP requests and responses."""
    
    async def dispatch(self, request: Request, call_next):
        # Log request
        start_time = time.time()
        logger.info(
            f"Request: {request.method} {request.url.path} - "
            f"Client: {request.client.host if request.client else 'unknown'}"
        )
        
        # Process request
        try:
            response = await call_next(request)
        except Exception as exc:
            # Log unhandled exceptions
            logger.error(
                f"Unhandled exception: {exc} - "
                f"{request.method} {request.url.path}"
            )
            raise
        
        # Log response
        process_time = (time.time() - start_time) * 1000
        logger.info(
            f"Response: {request.method} {request.url.path} - "
            f"Status: {response.status_code} - "
            f"Duration: {process_time:.2f}ms"
        )
        
        # Add process time header
        response.headers["X-Process-Time"] = f"{process_time:.2f}ms"
        
        return response


class ErrorHandlingMiddleware(BaseHTTPMiddleware):
    """Middleware for handling application errors."""
    
    async def dispatch(self, request: Request, call_next):
        try:
            return await call_next(request)
        except InvoiceDetectiveError as exc:
            # Convert application errors to HTTP exceptions
            http_exc = http_exception_from_error(exc)
            return JSONResponse(
                status_code=http_exc.status_code,
                content={
                    "message": http_exc.detail.get("message", "Unknown error"),
                    "code": http_exc.detail.get("code", "unknown_error"),
                    "details": http_exc.detail.get("details"),
                    "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                }
            )
        except Exception as exc:
            # Log unexpected errors
            logger.error(f"Unexpected error: {exc}", exc_info=True)
            return JSONResponse(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                content={
                    "message": "An unexpected error occurred",
                    "code": "internal_error",
                    "details": str(exc) if settings.DEBUG else None,
                    "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                }
            )


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Lifespan context manager for application startup and shutdown.
    
    Yields:
        None
    """
    # Startup
    logger.info(f"Starting {settings.APP_NAME} v{settings.APP_VERSION}")
    logger.info(f"Environment: {settings.APP_ENV}")
    
    # Create necessary directories
    BASE_DIR = Path(__file__).resolve().parent.parent.parent
    UPLOAD_DIR = BASE_DIR / settings.UPLOAD_DIR
    REPORT_DIR = BASE_DIR / settings.REPORT_DIR
    
    for directory in [UPLOAD_DIR, REPORT_DIR]:
        directory.mkdir(parents=True, exist_ok=True)
        logger.info(f"Directory ready: {directory}")
    
    # Initialize database
    init_db()
    logger.info("Database initialized")
    
    # Application is ready
    logger.info(f"Application ready on {settings.HOST}:{settings.PORT}")
    yield
    
    # Shutdown
    logger.info("Shutting down application...")
    close_db_connections()
    logger.info("Application shutdown complete")


# Create FastAPI application
app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="AI-powered invoice auditing SaaS platform for businesses.",
    docs_url="/docs" if settings.DEBUG else None,
    redoc_url="/redoc" if settings.DEBUG else None,
    openapi_url="/openapi.json" if settings.DEBUG else None,
    lifespan=lifespan,
    responses=ERROR_RESPONSE_EXAMPLES,
)

# Add middleware
app.add_middleware(LoggingMiddleware)
app.add_middleware(ErrorHandlingMiddleware)
app.add_middleware(GZipMiddleware, minimum_size=1000)

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["X-Process-Time", "Content-Disposition"],
)

# Exception handlers
@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """Handle validation errors."""
    errors = []
    for error in exc.errors():
        errors.append({
            "field": ".".join(str(loc) for loc in error.get("loc", [])),
            "message": error.get("msg"),
            "type": error.get("type"),
        })
    
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content=ErrorResponse(
            message="Validation error",
            code="validation_error",
            details={"errors": errors},
        ).dict()
    )


@app.exception_handler(InvoiceDetectiveError)
async def invoice_detective_error_handler(request: Request, exc: InvoiceDetectiveError):
    """Handle application errors."""
    http_exc = http_exception_from_error(exc)
    return JSONResponse(
        status_code=http_exc.status_code,
        content=ErrorResponse(
            message=exc.message,
            code=exc.code or "application_error",
            details=exc.details,
        ).dict()
    )


# Include API routers
app.include_router(api_router, prefix=settings.API_V1_PREFIX)


# Root endpoint
@app.get("/", tags=["root"])
async def root() -> dict[str, Any]:
    """Root endpoint with basic application info."""
    return {
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "environment": settings.APP_ENV,
        "status": "online",
        "docs": "/docs" if settings.DEBUG else None,
        "api": settings.API_V1_PREFIX,
    }


# Health check endpoint
@app.get("/health", tags=["health"], response_model=HealthResponse)
async def health() -> HealthResponse:
    """Health check endpoint."""
    from app.database.config import engine
    
    # Check database connection
    db_status = "unknown"
    try:
        with engine.connect() as conn:
            conn.execute("SELECT 1")
            db_status = "connected"
    except Exception as e:
        logger.error(f"Database health check failed: {e}")
        db_status = "disconnected"
    
    # Get disk usage (simplified)
    import shutil
    disk_usage = None
    try:
        total, used, free = shutil.disk_usage("/")
        disk_usage = {
            "total_gb": total / (1024 ** 3),
            "used_gb": used / (1024 ** 3),
            "free_gb": free / (1024 ** 3),
            "percent_used": (used / total) * 100,
        }
    except Exception as e:
        logger.warning(f"Disk usage check failed: {e}")
    
    return HealthResponse(
        status="healthy",
        version=settings.APP_VERSION,
        environment=settings.APP_ENV,
        database_status=db_status,
        disk_usage=disk_usage,
    )


# Ready check endpoint (for load balancers)
@app.get("/ready", tags=["health"])
async def ready() -> dict[str, Any]:
    """Readiness check endpoint for load balancers."""
    from app.database.config import engine
    
    try:
        with engine.connect() as conn:
            conn.execute("SELECT 1")
        return {"status": "ready", "database": "connected"}
    except Exception as e:
        logger.error(f"Readiness check failed: {e}")
        return {"status": "not_ready", "database": "disconnected"}


# Info endpoint
@app.get("/info", tags=["info"])
async def info() -> dict[str, Any]:
    """Application information endpoint."""
    import platform
    import sys
    
    return {
        "app": {
            "name": settings.APP_NAME,
            "version": settings.APP_VERSION,
            "environment": settings.APP_ENV,
            "debug": settings.DEBUG,
        },
        "server": {
            "host": settings.HOST,
            "port": settings.PORT,
            "api_prefix": settings.API_V1_PREFIX,
        },
        "system": {
            "python_version": sys.version,
            "platform": platform.platform(),
            "processor": platform.processor(),
        },
        "limits": {
            "max_file_size_mb": settings.MAX_FILE_SIZE_MB,
            "max_upload_count": settings.MAX_UPLOAD_COUNT,
        },
        "features": {
            "background_workers": settings.ENABLE_BACKGROUND_WORKERS,
            "ocr_enabled": settings.TESSERACT_PATH is not None,
        },
    }