"""Persist extracted GST component amounts.

Revision ID: 0002_tax_components
Revises: 0001_additive
"""

import sqlalchemy as sa
from alembic import op


revision = "0002_tax_components"
down_revision = "0001_additive"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("invoices"):
        return
    existing = {column["name"] for column in inspector.get_columns("invoices")}
    for name in ("cgst_amount", "sgst_amount", "igst_amount"):
        if name not in existing:
            op.add_column("invoices", sa.Column(name, sa.Numeric(20, 4), nullable=True))


def downgrade() -> None:
    # Keep stored invoice data intact; rollback is intentionally non-destructive.
    pass
