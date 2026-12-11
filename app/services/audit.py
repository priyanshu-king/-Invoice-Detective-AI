"""Workspace & platform audit logging helper."""

import json
from typing import Any

from sqlalchemy.orm import Session

from app.models import AuditLog


def record_audit_log(
    db: Session,
    *,
    action: str,
    resource_type: str,
    resource_id: str | int | None = None,
    workspace_id: int | None = None,
    user_id: int | None = None,
    actor_email: str | None = None,
    ip_address: str | None = None,
    details: dict[str, Any] | None = None,
) -> AuditLog:
    entry = AuditLog(
        workspace_id=workspace_id,
        user_id=user_id,
        actor_email=actor_email,
        action=action,
        resource_type=resource_type,
        resource_id=str(resource_id) if resource_id is not None else None,
        ip_address=ip_address,
        details=json.dumps(details, default=str) if details else None,
    )
    db.add(entry)
    return entry
