"""
Serverless API for Invoice Detective AI (Vercel deployment)
This is a simplified version optimized for serverless functions.
"""

import os
import json
import tempfile
from typing import Dict, Any, Optional
from datetime import datetime
from fastapi import FastAPI, HTTPException, UploadFile, File, Form, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import psycopg2
from psycopg2.extras import RealDictCursor
import boto3
from botocore.exceptions import ClientError

app = FastAPI(
    title="Invoice Detective AI API",
    version="2.0.0",
    description="Serverless API for invoice auditing and management",
    docs_url="/docs",
    redoc_url="/redoc"
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, restrict to your frontend domain
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Database connection (using PostgreSQL on Vercel)
def get_db_connection():
    """Get PostgreSQL database connection."""
    try:
        conn = psycopg2.connect(
            host=os.environ.get("POSTGRES_HOST"),
            database=os.environ.get("POSTGRES_DATABASE"),
            user=os.environ.get("POSTGRES_USER"),
            password=os.environ.get("POSTGRES_PASSWORD"),
            port=os.environ.get("POSTGRES_PORT", 5432),
            cursor_factory=RealDictCursor
        )
        return conn
    except Exception as e:
        print(f"Database connection error: {e}")
        raise HTTPException(status_code=500, detail="Database connection failed")

# S3 client for file storage
def get_s3_client():
    """Get S3 client for file storage."""
    try:
        return boto3.client(
            's3',
            aws_access_key_id=os.environ.get("AWS_ACCESS_KEY_ID"),
            aws_secret_access_key=os.environ.get("AWS_SECRET_ACCESS_KEY"),
            region_name=os.environ.get("AWS_REGION", "us-east-1")
        )
    except Exception as e:
        print(f"S3 client error: {e}")
        raise HTTPException(status_code=500, detail="File storage service unavailable")

# Health check endpoint
@app.get("/")
async def root():
    """Root endpoint."""
    return {
        "app": "Invoice Detective AI",
        "version": "2.0.0",
        "status": "online",
        "environment": os.environ.get("ENVIRONMENT", "production"),
        "timestamp": datetime.utcnow().isoformat()
    }

@app.get("/health")
async def health_check():
    """Health check endpoint."""
    try:
        # Check database connection
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute("SELECT 1")
            db_status = "connected"
        conn.close()
    except:
        db_status = "disconnected"
    
    return {
        "status": "healthy",
        "database": db_status,
        "timestamp": datetime.utcnow().isoformat()
    }

# Authentication endpoints
@app.post("/api/auth/login")
async def login(email: str = Form(...), password: str = Form(...)):
    """User login endpoint."""
    try:
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute("""
                SELECT id, email, password_hash, is_active 
                FROM users 
                WHERE email = %s
            """, (email,))
            user = cur.fetchone()
        
        if not user:
            raise HTTPException(status_code=401, detail="Invalid credentials")
        
        # In production, use proper password verification
        # For now, this is a simplified version
        # TODO: Implement proper password hashing verification
        
        # Generate session token (simplified)
        import secrets
        token = secrets.token_urlsafe(32)
        
        # Store session in database
        with conn.cursor() as cur:
            cur.execute("""
                INSERT INTO auth_sessions (user_id, token_hash, expires_at)
                VALUES (%s, %s, NOW() + INTERVAL '12 hours')
                RETURNING id
            """, (user['id'], token))
            session_id = cur.fetchone()['id']
            conn.commit()
        
        conn.close()
        
        return {
            "access_token": token,
            "token_type": "bearer",
            "expires_at": (datetime.utcnow() + timedelta(hours=12)).isoformat(),
            "user": {
                "id": user['id'],
                "email": user['email']
            }
        }
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Login error: {e}")
        raise HTTPException(status_code=500, detail="Login failed")

# Invoice endpoints
@app.get("/api/invoices")
async def get_invoices(
    page: int = 1,
    page_size: int = 20,
    search: Optional[str] = None,
    review_status: Optional[str] = None
):
    """Get paginated list of invoices."""
    try:
        conn = get_db_connection()
        
        # Build query
        query = "SELECT * FROM invoices WHERE 1=1"
        params = []
        
        if search:
            query += " AND (vendor_name ILIKE %s OR invoice_number ILIKE %s)"
            params.extend([f"%{search}%", f"%{search}%"])
        
        if review_status:
            query += " AND review_status = %s"
            params.append(review_status)
        
        # Add pagination
        offset = (page - 1) * page_size
        query += " ORDER BY created_at DESC LIMIT %s OFFSET %s"
        params.extend([page_size, offset])
        
        with conn.cursor() as cur:
            cur.execute(query, params)
            invoices = cur.fetchall()
            
            # Get total count
            count_query = "SELECT COUNT(*) FROM invoices WHERE 1=1"
            count_params = []
            
            if search:
                count_query += " AND (vendor_name ILIKE %s OR invoice_number ILIKE %s)"
                count_params.extend([f"%{search}%", f"%{search}%"])
            
            if review_status:
                count_query += " AND review_status = %s"
                count_params.append(review_status)
            
            cur.execute(count_query, count_params)
            total = cur.fetchone()['count']
        
        conn.close()
        
        return {
            "items": invoices,
            "total": total,
            "page": page,
            "page_size": page_size,
            "total_pages": (total + page_size - 1) // page_size
        }
        
    except Exception as e:
        print(f"Get invoices error: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch invoices")

@app.post("/api/invoices/upload")
async def upload_invoice(
    file: UploadFile = File(...),
    vendor_name: Optional[str] = Form(None),
    invoice_number: Optional[str] = Form(None)
):
    """Upload and process an invoice."""
    try:
        # Validate file
        if not file.filename:
            raise HTTPException(status_code=400, detail="No file provided")
        
        allowed_types = ["application/pdf", "image/jpeg", "image/png"]
        if file.content_type not in allowed_types:
            raise HTTPException(status_code=400, detail="Invalid file type")
        
        # Read file content
        content = await file.read()
        
        # Generate unique filename
        import hashlib
        file_hash = hashlib.sha256(content).hexdigest()
        filename = f"{file_hash}_{file.filename}"
        
        # Upload to S3
        s3_client = get_s3_client()
        bucket_name = os.environ.get("S3_BUCKET_NAME")
        
        s3_client.put_object(
            Bucket=bucket_name,
            Key=f"invoices/{filename}",
            Body=content,
            ContentType=file.content_type
        )
        
        # Store metadata in database
        conn = get_db_connection()
        with conn.cursor() as cur:
            cur.execute("""
                INSERT INTO invoices (
                    file_hash, original_filename, stored_filename,
                    file_size, file_type, vendor_name, invoice_number,
                    processing_status, extraction_confidence
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING id
            """, (
                file_hash,
                file.filename,
                filename,
                len(content),
                file.content_type,
                vendor_name,
                invoice_number,
                "pending",
                "low"
            ))
            invoice_id = cur.fetchone()['id']
            conn.commit()
        
        conn.close()
        
        # TODO: Trigger async processing (OCR, extraction, etc.)
        
        return {
            "id": invoice_id,
            "message": "Invoice uploaded successfully",
            "file_hash": file_hash,
            "processing_status": "pending"
        }
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Upload error: {e}")
        raise HTTPException(status_code=500, detail="Upload failed")

# Dashboard endpoint
@app.get("/api/dashboard")
async def get_dashboard():
    """Get dashboard statistics."""
    try:
        conn = get_db_connection()
        
        with conn.cursor() as cur:
            # Total invoices
            cur.execute("SELECT COUNT(*) as total_invoices FROM invoices")
            total_invoices = cur.fetchone()['total_invoices']
            
            # Invoices by status
            cur.execute("""
                SELECT review_status, COUNT(*) as count
                FROM invoices
                GROUP BY review_status
            """)
            invoices_by_status = {row['review_status']: row['count'] for row in cur.fetchall()}
            
            # Total value by currency
            cur.execute("""
                SELECT currency, SUM(total_amount) as total
                FROM invoices
                WHERE total_amount IS NOT NULL
                GROUP BY currency
            """)
            total_value_by_currency = [
                {"currency": row['currency'], "amount": float(row['total'] or 0)}
                for row in cur.fetchall()
            ]
            
            # Recent invoices
            cur.execute("""
                SELECT id, invoice_number, vendor_name, invoice_date,
                       total_amount, currency, review_status, created_at
                FROM invoices
                ORDER BY created_at DESC
                LIMIT 10
            """)
            recent_invoices = cur.fetchall()
        
        conn.close()
        
        return {
            "total_invoices": total_invoices,
            "invoices_by_status": invoices_by_status,
            "total_value_by_currency": total_value_by_currency,
            "recent_invoices": recent_invoices,
            "timestamp": datetime.utcnow().isoformat()
        }
        
    except Exception as e:
        print(f"Dashboard error: {e}")
        raise HTTPException(status_code=500, detail="Failed to fetch dashboard data")

# Error handler
@app.exception_handler(Exception)
async def global_exception_handler(request, exc):
    """Global exception handler."""
    return JSONResponse(
        status_code=500,
        content={
            "message": "An internal server error occurred",
            "detail": str(exc) if os.environ.get("ENVIRONMENT") == "development" else None
        }
    )

# This is needed for Vercel serverless functions
if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)