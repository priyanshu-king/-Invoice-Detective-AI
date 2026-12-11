"""Create missing application tables and add legacy columns safely.

Revision ID: 0001_additive
Revises:
"""

import sqlalchemy as sa
from alembic import op

from app.database import apply_sqlite_additive_upgrades
from app.models import Base


revision = "0001_additive"
down_revision = None
branch_labels = None
depends_on = None


def _add_missing_column(table: str, column: sa.Column) -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if inspector.has_table(table) and column.name not in {
        item["name"] for item in inspector.get_columns(table)
    }:
        op.add_column(table, column)


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind)
    if bind.dialect.name == "sqlite":
        apply_sqlite_additive_upgrades(bind)
        return

    _add_missing_column(
        "invoices",
        sa.Column("workspace_id", sa.Integer(), sa.ForeignKey("workspaces.id"), nullable=True),
    )
    _add_missing_column("invoices", sa.Column("tax_rate", sa.Float(), nullable=True))
    _add_missing_column("invoices", sa.Column("vendor_address", sa.Text(), nullable=True))
    _add_missing_column(
        "invoices", sa.Column("discount_amount", sa.Numeric(20, 4), nullable=True)
    )
    _add_missing_column("invoices", sa.Column("extraction_method", sa.String(50), nullable=True))
    _add_missing_column(
        "invoices",
        sa.Column("processing_status", sa.String(20), nullable=False, server_default="completed"),
    )
    _add_missing_column("invoices", sa.Column("processing_error", sa.Text(), nullable=True))
    _add_missing_column(
        "findings",
        sa.Column(
            "suggested_action",
            sa.Text(),
            nullable=False,
            server_default=(
                "Review the source invoice and supporting records. Correct inaccurate fields, "
                "then mark the finding reviewed or resolved."
            ),
        ),
    )
    _add_missing_column(
        "purchase_order_comparisons", sa.Column("po_currency", sa.String(3), nullable=True)
    )
    _add_missing_column("purchase_orders", sa.Column("order_date", sa.Date(), nullable=True))
    _add_missing_column(
        "purchase_orders",
        sa.Column("tax_rate", sa.Float(), nullable=False, server_default="0"),
    )
    _add_missing_column(
        "purchase_order_line_items",
        sa.Column("amount", sa.Numeric(20, 4), nullable=True),
    )

    inspector = sa.inspect(bind)
    if inspector.has_table("invoices"):
        existing_indexes = {
            idx.get("name") for idx in inspector.get_indexes("invoices")
        }
        if "ix_invoices_workspace_id" not in existing_indexes:
            op.create_index("ix_invoices_workspace_id", "invoices", ["workspace_id"])


def downgrade() -> None:
    # Schema rollback is intentionally non-destructive; existing application data must remain.
    pass
