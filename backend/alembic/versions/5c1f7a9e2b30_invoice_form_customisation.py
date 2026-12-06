"""invoice form customisation: layout preferences and custom field values

Revision ID: 5c1f7a9e2b30
Revises: 38d5a3b2d457
Create Date: 2026-12-06 12:00:00.000000

Adds two new tables and changes no existing table or row. BB_EXL also creates missing tables
at start-up (Base.metadata.create_all), so each table is created here only if it is not there yet.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = '5c1f7a9e2b30'
down_revision: Union[str, Sequence[str], None] = '38d5a3b2d457'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_table(name: str) -> bool:
    return sa.inspect(op.get_bind()).has_table(name)


def upgrade() -> None:
    uuid_type = postgresql.UUID(as_uuid=True)
    if not _has_table("invoice_form_layouts"):
        op.create_table(
            "invoice_form_layouts",
            sa.Column("id", uuid_type, primary_key=True),
            sa.Column("scope_key", sa.String(64), nullable=False),
            sa.Column("scope", sa.String(16), nullable=False),
            sa.Column("user_id", uuid_type, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=True),
            sa.Column("schema_version", sa.Integer(), nullable=False),
            sa.Column("layout", sa.JSON(), nullable=False),
            sa.Column("updated_by", uuid_type, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.UniqueConstraint("scope_key", name="uq_invoice_form_layouts_scope_key"),
        )
        op.create_index("ix_invoice_form_layouts_user_id", "invoice_form_layouts", ["user_id"])

    if not _has_table("invoice_custom_field_values"):
        op.create_table(
            "invoice_custom_field_values",
            sa.Column("id", uuid_type, primary_key=True),
            sa.Column("invoice_id", uuid_type, sa.ForeignKey("invoices.id", ondelete="CASCADE"), nullable=False),
            sa.Column("field_key", sa.String(64), nullable=False),
            sa.Column("label", sa.String(120), nullable=False),
            sa.Column("field_type", sa.String(16), nullable=False),
            sa.Column("value", sa.Text(), nullable=False),
            sa.Column("show_on_pdf", sa.Boolean(), nullable=False),
            sa.Column("sort_order", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.UniqueConstraint("invoice_id", "field_key", name="uq_invoice_custom_field_values_invoice_key"),
        )
        op.create_index("ix_invoice_custom_field_values_invoice_id", "invoice_custom_field_values", ["invoice_id"])


def downgrade() -> None:
    if _has_table("invoice_custom_field_values"):
        op.drop_table("invoice_custom_field_values")
    if _has_table("invoice_form_layouts"):
        op.drop_table("invoice_form_layouts")
