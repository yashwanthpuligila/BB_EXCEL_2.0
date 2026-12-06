import uuid
from decimal import Decimal
from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import func, or_
from app.db.session import get_db
from app.core.auth import get_current_user, require_staff
from app.models.user import User
from app.models.product import Product, ProductCategory
from app.models.invoice import Invoice, InvoiceItem, InvoiceStatus
from app.schemas.product import ProductCreate, ProductUpdate, ProductResponse, ProductCategoryResponse

router = APIRouter(prefix="/products", tags=["Products"])

@router.get("/categories", response_model=list[ProductCategoryResponse])
async def list_categories(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)]
):
    return db.query(ProductCategory).order_by(ProductCategory.name).all()

@router.get("", response_model=list[ProductResponse])
async def list_products(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    search: str | None = Query(None, description="Search by SKU or name"),
    category_id: uuid.UUID | None = Query(None),
    include_archived: bool = Query(False)
):
    query = db.query(Product)
    if not include_archived:
        query = query.filter(Product.is_archived == False)

    if search:
        s = f"%{search.strip()}%"
        query = query.filter(or_(Product.name.ilike(s), Product.sku.ilike(s)))

    if category_id:
        query = query.filter(Product.category_id == category_id)

    products = query.order_by(Product.name).all()

    # Enrich with sales statistics
    enriched = []
    for p in products:
        sales_stats = db.query(
            func.coalesce(func.sum(InvoiceItem.quantity), Decimal("0.00")).label("sold_qty"),
            func.coalesce(func.sum(InvoiceItem.line_total), Decimal("0.00")).label("total_rev")
        ).join(Invoice, Invoice.id == InvoiceItem.invoice_id).filter(
            InvoiceItem.product_id == p.id,
            Invoice.status != InvoiceStatus.CANCELLED
        ).first()

        enriched.append(ProductResponse(
            id=p.id,
            sku=p.sku,
            name=p.name,
            category_id=p.category_id,
            category_name=p.category.name if p.category else None,
            description=p.description,
            unit=p.unit,
            selling_price=p.selling_price,
            tax_rate=p.tax_rate,
            hsn_code=p.hsn_code,
            is_archived=p.is_archived,
            created_at=p.created_at,
            updated_at=p.updated_at,
            sold_count=sales_stats.sold_qty if sales_stats else Decimal("0.00"),
            total_revenue=sales_stats.total_rev if sales_stats else Decimal("0.00")
        ))

    return enriched

@router.post("", response_model=ProductResponse, status_code=status.HTTP_201_CREATED)
async def create_product(
    req: ProductCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_staff)]
):
    existing = db.query(Product).filter(
        func.lower(Product.sku) == req.sku.strip().lower(),
        Product.is_archived == False
    ).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Product with SKU '{req.sku}' already exists.")

    product = Product(
        sku=req.sku.strip().upper(),
        name=req.name.strip(),
        category_id=req.category_id,
        description=req.description,
        unit=req.unit.strip().lower(),
        selling_price=req.selling_price,
        tax_rate=req.tax_rate,
        hsn_code=req.hsn_code.strip() if req.hsn_code and req.hsn_code.strip() else None
    )
    db.add(product)
    db.commit()
    db.refresh(product)

    return ProductResponse(
        id=product.id,
        sku=product.sku,
        name=product.name,
        category_id=product.category_id,
        category_name=product.category.name if product.category else None,
        description=product.description,
        unit=product.unit,
        selling_price=product.selling_price,
        tax_rate=product.tax_rate,
        hsn_code=product.hsn_code,
        is_archived=product.is_archived,
        created_at=product.created_at,
        updated_at=product.updated_at,
        sold_count=Decimal("0.00"),
        total_revenue=Decimal("0.00")
    )

@router.patch("/{product_id}", response_model=ProductResponse)
async def update_product(
    product_id: uuid.UUID,
    req: ProductUpdate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_staff)]
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    for field, val in req.model_dump(exclude_unset=True).items():
        setattr(product, field, val)

    db.commit()
    db.refresh(product)

    return ProductResponse(
        id=product.id,
        sku=product.sku,
        name=product.name,
        category_id=product.category_id,
        category_name=product.category.name if product.category else None,
        description=product.description,
        unit=product.unit,
        selling_price=product.selling_price,
        tax_rate=product.tax_rate,
        hsn_code=product.hsn_code,
        is_archived=product.is_archived,
        created_at=product.created_at,
        updated_at=product.updated_at,
        sold_count=Decimal("0.00"),
        total_revenue=Decimal("0.00")
    )

@router.delete("/{product_id}")
async def archive_product(
    product_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_staff)]
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    product.is_archived = True
    db.commit()
    return {"message": "Product archived successfully.", "archived": True}
