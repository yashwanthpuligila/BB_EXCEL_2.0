import uuid
from datetime import date, timedelta
from decimal import Decimal
from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session
from sqlalchemy import func, desc, or_
from app.db.session import get_db
from app.core.auth import get_current_user, require_staff
from app.models.user import User
from app.models.invoice import Invoice, InvoiceItem, InvoiceType, InvoiceStatus
from app.models.customer import Customer
from app.models.product import Product
from app.models.settings import BusinessSettings
from app.models.payment import Payment
from app.models.audit import InvoiceAuditLog
from app.services.invoice_service import (
    generate_invoice_number,
    calculate_invoice_totals,
    log_invoice_action,
    quantize_amount
)
from app.services.pdf_service import generate_invoice_pdf_bytes
from app.schemas.invoice import (
    InvoiceCreate,
    InvoiceUpdate,
    InvoiceResponse,
    InvoiceDetailResponse,
    InvoiceItemResponse,
    BulkDeleteRequest
)

router = APIRouter(prefix="/invoices", tags=["Invoices"])

@router.get("", response_model=dict)
async def list_invoices(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    search: str | None = Query(None, description="Search invoice no., customer, area, product"),
    customer_id: uuid.UUID | None = Query(None),
    invoice_type: InvoiceType | None = Query(None),
    status_filter: InvoiceStatus | None = Query(None),
    time_range: str | None = Query(None, description="all, 30days, this_month, last_month"),
    sort_by: str = Query("created_desc", description="created_desc, date_desc, date_asc, amount_desc, amount_asc"),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=100)
):
    query = db.query(Invoice)

    if customer_id:
        query = query.filter(Invoice.customer_id == customer_id)

    if invoice_type:
        query = query.filter(Invoice.invoice_type == invoice_type)

    if status_filter:
        query = query.filter(Invoice.status == status_filter)

    if search:
        s = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Invoice.invoice_number.ilike(s),
                Invoice.customer_name_snapshot.ilike(s),
                Invoice.customer_area_snapshot.ilike(s),
                Invoice.items.any(InvoiceItem.product_name_snapshot.ilike(s))
            )
        )

    # Date filters
    today = date.today()
    if time_range == "30days":
        query = query.filter(Invoice.invoice_date >= today - timedelta(days=30))
    elif time_range == "this_month":
        first_of_month = today.replace(day=1)
        query = query.filter(Invoice.invoice_date >= first_of_month)

    # Sorting
    if sort_by == "date_asc":
        query = query.order_by(Invoice.invoice_date.asc(), Invoice.created_at.asc())
    elif sort_by == "date_desc":
        query = query.order_by(Invoice.invoice_date.desc(), Invoice.created_at.desc())
    elif sort_by == "amount_desc":
        query = query.order_by(Invoice.grand_total.desc(), Invoice.created_at.desc())
    elif sort_by == "amount_asc":
        query = query.order_by(Invoice.grand_total.asc(), Invoice.created_at.desc())
    else: # created_desc (default - newest invoices first)
        query = query.order_by(Invoice.created_at.desc())

    total_filtered_count = query.count()
    
    # Calculate filtered revenue sum
    all_matching = query.all()
    total_filtered_revenue = sum((inv.grand_total for inv in all_matching), Decimal("0.00"))

    # Pagination
    invoices = query.offset((page - 1) * page_size).limit(page_size).all()

    items = []
    for inv in invoices:
        items.append(InvoiceResponse(
            id=inv.id,
            invoice_number=inv.invoice_number,
            invoice_date=inv.invoice_date,
            invoice_type=inv.invoice_type,
            status=inv.status,
            customer_id=inv.customer_id,
            customer_name_snapshot=inv.customer_name_snapshot,
            customer_area_snapshot=inv.customer_area_snapshot,
            customer_phone_snapshot=inv.customer_phone_snapshot,
            items_count=len(inv.items),
            subtotal=inv.subtotal,
            taxable_value=inv.taxable_value,
            cgst_amount=inv.cgst_amount,
            sgst_amount=inv.sgst_amount,
            igst_amount=inv.igst_amount,
            total_tax=inv.total_tax,
            extra_charges=inv.extra_charges,
            extra_charges_description=inv.extra_charges_description,
            grand_total=inv.grand_total,
            amount_paid=inv.amount_paid,
            balance_due=inv.balance_due,
            created_at=inv.created_at,
            updated_at=inv.updated_at
        ))

    return {
        "items": items,
        "total_count": total_filtered_count,
        "total_filtered_revenue": total_filtered_revenue,
        "page": page,
        "page_size": page_size
    }

