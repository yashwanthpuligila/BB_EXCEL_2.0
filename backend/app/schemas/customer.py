import uuid
from datetime import datetime, date
from decimal import Decimal
from pydantic import BaseModel, EmailStr

class CustomerBase(BaseModel):
    name: str
    business_name: str
    phone: str | None = None
    email: str | None = None
    gstin: str | None = None
    area: str = "Wholesale"
    billing_address: str | None = None
    shipping_address: str | None = None
    state: str = "Telangana"
    state_code: str = "36"
    notes: str | None = None

class CustomerCreate(CustomerBase):
    pass

class CustomerUpdate(BaseModel):
    name: str | None = None
    business_name: str | None = None
    phone: str | None = None
    email: str | None = None
    gstin: str | None = None
    area: str | None = None
    billing_address: str | None = None
    shipping_address: str | None = None
    state: str | None = None
    state_code: str | None = None
    notes: str | None = None
    is_archived: bool | None = None

class CustomerResponse(CustomerBase):
    id: uuid.UUID
    customer_code: str
    is_archived: bool
    created_at: datetime
    updated_at: datetime

    # Computed fields for customers screen
    total_spend: Decimal = Decimal("0.00")
    invoices_count: int = 0
    last_order_date: date | None = None
    recent_products: list[str] = []

    class Config:
        from_attributes = True

class CustomerDetailResponse(CustomerResponse):
    outstanding_balance: Decimal = Decimal("0.00")
