from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, Response, UploadFile, File
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.db.session import get_db
from app.core.auth import get_current_user, require_staff
from app.models.user import User
from app.models.customer import Customer
from app.models.product import Product
from app.models.invoice import Invoice
from app.services.excel_service import (
    export_customers_to_excel,
    export_products_to_excel,
    export_invoices_to_excel,
    preview_customers_import
)
from app.services.invoice_service import generate_customer_code

router = APIRouter(prefix="/reports", tags=["Reports & Excel"])

@router.get("/customers/export")
@router.get("/export/customers")
async def export_customers(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)]
):
    customers = db.query(Customer).filter(Customer.is_archived == False).order_by(Customer.name).all()
    excel_bytes = export_customers_to_excel(customers)
    return Response(
        content=excel_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=customers_bb_exl.xlsx"}
    )

@router.get("/products/export")
@router.get("/export/products")
async def export_products(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)]
):
    products = db.query(Product).filter(Product.is_archived == False).order_by(Product.name).all()
    excel_bytes = export_products_to_excel(products)
    return Response(
        content=excel_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=products_bb_exl.xlsx"}
    )

@router.get("/invoices/export")
@router.get("/export/invoices")
async def export_invoices(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)]
):
    invoices = db.query(Invoice).order_by(Invoice.invoice_date.desc()).all()
    excel_bytes = export_invoices_to_excel(invoices)
    return Response(
        content=excel_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=invoices_bb_exl.xlsx"}
    )

@router.post("/import/customers/preview")
async def import_customers_preview(
    file: UploadFile = File(...),
    current_user: Annotated[User, Depends(require_staff)] = None
):
    if not file.filename.endswith((".xlsx", ".xls")):
        raise HTTPException(status_code=400, detail="Invalid file type. Please upload an Excel (.xlsx) file.")

    contents = await file.read()
    result = preview_customers_import(contents)
    return result

@router.post("/import/customers/confirm")
async def import_customers_confirm(
    data: dict,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_staff)]
):
    rows = data.get("rows", [])
    if not rows:
        raise HTTPException(status_code=400, detail="No rows provided for import.")

    count = db.query(func.count(Customer.id)).scalar() or 0
    created = 0
    for r in rows:
        if not r.get("is_valid", False):
            continue

        name = r.get("name")
        area = r.get("area")
        bname = r.get("business_name") or name

        # Check existing
        existing = db.query(Customer).filter(
            func.lower(Customer.name) == name.strip().lower()
        ).first()
        if existing:
            continue

        code = generate_customer_code(db)
        c = Customer(
            customer_code=code,
            name=name.strip(),
            business_name=bname.strip(),
            phone=r.get("phone") or None,
            email=r.get("email") or None,
            gstin=r.get("gstin") or None,
            area=area.strip(),
            billing_address=f"Commercial yard, {area}",
            shipping_address=f"Commercial yard, {area}",
            state="Telangana",
            state_code="36"
        )
        db.add(c)
        created += 1

    db.commit()
    return {"message": f"Successfully imported {created} customer records.", "imported_count": created}
