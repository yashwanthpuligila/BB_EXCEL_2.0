import io
from decimal import Decimal
from datetime import datetime, date
import pandas as pd
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from sqlalchemy.orm import Session
from app.models.customer import Customer
from app.models.product import Product
from app.models.invoice import Invoice

def format_excel_sheet(ws, title: str):
    header_fill = PatternFill(start_color="2F66F6", end_color="2F66F6", fill_type="solid")
    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    thin_border = Border(
        left=Side(style='thin', color='EEF0F4'),
        right=Side(style='thin', color='EEF0F4'),
        top=Side(style='thin', color='EEF0F4'),
        bottom=Side(style='thin', color='EEF0F4')
    )

    for cell in ws[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")

    for row in ws.iter_rows(min_row=2):
        for cell in row:
            cell.border = thin_border
            if isinstance(cell.value, (int, float, Decimal)):
                cell.alignment = Alignment(horizontal="right")
            elif isinstance(cell.value, (datetime, date)):
                cell.alignment = Alignment(horizontal="center")

    for col in ws.columns:
        max_len = 0
        col_letter = col[0].column_letter
        for cell in col:
            val_str = str(cell.value or "")
            if len(val_str) > max_len:
                max_len = len(val_str)
        ws.column_dimensions[col_letter].width = max(max_len + 3, 12)

def export_customers_to_excel(customers: list[Customer]) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Customers"

    headers = ["Customer Code", "Customer Name", "Business Name", "Phone", "Email", "GSTIN", "Area", "Billing Address", "State", "Created Date"]
    ws.append(headers)

    for c in customers:
        ws.append([
            c.customer_code,
            c.name,
            c.business_name,
            c.phone or "",
            c.email or "",
            c.gstin or "",
            c.area,
            c.billing_address or "",
            c.state,
            c.created_at.strftime("%Y-%m-%d") if c.created_at else ""
        ])

    format_excel_sheet(ws, "Customers")
    output = io.BytesIO()
    wb.save(output)
    return output.getvalue()

def export_products_to_excel(products: list[Product]) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Products"

    headers = ["SKU", "Product Name", "Category", "Unit", "Selling Price (₹)", "Tax Rate (%)", "Description"]
    ws.append(headers)

    for p in products:
        ws.append([
            p.sku,
            p.name,
            p.category.name if p.category else "",
            p.unit,
            float(p.selling_price),
            float(p.tax_rate),
            p.description or ""
        ])

    format_excel_sheet(ws, "Products")
    output = io.BytesIO()
    wb.save(output)
    return output.getvalue()

def export_invoices_to_excel(invoices: list[Invoice]) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Invoices"

    from app.services.invoice_form_service import display_value

    headers = ["Invoice #", "Date", "Customer", "Area", "Type", "Status", "Subtotal (₹)", "Tax Amount (₹)", "Extra Charges (₹)", "Grand Total (₹)", "Amount Paid (₹)", "Balance Due (₹)", "Additional details"]
    ws.append(headers)

    for inv in invoices:
        # Custom field values, all of them (including those not printed on the PDF): "Label: value; ..."
        extra = "; ".join(
            f"{v.label}: {display_value(v.field_type, v.value)}".replace(chr(10), " ")
            for v in (inv.custom_field_values or [])
        )
        if extra[:1] in ("=", "+", "-", "@"):
            extra = "'" + extra  # never let a typed value become a spreadsheet formula
        ws.append([
            inv.invoice_number,
            inv.invoice_date.strftime("%Y-%m-%d"),
            inv.customer_name_snapshot,
            inv.customer_area_snapshot or "",
            inv.invoice_type.value,
            inv.status.value,
            float(inv.subtotal),
            float(inv.total_tax),
            float(inv.extra_charges),
            float(inv.grand_total),
            float(inv.amount_paid),
            float(inv.balance_due),
            extra,
        ])

    format_excel_sheet(ws, "Invoices")
    output = io.BytesIO()
    wb.save(output)
    return output.getvalue()

def preview_customers_import(file_contents: bytes) -> dict:
    df = pd.read_excel(io.BytesIO(file_contents))
    required_cols = ["Customer Name", "Area"]
    missing = [c for c in required_cols if c not in df.columns]
    if missing:
        return {"valid": False, "error": f"Missing required columns: {missing}", "rows": []}

    rows = []
    errors = []
    for idx, r in df.iterrows():
        row_num = idx + 2
        name = str(r.get("Customer Name", "")).strip()
        area = str(r.get("Area", "")).strip()
        
        row_errors = []
        if not name or name == "nan":
            row_errors.append("Customer Name cannot be empty")
        if not area or area == "nan":
            row_errors.append("Area cannot be empty")

        phone = str(r.get("Phone", "")) if pd.notna(r.get("Phone")) else ""
        gstin = str(r.get("GSTIN", "")) if pd.notna(r.get("GSTIN")) else ""

        rows.append({
            "row_index": row_num,
            "name": name,
            "business_name": str(r.get("Business Name", name)),
            "phone": phone,
            "email": str(r.get("Email", "")) if pd.notna(r.get("Email")) else "",
            "area": area,
            "gstin": gstin,
            "errors": row_errors,
            "is_valid": len(row_errors) == 0
        })

    return {
        "valid": True,
        "total_rows": len(rows),
        "valid_rows": sum(1 for r in rows if r["is_valid"]),
        "invalid_rows": sum(1 for r in rows if not r["is_valid"]),
        "rows": rows
    }
