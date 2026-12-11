"""Persist line-item tax rate and amount.

Revision ID: 0003_line_item_tax
Revises: 0002_tax_components
"""

import sqlalchemy as sa
from alembic import op


revision = "0003_line_item_tax"
down_revision = "0002_tax_components"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("line_items"):
        return
    existing = {column["name"] for column in inspector.get_columns("line_items")}
    for name, column_type in (
        ("tax_rate", sa.Numeric(7, 4)),
        ("tax_amount", sa.Numeric(20, 4)),
    ):
        if name not in existing:
            op.add_column("line_items", sa.Column(name, column_type, nullable=True))


def downgrade() -> None:
    # Keep stored invoice data intact; rollback is intentionally non-destructive.
    pass
