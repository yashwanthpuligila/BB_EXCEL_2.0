"""customer notes and product HSN/SAC code

Revision ID: 8d2b4c6e1f07
Revises: 5c1f7a9e2b30
Create Date: 2026-12-06 18:00:00.000000

Adds two nullable columns; existing rows are not changed. BB_EXL also adds them at start-up
(app.db.schema_upgrade), so each column is added here only if it is not there yet.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '8d2b4c6e1f07'
down_revision: Union[str, Sequence[str], None] = '5c1f7a9e2b30'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_column(table: str, column: str) -> bool:
    inspector = sa.inspect(op.get_bind())
    return inspector.has_table(table) and column in {c["name"] for c in inspector.get_columns(table)}


def upgrade() -> None:
    if not _has_column("customers", "notes"):
        op.add_column("customers", sa.Column("notes", sa.Text(), nullable=True))
    if not _has_column("products", "hsn_code"):
        op.add_column("products", sa.Column("hsn_code", sa.String(16), nullable=True))


def downgrade() -> None:
    if _has_column("products", "hsn_code"):
        with op.batch_alter_table("products") as batch:
            batch.drop_column("hsn_code")
    if _has_column("customers", "notes"):
        with op.batch_alter_table("customers") as batch:
            batch.drop_column("notes")