@router.post("", response_model=InvoiceDetailResponse, status_code=status.HTTP_201_CREATED)
async def create_invoice(
    req: InvoiceCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_staff)]
):
    if not req.items:
        raise HTTPException(status_code=400, detail="Cannot create an invoice with zero items.")

    # 1. Resolve Customer
    customer = None
    if req.customer_id:
        customer = db.query(Customer).filter(Customer.id == req.customer_id).first()
    elif req.shop_name:
        # Check existing customer by shop_name or name
        customer = db.query(Customer).filter(
            func.lower(Customer.name) == req.shop_name.strip().lower()
        ).first()
        if not customer:
            count = db.query(func.count(Customer.id)).scalar() or 0
            code = f"CUST-{str(count + 1).zfill(3)}"
            area = req.area.strip() if req.area else "Wholesale"
            customer = Customer(
                customer_code=code,
                name=req.shop_name.strip(),
                business_name=req.shop_name.strip(),
                area=area,
                billing_address=f"Location: {area}",
                shipping_address=f"Location: {area}",
                state="Telangana",
                state_code="36"
            )
            db.add(customer)
            db.flush()

    if not customer:
        raise HTTPException(status_code=400, detail="Valid customer or shop name is required.")

    # 1.5 Auto-populate product details if missing
    for it in req.items:
        if (not it.product_name or not it.sku) and it.product_id:
            p = db.query(Product).filter(Product.id == it.product_id).first()
            if p:
                if not it.product_name:
                    it.product_name = p.name
                if not it.sku:
                    it.sku = p.sku or ""

    # 2. Business Settings for GST & Prefix
    business = db.query(BusinessSettings).filter(BusinessSettings.id == 1).first()
    if not business:
        business = BusinessSettings(id=1)
        db.add(business)
        db.flush()

    # 3. Calculate Totals atomically
    calc = calculate_invoice_totals(
        customer=customer,
        business=business,
        items_data=req.items,
        extra_charges=req.extra_charges
    )

    inv_num = generate_invoice_number(db, prefix=business.invoice_prefix)
    inv_date = req.invoice_date or date.today()

    invoice = Invoice(
        invoice_number=inv_num,
        invoice_date=inv_date,
        invoice_type=req.invoice_type,
        status=req.status,
        customer_id=customer.id,
        customer_name_snapshot=customer.name,
        customer_area_snapshot=customer.area,
        customer_phone_snapshot=customer.phone,
        customer_gstin_snapshot=customer.gstin,
        customer_address_snapshot=customer.billing_address,
        subtotal=calc["subtotal"],
        discount_amount=Decimal("0.00"),
        taxable_value=calc["taxable_value"],
        cgst_amount=calc["cgst_amount"],
        sgst_amount=calc["sgst_amount"],
        igst_amount=calc["igst_amount"],
        total_tax=calc["total_tax"],
        extra_charges=calc["extra_charges"],
        extra_charges_description=req.extra_charges_description,
        grand_total=calc["grand_total"],
        amount_paid=Decimal("0.00"),
        balance_due=calc["grand_total"],
        notes=req.notes,
        created_by=current_user.id
    )
    db.add(invoice)
    db.flush()

    # 4. Insert Items
    for it in calc["items"]:
        item_obj = InvoiceItem(
            invoice_id=invoice.id,
            product_id=it["product_id"],
            product_name_snapshot=it["product_name_snapshot"],
            sku_snapshot=it["sku_snapshot"],
            quantity=it["quantity"],
            unit_price=it["unit_price"],
            discount=it["discount"],
            taxable_value=it["taxable_value"],
            cgst_rate=it["cgst_rate"],
            cgst_amount=it["cgst_amount"],
            sgst_rate=it["sgst_rate"],
            sgst_amount=it["sgst_amount"],
            igst_rate=it["igst_rate"],
            igst_amount=it["igst_amount"],
            line_total=it["line_total"]
        )
        db.add(item_obj)

    # 5. Audit Log
    log_invoice_action(db, invoice.id, "CREATED", current_user.id, {"grand_total": str(calc["grand_total"])})

    db.commit()
    db.refresh(invoice)

    return await get_invoice_details(invoice.id, db, current_user)

