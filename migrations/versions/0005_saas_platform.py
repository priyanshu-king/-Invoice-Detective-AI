"""Add multi-tenant SaaS, email, audit, support, and INR billing tables.

Revision ID: 0005_saas_platform
Revises: 0004_processing_attempts
"""

import sqlalchemy as sa
from alembic import op


revision = "0005_saas_platform"
down_revision = "0004_processing_attempts"
branch_labels = None
depends_on = None


def _add_column_if_missing(table_name: str, column: sa.Column) -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table(table_name):
        return
    existing = {col["name"] for col in inspector.get_columns(table_name)}
    if column.name not in existing:
        op.add_column(table_name, column)


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    _add_column_if_missing(
        "users",
        sa.Column("email_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    _add_column_if_missing(
        "users",
        sa.Column("email_verified_at", sa.DateTime(), nullable=True),
    )
    _add_column_if_missing(
        "users",
        sa.Column("is_platform_admin", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    _add_column_if_missing(
        "workspace_preferences",
        sa.Column("retention_days", sa.Integer(), nullable=False, server_default=sa.text("365")),
    )

    if not inspector.has_table("email_verification_tokens"):
        op.create_table(
            "email_verification_tokens",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("token_hash", sa.String(length=64), nullable=False),
            sa.Column("expires_at", sa.DateTime(), nullable=False),
            sa.Column("used_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("token_hash"),
        )
        op.create_index("ix_email_verification_tokens_user_id", "email_verification_tokens", ["user_id"])
        op.create_index("ix_email_verification_tokens_token_hash", "email_verification_tokens", ["token_hash"])

    if not inspector.has_table("password_reset_tokens"):
        op.create_table(
            "password_reset_tokens",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("token_hash", sa.String(length=64), nullable=False),
            sa.Column("expires_at", sa.DateTime(), nullable=False),
            sa.Column("used_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("token_hash"),
        )
        op.create_index("ix_password_reset_tokens_user_id", "password_reset_tokens", ["user_id"])
        op.create_index("ix_password_reset_tokens_token_hash", "password_reset_tokens", ["token_hash"])

    if not inspector.has_table("email_logs"):
        op.create_table(
            "email_logs",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("workspace_id", sa.Integer(), sa.ForeignKey("workspaces.id", ondelete="SET NULL"), nullable=True),
            sa.Column("recipient_email", sa.String(length=254), nullable=False),
            sa.Column("template_name", sa.String(length=80), nullable=False),
            sa.Column("subject", sa.String(length=255), nullable=False),
            sa.Column("provider", sa.String(length=32), nullable=False),
            sa.Column("status", sa.String(length=24), nullable=False),
            sa.Column("provider_message_id", sa.String(length=120), nullable=True),
            sa.Column("error_message", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_email_logs_recipient_email", "email_logs", ["recipient_email"])
        op.create_index("ix_email_logs_status", "email_logs", ["status"])

    if not inspector.has_table("contact_enquiries"):
        op.create_table(
            "contact_enquiries",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("workspace_id", sa.Integer(), sa.ForeignKey("workspaces.id", ondelete="SET NULL"), nullable=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("name", sa.String(length=120), nullable=False),
            sa.Column("email", sa.String(length=254), nullable=False),
            sa.Column("company", sa.String(length=160), nullable=True),
            sa.Column("category", sa.String(length=40), nullable=False, server_default="general"),
            sa.Column("subject", sa.String(length=200), nullable=False),
            sa.Column("message", sa.Text(), nullable=False),
            sa.Column("status", sa.String(length=24), nullable=False, server_default="open"),
            sa.Column("admin_note", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_contact_enquiries_email", "contact_enquiries", ["email"])
        op.create_index("ix_contact_enquiries_status", "contact_enquiries", ["status"])

    if not inspector.has_table("audit_logs"):
        op.create_table(
            "audit_logs",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("workspace_id", sa.Integer(), sa.ForeignKey("workspaces.id", ondelete="SET NULL"), nullable=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("actor_email", sa.String(length=254), nullable=True),
            sa.Column("action", sa.String(length=80), nullable=False),
            sa.Column("resource_type", sa.String(length=60), nullable=False),
            sa.Column("resource_id", sa.String(length=64), nullable=True),
            sa.Column("ip_address", sa.String(length=64), nullable=True),
            sa.Column("details", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_audit_logs_action", "audit_logs", ["action"])
        op.create_index("ix_audit_logs_created_at", "audit_logs", ["created_at"])

    if not inspector.has_table("workspace_subscriptions"):
        op.create_table(
            "workspace_subscriptions",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("workspace_id", sa.Integer(), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False),
            sa.Column("plan_code", sa.String(length=32), nullable=False, server_default="free"),
            sa.Column("billing_cycle", sa.String(length=16), nullable=False, server_default="monthly"),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="active"),
            sa.Column("currency", sa.String(length=3), nullable=False, server_default="INR"),
            sa.Column("amount_paise", sa.Integer(), nullable=False, server_default=sa.text("0")),
            sa.Column("gateway", sa.String(length=32), nullable=False, server_default="razorpay"),
            sa.Column("gateway_mode", sa.String(length=16), nullable=False, server_default="test"),
            sa.Column("razorpay_subscription_id", sa.String(length=80), nullable=True),
            sa.Column("razorpay_customer_id", sa.String(length=80), nullable=True),
            sa.Column("current_period_start", sa.DateTime(), nullable=True),
            sa.Column("current_period_end", sa.DateTime(), nullable=True),
            sa.Column("cancelled_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("workspace_id"),
        )
        op.create_index("ix_workspace_subscriptions_status", "workspace_subscriptions", ["status"])

    if not inspector.has_table("payment_orders"):
        op.create_table(
            "payment_orders",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("workspace_id", sa.Integer(), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("plan_code", sa.String(length=32), nullable=False),
            sa.Column("billing_cycle", sa.String(length=16), nullable=False),
            sa.Column("amount_paise", sa.Integer(), nullable=False),
            sa.Column("currency", sa.String(length=3), nullable=False, server_default="INR"),
            sa.Column("gateway_mode", sa.String(length=16), nullable=False, server_default="test"),
            sa.Column("razorpay_order_id", sa.String(length=80), nullable=False),
            sa.Column("receipt", sa.String(length=64), nullable=False),
            sa.Column("status", sa.String(length=24), nullable=False, server_default="created"),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("razorpay_order_id"),
        )
        op.create_index("ix_payment_orders_workspace_id", "payment_orders", ["workspace_id"])

    if not inspector.has_table("payment_transactions"):
        op.create_table(
            "payment_transactions",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("workspace_id", sa.Integer(), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False),
            sa.Column("order_id", sa.Integer(), sa.ForeignKey("payment_orders.id", ondelete="SET NULL"), nullable=True),
            sa.Column("razorpay_order_id", sa.String(length=80), nullable=True),
            sa.Column("razorpay_payment_id", sa.String(length=80), nullable=False),
            sa.Column("plan_code", sa.String(length=32), nullable=False),
            sa.Column("billing_cycle", sa.String(length=16), nullable=False),
            sa.Column("amount_paise", sa.Integer(), nullable=False),
            sa.Column("currency", sa.String(length=3), nullable=False, server_default="INR"),
            sa.Column("status", sa.String(length=24), nullable=False),
            sa.Column("gateway_mode", sa.String(length=16), nullable=False, server_default="test"),
            sa.Column("signature_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("failure_reason", sa.Text(), nullable=True),
            sa.Column("invoice_reference", sa.String(length=64), nullable=True),
            sa.Column("paid_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("razorpay_payment_id"),
        )
        op.create_index("ix_payment_transactions_workspace_id", "payment_transactions", ["workspace_id"])
        op.create_index("ix_payment_transactions_status", "payment_transactions", ["status"])

    if not inspector.has_table("refund_records"):
        op.create_table(
            "refund_records",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("workspace_id", sa.Integer(), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False),
            sa.Column("payment_transaction_id", sa.Integer(), sa.ForeignKey("payment_transactions.id", ondelete="SET NULL"), nullable=True),
            sa.Column("razorpay_refund_id", sa.String(length=80), nullable=False),
            sa.Column("razorpay_payment_id", sa.String(length=80), nullable=True),
            sa.Column("amount_paise", sa.Integer(), nullable=False),
            sa.Column("currency", sa.String(length=3), nullable=False, server_default="INR"),
            sa.Column("status", sa.String(length=24), nullable=False, server_default="processed"),
            sa.Column("reason", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("razorpay_refund_id"),
        )
        op.create_index("ix_refund_records_workspace_id", "refund_records", ["workspace_id"])

    if not inspector.has_table("billing_webhook_events"):
        op.create_table(
            "billing_webhook_events",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("gateway", sa.String(length=32), nullable=False, server_default="razorpay"),
            sa.Column("event_id", sa.String(length=120), nullable=False),
            sa.Column("event_type", sa.String(length=80), nullable=False),
            sa.Column("signature_valid", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("payload_json", sa.Text(), nullable=False),
            sa.Column("processing_status", sa.String(length=24), nullable=False, server_default="processed"),
            sa.Column("error_message", sa.Text(), nullable=True),
            sa.Column("processed_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("event_id"),
        )
        op.create_index("ix_billing_webhook_events_event_id", "billing_webhook_events", ["event_id"])


def downgrade() -> None:
    # Keep existing customer, audit, and billing records intact; rollback is intentionally non-destructive.
    pass
