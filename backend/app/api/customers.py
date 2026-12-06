import uuid
from decimal import Decimal
from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import func, desc, or_
from app.db.session import get_db
from app.core.auth import get_current_user, require_staff
from app.models.user import User
from app.models.customer import Customer
from app.models.invoice import Invoice, InvoiceItem, InvoiceStatus
from app.services.invoice_service import generate_customer_code
from app.schemas.customer import CustomerCreate, CustomerUpdate, CustomerResponse, CustomerDetailResponse
from app.schemas.suggestion import CustomerSuggestionsResponse, ProductSuggestionResponse
from app.services.suggestion_service import SuggestionProvider, get_suggestion_provider

router = APIRouter(prefix="/customers", tags=["Customers"])

@router.get("", response_model=list[CustomerResponse])
async def list_customers(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    search: str | None = Query(None, description="Search by name, business name, or area"),
    area: str | None = Query(None, description="Filter by area"),
    sort_by: str = Query("spend", description="Sort by: spend, name, recent"),
    include_archived: bool = Query(False)
):
    query = db.query(Customer)
    if not include_archived:
        query = query.filter(Customer.is_archived == False)

    if search:
        s = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Customer.name.ilike(s),
                Customer.business_name.ilike(s),
                Customer.area.ilike(s),
                Customer.customer_code.ilike(s),
            )
        )

    if area:
        query = query.filter(Customer.area == area)

    customers = query.all()

    # Enrich each customer with computed aggregates
    enriched = []
    for c in customers:
        invs = db.query(Invoice).filter(
            Invoice.customer_id == c.id,
            Invoice.status != InvoiceStatus.CANCELLED
        ).all()

        total_spend = sum((inv.grand_total for inv in invs), Decimal("0.00"))
        inv_count = len(invs)
        last_date = max((inv.invoice_date for inv in invs), default=None)

        # Recent product tags (up to 2 tags, e.g. "1/2 br balwal (H) arena gold (1x)")
        recent_items = db.query(
            InvoiceItem.product_name_snapshot,
            func.count(InvoiceItem.id).label("cnt")
        ).join(Invoice, Invoice.id == InvoiceItem.invoice_id).filter(
            Invoice.customer_id == c.id,
            Invoice.status != InvoiceStatus.CANCELLED
        ).group_by(InvoiceItem.product_name_snapshot).limit(2).all()

        tags = [f"{item[0]} ({item[1]}x)" for item in recent_items]

        resp = CustomerResponse(
            id=c.id,
            customer_code=c.customer_code,
            name=c.name,
            business_name=c.business_name,
            phone=c.phone,
            email=c.email,
            gstin=c.gstin,
            area=c.area,
            billing_address=c.billing_address,
            shipping_address=c.shipping_address,
            state=c.state,
            state_code=c.state_code,
            notes=c.notes,
            is_archived=c.is_archived,
            created_at=c.created_at,
            updated_at=c.updated_at,
            total_spend=total_spend,
            invoices_count=inv_count,
            last_order_date=last_date,
            recent_products=tags
        )
        enriched.append(resp)

    # Sort in memory according to filter
    if sort_by == "spend":
        enriched.sort(key=lambda x: x.total_spend, reverse=True)
    elif sort_by == "name":
        enriched.sort(key=lambda x: x.name.lower())
    elif sort_by == "recent":
        enriched.sort(key=lambda x: (x.last_order_date or x.created_at.date()), reverse=True)

    return enriched

@router.post("", response_model=CustomerResponse, status_code=status.HTTP_201_CREATED)
async def create_customer(
    req: CustomerCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_staff)]
):
    # Check for duplicate by name and phone/email
    existing = db.query(Customer).filter(
        func.lower(Customer.name) == req.name.strip().lower(),
        Customer.is_archived == False
    ).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Customer with name '{req.name}' already exists.")

    code = generate_customer_code(db)

    customer = Customer(
        customer_code=code,
        name=req.name.strip(),
        business_name=req.business_name.strip(),
        phone=req.phone.strip() if req.phone else None,
        email=req.email.strip().lower() if req.email else None,
        gstin=req.gstin.strip().upper() if req.gstin else None,
        area=req.area.strip(),
        billing_address=req.billing_address,
        shipping_address=req.shipping_address or req.billing_address,
        state=req.state,
        state_code=req.state_code,
        notes=req.notes.strip() if req.notes and req.notes.strip() else None
    )
    db.add(customer)
    db.commit()
    db.refresh(customer)

    return CustomerResponse(
        id=customer.id,
        customer_code=customer.customer_code,
        name=customer.name,
        business_name=customer.business_name,
        phone=customer.phone,
        email=customer.email,
        gstin=customer.gstin,
        area=customer.area,
        billing_address=customer.billing_address,
        shipping_address=customer.shipping_address,
        state=customer.state,
        state_code=customer.state_code,
        notes=customer.notes,
        is_archived=customer.is_archived,
        created_at=customer.created_at,
        updated_at=customer.updated_at,
        total_spend=Decimal("0.00"),
        invoices_count=0,
        last_order_date=None,
        recent_products=[]
    )

