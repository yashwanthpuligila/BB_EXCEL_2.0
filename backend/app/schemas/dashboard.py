from decimal import Decimal
from datetime import date
from pydantic import BaseModel

class AreaCustomerCount(BaseModel):
    area: str
    count: int
    color: str

class CustomerRevenueItem(BaseModel):
    name: str
    amount: Decimal
    formatted_amount: str
    bar_height_percentage: int

class BestSellingProductItem(BaseModel):
    product_name: str
    sold_quantity: Decimal
    revenue: Decimal
    avg_price: Decimal

class RecentInvoiceItem(BaseModel):
    id: str
    invoice_number: str
    customer_name: str
    date: date
    amount: Decimal
    status: str
    initial: str
    color_bg: str

class DashboardSummaryResponse(BaseModel):
    total_revenue: Decimal
    recent_invoices_count: int
    total_invoices_count: int
    total_customers_count: int
    total_products_count: int
    revenue_days_count: int
    daily_sales_points: list[dict]
    area_breakdown: list[AreaCustomerCount]
    customer_revenue: list[CustomerRevenueItem]
    repeat_customer_rate: int
    repeat_customer_count: int
    repeat_customer_total: int
    best_selling_products: list[BestSellingProductItem]
    recent_invoices: list[RecentInvoiceItem]
