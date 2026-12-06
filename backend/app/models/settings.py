from datetime import datetime, timezone
from sqlalchemy import Integer, String, Text, DateTime
from sqlalchemy.orm import Mapped, mapped_column
from app.db.base import Base

class BusinessSettings(Base):
    # Company details start blank on a new installation; the administrator enters them in
    # Settings -> Business. State, invoice prefix and terms are working defaults, not sample data.
    __tablename__ = "business_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    business_name: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    owner_name: Mapped[str | None] = mapped_column(String(255), default=None, nullable=True)
    gstin: Mapped[str | None] = mapped_column(String(32), default=None, nullable=True)
    phone: Mapped[str | None] = mapped_column(String(32), default=None, nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), default=None, nullable=True)
    address: Mapped[str | None] = mapped_column(Text, default=None, nullable=True)
    city: Mapped[str | None] = mapped_column(String(128), default=None, nullable=True)
    state: Mapped[str] = mapped_column(String(128), default="Telangana", nullable=False)
    state_code: Mapped[str] = mapped_column(String(4), default="36", nullable=False)
    
    bank_name: Mapped[str | None] = mapped_column(String(128), default=None, nullable=True)
    account_number: Mapped[str | None] = mapped_column(String(64), default=None, nullable=True)
    ifsc_code: Mapped[str | None] = mapped_column(String(32), default=None, nullable=True)
    
    invoice_prefix: Mapped[str] = mapped_column(String(16), default="INV", nullable=False)
    terms_and_conditions: Mapped[str | None] = mapped_column(Text, default="1. Goods once sold will not be taken back.\n2. Interest @ 18% p.a. will be charged on overdue payments.", nullable=True)
    
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))
