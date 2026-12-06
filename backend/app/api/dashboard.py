from datetime import date, timedelta
from decimal import Decimal
from typing import Annotated
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import func, desc
from app.db.session import get_db
from app.core.auth import get_current_user
from app.models.user import User
from app.models.invoice import Invoice, InvoiceItem, InvoiceStatus
from app.models.customer import Customer
from app.models.product import Product
from app.schemas.dashboard import (
    DashboardSummaryResponse,
    AreaCustomerCount,
    CustomerRevenueItem,
    BestSellingProductItem,
    RecentInvoiceItem
)

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])

@router.get("/summary", response_model=DashboardSummaryResponse)
async def get_dashboard_summary(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    days: int = Query(30, description="Date range in days (default 30 days)")
):
    days = max(1, min(days, 3660))
    cutoff_date = date.today() - timedelta(days=days)

    # Revenue from non-cancelled invoices dated within the selected period
    total_rev = db.query(func.coalesce(func.sum(Invoice.grand_total), Decimal("0.00"))).filter(
        Invoice.status != InvoiceStatus.CANCELLED,
        Invoice.invoice_date >= cutoff_date,
    ).scalar() or Decimal("0.00")

    # Invoices in last X days
    recent_invoices_count = db.query(func.count(Invoice.id)).filter(
        Invoice.invoice_date >= cutoff_date,
        Invoice.status != InvoiceStatus.CANCELLED
    ).scalar() or 0

    total_invoices_count = db.query(func.count(Invoice.id)).filter(
        Invoice.status != InvoiceStatus.CANCELLED
    ).scalar() or 0

    total_customers_count = db.query(func.count(Customer.id)).filter(
        Customer.is_archived == False
    ).scalar() or 0

    total_products_count = db.query(func.count(Product.id)).filter(
        Product.is_archived == False
    ).scalar() or 0

    # Daily sales points
    sales_by_date = db.query(
        Invoice.invoice_date,
        func.sum(Invoice.grand_total).label("total")
    ).filter(
        Invoice.status != InvoiceStatus.CANCELLED,
        Invoice.invoice_date >= cutoff_date,
    ).group_by(Invoice.invoice_date).order_by(Invoice.invoice_date).all()

    daily_points = []
    unique_dates = set()
    for d, total in sales_by_date:
        unique_dates.add(d)
        daily_points.append({
            "date": d.strftime("%d %b"),
            "full_date": d.strftime("%Y-%m-%d"),
            "revenue": float(total),
            "formatted_revenue": f"₹{float(total):,.0f}"
        })

    # Customers by area breakdown
    area_rows = db.query(
        Customer.area,
        func.count(Customer.id).label("cnt")
    ).filter(
        Customer.is_archived == False
    ).group_by(Customer.area).order_by(desc("cnt")).all()

    area_colors = {
        "Wholesale": "#2F66F6",
        "Hyderabad": "#22C55E",
        "Manchiryial": "#F97316",
        "Commercial": "#8B5CF6",
    }
    
    area_breakdown = []
    color_palette = ["#2F66F6", "#22C55E", "#F97316", "#EC4899", "#8B5CF6"]
    for idx, (area_name, cnt) in enumerate(area_rows):
        color = area_colors.get(area_name, color_palette[idx % len(color_palette)])
        area_breakdown.append(AreaCustomerCount(
            area=area_name,
            count=cnt,
            color=color
        ))

    # Revenue by Customer
    cust_revenue_rows = db.query(
        Customer.name,
        func.sum(Invoice.grand_total).label("total")
    ).join(Invoice, Invoice.customer_id == Customer.id).filter(
        Invoice.status != InvoiceStatus.CANCELLED
    ).group_by(Customer.name).order_by(desc("total")).limit(5).all()

    max_cust_rev = max([float(r.total) for r in cust_revenue_rows], default=1.0)
    customer_revenue = []
    for r in cust_revenue_rows:
        val = float(r.total)
        pct = int((val / max_cust_rev) * 100) if max_cust_rev > 0 else 0
        customer_revenue.append(CustomerRevenueItem(
            name=r.name,
            amount=Decimal(str(val)),
            formatted_amount=f"₹{val/1000:.1f}K" if val >= 1000 else f"₹{val:.0f}",
            bar_height_percentage=pct
        ))

    # Repeat customer rate
    # Count how many customers have > 1 invoice
    subq = db.query(
        Invoice.customer_id,
        func.count(Invoice.id).label("inv_count")
    ).filter(
        Invoice.status != InvoiceStatus.CANCELLED
    ).group_by(Invoice.customer_id).subquery()

    repeat_count = db.query(func.count(subq.c.customer_id)).filter(subq.c.inv_count > 1).scalar() or 0
    repeat_rate = int((repeat_count / total_customers_count * 100)) if total_customers_count > 0 else 0

    # Best selling products
    item_stats = db.query(
        InvoiceItem.product_name_snapshot,
        func.sum(InvoiceItem.quantity).label("sold_qty"),
        func.sum(InvoiceItem.line_total).label("rev"),
        func.avg(InvoiceItem.unit_price).label("avg_p")
    ).join(Invoice, Invoice.id == InvoiceItem.invoice_id).filter(
        Invoice.status != InvoiceStatus.CANCELLED
    ).group_by(InvoiceItem.product_name_snapshot).order_by(desc("rev")).limit(5).all()

    best_selling = []
    for r in item_stats:
        best_selling.append(BestSellingProductItem(
            product_name=r.product_name_snapshot,
            sold_quantity=Decimal(str(r.sold_qty or 0)),
            revenue=Decimal(str(r.rev or 0)),
            avg_price=Decimal(str(r.avg_p or 0))
        ))

    # Recent Invoices
    recent_invoices_query = db.query(Invoice).filter(
        Invoice.status != InvoiceStatus.CANCELLED
    ).order_by(desc(Invoice.invoice_date), desc(Invoice.created_at)).limit(3).all()

    color_bgs = ["#FDE7D7", "#DCFCE7", "#E0E7FF"]
    recent_invoices = []
    for idx, inv in enumerate(recent_invoices_query):
        init = inv.customer_name_snapshot[0].upper() if inv.customer_name_snapshot else "S"
        recent_invoices.append(RecentInvoiceItem(
            id=str(inv.id),
            invoice_number=inv.invoice_number,
            customer_name=inv.customer_name_snapshot,
            date=inv.invoice_date,
            amount=inv.grand_total,
            status=inv.status.value,
            initial=init,
            color_bg=color_bgs[idx % len(color_bgs)]
        ))

    return DashboardSummaryResponse(
        total_revenue=total_rev,
        recent_invoices_count=recent_invoices_count,
        total_invoices_count=total_invoices_count,
        total_customers_count=total_customers_count,
        total_products_count=total_products_count,
        revenue_days_count=len(unique_dates),
        daily_sales_points=daily_points,
        area_breakdown=area_breakdown,
        customer_revenue=customer_revenue,
        repeat_customer_rate=repeat_rate,
        repeat_customer_count=repeat_count,
        repeat_customer_total=total_customers_count,
        best_selling_products=best_selling,
        recent_invoices=recent_invoices
    )
