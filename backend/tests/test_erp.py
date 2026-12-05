import uuid
import pytest
from decimal import Decimal
from fastapi.testclient import TestClient
from app.main import app
from app.core.config import settings

client = TestClient(app)

from app.db.session import SessionLocal
from app.models.invoice import Invoice
from app.models.payment import Payment
from app.models.audit import InvoiceAuditLog

def delete_test_invoice(inv_id):
    # API responses give ids as strings; UUID columns need real UUIDs on SQLite.
    inv_id = uuid.UUID(str(inv_id))
    db = SessionLocal()
    try:
        db.query(Payment).filter(Payment.invoice_id == inv_id).delete()
        db.query(InvoiceAuditLog).filter(InvoiceAuditLog.invoice_id == inv_id).delete()
        db.query(Invoice).filter(Invoice.id == inv_id).delete()
        db.commit()
    finally:
        db.close()

def get_auth_cookies():
    login_res = client.post("/api/auth/login", json={
        "username": settings.INITIAL_ADMIN_EMAIL,
        "password": settings.INITIAL_ADMIN_PASSWORD
    })
    return login_res.cookies

def test_health():
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "healthy"

def test_admin_login():
    res = client.post("/api/auth/login", json={
        "username": settings.INITIAL_ADMIN_EMAIL,
        "password": settings.INITIAL_ADMIN_PASSWORD,
        "remember_me": True
    })
    assert res.status_code == 200
    data = res.json()
    assert data["email"] == settings.INITIAL_ADMIN_EMAIL.lower()
    assert data["role"] == "ADMIN"
    assert settings.SESSION_COOKIE_NAME in res.cookies

def test_dashboard_summary():
    cookies = get_auth_cookies()
    res = client.get("/api/dashboard/summary", cookies=cookies)
    assert res.status_code == 200
    data = res.json()
    assert float(data["total_revenue"]) >= 0.0
    assert data["total_invoices_count"] >= 1
    assert data["total_customers_count"] >= 1
    assert data["total_products_count"] >= 1
    assert len(data["area_breakdown"]) >= 1
    assert len(data["best_selling_products"]) >= 1

def test_customer_crud():
    cookies = get_auth_cookies()
    
    # 1. List customers
    res = client.get("/api/customers", cookies=cookies)
    assert res.status_code == 200
    data = res.json()
    assert len(data) >= 1

    # 2. Create customer
    import time
    ts = int(time.time() * 1000)
    cname = f"Kalyan Sanitary {ts}"
    create_payload = {
        "name": cname,
        "business_name": f"{cname} Pvt Ltd",
        "phone": f"+91 {str(ts)[-10:]}",
        "email": f"kalyan_{ts}@example.com",
        "gstin": "36AABCK1234F1Z8",
        "billing_address": "Main Road, Jagtial",
        "shipping_address": "Main Road, Jagtial",
        "state": "Telangana",
        "state_code": "36"
    }
    create_res = client.post("/api/customers", json=create_payload, cookies=cookies)
    assert create_res.status_code == 201
    cust_data = create_res.json()
    cust_id = cust_data["id"]
    assert cust_data["name"] == cname

    # 3. Get customer details
    get_res = client.get(f"/api/customers/{cust_id}", cookies=cookies)
    assert get_res.status_code == 200
    assert get_res.json()["name"] == cname

    # 4. Update customer
    patch_res = client.patch(f"/api/customers/{cust_id}", json={"phone": "+91 99999 00000"}, cookies=cookies)
    assert patch_res.status_code == 200
    assert patch_res.json()["phone"] == "+91 99999 00000"

def test_product_crud():
    cookies = get_auth_cookies()
    
    # List products
    res = client.get("/api/products", cookies=cookies)
    assert res.status_code == 200
    data = res.json()
    assert len(data) >= 34

    # Create product
    import time
    ts = int(time.time() * 1000)
    new_prod = {
        "sku": f"SKU-{ts}",
        "name": f"Heavy Brass Valve {ts}",
        "unit": "PCS",
        "selling_price": 450.00,
        "tax_rate": 0.00,
        "description": "Solid brass valve with chrome plating"
    }
    create_res = client.post("/api/products", json=new_prod, cookies=cookies)
    assert create_res.status_code == 201
    prod_data = create_res.json()
    assert prod_data["sku"] == f"SKU-{ts}"
    assert float(prod_data["selling_price"]) == 450.00

