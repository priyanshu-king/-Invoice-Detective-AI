# Invoice Detective AI

**Intelligent Multi-Tenant Invoice Audit & Financial Governance SaaS Platform**

[![CI](https://github.com/priyanshu-king/-Invoice-Detective-AI/actions/workflows/ci.yml/badge.svg)](https://github.com/priyanshu-king/-Invoice-Detective-AI/actions/workflows/ci.yml)
![Python 3.11](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.104-009688?logo=fastapi&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=111827)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript&logoColor=white)
![PostgreSQL & SQLite](https://img.shields.io/badge/Database-PostgreSQL%20%7C%20SQLite-336791?logo=postgresql&logoColor=white)

Invoice Detective AI helps finance teams, founders, and accounts payable reviewers catch billing errors before money leaves the ledger. It combines PDF/OCR data extraction, exact `Decimal` tax and arithmetic checks, SHA-256 & fuzzy duplicate detection, purchase order matching, vendor spend intelligence, INR subscription billing (Razorpay Test Mode), transactional email alerts, and strict per-workspace tenant isolation.

---

## Architecture

```mermaid
flowchart LR
    U[Browser / Finance Team] --> FE[React 19 + Vite Frontend<br/>Vercel Hobby]
    FE -->|HTTPS JSON + Bearer Token| API[FastAPI Backend<br/>Docker / Render Free]
    API --> AUTH[scrypt Auth + RBAC + Rate Limiter]
    API --> AUDIT[PyMuPDF + Tesseract OCR<br/>Decimal Tax & PO Engine]
    API --> DB[(PostgreSQL / SQLite<br/>Alembic 0005_saas_platform)]
    API --> FILES[Workspace File Vault<br/>ws_id Scoped Storage]
    API --> BILL[Razorpay INR Billing<br/>Test Mode + HMAC Webhooks]
    API --> MAIL[SMTP / Resend Email Service<br/>No Attachments Policy]
```

---

## Key Capabilities

| Area | Implemented Capabilities |
|---|---|
| **Invoice Extraction & Review** | Upload PDF, PNG, JPG, or JPEG invoices (`<= 20 MB` validated MIME + magic bytes); PyMuPDF text parsing & local Tesseract OCR; split-screen review workspace with inline field & line-item corrections, retry extraction, and human `Approve` / `Reject` audit decisions. |
| **Deterministic Audit & Duplicate Checks** | Fixed-point `Decimal` verification across subtotals, discounts, CGST/SGST/IGST components, and grand totals; immediate SHA-256 binary duplicate rejection (`HTTP 409`); fuzzy cross-checking on vendor, invoice number, and total. |
| **Purchase Orders & Vendor Intelligence** | Purchase Order CRUD with line-item matching (quantity, unit price, currency, total discrepancies); per-vendor spend analytics, risk breakdowns, and monthly trends. |
| **Reports & Exports** | Six filterable report views, formula-sanitized CSV exports (invoices, findings, summaries), and print-ready PDF summaries. |
| **Multi-Tenant SaaS & Security** | Isolated workspaces scoped by `workspace_id`, salted `scrypt` passwords, SHA-256 hashed 12h bearer sessions, email verification & password recovery, RBAC (`owner`, `admin`, `reviewer`, `viewer`), rate limiting, audit logging, and permanent workspace deletion. |
| **INR Billing & Owner Console** | 4 INR plans (`Free`, `Starter`, `Finance Team`, `Business`) with monthly/yearly billing, server-side Razorpay Test Mode order creation, HMAC payment & webhook verification, monthly invoice quotas, and an owner-only `#admin` console for customers, payments, enquiries, logs, and DB backups. |
| **Secure Email Notifications** | Gmail SMTP (`STARTTLS` / `SSL`) and Resend HTTPS delivery with plain-text + HTML notifications for Contact, Demo Request, Pricing Enquiry, Support, and Registrations—complete with CRLF header sanitization, sensitive card/token scrubbing, honeypot/timing spam defense, and zero file attachments. |
| **Public Website & UX** | Dark & light global themes, responsive Starvy-inspired landing page, `About`, `Contact / Demo / Support / Pricing` enquiry flows, `Terms of Service`, `Privacy Policy`, and `Refund & Cancellation Policy`. |

---

## Repository Layout

```text
├── app/                     # FastAPI application, routers, SQLAlchemy models, Alembic integration, services
│   ├── routers/             # auth, invoices, purchase_orders, reports, vendors, settings, support, billing, admin
│   ├── services/            # extraction, detection, intelligence, billing, email, audit, rate_limit
│   └── utils/               # workspace-scoped file handling & MIME checks
├── frontend/                # React 19 + TypeScript + Vite SPA
│   └── src/
│       ├── components/      # landing, auth, layout, modules (overview, review, POs, billing, admin, etc.)
│       └── __tests__/       # Vitest regression suite
├── migrations/              # Additive Alembic database revisions (up to 0005_saas_platform)
├── scripts/                 # Operational helpers (verify_gmail_smtp.py)
├── tests/                   # 66 backend unit & integration tests (pytest)
├── Dockerfile               # Production non-root container (FastAPI + Tesseract OCR + psycopg2)
├── render.yaml              # Render Free Docker deployment blueprint
├── vercel.json              # Vercel SPA configuration
├── DEPLOYMENT.md            # Free deployment guide (Vercel + Render Free + Neon Free PostgreSQL)
└── SECURITY.md              # Security controls & vulnerability reporting
```

---

## Local Quick Start

### Prerequisites
- Python **3.10+** and Node.js **18+**
- Optional: [Tesseract OCR](https://github.com/UB-Mannheim/tesseract/wiki) for scanned PDFs and image invoices

### 1. Backend Setup (PowerShell)
```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
- API Docs: `http://127.0.0.1:8000/docs`
- Health Check: `http://127.0.0.1:8000/health`

### 2. Frontend Setup (PowerShell)
```powershell
Set-Location .\frontend
npm ci
Copy-Item .env.example .env.local
npm run dev
```
- Web App: `http://localhost:5174/`

---

## Running Tests & Verification

```powershell
# Backend test suite (66 tests — SQLite + mocked SMTP/Razorpay isolation)
.\.venv\Scripts\python.exe -m pytest -q

# Frontend tests & production build
Set-Location .\frontend
npm test
npm run build
```

---

## Environment & Free Production Deployment

All credentials remain strictly in environment variables (never in source code or frontend bundles). Copy [.env.example](.env.example) and [frontend/.env.example](frontend/.env.example) for reference.

See **[DEPLOYMENT.md](DEPLOYMENT.md)** for full instructions to deploy free on **Vercel Hobby + Render Free (Docker) + Neon Free PostgreSQL** (`₹0` hosting, including Resend HTTPS setup notes for Render's blocked outbound SMTP ports).

---

## Security & Architecture Notes

See **[SECURITY.md](SECURITY.md)** for details on tenant isolation, authentication tokens, Razorpay test-mode verification, and email confidentiality guardrails (uploaded invoices and passwords are never emailed).
