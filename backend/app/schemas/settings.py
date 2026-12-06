from datetime import datetime
from pydantic import BaseModel

class BusinessSettingsUpdate(BaseModel):
    business_name: str | None = None
    owner_name: str | None = None
    gstin: str | None = None
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    city: str | None = None
    state: str | None = None
    state_code: str | None = None
    bank_name: str | None = None
    account_number: str | None = None
    ifsc_code: str | None = None
    invoice_prefix: str | None = None
    terms_and_conditions: str | None = None

class BusinessSettingsResponse(BaseModel):
    id: int
    business_name: str
    owner_name: str | None = None
    gstin: str | None = None
    phone: str | None = None
    email: str | None = None
    address: str | None = None
    city: str | None = None
    state: str
    state_code: str
    bank_name: str | None = None
    account_number: str | None = None
    ifsc_code: str | None = None
    invoice_prefix: str
    terms_and_conditions: str | None = None
    updated_at: datetime

    class Config:
        from_attributes = True


class ResetBusinessDataRequest(BaseModel):
    confirm: str
    full: bool = False