def test_invoice_creation_and_gst_calculation():
    cookies = get_auth_cookies()

    # Get customer and product
    customers = client.get("/api/customers", cookies=cookies).json()
    assert len(customers) > 0
    cust = customers[0]

    products = client.get("/api/products", cookies=cookies).json()
    assert len(products) > 0
    prod = products[0]

    # Create Invoice: 2 items of prod
    qty = 2
    price = float(prod["selling_price"])
    tax_rate = float(prod["tax_rate"])

    invoice_payload = {
        "customer_id": cust["id"],
        "invoice_type": "CURRENT",
        "status": "ISSUED",
        "extra_charges": 50.00,
        "extra_charges_description": "Delivery & packing charge",
        "items": [
            {
                "product_id": prod["id"],
                "quantity": qty,
                "unit_price": price,
                "discount": 0.00
            }
        ]
    }

    inv_res = client.post("/api/invoices", json=invoice_payload, cookies=cookies)
    assert inv_res.status_code == 201
    inv_data = inv_res.json()

    # Verify calculated totals (Zero GST wholesale invoice)
    assert inv_data["invoice_number"].startswith("INV-")
    expected_taxable = round(qty * price, 2)
    expected_tax = 0.00
    expected_grand_total = round(expected_taxable + 50.00, 2)

    assert abs(float(inv_data["taxable_value"]) - expected_taxable) < 0.05
    assert abs(float(inv_data["total_tax"]) - expected_tax) < 0.05
    assert abs(float(inv_data["grand_total"]) - expected_grand_total) < 0.05

    inv_id = inv_data["id"]

    # Record payment for this invoice
    pay_payload = {
        "amount": expected_grand_total,
        "payment_mode": "UPI",
        "reference_number": "UPI-TXN-123456",
        "notes": "Full settlement via UPI"
    }
    pay_res = client.post(f"/api/invoices/{inv_id}/payments", json=pay_payload, cookies=cookies)
    assert pay_res.status_code == 201
    
    # Check invoice status updated to PAID
    inv_updated = client.get(f"/api/invoices/{inv_id}", cookies=cookies).json()
    assert inv_updated["status"] == "PAID"
    assert float(inv_updated["balance_due"]) == 0.0

    # Clean up test invoice so test runs don't pollute live database
    delete_test_invoice(inv_id)

def test_invoice_pdf_generation():
    cookies = get_auth_cookies()
    inv_list = client.get("/api/invoices", cookies=cookies).json()
    assert len(inv_list["items"]) > 0
    first_id = inv_list["items"][0]["id"]

    pdf_res = client.get(f"/api/invoices/{first_id}/pdf", cookies=cookies)
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"] == "application/pdf"
    assert len(pdf_res.content) > 100

def test_excel_exports():
    cookies = get_auth_cookies()

    # Test Invoices Excel Export
    exp_inv = client.get("/api/reports/export/invoices", cookies=cookies)
    assert exp_inv.status_code == 200
    assert "spreadsheet" in exp_inv.headers["content-type"] or "octet-stream" in exp_inv.headers["content-type"]
    assert len(exp_inv.content) > 500

    # Test Customers Excel Export
    exp_cust = client.get("/api/reports/export/customers", cookies=cookies)
    assert exp_cust.status_code == 200
    assert len(exp_cust.content) > 500

    # Test Products Excel Export
    exp_prod = client.get("/api/reports/export/products", cookies=cookies)
    assert exp_prod.status_code == 200
    assert len(exp_prod.content) > 500

def test_invoice_edit_and_recalculation():
    cookies = get_auth_cookies()

    # 1. Create a fresh invoice
    customers = client.get("/api/customers", cookies=cookies).json()
    cust = customers[0]
    products = client.get("/api/products", cookies=cookies).json()
    prod = products[0]

    initial_payload = {
        "customer_id": cust["id"],
        "invoice_type": "CURRENT",
        "status": "ISSUED",
        "extra_charges": 20.00,
        "items": [
            {
                "product_id": prod["id"],
                "quantity": 1,
                "unit_price": 100.00,
                "discount": 0.00,
                "tax_rate": 0.00
            }
        ]
    }
    create_res = client.post("/api/invoices", json=initial_payload, cookies=cookies)
    assert create_res.status_code == 201
    created_inv = create_res.json()
    inv_id = created_inv["id"]

    # Grand total should be 100 (subtotal) + 20 (extra) = 120.00
    assert abs(float(created_inv["grand_total"]) - 120.00) < 0.01

    # 2. Edit the invoice: change quantity to 5, unit_price to 200, extra charges to 50
    update_payload = {
        "extra_charges": 50.00,
        "extra_charges_description": "Updated Express Freight",
        "items": [
            {
                "product_id": prod["id"],
                "product_name": prod["name"],
                "quantity": 5,
                "unit_price": 200.00,
                "discount": 0.00,
                "tax_rate": 0.00
            }
        ]
    }
    update_res = client.put(f"/api/invoices/{inv_id}", json=update_payload, cookies=cookies)
    assert update_res.status_code == 200
    updated_inv = update_res.json()

    # New totals: Subtotal = 1000, Taxable = 1000, Tax = 0, Extra = 50, Grand Total = 1050.00
    assert abs(float(updated_inv["taxable_value"]) - 1000.00) < 0.01
    assert abs(float(updated_inv["total_tax"]) - 0.00) < 0.01
    assert abs(float(updated_inv["extra_charges"]) - 50.00) < 0.01
    assert abs(float(updated_inv["grand_total"]) - 1050.00) < 0.01
    assert abs(float(updated_inv["balance_due"]) - 1050.00) < 0.01
    assert updated_inv["extra_charges_description"] == "Updated Express Freight"

    # 3. Cancel the invoice and verify editing is rejected
    cancel_res = client.post(f"/api/invoices/{inv_id}/cancel", cookies=cookies)
    assert cancel_res.status_code == 200

    rejected_res = client.put(f"/api/invoices/{inv_id}", json=update_payload, cookies=cookies)
    assert rejected_res.status_code == 400
    assert "Cannot edit a cancelled invoice" in rejected_res.json()["detail"]

    # Clean up test invoice so test runs don't pollute live database
    delete_test_invoice(inv_id)

