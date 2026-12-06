import uuid
from datetime import datetime, date
from decimal import Decimal
from typing import Any
from pydantic import BaseModel
from app.models.invoice import InvoiceType, InvoiceStatus
from app.schemas.invoice_form import InvoiceCustomFieldValueResponse

class InvoiceItemCreate(BaseModel):
    product_id: uuid.UUID | None = None
    product_name: str | None = None
    sku: str | None = None
    quantity: Decimal
    unit_price: Decimal
    discount: Decimal = Decimal("0.00")
    tax_rate: Decimal = Decimal("0.00")

class InvoiceItemResponse(BaseModel):
    id: uuid.UUID
    product_id: uuid.UUID | None = None
    product_name_snapshot: str
    sku_snapshot: str | None = None
    quantity: Decimal
    unit_price: Decimal
    discount: Decimal
    taxable_value: Decimal
    cgst_rate: Decimal
    cgst_amount: Decimal
    sgst_rate: Decimal
    sgst_amount: Decimal
    igst_rate: Decimal
    igst_amount: Decimal
    line_total: Decimal

    class Config:
        from_attributes = True

class InvoiceCreate(BaseModel):
    customer_id: uuid.UUID | None = None
    # If customer doesn't exist yet, can create on the fly with shop_name and area
    shop_name: str | None = None
    area: str | None = None
    invoice_date: date | None = None
    invoice_type: InvoiceType = InvoiceType.CURRENT
    status: InvoiceStatus = InvoiceStatus.ISSUED
    items: list[InvoiceItemCreate]
    extra_charges: Decimal = Decimal("0.00")
    extra_charges_description: str | None = None
    notes: str | None = None
    # Values of the custom fields on the user's invoice form, keyed by field key.
    custom_fields: dict[str, Any] | None = None

class InvoiceUpdate(BaseModel):
    customer_id: uuid.UUID | None = None
    shop_name: str | None = None
    area: str | None = None
    invoice_date: date | None = None
    invoice_type: InvoiceType | None = None
    status: InvoiceStatus | None = None
    items: list[InvoiceItemCreate] | None = None
    extra_charges: Decimal | None = None
    extra_charges_description: str | None = None
    notes: str | None = None
    # None leaves stored custom field values unchanged; only the keys sent are changed.
    custom_fields: dict[str, Any] | None = None

class InvoiceResponse(BaseModel):
    id: uuid.UUID
    invoice_number: str
    invoice_date: date
    invoice_type: InvoiceType
    status: InvoiceStatus
    customer_id: uuid.UUID
    customer_name_snapshot: str
    customer_area_snapshot: str | None = None
    customer_phone_snapshot: str | None = None
    items_count: int = 0
    subtotal: Decimal
    taxable_value: Decimal
    cgst_amount: Decimal
    sgst_amount: Decimal
    igst_amount: Decimal
    total_tax: Decimal
    extra_charges: Decimal
    extra_charges_description: str | None = None
    grand_total: Decimal
    amount_paid: Decimal
    balance_due: Decimal
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class InvoiceDetailResponse(InvoiceResponse):
    customer_gstin_snapshot: str | None = None
    customer_address_snapshot: str | None = None
    notes: str | None = None
    items: list[InvoiceItemResponse] = []
    payments_count: int = 0
    custom_fields: list[InvoiceCustomFieldValueResponse] = []

class BulkDeleteRequest(BaseModel):
    invoice_ids: list[uuid.UUID]

