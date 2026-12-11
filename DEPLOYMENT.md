# Invoice Detective AI — Free Production Deployment Guide

This guide deploys **Invoice Detective AI** at **₹0 / \$0 hosting cost** using your actual architecture:
- **Frontend:** React 19 + TypeScript + Vite (`frontend/`) on **Vercel Hobby (`*.vercel.app`)**
- **Backend:** FastAPI + SQLAlchemy 2.0 + Alembic + PyMuPDF + Tesseract OCR (`app/`) on **Render Free Web Service (Docker via `Dockerfile` & `render.yaml`)**
- **Database:** **Neon Free PostgreSQL** (`0.5 GB` storage, persistent serverless Postgres)
- **Email Notifications:** **Resend Free HTTPS API** (`3,000 emails/month`, over HTTPS port `443`) — or **Koyeb / Railway / Fly** if outbound SMTP port `587` is permitted; note **Render Free blocks outbound SMTP ports 25/465/587** (see Limitations below).

---

## 1. Free Hosting Limitations (Read Before Deploying)

1. **Outbound SMTP Port 587 Is Blocked on Render Free Tier**
   - Gmail SMTP (`smtp.gmail.com:587`) works locally on your PC, **but Render blocks outbound SMTP ports 25, 465, and 587 on all free web services**.
   - **Solution already built into `app/services/email.py`:** Switch `EMAIL_PROVIDER=resend` on Render Free and set `RESEND_API_KEY` + `EMAIL_FROM`. Resend sends over standard HTTPS port `443`, which works reliably on Render Free. (Your Gmail `invoiceai85@gmail.com` stays as `ADMIN_EMAIL` so admin alerts still arrive in Gmail.)
2. **15-Minute Idle Spin-Down (Cold Starts)**
   - Render Free puts the backend container to sleep after 15 minutes of inactivity. The first API request after sleeping takes ~30–50 seconds.
3. **Ephemeral Local Disk for Uploaded Files**
   - Neon PostgreSQL persists all accounts, workspaces, invoice records, line items, audit findings, POs, billing history, and logs permanently.
   - However, files saved to `/srv/app/uploads` and `/srv/app/reports` on a free Render container are wiped when the container restarts or redeploys. For permanent PDF persistence across restarts on a free plan, attach external object storage (e.g., Cloudflare R2 Free `10 GB`).
4. **Free PostgreSQL Quota**
   - Neon Free provides `0.5 GB` storage and monthly compute-hour limits. Render's own built-in free Postgres expires after 30–90 days, so use **Neon Free** (or free up one project slot in Supabase).

---

## 2. Step-by-Step Deployment

### Step A — Create Free PostgreSQL Database (Neon)
1. Sign up free at **neon.tech** and create project `invoice-detective-prod`.
2. Copy the PostgreSQL connection string (e.g. `postgresql://user:pass@ep-xxx.aws.neon.tech/neondb?sslmode=require`).
3. Keep this URL strictly for Render's `DATABASE_URL` environment variable — never commit it to Git.

### Step B — Push Code to GitHub
Push this repository (excluding `.env`, which is git-ignored) to your GitHub repo (`priyanshu-king/-Invoice-Detective-AI`):
```powershell
git add -A
git commit -m "Prepare production free deployment config"
git push origin main
```

### Step C — Deploy Backend on Render Free (Docker)
1. Go to **dashboard.render.com** → **New +** → **Blueprint** (or **Web Service**), connect `priyanshu-king/-Invoice-Detective-AI`, and select `render.yaml` (`plan: free`, `runtime: docker`).
2. Add the environment variables in Render Dashboard → **Environment**:

| Variable | Value / Notes | Secret? |
|---|---|---|
| `DATABASE_URL` | Your Neon `postgresql://...?sslmode=require` URL | Yes |
| `APP_ENV` | `production` | No |
| `ALLOW_PUBLIC_AUTH` | `true` (required for non-localhost auth) | No |
| `DEBUG` | `false` | No |
| `APP_SECRET_KEY` | Random 32+ char string (`generateValue: true` in `render.yaml`) | Yes |
| `FRONTEND_BASE_URL` | `https://<your-app>.vercel.app` | No |
| `CORS_ORIGINS` | `https://<your-app>.vercel.app` | No |
| `CORS_ORIGIN_REGEX` | Optional: `^https://invoice-detective-.*\.vercel\.app$` for preview builds | No |
| `PLATFORM_ADMIN_EMAILS` | `invoiceai85@gmail.com` | No |
| `EMAIL_PROVIDER` | `resend` (for Render Free HTTPS email delivery) | No |
| `RESEND_API_KEY` | Your Resend API key (`re_...`) | Yes |
| `EMAIL_FROM` | Your Resend sender address (e.g., `onboarding@resend.dev` for testing or verified domain) | No |
| `ADMIN_EMAIL` | `invoiceai85@gmail.com` | No |
| `BUSINESS_NOTIFY_EMAIL` | `invoiceai85@gmail.com` | No |
| `SUPPORT_EMAIL` | `invoiceai85@gmail.com` | No |
| `RAZORPAY_MODE` | `test` (keep Test Mode until explicit live approval) | No |
| `RAZORPAY_LIVE_APPROVED` | `false` | No |
| `RAZORPAY_KEY_ID` | Optional Razorpay test key (`rzp_test_...`) | No |
| `RAZORPAY_KEY_SECRET` | Optional Razorpay test secret | Yes |
| `RAZORPAY_WEBHOOK_SECRET` | Optional Razorpay webhook secret | Yes |

3. Wait for Render build & startup. Alembic (`0005_saas_platform`) runs automatically on startup via `init_db()`.
4. Confirm health check at `https://<your-render-service>.onrender.com/health` returns `{"status":"healthy","version":"1.0.0-mvp","environment":"production"}`.

### Step D — Deploy Frontend on Vercel Hobby (`*.vercel.app`)
1. Import the GitHub repo in **Vercel Dashboard** (or deploy via Vercel CLI).
2. Set **Root Directory** to `frontend` (recommended so Vercel uses `frontend/vercel.json` and Vite preset cleanly without detecting root `api/`).
3. Add **Environment Variable** in Vercel Project Settings (**Production & Preview**):
   - `VITE_API_BASE_URL` = `https://<your-render-service>.onrender.com/api`
   - *(Never put `SMTP_PASSWORD`, `RESEND_API_KEY`, `DATABASE_URL`, `APP_SECRET_KEY`, or `RAZORPAY_KEY_SECRET` in Vercel.)*
4. Deploy to receive your free `https://<your-project>.vercel.app` URL.
5. Copy that exact `https://<your-project>.vercel.app` URL back into Render's `FRONTEND_BASE_URL` and `CORS_ORIGINS` env vars, then restart/redeploy Render once so CORS allows your live Vercel origin.

---

## 3. Post-Deployment Verification Checklist

After both services are live:
1. Open `https://<your-render-service>.onrender.com/health` → verify HTTP `200` (`environment: "production"`).
2. Open `https://<your-project>.vercel.app/` → verify Landing Page loads with `0` browser console errors.
3. Submit a **Contact** or **Demo Request** enquiry on `#contact-us` → verify HTTP `201`, database persistence in `#admin`, and email confirmation delivery.
4. Register a customer account at `#register` → verify `POST /api/auth/register` succeeds (confirms `ALLOW_PUBLIC_AUTH=true` + CORS) and redirects to `#overview`.
5. Upload a sample PDF/PNG invoice on `#upload` → inspect extraction, arithmetic/duplicate findings in `#review`, test Purchase Order creation/matching, and test CSV export.
