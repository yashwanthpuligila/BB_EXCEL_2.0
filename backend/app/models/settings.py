from datetime import datetime, timezone
from sqlalchemy import Integer, String, Text, DateTime
from sqlalchemy.orm import Mapped, mapped_column
from app.db.base import Base

class BusinessSettings(Base):
    __tablename__ = "business_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    business_name: Mapped[str] = mapped_column(String(255), default="Sri Laxmi Gayatri Traders", nullable=False)
    owner_name: Mapped[str | None] = mapped_column(String(255), default="Sri Laxmi Gayatri", nullable=True)
    gstin: Mapped[str | None] = mapped_column(String(32), default="36ABCDE1234F1Z5", nullable=True)
    phone: Mapped[str | None] = mapped_column(String(32), default="+91 98765 43210", nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), default="contact@srilaxmigayatritraders.com", nullable=True)
    address: Mapped[str | None] = mapped_column(Text, default="Main Road, Commercial Complex", nullable=True)
    city: Mapped[str | None] = mapped_column(String(128), default="Manchiryial", nullable=True)
    state: Mapped[str] = mapped_column(String(128), default="Telangana", nullable=False)
    state_code: Mapped[str] = mapped_column(String(4), default="36", nullable=False)
    
    bank_name: Mapped[str | None] = mapped_column(String(128), default="State Bank of India", nullable=True)
    account_number: Mapped[str | None] = mapped_column(String(64), default="30987654321", nullable=True)
    ifsc_code: Mapped[str | None] = mapped_column(String(32), default="SBIN0001234", nullable=True)
    
    invoice_prefix: Mapped[str] = mapped_column(String(16), default="INV", nullable=False)
    terms_and_conditions: Mapped[str | None] = mapped_column(Text, default="1. Goods once sold will not be taken back.\n2. Interest @ 18% p.a. will be charged on overdue payments.", nullable=True)
    
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))