@router.get("/{invoice_id}", response_model=InvoiceDetailResponse)
async def get_invoice_details(
    invoice_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)]
):
    invoice = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")

    items_resp = [
        InvoiceItemResponse(
            id=it.id,
            product_id=it.product_id,
            product_name_snapshot=it.product_name_snapshot,
            sku_snapshot=it.sku_snapshot,
            quantity=it.quantity,
            unit_price=it.unit_price,
            discount=it.discount,
            taxable_value=it.taxable_value,
            cgst_rate=it.cgst_rate,
            cgst_amount=it.cgst_amount,
            sgst_rate=it.sgst_rate,
            sgst_amount=it.sgst_amount,
            igst_rate=it.igst_rate,
            igst_amount=it.igst_amount,
            line_total=it.line_total
        )
        for it in invoice.items
    ]

    return InvoiceDetailResponse(
        id=invoice.id,
        invoice_number=invoice.invoice_number,
        invoice_date=invoice.invoice_date,
        invoice_type=invoice.invoice_type,
        status=invoice.status,
        customer_id=invoice.customer_id,
        customer_name_snapshot=invoice.customer_name_snapshot,
        customer_area_snapshot=invoice.customer_area_snapshot,
        customer_phone_snapshot=invoice.customer_phone_snapshot,
        customer_gstin_snapshot=invoice.customer_gstin_snapshot,
        customer_address_snapshot=invoice.customer_address_snapshot,
        items_count=len(invoice.items),
        subtotal=invoice.subtotal,
        taxable_value=invoice.taxable_value,
        cgst_amount=invoice.cgst_amount,
        sgst_amount=invoice.sgst_amount,
        igst_amount=invoice.igst_amount,
        total_tax=invoice.total_tax,
        extra_charges=invoice.extra_charges,
        extra_charges_description=invoice.extra_charges_description,
        grand_total=invoice.grand_total,
        amount_paid=invoice.amount_paid,
        balance_due=invoice.balance_due,
        notes=invoice.notes,
        created_at=invoice.created_at,
        updated_at=invoice.updated_at,
        items=items_resp,
        payments_count=len(invoice.payments)
    )