@router.get("/possible-duplicates")
async def possible_duplicate_customers(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    name: str = Query("", max_length=255),
    phone: str | None = Query(None, max_length=64),
    email: str | None = Query(None, max_length=255),
    gstin: str | None = Query(None, max_length=32),
):
    """
    Existing customers that look like the one being typed on the Create Invoice screen (same
    name ignoring case and punctuation, same phone, GSTIN or email). Read-only; details that are
    not valid yet are simply not compared.
    """
    from app.services.party_service import (
        CustomerDraft, PartyValidationError, clean, customer_candidates,
        normalise_email, normalise_gstin, normalise_phone,
    )

    def safe(fn, v):
        try:
            return fn(v)
        except PartyValidationError:
            return None

    draft = CustomerDraft(
        name=safe(lambda v: clean(v, 255), name) or "",
        area="",
        phone=safe(normalise_phone, phone),
        email=safe(normalise_email, email),
        gstin=safe(normalise_gstin, gstin),
    )
    return {"candidates": customer_candidates(db, draft)}

@router.get("/{customer_id}", response_model=CustomerDetailResponse)
async def get_customer_details(
    customer_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)]
):
    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")

    invs = db.query(Invoice).filter(
        Invoice.customer_id == customer.id,
        Invoice.status != InvoiceStatus.CANCELLED
    ).all()

    total_spend = sum((inv.grand_total for inv in invs), Decimal("0.00"))
    total_balance = sum((inv.balance_due for inv in invs), Decimal("0.00"))
    last_date = max((inv.invoice_date for inv in invs), default=None)

    recent_items = db.query(
        InvoiceItem.product_name_snapshot,
        func.count(InvoiceItem.id)
    ).join(Invoice, Invoice.id == InvoiceItem.invoice_id).filter(
        Invoice.customer_id == customer.id,
        Invoice.status != InvoiceStatus.CANCELLED
    ).group_by(InvoiceItem.product_name_snapshot).limit(3).all()

    tags = [f"{item[0]} ({item[1]}x)" for item in recent_items]

    return CustomerDetailResponse(
        id=customer.id,
        customer_code=customer.customer_code,
        name=customer.name,
        business_name=customer.business_name,
        phone=customer.phone,
        email=customer.email,
        gstin=customer.gstin,
        area=customer.area,
        billing_address=customer.billing_address,
        shipping_address=customer.shipping_address,
        state=customer.state,
        state_code=customer.state_code,
        notes=customer.notes,
        is_archived=customer.is_archived,
        created_at=customer.created_at,
        updated_at=customer.updated_at,
        total_spend=total_spend,
        invoices_count=len(invs),
        last_order_date=last_date,
        recent_products=tags,
        outstanding_balance=total_balance
    )

@router.get("/{customer_id}/suggestions", response_model=CustomerSuggestionsResponse)
async def get_customer_suggestions(
    customer_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    provider: Annotated[SuggestionProvider, Depends(get_suggestion_provider)],
    limit: int = Query(6, ge=1, le=20, description="Maximum number of suggestions"),
):
    """Products this customer is likely to order, ranked from their own invoice history. Read-only."""
    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")

    result = provider.suggest(db, customer.id, limit=limit)
    return CustomerSuggestionsResponse(
        customer_id=customer.id,
        strategy=result.strategy,
        invoices_considered=result.invoices_considered,
        suggestions=[
            ProductSuggestionResponse(
                product_id=s.product.id,
                product_name=s.product.name,
                sku=s.product.sku,
                unit=s.product.unit,
                category=s.product.category.name if s.product.category else None,
                unit_price=s.product.selling_price,
                suggested_quantity=s.suggested_quantity,
                score=s.score,
                times_purchased=s.times_purchased,
                last_purchased_on=s.last_purchased_on,
                days_since_last_purchase=s.days_since_last_purchase,
                last_quantity=s.last_quantity,
                average_quantity=s.average_quantity,
                usual_quantity=s.usual_quantity,
                reasons=s.reasons,
            )
            for s in result.suggestions
        ],
    )

@router.patch("/{customer_id}", response_model=CustomerResponse)
async def update_customer(
    customer_id: uuid.UUID,
    req: CustomerUpdate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_staff)]
):
    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")

    for field, val in req.model_dump(exclude_unset=True).items():
        setattr(customer, field, val)

    db.commit()
    db.refresh(customer)

    return await get_customer_details(customer_id, db, current_user)

@router.delete("/{customer_id}")
async def delete_or_archive_customer(
    customer_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_staff)]
):
    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")

    has_invoices = db.query(Invoice).filter(Invoice.customer_id == customer.id).count() > 0
    if has_invoices:
        # Safe archival
        customer.is_archived = True
        db.commit()
        return {"message": "Customer has linked invoices and has been safely archived.", "archived": True}
    else:
        db.delete(customer)
        db.commit()
        return {"message": "Customer successfully deleted.", "deleted": True}
