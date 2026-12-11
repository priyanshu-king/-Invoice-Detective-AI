# Security Policy

## Architectural Security Controls

Invoice Detective AI enforces the following controls in backend code:

- **Multi-Tenant Workspace Isolation:** Invoices, findings, purchase orders, vendor profiles, reports, support tickets, and uploaded files are scoped by `workspace_id` (`ws_<id>/...` storage prefix + canonical path traversal checks).
- **Authentication & RBAC:** Passwords use salted `scrypt` hashing; bearer session tokens are stored exclusively as SHA-256 digests with a 12-hour lifetime; privileged actions enforce workspace roles (`owner`, `admin`, `reviewer`, `viewer`) and owner-only platform admin guards (`PLATFORM_ADMIN_EMAILS`).
- **Email Confidentiality:** Transactional and admin emails never permit file attachments and automatically scrub card-like sequences, `Bearer` tokens, passwords, OTPs, and CRLF header-injection characters before dispatch or logging.
- **Payment Integrity:** Paid subscription features activate only after server-side Razorpay HMAC signature verification or verified webhook ingestion. Razorpay remains restricted to Test Mode (`RAZORPAY_MODE=test`, `RAZORPAY_LIVE_APPROVED=false`) until explicit production activation.
- **Database Safety:** Migrations in `migrations/` are versioned and additive via Alembic, with automatic SQLite integrity checks and snapshots prior to schema upgrades.

## Secret Management

- Never commit `.env`, `.env.*`, SQLite `*.db` files, API keys, SMTP passwords, or webhook secrets.
- Configure secrets strictly in backend environment variables (`.env` locally or Render/cloud secret settings in production).

## Reporting a Vulnerability

If you discover a security issue, please report it privately to **invoiceai85@gmail.com** with reproduction details rather than opening a public issue.