def test_invoice_creation_new_customer_no_gst():
    cookies = get_auth_cookies()

    products = client.get("/api/products", cookies=cookies).json()
    assert len(products) > 0
    prod = products[0]

    import time
    unique_suffix = int(time.time() * 1000)
    shop_name = f"sri venkatashwara {unique_suffix}"
    area = "warangal"

    invoice_payload = {
        "shop_name": shop_name,
        "area": area,
        "invoice_type": "CURRENT",
        "status": "ISSUED",
        "extra_charges": 200.00,
        "extra_charges_description": "Freight",
        "notes": "Test wholesale bill",
        "items": [
            {
                "product_id": prod["id"],
                "quantity": 3,
                "unit_price": 500.00,
                "discount": 0.00,
                "tax_rate": 0.00
            }
        ]
    }

    res = client.post("/api/invoices", json=invoice_payload, cookies=cookies)
    assert res.status_code == 201
    data = res.json()

    # Subtotal = 3 * 500 = 1500.00
    # Tax = 0.00
    # Extra charges = 200.00
    # Grand total = 1700.00
    assert float(data["subtotal"]) == 1500.00
    assert float(data["total_tax"]) == 0.00
    assert float(data["extra_charges"]) == 200.00
    assert float(data["grand_total"]) == 1700.00
    assert data["customer_name_snapshot"] == shop_name

    # Check customer was created with a valid code
    cust_res = client.get(f"/api/customers?search={shop_name}", cookies=cookies)
    assert cust_res.status_code == 200
    custs = cust_res.json()
    assert len(custs) == 1
    assert custs[0]["customer_code"].startswith("CUST-")

    # Clean up test invoice
    delete_test_invoice(data["id"])



def _create_dated_invoice(cookies, invoice_date, amount):
    res = client.post("/api/invoices", json={
        "shop_name": f"Period Test {invoice_date}",
        "area": "Test",
        "invoice_type": "CURRENT",
        "invoice_date": invoice_date,
        "items": [{"product_name": "Period item", "quantity": 1, "unit_price": amount, "discount": 0, "tax_rate": 0}],
        "extra_charges": 0,
    }, cookies=cookies)
    assert res.status_code == 201, res.text
    return res.json()["id"]


def test_dashboard_revenue_respects_selected_period():
    from datetime import date, timedelta
    cookies = get_auth_cookies()
    old_day = (date.today() - timedelta(days=200)).isoformat()
    inv_id = _create_dated_invoice(cookies, old_day, 12345.0)
    try:
        week = client.get("/api/dashboard/summary?days=7", cookies=cookies).json()
        year = client.get("/api/dashboard/summary?days=365", cookies=cookies).json()
        assert float(year["total_revenue"]) - float(week["total_revenue"]) >= 12345.0
        assert all(p["full_date"] >= (date.today() - timedelta(days=7)).isoformat() for p in week["daily_sales_points"])
    finally:
        delete_test_invoice(inv_id)


def test_invoice_list_last_month_filter():
    from datetime import date, timedelta
    cookies = get_auth_cookies()
    first_this_month = date.today().replace(day=1)
    last_month_day = (first_this_month - timedelta(days=1)).replace(day=15)
    inv_id = _create_dated_invoice(cookies, last_month_day.isoformat(), 10.0)
    try:
        res = client.get("/api/invoices", params={"time_range": "last_month", "page_size": 100}, cookies=cookies)
        assert res.status_code == 200
        items = res.json()["items"]
        assert any(i["id"] == inv_id for i in items)
        for i in items:
            assert i["invoice_date"] < first_this_month.isoformat()
    finally:
        delete_test_invoice(inv_id)


def test_database_status_endpoint_reports_active_engine():
    cookies = get_auth_cookies()
    res = client.get("/api/settings/database", cookies=cookies)
    assert res.status_code == 200
    data = res.json()
    assert data["connected"] is True
    assert data["engine"]
    assert data["total_records"] > 0
    assert data["last_backup"] is None
