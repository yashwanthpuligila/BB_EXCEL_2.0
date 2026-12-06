import uuid
from datetime import date
from decimal import Decimal
from pydantic import BaseModel


class ProductSuggestionResponse(BaseModel):
    product_id: uuid.UUID
    product_name: str
    sku: str | None = None
    unit: str
    category: str | None = None
    unit_price: Decimal
    suggested_quantity: Decimal
    score: float
    times_purchased: int
    last_purchased_on: date
    days_since_last_purchase: int
    last_quantity: Decimal
    average_quantity: Decimal
    usual_quantity: Decimal
    reasons: list[str]


class CustomerSuggestionsResponse(BaseModel):
    customer_id: uuid.UUID
    strategy: str
    invoices_considered: int
    suggestions: list[ProductSuggestionResponse]
