"""Track invoice extraction attempts.

Revision ID: 0004_processing_attempts
Revises: 0003_line_item_tax
"""

import sqlalchemy as sa
from alembic import op


revision = "0004_processing_attempts"
down_revision = "0003_line_item_tax"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("invoices"):
        return
    existing = {column["name"] for column in inspector.get_columns("invoices")}
    if "processing_attempts" not in existing:
        op.add_column(
            "invoices",
            sa.Column(
                "processing_attempts",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("1"),
            ),
        )
    if "last_processing_attempt_at" not in existing:
        op.add_column(
            "invoices",
            sa.Column("last_processing_attempt_at", sa.DateTime(), nullable=True),
        )


def downgrade() -> None:
    # Keep stored processing history intact; rollback is intentionally non-destructive.
    pass
