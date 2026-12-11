"""Verify Gmail SMTP configuration and optionally send a live test notification.

Usage:
    .venv\\Scripts\\python.exe scripts\\verify_gmail_smtp.py
"""

from datetime import datetime
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.config import settings  # noqa: E402
from app.database import SessionLocal, init_db  # noqa: E402
from app.services.email import (  # noqa: E402
    format_submission_timestamps,
    get_email_configuration_status,
    send_transactional_email,
)


def main() -> int:
    status_info = get_email_configuration_status()
    print(f"Email Provider : {status_info['provider']}")
    print(f"SMTP Server    : {status_info['smtp_host']}:{status_info['smtp_port']} (secure={status_info['smtp_secure']}, starttls={status_info['smtp_use_tls']})")
    print(f"Admin Email Set: {status_info['admin_email_configured']}")
    print(f"Ready          : {status_info['ready']}")

    if status_info["provider"] != "smtp":
        print(f"Gmail SMTP verifier requires EMAIL_PROVIDER=smtp (currently '{status_info['provider']}').")
        return 2

    if not status_info["ready"]:
        print(f"Missing Fields : {', '.join(status_info['missing_fields'])}")
        print("\nManual step required to connect Gmail SMTP:")
        print("1. Enable 2-Step Verification on invoiceai85@gmail.com and create a Google App Password.")
        print("2. Set SMTP_PASSWORD=<16-char-app-password> inside d:\\Invoice Detective AI\\.env")
        print("3. Restart the backend server and re-run this script to verify real inbox delivery.")
        return 2

    target = settings.admin_notify_email
    init_db()
    db = SessionLocal()
    try:
        log = send_transactional_email(
            db,
            recipient_email=target,
            template_name="smtp_health_verification",
            subject=f"[Invoice Detective] Live Gmail SMTP Verification ({datetime.utcnow().strftime('%Y-%m-%d %H:%M UTC')})",
            text_body=(
                "This is an automated verification email from Invoice Detective AI.\n\n"
                f"Target Admin Email: {target}\n"
                f"Verified At: {format_submission_timestamps()}\n"
                "No sensitive financial documents or credentials are included."
            ),
            sender_kind="support",
            dedupe_window_seconds=0,
        )
        db.commit()
        if log.status == "sent":
            print(f"DELIVERY_CONFIRMED: SMTP server accepted test email to {target} (log #{log.id}).")
            return 0
        print(f"DELIVERY_FAILED: status={log.status} error={log.error_message}")
        return 1
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
