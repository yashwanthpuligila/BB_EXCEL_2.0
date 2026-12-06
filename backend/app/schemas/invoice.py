import uuid
from datetime import datetime, date
from decimal import Decimal
from typing import Any
from pydantic import BaseModel, Field
from app.models.invoice import InvoiceType, InvoiceStatus
from app.schemas.invoice_form import InvoiceCustomFieldValueResponse

class NewCustomerDetails(BaseModel):
    """Details of a customer that does not exist yet; saved with the invoice."""
    phone: str | None = Field(default=None, max_length=64)
    email: str | None = Field(default=None, max_length=255)
    gstin: str | None = Field(default=None, max_length=32)
    address: str | None = Field(default=None, max_length=2000)
    state: str | None = Field(default=None, max_length=128)
    notes: str | None = Field(default=None, max_length=4000)

class NewProductDetails(BaseModel):
    """Details of a product that is not in the catalog yet; saved with the invoice."""
    sku: str | None = Field(default=None, max_length=64)
    category: str | None = Field(default=None, max_length=128)
    unit: str | None = Field(default=None, max_length=32)
    tax_rate: Decimal | None = None
    hsn_code: str | None = Field(default=None, max_length=16)
    description: str | None = Field(default=None, max_length=4000)

class InvoiceItemCreate(BaseModel):
    product_id: uuid.UUID | None = None
    product_name: str | None = None
    sku: str | None = None
    quantity: Decimal = Field(gt=0)
    unit_price: Decimal = Field(ge=0)
    discount: Decimal = Field(default=Decimal("0.00"), ge=0)
    tax_rate: Decimal = Decimal("0.00")
    # A typed product (no product_id) is added to the Products catalog when the invoice is saved
    save_to_catalog: bool = False
    product_details: NewProductDetails | None = None
    # Create it even though a similar product exists (after the user chose "create a separate one")
    create_new_product: bool = False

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
    # A new customer (shop_name not matching an existing one) is saved with these details
    customer_details: NewCustomerDetails | None = None
    # Create a new customer even though a similar one exists (the user chose "create a separate one")
    create_new_customer: bool = False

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
    customer_details: NewCustomerDetails | None = None
    create_new_customer: bool = False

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
    # Set on create/update responses: records saved together with this invoice
    created_customer: str | None = None
    created_products: list[str] = []

class BulkDeleteRequest(BaseModel):
    invoice_ids: list[uuid.UUID]

