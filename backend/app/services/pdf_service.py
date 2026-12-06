import io
from html import escape
from decimal import Decimal
from datetime import date
from app.models.invoice import Invoice
from app.models.settings import BusinessSettings

# Indian currency number-to-words converter
ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
        "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
        "Seventeen", "Eighteen", "Nineteen"]
TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"]

def num_to_words_below_1000(n: int) -> str:
    res = []
    if n >= 100:
        res.append(ONES[n // 100] + " Hundred")
        n %= 100
    if n >= 20:
        res.append(TENS[n // 10])
        n %= 10
    if n > 0:
        res.append(ONES[n])
    return " ".join(res).strip()

def amount_to_words_inr(amount: Decimal | float | int) -> str:
    amount = Decimal(str(amount))
    int_part = int(amount)
    paisa = int(round((amount - int_part) * 100))

    if int_part == 0:
        words = "Zero Rupees"
    else:
        parts = []
        crores = int_part // 10000000
        int_part %= 10000000
        lakhs = int_part // 100000
        int_part %= 100000
        thousands = int_part // 1000
        int_part %= 1000
        hundreds_and_below = int_part

        if crores > 0:
            parts.append(num_to_words_below_1000(crores) + " Crore")
        if lakhs > 0:
            parts.append(num_to_words_below_1000(lakhs) + " Lakh")
        if thousands > 0:
            parts.append(num_to_words_below_1000(thousands) + " Thousand")
        if hundreds_and_below > 0:
            parts.append(num_to_words_below_1000(hundreds_and_below))

        words = "INR " + " ".join(parts).strip() + " Rupees"

    if paisa > 0:
        words += f" and {num_to_words_below_1000(paisa)} Paise"
    words += " Only"
    return words

def custom_fields_html(invoice: Invoice) -> str:
    """
    "Additional details" box with the invoice's custom field values marked to print. Empty when
    there are none, so invoices without custom fields print exactly as before. Every label and
    value is HTML-escaped: they are typed by users.
    """
    from app.services.invoice_form_service import display_value

    values = [v for v in (getattr(invoice, "custom_field_values", None) or []) if v.show_on_pdf and v.value]
    if not values:
        return ""
    cells = []
    for v in values:
        text = escape(display_value(v.field_type, v.value)).replace(chr(10), "<br/>")
        cells.append(
            '<td style="width: 50%; padding: 6px 12px; vertical-align: top; border-top: 1px solid #F1F5F9;">'
            f'<span class="meta-label">{escape(v.label)}:</span>'
            f'<div class="meta-value">{text}</div></td>'
        )
    if len(cells) % 2:
        cells.append('<td style="width: 50%; border-top: 1px solid #F1F5F9;"></td>')
    rows = "".join(f"<tr>{cells[i]}{cells[i + 1]}</tr>" for i in range(0, len(cells), 2))
    return f"""
        <div class="buyer-card">
            <div class="buyer-header">ADDITIONAL DETAILS</div>
            <table class="buyer-table">{rows}</table>
        </div>
"""


def generate_invoice_html(invoice: Invoice, business: BusinessSettings) -> str:
    amount_words = amount_to_words_inr(invoice.grand_total)
    additional_details_html = custom_fields_html(invoice)
    
    # Buyer Details
    shop_name = invoice.customer_name_snapshot or "sri laxmi"
    area_location = invoice.customer_area_snapshot or "hyderabad"
    
    # State & Code
    if hasattr(invoice, "customer") and invoice.customer and invoice.customer.state:
        state_str = f"{invoice.customer.state} (Code: {invoice.customer.state_code})"
    else:
        state_str = "Telangana (Code: 36)"
        
    # Payment Mode
    if hasattr(invoice, "payments") and invoice.payments and len(invoice.payments) > 0:
        mode_val = invoice.payments[0].payment_mode.value
        payment_mode_str = f"{mode_val} (Wholesale)"
    else:
        payment_mode_str = "Cash / Credit (Wholesale)"

    # Compute items and totals
    total_items = len(invoice.items)
    total_qty = 0
    current_order_total = Decimal("0.00")
    
    rows_html = ""
    for idx, item in enumerate(invoice.items, start=1):
        item_qty = item.quantity
        total_qty += item_qty
        line_amt = item.quantity * item.unit_price
        current_order_total += line_amt
        
        qty_display = int(item_qty) if item_qty == int(item_qty) else f"{item_qty:.2f}"
        bg_row = '#FFFFFF' if idx % 2 != 0 else '#FBFCFE'
        
        rows_html += f"""
        <tr style="background-color: {bg_row};">
            <td style="text-align: center; color: #64748B; font-weight: 500; padding: 10px 8px; border-bottom: 1px solid #F1F5F9;">{idx}</td>
            <td style="text-align: left; font-weight: 600; color: #0F172A; padding: 10px 12px; border-bottom: 1px solid #F1F5F9;">
                {item.product_name_snapshot}
            </td>
            <td style="text-align: center; color: #334155; font-weight: 500; padding: 10px 8px; border-bottom: 1px solid #F1F5F9;">{qty_display}</td>
            <td style="text-align: right; color: #334155; font-weight: 500; padding: 10px 12px; border-bottom: 1px solid #F1F5F9;">Rs. {item.unit_price:,.2f}</td>
            <td style="text-align: right; font-weight: 700; color: #0F172A; padding: 10px 12px; border-bottom: 1px solid #F1F5F9;">Rs. {line_amt:,.2f}</td>
        </tr>
        """

    total_qty_display = int(total_qty) if total_qty == int(total_qty) else f"{total_qty:.2f}"
    grand_total_str = f"Rs. {invoice.grand_total:,.2f}"
    order_total_str = f"Rs. {current_order_total:,.2f}"
    extra_charges_html = ""
    if invoice.extra_charges and invoice.extra_charges > Decimal("0.00"):
        extra_charges_html = f"""
                            <tr class="grand-subrow">
                                <td style="text-align: left; font-weight: 600; color: #475569;">Extra Charges:</td>
                                <td style="text-align: right; font-weight: 700; color: #0F172A;">Rs. {invoice.extra_charges:,.2f}</td>
                            </tr>
        """

    html = f"""<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>Invoice - {invoice.invoice_number}</title>
    <style>
        @page {{
            size: A4;
            margin: 12mm 15mm 12mm 15mm;
        }}
        body {{
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
            font-size: 11px;
            color: #0F172A;
            margin: 0;
            padding: 0;
            line-height: 1.45;
            background-color: #FFFFFF;
        }}
        .invoice-wrapper {{
            width: 100%;
        }}
        .header-bar {{
            width: 100%;
            margin-bottom: 16px;
            border-bottom: 2px solid #E2E8F0;
            padding-bottom: 12px;
        }}
        .company-name {{
            font-size: 20px;
            font-weight: 800;
            color: #0F172A;
            letter-spacing: -0.02em;
            text-transform: uppercase;
        }}
        .company-subtitle {{
            font-size: 10px;
            color: #64748B;
            font-weight: 500;
            margin-top: 2px;
        }}
        .invoice-meta {{
            text-align: right;
            vertical-align: top;
        }}
        .invoice-badge {{
            display: inline-block;
            background-color: #EEF2FF;
            color: #3730A3;
            font-size: 12px;
            font-weight: 700;
            padding: 4px 10px;
            border-radius: 6px;
            letter-spacing: 0.04em;
        }}
        .invoice-submeta {{
            margin-top: 5px;
            font-size: 10.5px;
            color: #475569;
        }}

        /* Buyer Details Card */
        .buyer-card {{
            width: 100%;
            border: 1px solid #E2E8F0;
            background-color: #F8FAFC;
            border-radius: 8px;
            margin-bottom: 16px;
            overflow: hidden;
        }}
        .buyer-header {{
            background-color: #F1F5F9;
            color: #334155;
            font-size: 10px;
            font-weight: 700;
            letter-spacing: 0.05em;
            text-transform: uppercase;
            padding: 7px 12px;
            border-bottom: 1px solid #E2E8F0;
        }}
        .buyer-table {{
            width: 100%;
            border-collapse: collapse;
        }}
        .buyer-table td {{
            padding: 8px 12px;
            vertical-align: middle;
            font-size: 11px;
        }}
        .meta-label {{
            color: #64748B;
            font-weight: 600;
            font-size: 10px;
            text-transform: uppercase;
            letter-spacing: 0.03em;
        }}
        .meta-value {{
            color: #0F172A;
            font-weight: 700;
            font-size: 12px;
        }}

        /* Line Items Table */
        .items-table {{
            width: 100%;
            border-collapse: collapse;
            border: 1px solid #E2E8F0;
            border-radius: 8px;
            margin-bottom: 16px;
            overflow: hidden;
        }}
        .items-table th {{
            background-color: #F8FAFC;
            color: #475569;
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            padding: 9px 10px;
            border-bottom: 1.5px solid #CBD5E1;
        }}
        .totals-row td {{
            background-color: #F8FAFC;
            border-top: 2px solid #CBD5E1;
            padding: 9px 10px;
            font-weight: 700;
            font-size: 11px;
            color: #0F172A;
        }}

        /* Summary Bottom Grid */
        .summary-container {{
            width: 100%;
            border-collapse: collapse;
            margin-top: 4px;
        }}
        .summary-container td {{
            vertical-align: top;
        }}
        .words-card {{
            border: 1px solid #DDD6FE;
            background-color: #FAF5FF;
            border-radius: 8px;
            padding: 12px 14px;
        }}
        .words-label {{
            font-size: 9.5px;
            font-weight: 700;
            color: #7C3AED;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            margin-bottom: 4px;
        }}
        .words-text {{
            font-size: 12px;
            font-weight: 700;
            color: #1E1B4B;
            line-height: 1.4;
        }}

        .grand-card {{
            border: 1px solid #E2E8F0;
            background-color: #FFFFFF;
            border-radius: 8px;
            overflow: hidden;
        }}
        .grand-subrow {{
            padding: 8px 14px;
            font-size: 11px;
            color: #475569;
            background-color: #F8FAFC;
            border-bottom: 1px solid #E2E8F0;
        }}
        .grand-mainrow {{
            padding: 12px 14px;
            background-color: #0F172A;
            color: #FFFFFF;
        }}
        .grand-label {{
            font-size: 11px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            color: #CBD5E1;
        }}
        .grand-amount {{
            font-size: 18px;
            font-weight: 800;
            color: #F8FAFC;
            text-align: right;
        }}
    </style>
</head>
<body>
    <div class="invoice-wrapper">
        <!-- Modern Header -->
        <table class="header-bar">
            <tr>
                <td style="vertical-align: middle;">
                    <div class="company-name">{business.business_name}</div>
                    <div class="company-subtitle">Wholesale Sanitary & Hardware Merchants • Telangana</div>
                </td>
                <td class="invoice-meta">
                    <div class="invoice-badge">INVOICE: {invoice.invoice_number}</div>
                    <div class="invoice-submeta">Date: <strong>{invoice.invoice_date.strftime('%d %b %Y')}</strong></div>
                </td>
            </tr>
        </table>

        <!-- BILL TO / BUYER DETAILS Card -->
        <div class="buyer-card">
            <div class="buyer-header">BILL TO / BUYER DETAILS</div>
            <table class="buyer-table">
                <tr>
                    <td style="width: 50%;">
                        <span class="meta-label">Shop Name:</span>
                        <div class="meta-value">{shop_name}</div>
                    </td>
                    <td style="width: 50%;">
                        <span class="meta-label">State:</span>
                        <div class="meta-value">{state_str}</div>
                    </td>
                </tr>
                <tr>
                    <td style="width: 50%; border-top: 1px solid #F1F5F9;">
                        <span class="meta-label">Area / Location:</span>
                        <div class="meta-value">{area_location}</div>
                    </td>
                    <td style="width: 50%; border-top: 1px solid #F1F5F9;">
                        <span class="meta-label">Payment Mode:</span>
                        <div class="meta-value">{payment_mode_str}</div>
                    </td>
                </tr>
            </table>
        </div>

{additional_details_html}
        <!-- LINE ITEMS TABLE -->
        <table class="items-table">
            <thead>
                <tr>
                    <th style="width: 45px; text-align: center;">S.No.</th>
                    <th style="text-align: left;">Description of Goods</th>
                    <th style="width: 65px; text-align: center;">Qty</th>
                    <th style="width: 110px; text-align: right;">Unit Price (Rs.)</th>
                    <th style="width: 120px; text-align: right;">Amount (Rs.)</th>
                </tr>
            </thead>
            <tbody>
                {rows_html}
            </tbody>
            <tfoot>
                <tr class="totals-row">
                    <td colspan="2" style="text-align: left; padding-left: 12px;">
                        <strong>Total Items: {total_items}</strong>
                    </td>
                    <td style="text-align: center;">
                        <strong>{total_qty_display}</strong>
                    </td>
                    <td style="text-align: right; color: #475569;">
                        Current Order Total:
                    </td>
                    <td style="text-align: right; font-weight: 800; color: #0F172A;">
                        {order_total_str}
                    </td>
                </tr>
            </tfoot>
        </table>

        <!-- BOTTOM SUMMARY GRID -->
        <table class="summary-container">
            <tr>
                <td style="width: 58%; padding-right: 14px;">
                    <div class="words-card">
                        <div class="words-label">AMOUNT CHARGEABLE (IN WORDS):</div>
                        <div class="words-text">{amount_words}</div>
                    </div>
                </td>
                <td style="width: 42%;">
                    <div class="grand-card">
                        <table style="width: 100%; border-collapse: collapse;">
                            <tr class="grand-subrow">
                                <td style="text-align: left; font-weight: 600; color: #475569;">Current Order Total:</td>
                                <td style="text-align: right; font-weight: 700; color: #0F172A;">{order_total_str}</td>
                            </tr>
                            {extra_charges_html}
                            <tr class="grand-mainrow">
                                <td style="text-align: left; vertical-align: middle;">
                                    <div class="grand-label">GRAND TOTAL:</div>
                                </td>
                                <td style="text-align: right; vertical-align: middle;">
                                    <div class="grand-amount">{grand_total_str}</div>
                                </td>
                            </tr>
                        </table>
                    </div>
                </td>
            </tr>
        </table>
    </div>
</body>
</html>
"""
    return html

def generate_invoice_pdf_bytes(invoice: Invoice, business: BusinessSettings) -> bytes:
    html_content = generate_invoice_html(invoice, business)
    
    # Try WeasyPrint first
    try:
        from weasyprint import HTML
        pdf_bytes = HTML(string=html_content).write_pdf()
        return pdf_bytes
    except Exception as e_weasy:
        print(f"WeasyPrint unavailable or failed ({e_weasy}), using xhtml2pdf fallback.")

    # Try xhtml2pdf fallback
    try:
        from xhtml2pdf import pisa
        pdf_buffer = io.BytesIO()
        pisa_status = pisa.CreatePDF(html_content, dest=pdf_buffer)
        if not pisa_status.err:
            return pdf_buffer.getvalue()
    except Exception as e_pisa:
        print(f"xhtml2pdf failed: {e_pisa}")

    # ReportLab direct generation fallback with the requested clean details
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas
    buffer = io.BytesIO()
    c = canvas.Canvas(buffer, pagesize=A4)
    
    # Header
    c.setFont("Helvetica-Bold", 16)
    c.drawString(40, 800, business.business_name)
    c.setFont("Helvetica", 10)
    c.drawString(40, 785, "Wholesale Sanitary & Hardware Merchants")
    c.setFont("Helvetica-Bold", 11)
    c.drawRightString(555, 800, f"INVOICE: {invoice.invoice_number}")
    c.setFont("Helvetica", 9)
    c.drawRightString(555, 785, f"Date: {invoice.invoice_date.strftime('%d-%m-%Y')}")
    c.setStrokeColorRGB(0.85, 0.88, 0.92)
    c.line(40, 775, 555, 775)
    
    # Bill To Box
    c.setFont("Helvetica-Bold", 10)
    c.drawString(40, 755, "BILL TO / BUYER DETAILS")
    c.setFont("Helvetica", 9)
    c.drawString(40, 740, "Shop Name:")
    c.setFont("Helvetica-Bold", 10)
    c.drawString(110, 740, invoice.customer_name_snapshot)
    
    c.setFont("Helvetica", 9)
    c.drawString(320, 740, "State:")
    c.setFont("Helvetica-Bold", 10)
    c.drawString(365, 740, "Telangana (Code: 36)")
    
    c.setFont("Helvetica", 9)
    c.drawString(40, 722, "Area / Location:")
    c.setFont("Helvetica-Bold", 10)
    c.drawString(120, 722, invoice.customer_area_snapshot or "Hyderabad")
    
    c.setFont("Helvetica", 9)
    c.drawString(320, 722, "Payment Mode:")
    c.setFont("Helvetica-Bold", 10)
    c.drawString(400, 722, "Cash / Credit (Wholesale)")
    
    c.line(40, 710, 555, 710)
    
    # Items Table Header
    y = 690
    c.setFont("Helvetica-Bold", 9)
    c.drawString(45, y, "S.No.")
    c.drawString(90, y, "Description of Goods")
    c.drawRightString(340, y, "Qty")
    c.drawRightString(440, y, "Unit Price (Rs.)")
    c.drawRightString(545, y, "Amount (Rs.)")
    c.line(40, y - 5, 555, y - 5)
    
    y -= 20
    c.setFont("Helvetica", 9)
    total_qty = 0
    total_items = len(invoice.items)
    for idx, item in enumerate(invoice.items, start=1):
        total_qty += item.quantity
        c.drawString(50, y, str(idx))
        c.drawString(90, y, str(item.product_name_snapshot)[:35])
        c.drawRightString(340, y, f"{item.quantity:.0f}")
        c.drawRightString(440, y, f"Rs. {item.unit_price:,.2f}")
        c.drawRightString(545, y, f"Rs. {item.quantity * item.unit_price:,.2f}")
        y -= 18
        if y < 150:
            break
            
    c.line(40, y + 5, 555, y + 5)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(45, y - 10, f"Total Items: {total_items}")
    c.drawRightString(340, y - 10, f"{total_qty:.0f}")
    c.drawString(370, y - 10, "Current Order Total:")
    c.drawRightString(545, y - 10, f"Rs. {invoice.grand_total:,.2f}")
    c.line(40, y - 18, 555, y - 18)
    
    # Amount in words
    y -= 45
    c.setFont("Helvetica-Bold", 8)
    c.drawString(45, y, "AMOUNT CHARGEABLE (IN WORDS):")
    c.setFont("Helvetica-Bold", 10)
    c.drawString(45, y - 15, amount_to_words_inr(invoice.grand_total))
    
    # Grand Total
    c.setFont("Helvetica-Bold", 10)
    c.drawRightString(430, y, "Current Order Total:")
    c.drawRightString(545, y, f"Rs. {invoice.grand_total:,.2f}")
    c.setFont("Helvetica-Bold", 12)
    c.drawRightString(430, y - 20, "GRAND TOTAL:")
    c.drawRightString(545, y - 20, f"Rs. {invoice.grand_total:,.2f}")
    
    c.save()
    return buffer.getvalue()

