"""
Customisable Create Invoice form.

- InvoiceFormLayout: a saved arrangement of the Create Invoice page. A row with user_id set is
  that user's own layout; the row with scope "BUSINESS" (user_id NULL) is the administrator's
  business-wide default. Users with no row of their own get the business default, and with
  neither they get the built-in layout, which is the page as it was before customisation.
- InvoiceCustomFieldValue: the value of one custom field on one invoice. Label, type and the
  "print on invoice" flag are copied from the field definition when the value is saved, so the
  value stays readable on the invoice, its PDF and exports after the field is renamed or removed
  from a layout, and for users whose own layout does not have the field.

Both are new tables: Base.metadata.create_all adds them to an existing database on start-up
without touching the existing invoices table.
"""
import uuid
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

LAYOUT_SCOPE_USER = "USER"
LAYOUT_SCOPE_BUSINESS = "BUSINESS"


class InvoiceFormLayout(Base):
    __tablename__ = "invoice_form_layouts"
    __table_args__ = (UniqueConstraint("scope_key", name="uq_invoice_form_layouts_scope_key"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    # "business" for the business default, "user:<uuid>" for a user's own layout: one row per owner.
    scope_key: Mapped[str] = mapped_column(String(64), nullable=False)
    scope: Mapped[str] = mapped_column(String(16), nullable=False, default=LAYOUT_SCOPE_USER)
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    schema_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    layout: Mapped[dict] = mapped_column(JSON, nullable=False)
    updated_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc)
    )


class InvoiceCustomFieldValue(Base):
    __tablename__ = "invoice_custom_field_values"
    __table_args__ = (UniqueConstraint("invoice_id", "field_key", name="uq_invoice_custom_field_values_invoice_key"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    invoice_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("invoices.id", ondelete="CASCADE"), nullable=False, index=True
    )
    field_key: Mapped[str] = mapped_column(String(64), nullable=False)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    field_type: Mapped[str] = mapped_column(String(16), nullable=False)
    value: Mapped[str] = mapped_column(Text, nullable=False)
    show_on_pdf: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc)
    )

    invoice = relationship("Invoice", back_populates="custom_field_values")
