import uuid
from datetime import datetime
from decimal import Decimal
from pydantic import BaseModel

class ProductCategoryBase(BaseModel):
    name: str
    description: str | None = None

class ProductCategoryCreate(ProductCategoryBase):
    pass

class ProductCategoryResponse(ProductCategoryBase):
    id: uuid.UUID
    created_at: datetime

    class Config:
        from_attributes = True

class ProductBase(BaseModel):
    sku: str
    name: str
    category_id: uuid.UUID | None = None
    description: str | None = None
    unit: str = "pcs"
    selling_price: Decimal
    tax_rate: Decimal = Decimal("0.00")
    hsn_code: str | None = None

class ProductCreate(ProductBase):
    pass

class ProductUpdate(BaseModel):
    sku: str | None = None
    name: str | None = None
    category_id: uuid.UUID | None = None
    description: str | None = None
    unit: str | None = None
    selling_price: Decimal | None = None
    tax_rate: Decimal | None = None
    hsn_code: str | None = None
    is_archived: bool | None = None

class ProductResponse(ProductBase):
    id: uuid.UUID
    is_archived: bool
    created_at: datetime
    updated_at: datetime
    category_name: str | None = None
    sold_count: Decimal = Decimal("0.00")
    total_revenue: Decimal = Decimal("0.00")

    class Config:
        from_attributes = True
