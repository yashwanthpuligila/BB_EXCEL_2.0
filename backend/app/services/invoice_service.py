import uuid
from datetime import datetime, date, timezone
from decimal import Decimal, ROUND_HALF_UP
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.models.invoice import Invoice, InvoiceItem, InvoiceType, InvoiceStatus
from app.models.customer import Customer
from app.models.product import Product
from app.models.payment import Payment
from app.models.settings import BusinessSettings
from app.models.audit import InvoiceAuditLog
from app.schemas.invoice import InvoiceCreate, InvoiceItemCreate

TWO_PLACES = Decimal("0.01")

def quantize_amount(val: Decimal | float | int) -> Decimal:
    if isinstance(val, (float, int)):
        val = Decimal(str(val))
    return val.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)

def generate_customer_code(db: Session) -> str:
    """
    Generate a guaranteed unique customer code like CUST-001, CUST-002, etc.
    Finds the maximum numeric suffix among all existing CUST-xxx codes to prevent
    duplicate key collisions when customers have been deleted.
    """
    rows = db.query(Customer.customer_code).filter(Customer.customer_code.like("CUST-%")).all()
    max_num = 0
    for (code,) in rows:
        if code and code.startswith("CUST-"):
            suffix = code[5:].strip()
            if suffix.isdigit():
                max_num = max(max_num, int(suffix))

    seq = max_num + 1
    new_code = f"CUST-{str(seq).zfill(3)}"
    while db.query(Customer).filter(Customer.customer_code == new_code).first():
        seq += 1
        new_code = f"CUST-{str(seq).zfill(3)}"
    return new_code

def generate_payment_number(db: Session) -> str:
    today_str = date.today().strftime('%Y%m%d')
    prefix = f"PAY-{today_str}-"
    rows = db.query(Payment.payment_number).filter(Payment.payment_number.like(f"{prefix}%")).all()
    max_num = 0
    for (num_str,) in rows:
        if num_str and num_str.startswith(prefix):
            suffix = num_str[len(prefix):].strip()
            if suffix.isdigit():
                max_num = max(max_num, int(suffix))
    seq = max_num + 1
    new_num = f"{prefix}{str(seq).zfill(3)}"
    while db.query(Payment).filter(Payment.payment_number == new_num).first():
        seq += 1
        new_num = f"{prefix}{str(seq).zfill(3)}"
    return new_num

def generate_invoice_number(db: Session, prefix: str = "INV") -> str:
    today_str = datetime.now().strftime("%Y%m%d-%H%M%S")
    count_today = db.query(func.count(Invoice.id)).scalar() or 0
    seq = count_today + 1
    num = f"{prefix}-{today_str}-{str(seq).zfill(3)}"
    while db.query(Invoice).filter(Invoice.invoice_number == num).first():
        seq += 1
        num = f"{prefix}-{today_str}-{str(seq).zfill(3)}"
    return num

def calculate_invoice_totals(
    customer: Customer,
    business: BusinessSettings,
    items_data: list[InvoiceItemCreate],
    extra_charges: Decimal = Decimal("0.00")
):
    is_intra_state = (customer.state_code == business.state_code)
    
    subtotal = Decimal("0.00")
    total_taxable = Decimal("0.00")
    total_cgst = Decimal("0.00")
    total_sgst = Decimal("0.00")
    total_igst = Decimal("0.00")
    
    processed_items = []
    
    for item in items_data:
        qty = quantize_amount(item.quantity)
        price = quantize_amount(item.unit_price)
        disc = quantize_amount(item.discount)
        
        gross = quantize_amount(qty * price)
        taxable = quantize_amount(gross - disc)
        if taxable < Decimal("0.00"):
            taxable = Decimal("0.00")
            
        tax_rate = quantize_amount(item.tax_rate)
        
        if is_intra_state:
            half_rate = quantize_amount(tax_rate / Decimal("2.0"))
            cgst_rate = half_rate
            sgst_rate = half_rate
            igst_rate = Decimal("0.00")
            cgst_amount = quantize_amount(taxable * (cgst_rate / Decimal("100.0")))
            sgst_amount = quantize_amount(taxable * (sgst_rate / Decimal("100.0")))
            igst_amount = Decimal("0.00")
        else:
            cgst_rate = Decimal("0.00")
            sgst_rate = Decimal("0.00")
            igst_rate = tax_rate
            cgst_amount = Decimal("0.00")
            sgst_amount = Decimal("0.00")
            igst_amount = quantize_amount(taxable * (igst_rate / Decimal("100.0")))
            
        line_total = quantize_amount(taxable + cgst_amount + sgst_amount + igst_amount)
        
        subtotal += gross
        total_taxable += taxable
        total_cgst += cgst_amount
        total_sgst += sgst_amount
        total_igst += igst_amount
        
        processed_items.append({
            "product_id": item.product_id,
            "product_name_snapshot": item.product_name,
            "sku_snapshot": item.sku,
            "quantity": qty,
            "unit_price": price,
            "discount": disc,
            "taxable_value": taxable,
            "cgst_rate": cgst_rate,
            "cgst_amount": cgst_amount,
            "sgst_rate": sgst_rate,
            "sgst_amount": sgst_amount,
            "igst_rate": igst_rate,
            "igst_amount": igst_amount,
            "line_total": line_total
        })
        
    extra_charges = quantize_amount(extra_charges)
    total_tax = quantize_amount(total_cgst + total_sgst + total_igst)
    grand_total = quantize_amount(total_taxable + total_tax + extra_charges)
    
    return {
        "subtotal": quantize_amount(subtotal),
        "taxable_value": quantize_amount(total_taxable),
        "cgst_amount": quantize_amount(total_cgst),
        "sgst_amount": quantize_amount(total_sgst),
        "igst_amount": quantize_amount(total_igst),
        "total_tax": total_tax,
        "extra_charges": extra_charges,
        "grand_total": grand_total,
        "items": processed_items
    }

def log_invoice_action(db: Session, invoice_id: uuid.UUID, action: str, user_id: uuid.UUID | None, changes: dict | None = None):
    audit = InvoiceAuditLog(
        invoice_id=invoice_id,
        action=action,
        performed_by=user_id,
        changes_json=changes or {}
    )
    db.add(audit)
