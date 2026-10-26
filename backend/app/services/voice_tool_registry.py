import uuid
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Dict, Any, List, Optional
from sqlalchemy.orm import Session
from sqlalchemy import func, desc, or_

from app.models.user import User
from app.models.invoice import Invoice, InvoiceItem, InvoiceStatus, InvoiceType
from app.models.customer import Customer
from app.models.product import Product
from app.models.settings import BusinessSettings
from app.services.invoice_service import calculate_invoice_totals, quantize_amount
from app.schemas.invoice import InvoiceItemCreate
from app.services.pending_action_service import create_pending_action

# -----------------------------------------------------------------------------
# Tool Definitions for Groq Function Calling (OpenAI Spec)
# -----------------------------------------------------------------------------

GROQ_TOOLS_SPEC = [
    {
        "type": "function",
        "function": {
            "name": "search_invoices",
            "description": "Search invoices by invoice number, customer name, status, or date range. Returns a list of matching invoices.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Search term like invoice number, customer name, or area"},
                    "customer_name": {"type": "string", "description": "Filter by specific customer or shop name"},
                    "status": {"type": "string", "enum": ["ISSUED", "PAID", "PARTIALLY_PAID", "CANCELLED", "DRAFT"], "description": "Filter by invoice status"},
                    "date_from": {"type": "string", "description": "Start date in YYYY-MM-DD format"},
                    "date_to": {"type": "string", "description": "End date in YYYY-MM-DD format"},
                    "limit": {"type": "integer", "description": "Max results to return (default 5, max 20)"}
                }
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "get_invoice_details",
            "description": "Retrieve full details of an invoice including customer snapshot, items list, quantities, prices, and totals.",
            "parameters": {
                "type": "object",
                "properties": {
                    "invoice_number": {"type": "string", "description": "The invoice number, e.g. INV-20261026-001"}
                },
                "required": ["invoice_number"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "search_customers",
            "description": "Search customer directory by name, shop name, phone number, or area.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Customer name, shop name, phone, or code"},
                    "area": {"type": "string", "description": "Customer delivery area, e.g. Nizamabad, Bodhan, Armoor, Hyderabad"},
                    "limit": {"type": "integer", "description": "Max results to return (default 5, max 20)"}
                }
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "get_customer_history",
            "description": "Get detailed purchase history, total spend, and outstanding balances for a customer.",
            "parameters": {
                "type": "object",
                "properties": {
                    "customer_name_or_code": {"type": "string", "description": "Name or customer code (e.g. CUST-001)"}
                },
                "required": ["customer_name_or_code"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "search_products",
            "description": "Search product inventory by product name or SKU. Returns pricing, unit, and details.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Product name or SKU, e.g. sugar, rice, dal, oil"},
                    "category": {"type": "string", "description": "Product category name"},
                    "limit": {"type": "integer", "description": "Max results to return (default 10)"}
                }
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "get_sales_report",
            "description": "Calculate total sales revenue, invoice counts, and payment metrics for a specified period (today, yesterday, this_week, this_month, or custom date range).",
            "parameters": {
                "type": "object",
                "properties": {
                    "period": {"type": "string", "enum": ["today", "yesterday", "this_week", "this_month", "last_30_days", "custom"], "description": "Predefined time window"},
                    "date_from": {"type": "string", "description": "Start date in YYYY-MM-DD if period is custom"},
                    "date_to": {"type": "string", "description": "End date in YYYY-MM-DD if period is custom"}
                }
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "summarize_top_performers",
            "description": "Summarize top customers by revenue and best-selling products.",
            "parameters": {
                "type": "object",
                "properties": {
                    "limit": {"type": "integer", "description": "Number of top records to show (default 5)"}
                }
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "compare_sales_periods",
            "description": "Compare sales totals and order counts between two consecutive periods (e.g. last 7 days vs previous 7 days).",
            "parameters": {
                "type": "object",
                "properties": {
                    "days": {"type": "integer", "description": "Duration in days for each period (default 7)"}
                }
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "prepare_create_invoice",
            "description": "Prepare a new invoice mutation. DOES NOT COMMIT. Calculates exact totals and creates a pending action requiring explicit user confirmation.",
            "parameters": {
                "type": "object",
                "properties": {
                    "customer_name": {"type": "string", "description": "Name or shop name of the customer"},
                    "items": {
                        "type": "array",
                        "description": "List of products and quantities",
                        "items": {
                            "type": "object",
                            "properties": {
                                "product_name": {"type": "string", "description": "Name or partial name of the product"},
                                "quantity": {"type": "number", "description": "Quantity to bill"},
                                "unit_price": {"type": "number", "description": "Optional unit price override. If omitted, uses catalog price."}
                            },
                            "required": ["product_name", "quantity"]
                        }
                    },
                    "area": {"type": "string", "description": "Optional area/location if new customer"},
                    "notes": {"type": "string", "description": "Optional notes or delivery instructions"}
                },
                "required": ["customer_name", "items"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "prepare_create_customer",
            "description": "Prepare a new customer record. DOES NOT COMMIT. Returns a pending action for explicit user confirmation.",
            "parameters": {
                "type": "object",
                "properties": {
                    "name": {"type": "string", "description": "Customer contact or shop name"},
                    "business_name": {"type": "string", "description": "Trading or business name"},
                    "phone": {"type": "string", "description": "Mobile or telephone number"},
                    "area": {"type": "string", "description": "Market area or town (e.g. Nizamabad Wholesale Market)"},
                    "gstin": {"type": "string", "description": "Optional GST identification number"}
                },
                "required": ["name", "area"]
            }
        }
    },
    {
        "type": "function",
        "function": {
            "name": "prepare_create_product",
            "description": "Prepare a new product entry. DOES NOT COMMIT. Returns a pending action for explicit user confirmation.",
            "parameters": {
                "type": "object",
                "properties": {
                    "name": {"type": "string", "description": "Product display name"},
                    "selling_price": {"type": "number", "description": "Unit selling price in ₹"},
                    "unit": {"type": "string", "description": "Unit of measurement (e.g. bags, kg, pcs, cartons)"},
                    "sku": {"type": "string", "description": "Optional SKU code"}
                },
                "required": ["name", "selling_price"]
            }
        }
    }
]

def get_anthropic_tools_spec() -> List[Dict[str, Any]]:
    """
    Converts standard OpenAI function definitions to Anthropic Claude tool specifications.
    Anthropic uses 'name', 'description', and 'input_schema'.
    """
    anthropic_tools = []
    for item in GROQ_TOOLS_SPEC:
        fn = item.get("function", {})
        anthropic_tools.append({
            "name": fn.get("name"),
            "description": fn.get("description", ""),
            "input_schema": fn.get("parameters", {"type": "object", "properties": {}})
        })
    return anthropic_tools

# -----------------------------------------------------------------------------
# Tool Execution Functions
# -----------------------------------------------------------------------------

def execute_tool(
    name: str,
    args: Dict[str, Any],
    db: Session,
    user: User,
    language: str = "en-IN"
) -> Dict[str, Any]:
    """
    Safely dispatches and executes an approved tool against existing ERP services.
    Ensures zero arbitrary SQL execution.
    """
    if name == "search_invoices":
        return _search_invoices(args, db)
    elif name == "get_invoice_details":
        return _get_invoice_details(args, db)
    elif name == "search_customers":
        return _search_customers(args, db)
    elif name == "get_customer_history":
        return _get_customer_history(args, db)
    elif name == "search_products":
        return _search_products(args, db)
    elif name == "get_sales_report":
        return _get_sales_report(args, db)
    elif name == "summarize_top_performers":
        return _summarize_top_performers(args, db)
    elif name == "compare_sales_periods":
        return _compare_sales_periods(args, db)
    elif name == "prepare_create_invoice":
        return _prepare_create_invoice(args, db, user, language)
    elif name == "prepare_create_customer":
        return _prepare_create_customer(args, db, user, language)
    elif name == "prepare_create_product":
        return _prepare_create_product(args, db, user, language)
    else:
        return {
            "error": f"Tool '{name}' is not recognized or not allowed in the ERP registry."
        }

# -----------------------------------------------------------------------------
# Read-Only Implementations
# -----------------------------------------------------------------------------

def _search_invoices(args: Dict[str, Any], db: Session) -> Dict[str, Any]:
    query_str = args.get("query", "").strip()
    cust_name = args.get("customer_name", "").strip()
    status_str = args.get("status")
    date_from_str = args.get("date_from")
    date_to_str = args.get("date_to")
    limit = min(int(args.get("limit", 5)), 20)

    q = db.query(Invoice)

    if query_str:
        s = f"%{query_str}%"
        q = q.filter(
            or_(
                Invoice.invoice_number.ilike(s),
                Invoice.customer_name_snapshot.ilike(s),
                Invoice.customer_area_snapshot.ilike(s)
            )
        )

    if cust_name:
        q = q.filter(Invoice.customer_name_snapshot.ilike(f"%{cust_name}%"))

    if status_str:
        try:
            q = q.filter(Invoice.status == InvoiceStatus[status_str])
        except KeyError:
            pass

    if date_from_str:
        try:
            d_from = datetime.strptime(date_from_str, "%Y-%m-%d").date()
            q = q.filter(Invoice.invoice_date >= d_from)
        except ValueError:
            pass

    if date_to_str:
        try:
            d_to = datetime.strptime(date_to_str, "%Y-%m-%d").date()
            q = q.filter(Invoice.invoice_date <= d_to)
        except ValueError:
            pass

    invoices = q.order_by(Invoice.invoice_date.desc(), Invoice.created_at.desc()).limit(limit).all()

    results = []
    for inv in invoices:
        results.append({
            "id": str(inv.id),
            "invoice_number": inv.invoice_number,
            "invoice_date": inv.invoice_date.strftime("%Y-%m-%d"),
            "customer_name": inv.customer_name_snapshot,
            "area": inv.customer_area_snapshot,
            "grand_total": float(inv.grand_total),
            "amount_paid": float(inv.amount_paid),
            "balance_due": float(inv.balance_due),
            "status": inv.status.value,
            "items_count": len(inv.items)
        })

    return {
        "count": len(results),
        "invoices": results
    }

def _get_invoice_details(args: Dict[str, Any], db: Session) -> Dict[str, Any]:
    num = args.get("invoice_number", "").strip()
    if not num:
        return {"error": "Invoice number is required."}

    inv = db.query(Invoice).filter(Invoice.invoice_number.ilike(num)).first()
    if not inv:
        # Fallback partial search
        inv = db.query(Invoice).filter(Invoice.invoice_number.ilike(f"%{num}%")).first()

    if not inv:
        return {"found": False, "message": f"Invoice '{num}' not found."}

    items = []
    for it in inv.items:
        items.append({
            "product_name": it.product_name_snapshot,
            "quantity": float(it.quantity),
            "unit_price": float(it.unit_price),
            "discount": float(it.discount),
            "line_total": float(it.line_total)
        })

    return {
        "found": True,
        "id": str(inv.id),
        "invoice_number": inv.invoice_number,
        "invoice_date": inv.invoice_date.strftime("%Y-%m-%d"),
        "status": inv.status.value,
        "customer": {
            "name": inv.customer_name_snapshot,
            "area": inv.customer_area_snapshot,
            "phone": inv.customer_phone_snapshot
        },
        "items": items,
        "subtotal": float(inv.subtotal),
        "grand_total": float(inv.grand_total),
        "amount_paid": float(inv.amount_paid),
        "balance_due": float(inv.balance_due),
        "notes": inv.notes
    }

def _search_customers(args: Dict[str, Any], db: Session) -> Dict[str, Any]:
    query_str = args.get("query", "").strip()
    area_str = args.get("area", "").strip()
    limit = min(int(args.get("limit", 5)), 20)

    q = db.query(Customer).filter(Customer.is_archived == False)

    if query_str:
        s = f"%{query_str}%"
        q = q.filter(
            or_(
                Customer.name.ilike(s),
                Customer.business_name.ilike(s),
                Customer.customer_code.ilike(s),
                Customer.phone.ilike(s)
            )
        )

    if area_str:
        q = q.filter(Customer.area.ilike(f"%{area_str}%"))

    customers = q.order_by(Customer.name.asc()).limit(limit).all()

    results = []
    for c in customers:
        # Get outstanding balance
        balance = db.query(func.coalesce(func.sum(Invoice.balance_due), Decimal("0.00"))).filter(
            Invoice.customer_id == c.id,
            Invoice.status != InvoiceStatus.CANCELLED
        ).scalar() or Decimal("0.00")

        results.append({
            "id": str(c.id),
            "code": c.customer_code,
            "name": c.name,
            "business_name": c.business_name,
            "area": c.area,
            "phone": c.phone,
            "outstanding_balance": float(balance)
        })

    return {
        "count": len(results),
        "customers": results
    }

def _get_customer_history(args: Dict[str, Any], db: Session) -> Dict[str, Any]:
    target = args.get("customer_name_or_code", "").strip()
    if not target:
        return {"error": "Customer name or code is required."}

    cust = db.query(Customer).filter(
        or_(
            Customer.customer_code.ilike(target),
            Customer.name.ilike(target),
            Customer.business_name.ilike(target)
        )
    ).first()

    if not cust:
        # Partial match
        cust = db.query(Customer).filter(Customer.name.ilike(f"%{target}%")).first()

    if not cust:
        return {"found": False, "message": f"Customer '{target}' not found."}

    invoices = db.query(Invoice).filter(
        Invoice.customer_id == cust.id,
        Invoice.status != InvoiceStatus.CANCELLED
    ).order_by(Invoice.invoice_date.desc()).limit(10).all()

    total_spend = sum((inv.grand_total for inv in invoices), Decimal("0.00"))
    balance_due = sum((inv.balance_due for inv in invoices), Decimal("0.00"))

    inv_list = []
    for inv in invoices:
        inv_list.append({
            "invoice_number": inv.invoice_number,
            "date": inv.invoice_date.strftime("%Y-%m-%d"),
            "total": float(inv.grand_total),
            "balance": float(inv.balance_due),
            "status": inv.status.value
        })

    return {
        "found": True,
        "customer": {
            "name": cust.name,
            "code": cust.customer_code,
            "area": cust.area,
            "phone": cust.phone
        },
        "total_spend": float(total_spend),
        "total_outstanding_balance": float(balance_due),
        "recent_invoices_count": len(invoices),
        "recent_invoices": inv_list
    }

def _search_products(args: Dict[str, Any], db: Session) -> Dict[str, Any]:
    query_str = args.get("query", "").strip()
    category_str = args.get("category", "").strip()
    limit = min(int(args.get("limit", 10)), 30)

    q = db.query(Product).filter(Product.is_archived == False)

    if query_str:
        s = f"%{query_str}%"
        q = q.filter(
            or_(
                Product.name.ilike(s),
                Product.sku.ilike(s)
            )
        )

    products = q.order_by(Product.name.asc()).limit(limit).all()

    results = []
    for p in products:
        results.append({
            "id": str(p.id),
            "sku": p.sku,
            "name": p.name,
            "unit": p.unit,
            "selling_price": float(p.selling_price)
        })

    return {
        "count": len(results),
        "products": results
    }

def _get_sales_report(args: Dict[str, Any], db: Session) -> Dict[str, Any]:
    period = args.get("period", "today")
    today = date.today()

    if period == "today":
        start_date = today
        end_date = today
        label = "Today"
    elif period == "yesterday":
        start_date = today - timedelta(days=1)
        end_date = start_date
        label = "Yesterday"
    elif period == "this_week":
        start_date = today - timedelta(days=today.weekday())
        end_date = today
        label = "This Week"
    elif period == "this_month":
        start_date = today.replace(day=1)
        end_date = today
        label = "This Month"
    elif period == "last_30_days":
        start_date = today - timedelta(days=30)
        end_date = today
        label = "Last 30 Days"
    else:
        # Custom
        try:
            start_date = datetime.strptime(args.get("date_from", str(today)), "%Y-%m-%d").date()
            end_date = datetime.strptime(args.get("date_to", str(today)), "%Y-%m-%d").date()
            label = f"{start_date} to {end_date}"
        except Exception:
            start_date = today
            end_date = today
            label = "Today"

    invoices = db.query(Invoice).filter(
        Invoice.invoice_date >= start_date,
        Invoice.invoice_date <= end_date,
        Invoice.status != InvoiceStatus.CANCELLED
    ).all()

    total_revenue = sum((inv.grand_total for inv in invoices), Decimal("0.00"))
    total_paid = sum((inv.amount_paid for inv in invoices), Decimal("0.00"))
    total_balance = sum((inv.balance_due for inv in invoices), Decimal("0.00"))
    count = len(invoices)
    avg_order = (total_revenue / count) if count > 0 else Decimal("0.00")

    return {
        "period": label,
        "start_date": start_date.strftime("%Y-%m-%d"),
        "end_date": end_date.strftime("%Y-%m-%d"),
        "invoice_count": count,
        "total_revenue": float(total_revenue),
        "total_paid": float(total_paid),
        "total_outstanding_balance": float(total_balance),
        "average_invoice_value": float(avg_order),
        "formatted_revenue": f"₹{float(total_revenue):,.2f}"
    }

def _summarize_top_performers(args: Dict[str, Any], db: Session) -> Dict[str, Any]:
    limit = min(int(args.get("limit", 5)), 10)

    # Top customers by revenue
    top_customers_query = db.query(
        Invoice.customer_name_snapshot,
        func.sum(Invoice.grand_total).label("total_rev"),
        func.count(Invoice.id).label("invoices_count")
    ).filter(
        Invoice.status != InvoiceStatus.CANCELLED
    ).group_by(Invoice.customer_name_snapshot).order_by(desc("total_rev")).limit(limit).all()

    top_customers = [
        {"customer_name": row[0], "total_revenue": float(row[1]), "invoices_count": row[2]}
        for row in top_customers_query
    ]

    # Top products by sales volume
    top_products_query = db.query(
        InvoiceItem.product_name_snapshot,
        func.sum(InvoiceItem.quantity).label("total_qty"),
        func.sum(InvoiceItem.line_total).label("total_sales")
    ).join(Invoice, Invoice.id == InvoiceItem.invoice_id).filter(
        Invoice.status != InvoiceStatus.CANCELLED
    ).group_by(InvoiceItem.product_name_snapshot).order_by(desc("total_sales")).limit(limit).all()

    top_products = [
        {"product_name": row[0], "total_quantity": float(row[1]), "total_sales": float(row[2])}
        for row in top_products_query
    ]

    return {
        "top_customers": top_customers,
        "top_products": top_products
    }

def _compare_sales_periods(args: Dict[str, Any], db: Session) -> Dict[str, Any]:
    days = int(args.get("days", 7))
    today = date.today()

    p1_start = today - timedelta(days=days - 1)
    p1_end = today

    p2_start = today - timedelta(days=2 * days - 1)
    p2_end = today - timedelta(days=days)

    p1_rev = db.query(func.coalesce(func.sum(Invoice.grand_total), Decimal("0.00"))).filter(
        Invoice.invoice_date >= p1_start,
        Invoice.invoice_date <= p1_end,
        Invoice.status != InvoiceStatus.CANCELLED
    ).scalar() or Decimal("0.00")

    p2_rev = db.query(func.coalesce(func.sum(Invoice.grand_total), Decimal("0.00"))).filter(
        Invoice.invoice_date >= p2_start,
        Invoice.invoice_date <= p2_end,
        Invoice.status != InvoiceStatus.CANCELLED
    ).scalar() or Decimal("0.00")

    diff = p1_rev - p2_rev
    pct_change = float((diff / p2_rev) * 100) if p2_rev > Decimal("0.00") else 0.0

    return {
        "period1": {
            "label": f"Recent {days} days ({p1_start} to {p1_end})",
            "revenue": float(p1_rev),
            "formatted": f"₹{float(p1_rev):,.2f}"
        },
        "period2": {
            "label": f"Previous {days} days ({p2_start} to {p2_end})",
            "revenue": float(p2_rev),
            "formatted": f"₹{float(p2_rev):,.2f}"
        },
        "difference": float(diff),
        "percentage_change": round(pct_change, 2)
    }

# -----------------------------------------------------------------------------
# Mutation Preparation Implementations
# -----------------------------------------------------------------------------

def _prepare_create_invoice(
    args: Dict[str, Any],
    db: Session,
    user: User,
    language: str
) -> Dict[str, Any]:
    cust_name = args.get("customer_name", "").strip()
    raw_items = args.get("items", [])
    area = args.get("area", "Wholesale").strip()
    notes = args.get("notes")

    if not cust_name:
        return {"error": "Customer name is required to prepare an invoice."}
    if not raw_items:
        return {"error": "At least one item is required to prepare an invoice."}

    # Match customer
    customer = db.query(Customer).filter(Customer.name.ilike(cust_name)).first()
    if not customer:
        customer = db.query(Customer).filter(Customer.name.ilike(f"%{cust_name}%")).first()

    matched_customer_name = customer.name if customer else cust_name
    matched_area = customer.area if customer else area

    # Match products & calculate
    prepared_items = []
    unmatched_products = []

    for item in raw_items:
        p_name = item.get("product_name", "").strip()
        qty = Decimal(str(item.get("quantity", 1)))
        price_override = item.get("unit_price")

        prod = db.query(Product).filter(Product.name.ilike(p_name), Product.is_archived == False).first()
        if not prod:
            prod = db.query(Product).filter(Product.name.ilike(f"%{p_name}%"), Product.is_archived == False).first()

        if prod:
            unit_price = Decimal(str(price_override)) if price_override is not None else prod.selling_price
            prepared_items.append({
                "product_id": str(prod.id),
                "product_name": prod.name,
                "sku": prod.sku,
                "quantity": float(qty),
                "unit_price": float(unit_price),
                "line_total": float(quantize_amount(qty * unit_price))
            })
        else:
            if price_override is not None:
                unit_price = Decimal(str(price_override))
                prepared_items.append({
                    "product_id": None,
                    "product_name": p_name,
                    "sku": None,
                    "quantity": float(qty),
                    "unit_price": float(unit_price),
                    "line_total": float(quantize_amount(qty * unit_price))
                })
            else:
                unmatched_products.append(p_name)

    if unmatched_products:
        return {
            "error": f"Product(s) not found in catalog without price specified: {', '.join(unmatched_products)}. Please specify unit price."
        }

    total_amount = sum((it["line_total"] for it in prepared_items), 0.0)

    payload = {
        "customer_id": str(customer.id) if customer else None,
        "shop_name": matched_customer_name,
        "area": matched_area,
        "items": prepared_items,
        "notes": notes,
        "extra_charges": "0.00"
    }

    title = f"Create Invoice for {matched_customer_name}"
    description = f"Invoice with {len(prepared_items)} item(s), Total: ₹{total_amount:,.2f}"

    payload_preview = {
        "customer_name": matched_customer_name,
        "area": matched_area,
        "items_count": len(prepared_items),
        "items": prepared_items,
        "grand_total": total_amount,
        "notes": notes
    }

    pending = create_pending_action(
        user_id=user.id,
        action_type="create_invoice",
        payload=payload,
        title=title,
        description=description,
        payload_preview=payload_preview
    )

    return {
        "status": "PREPARED",
        "pending_action": pending,
        "confirmation_message": (
            f"I have prepared an invoice for {matched_customer_name} for ₹{total_amount:,.2f}. "
            "Please review the items and confirm to create it."
            if language == "en-IN"
            else f"{matched_customer_name} కొరకు ₹{total_amount:,.2f} మొత్తంతో ఇన్వాయిస్ సిద్ధం చేయబడింది. దయచేసి నిర్ధారించండి."
        )
    }

def _prepare_create_customer(
    args: Dict[str, Any],
    db: Session,
    user: User,
    language: str
) -> Dict[str, Any]:
    name = args.get("name", "").strip()
    business_name = args.get("business_name", name).strip()
    phone = args.get("phone")
    area = args.get("area", "Wholesale").strip()
    gstin = args.get("gstin")

    if not name:
        return {"error": "Customer name is required."}

    # Check if already exists
    existing = db.query(Customer).filter(Customer.name.ilike(name)).first()
    if existing:
        return {
            "error": f"Customer '{existing.name}' already exists with code {existing.customer_code} in {existing.area}."
        }

    payload = {
        "name": name,
        "business_name": business_name,
        "phone": phone,
        "area": area,
        "gstin": gstin
    }

    title = f"Create Customer: {name}"
    description = f"Area: {area}, Phone: {phone or 'N/A'}"
    payload_preview = payload

    pending = create_pending_action(
        user_id=user.id,
        action_type="create_customer",
        payload=payload,
        title=title,
        description=description,
        payload_preview=payload_preview
    )

    return {
        "status": "PREPARED",
        "pending_action": pending,
        "confirmation_message": (
            f"I have prepared to add customer '{name}' in area '{area}'. Would you like me to create this record?"
            if language == "en-IN"
            else f"'{area}' ప్రాంతంలో '{name}' కస్టమర్‌ను నమోదు చేయడానికి సిద్ధం చేశాను. సృష్టించమంటారా?"
        )
    }

def _prepare_create_product(
    args: Dict[str, Any],
    db: Session,
    user: User,
    language: str
) -> Dict[str, Any]:
    name = args.get("name", "").strip()
    price = args.get("selling_price")
    unit = args.get("unit", "pcs").strip()
    sku = args.get("sku")

    if not name or price is None:
        return {"error": "Product name and selling price are required."}

    existing = db.query(Product).filter(Product.name.ilike(name)).first()
    if existing:
        return {
            "error": f"Product '{existing.name}' already exists (SKU: {existing.sku}, Price: ₹{existing.selling_price})."
        }

    payload = {
        "name": name,
        "selling_price": float(price),
        "unit": unit,
        "sku": sku
    }

    title = f"Create Product: {name}"
    description = f"Price: ₹{float(price):,.2f} per {unit}"
    payload_preview = payload

    pending = create_pending_action(
        user_id=user.id,
        action_type="create_product",
        payload=payload,
        title=title,
        description=description,
        payload_preview=payload_preview
    )

    return {
        "status": "PREPARED",
        "pending_action": pending,
        "confirmation_message": (
            f"I have prepared product '{name}' at ₹{float(price):,.2f} per {unit}. Please confirm to save it."
            if language == "en-IN"
            else f"'{name}' ఉత్పత్తిని ₹{float(price):,.2f} ధరకు సిద్ధం చేశాను. సేవ్ చేయడానికి నిర్ధారించండి."
        )
    }