@router.put("/{invoice_id}", response_model=InvoiceDetailResponse)
async def update_invoice(
    invoice_id: uuid.UUID,
    req: InvoiceUpdate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_staff)]
):
    invoice = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")

    if invoice.status == InvoiceStatus.CANCELLED:
        raise HTTPException(status_code=400, detail="Cannot edit a cancelled invoice.")

    # 1. Resolve Customer if provided
    customer = None
    if req.customer_id:
        customer = db.query(Customer).filter(Customer.id == req.customer_id).first()
        if not customer:
            raise HTTPException(status_code=400, detail="Customer not found")
    elif req.shop_name:
        customer = db.query(Customer).filter(
            func.lower(Customer.name) == req.shop_name.strip().lower()
        ).first()
        if not customer:
            count = db.query(func.count(Customer.id)).scalar() or 0
            code = f"CUST-{str(count + 1).zfill(3)}"
            area = req.area.strip() if req.area else "Wholesale"
            customer = Customer(
                customer_code=code,
                name=req.shop_name.strip(),
                business_name=req.shop_name.strip(),
                area=area,
                billing_address=f"Location: {area}",
                shipping_address=f"Location: {area}",
                state="Telangana",
                state_code="36"
            )
            db.add(customer)
            db.flush()
    else:
        customer = db.query(Customer).filter(Customer.id == invoice.customer_id).first()

    if customer:
        invoice.customer_id = customer.id
        invoice.customer_name_snapshot = customer.name
        invoice.customer_area_snapshot = customer.area
        invoice.customer_phone_snapshot = customer.phone
        invoice.customer_gstin_snapshot = customer.gstin
        invoice.customer_address_snapshot = customer.billing_address

    if req.invoice_date is not None:
        invoice.invoice_date = req.invoice_date

    if req.invoice_type is not None:
        invoice.invoice_type = req.invoice_type

    if req.notes is not None:
        invoice.notes = req.notes

    if req.extra_charges_description is not None:
        invoice.extra_charges_description = req.extra_charges_description

    # 2. Update Items & Recalculate totals if items are provided
    if req.items is not None:
        if len(req.items) == 0:
            raise HTTPException(status_code=400, detail="Cannot save invoice with zero items.")

        # Auto-populate product details if missing
        for it in req.items:
            if (not it.product_name or not it.sku) and it.product_id:
                p = db.query(Product).filter(Product.id == it.product_id).first()
                if p:
                    if not it.product_name:
                        it.product_name = p.name
                    if not it.sku:
                        it.sku = p.sku or ""

        # Business Settings
        business = db.query(BusinessSettings).filter(BusinessSettings.id == 1).first()
        if not business:
            business = BusinessSettings(id=1)
            db.add(business)
            db.flush()

        extra_charges = req.extra_charges if req.extra_charges is not None else invoice.extra_charges

        calc = calculate_invoice_totals(
            customer=customer,
            business=business,
            items_data=req.items,
            extra_charges=extra_charges
        )

        # Remove existing items
        db.query(InvoiceItem).filter(InvoiceItem.invoice_id == invoice.id).delete()

        # Insert new items
        for it in calc["items"]:
            item_obj = InvoiceItem(
                invoice_id=invoice.id,
                product_id=it["product_id"],
                product_name_snapshot=it["product_name_snapshot"],
                sku_snapshot=it["sku_snapshot"],
                quantity=it["quantity"],
                unit_price=it["unit_price"],
                discount=it["discount"],
                taxable_value=it["taxable_value"],
                cgst_rate=it["cgst_rate"],
                cgst_amount=it["cgst_amount"],
                sgst_rate=it["sgst_rate"],
                sgst_amount=it["sgst_amount"],
                igst_rate=it["igst_rate"],
                igst_amount=it["igst_amount"],
                line_total=it["line_total"]
            )
            db.add(item_obj)

        invoice.subtotal = calc["subtotal"]
        invoice.taxable_value = calc["taxable_value"]
        invoice.cgst_amount = calc["cgst_amount"]
        invoice.sgst_amount = calc["sgst_amount"]
        invoice.igst_amount = calc["igst_amount"]
        invoice.total_tax = calc["total_tax"]
        invoice.extra_charges = calc["extra_charges"]
        invoice.grand_total = calc["grand_total"]
        invoice.balance_due = quantize_amount(calc["grand_total"] - invoice.amount_paid)

        # Update status if balance changed
        if invoice.balance_due <= Decimal("0.00") and invoice.amount_paid > Decimal("0.00"):
            invoice.status = InvoiceStatus.PAID
        elif invoice.amount_paid > Decimal("0.00"):
            invoice.status = InvoiceStatus.PARTIALLY_PAID
        elif invoice.status not in [InvoiceStatus.DRAFT, InvoiceStatus.ISSUED]:
            invoice.status = InvoiceStatus.ISSUED
    elif req.extra_charges is not None:
        invoice.extra_charges = quantize_amount(req.extra_charges)
        invoice.grand_total = quantize_amount(invoice.taxable_value + invoice.total_tax + invoice.extra_charges)
        invoice.balance_due = quantize_amount(invoice.grand_total - invoice.amount_paid)

    log_invoice_action(db, invoice.id, "UPDATED", current_user.id, {"grand_total": str(invoice.grand_total)})

    db.commit()
    db.refresh(invoice)

    return await get_invoice_details(invoice.id, db, current_user)

