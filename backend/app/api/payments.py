import uuid
from datetime import date
from decimal import Decimal
from typing import Annotated
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.core.auth import get_current_user, require_staff
from app.models.user import User
from app.models.invoice import Invoice, InvoiceStatus
from app.models.payment import Payment, PaymentMode
from app.services.invoice_service import log_invoice_action

router = APIRouter(prefix="/invoices/{invoice_id}/payments", tags=["Payments"])

class PaymentCreate(BaseModel):
    amount: Decimal
    payment_mode: PaymentMode = PaymentMode.CASH
    payment_date: date | None = None
    reference_number: str | None = None
    notes: str | None = None

class PaymentResponse(BaseModel):
    id: uuid.UUID
    payment_number: str
    invoice_id: uuid.UUID
    customer_id: uuid.UUID
    amount: Decimal
    payment_date: date
    payment_mode: PaymentMode
    reference_number: str | None = None
    notes: str | None = None

    class Config:
        from_attributes = True

@router.get("", response_model=list[PaymentResponse])
async def list_payments(
    invoice_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)]
):
    invoice = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")
    return db.query(Payment).filter(Payment.invoice_id == invoice_id).order_by(Payment.payment_date.desc()).all()

@router.post("", response_model=PaymentResponse, status_code=status.HTTP_201_CREATED)
async def record_payment(
    invoice_id: uuid.UUID,
    req: PaymentCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_staff)]
):
    invoice = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")

    if invoice.status == InvoiceStatus.CANCELLED:
        raise HTTPException(status_code=400, detail="Cannot record payments on a cancelled invoice.")

    if req.amount <= Decimal("0.00"):
        raise HTTPException(status_code=400, detail="Payment amount must be greater than zero.")

    if req.amount > invoice.balance_due:
        raise HTTPException(
            status_code=400,
            detail=f"Payment amount (₹{req.amount:.2f}) exceeds outstanding balance (₹{invoice.balance_due:.2f})"
        )

    p_count = db.query(Payment).count()
    p_num = f"PAY-{date.today().strftime('%Y%m%d')}-{str(p_count + 1).zfill(3)}"

    payment = Payment(
        payment_number=p_num,
        invoice_id=invoice.id,
        customer_id=invoice.customer_id,
        amount=req.amount,
        payment_date=req.payment_date or date.today(),
        payment_mode=req.payment_mode,
        reference_number=req.reference_number,
        notes=req.notes,
        recorded_by=current_user.id
    )
    db.add(payment)

    # Update invoice paid balance and status
    invoice.amount_paid += req.amount
    invoice.balance_due -= req.amount

    if invoice.balance_due <= Decimal("0.00"):
        invoice.status = InvoiceStatus.PAID
    else:
        invoice.status = InvoiceStatus.PARTIALLY_PAID

    log_invoice_action(db, invoice.id, "PAYMENT_RECORDED", current_user.id, {
        "payment_number": p_num,
        "amount": str(req.amount),
        "new_balance": str(invoice.balance_due)
    })

    db.commit()
    db.refresh(payment)
    return payment