@router.post("/{invoice_id}/finalize", response_model=InvoiceDetailResponse)
async def finalize_invoice(
    invoice_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_staff)]
):
    invoice = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")

    if invoice.status != InvoiceStatus.DRAFT:
        raise HTTPException(status_code=400, detail=f"Cannot finalize invoice with status: {invoice.status.value}")

    invoice.status = InvoiceStatus.ISSUED
    log_invoice_action(db, invoice.id, "FINALIZED", current_user.id)
    db.commit()
    db.refresh(invoice)

    return await get_invoice_details(invoice_id, db, current_user)

@router.post("/{invoice_id}/cancel", response_model=InvoiceDetailResponse)
async def cancel_invoice(
    invoice_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_staff)]
):
    invoice = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")

    if invoice.status == InvoiceStatus.PAID:
        raise HTTPException(status_code=400, detail="Cannot cancel a fully paid invoice directly.")

    invoice.status = InvoiceStatus.CANCELLED
    log_invoice_action(db, invoice.id, "CANCELLED", current_user.id)
    db.commit()
    db.refresh(invoice)

    return await get_invoice_details(invoice_id, db, current_user)

@router.post("/bulk-delete")
async def bulk_delete_invoices(
    req: BulkDeleteRequest,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_staff)]
):
    deleted_count = 0
    for inv_id in req.invoice_ids:
        inv = db.query(Invoice).filter(Invoice.id == inv_id).first()
        if inv:
            db.query(Payment).filter(Payment.invoice_id == inv.id).delete(synchronize_session=False)
            db.query(InvoiceAuditLog).filter(InvoiceAuditLog.invoice_id == inv.id).delete(synchronize_session=False)
            db.query(InvoiceItem).filter(InvoiceItem.invoice_id == inv.id).delete(synchronize_session=False)
            db.delete(inv)
            deleted_count += 1
    db.commit()
    return {"message": f"Successfully deleted {deleted_count} invoice(s).", "deleted_count": deleted_count}

@router.delete("/{invoice_id}")
async def delete_invoice(
    invoice_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_staff)]
):
    invoice = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")

    inv_num = invoice.invoice_number

    # Clean up dependent child records safely to prevent foreign key constraint violations
    db.query(Payment).filter(Payment.invoice_id == invoice.id).delete(synchronize_session=False)
    db.query(InvoiceAuditLog).filter(InvoiceAuditLog.invoice_id == invoice.id).delete(synchronize_session=False)
    db.query(InvoiceItem).filter(InvoiceItem.invoice_id == invoice.id).delete(synchronize_session=False)

    db.delete(invoice)
    db.commit()
    return {"message": f"Invoice {inv_num} deleted successfully.", "id": str(invoice_id)}

@router.get("/{invoice_id}/pdf")
async def download_invoice_pdf(
    invoice_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)]
):
    invoice = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found")

    business = db.query(BusinessSettings).filter(BusinessSettings.id == 1).first()
    if not business:
        business = BusinessSettings(id=1)

    pdf_bytes = generate_invoice_pdf_bytes(invoice, business)
    filename = f"Invoice-{invoice.invoice_number}.pdf"

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f"attachment; filename={filename}",
            "Cache-Control": "no-cache"
        }
    )
