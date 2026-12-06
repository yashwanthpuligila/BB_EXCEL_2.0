#!/usr/bin/env python3
"""
BB_EXL 2.0 Packaged Release Regression Test Suite
Validates the actual standalone packaged executable on loopback http://localhost:8000.
Set BB_EXL_BASE_URL (e.g. http://127.0.0.1:8765/api) to test an instance on another port.
"""

import os
import sys
import time
import requests
import json
from pathlib import Path

BASE_URL = os.environ.get("BB_EXL_BASE_URL", "http://localhost:8000/api").rstrip("/")
# The app itself (frontend) is served from the same address, without /api
APP_URL = BASE_URL[: -len("/api")] if BASE_URL.endswith("/api") else BASE_URL

def read_admin_password() -> str:
    """
    The first-run admin password is random. Use BB_EXL_ADMIN_PASSWORD if set,
    otherwise read INITIAL_ADMIN_PASSWORD from the release's %LOCALAPPDATA%\\BB_EXL\\.env.
    """
    import os
    if os.environ.get("BB_EXL_ADMIN_PASSWORD"):
        return os.environ["BB_EXL_ADMIN_PASSWORD"]
    env_file = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "BB_EXL" / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            if line.startswith("INITIAL_ADMIN_PASSWORD="):
                return line.split("=", 1)[1].strip().strip('"')
    sys.exit(f"Admin password not found: set BB_EXL_ADMIN_PASSWORD or create {env_file}")

def run_tests():
    print("=" * 70)
    print("  BB_EXL 2.0 — Packaged Executable Release Regression Test")
    print("=" * 70)

    session = requests.Session()

    # 1. Health Probe
    print("\n[1/10] Testing /api/health...")
    res = session.get(f"{BASE_URL}/health", timeout=5)
    assert res.status_code == 200, f"Health check failed: {res.text}"
    health_data = res.json()
    print(f"       Status: {health_data.get('status')}")
    print(f"       Database: {health_data.get('database')}")
    assert health_data.get("status") == "healthy", "Backend status is not healthy"
    assert "SQLite" in health_data.get("database", ""), "Database is not SQLite"
    print("       -> Health test PASSED")

    # 2. Public Auth Config
    print("\n[2/10] Testing /api/auth/config...")
    res = session.get(f"{BASE_URL}/auth/config", timeout=5)
    assert res.status_code == 200, f"Auth config check failed: {res.text}"
    auth_cfg = res.json()
    print(f"       Google Client ID: {auth_cfg.get('google_client_id')}")
    print("       -> Auth config test PASSED")

    # 3. Local Login
    print("\n[3/10] Testing local administrator login (/api/auth/login)...")
    login_payload = {
        "username": "admin@srilaxmigayatritraders.com",
        "password": read_admin_password(),
        "remember_me": True
    }
    res = session.post(f"{BASE_URL}/auth/login", json=login_payload, timeout=5)
    assert res.status_code == 200, f"Login failed: {res.text}"
    user_data = res.json()
    print(f"       Logged in user: {user_data.get('name')} ({user_data.get('email')})")
    print(f"       Role: {user_data.get('role')}")
    print(f"       Session cookie present: {'bb_exl_session' in session.cookies}")
    print("       -> Login test PASSED")

    # 4. Session Verification (/api/auth/me)
    print("\n[4/10] Testing session authentication (/api/auth/me)...")
    res = session.get(f"{BASE_URL}/auth/me", timeout=5)
    assert res.status_code == 200, f"Session check failed: {res.text}"
    me_data = res.json()
    assert me_data.get("email") == "admin@srilaxmigayatritraders.com"
    print(f"       Session valid for: {me_data.get('name')}")
    print("       -> Session test PASSED")

    # 5. Dashboard Summary
    print("\n[5/10] Testing Dashboard Summary (/api/dashboard/summary)...")
    res = session.get(f"{BASE_URL}/dashboard/summary?days=30", timeout=5)
    assert res.status_code == 200, f"Dashboard summary failed: {res.text}"
    dash_data = res.json()
    print(f"       Total Revenue: Rs. {dash_data.get('total_revenue')}")
    print(f"       Total Customers: {dash_data.get('total_customers')}")
    print(f"       Total Invoices: {dash_data.get('total_invoices')}")
    print("       -> Dashboard test PASSED")

    # 6. Customer Management (List & Create)
    print("\n[6/10] Testing Customer CRUD (/api/customers)...")
    res = session.get(f"{BASE_URL}/customers", timeout=5)
    assert res.status_code == 200, f"Customer list failed: {res.text}"
    initial_customers = res.json()
    print(f"       Existing customers: {len(initial_customers)}")

    new_cust_payload = {
        "name": f"Test Owner {int(time.time())}",
        "business_name": f"Test Enterprise {int(time.time())}",
        "phone": "9876543210",
        "area": "Industrial Area",
        "state": "Telangana"
    }
    res = session.post(f"{BASE_URL}/customers", json=new_cust_payload, timeout=5)
    assert res.status_code in (200, 201), f"Create customer failed: {res.text}"
    created_cust = res.json()
    print(f"       Created customer: {created_cust.get('business_name')} (ID: {created_cust.get('id')})")
    print("       -> Customer test PASSED")

    # 7. Product Catalog (List & Create)
    print("\n[7/10] Testing Product Catalog (/api/products)...")
    res = session.get(f"{BASE_URL}/products", timeout=5)
    assert res.status_code == 200, f"Product list failed: {res.text}"
    products = res.json()
    print(f"       Existing products: {len(products)}")
    # A new installation has no products, so the test creates the one it needs.
    import time as _time
    res = session.post(f"{BASE_URL}/products", json={
        "sku": f"PKG-TEST-{int(_time.time())}", "name": "Packaging Test Product", "unit": "pcs",
        "selling_price": 100.0, "tax_rate": 0.0,
    }, timeout=5)
    assert res.status_code in (200, 201), f"Create product failed: {res.text}"
    first_product = res.json()
    print(f"       Created product: {first_product.get('name')} (Price: Rs. {first_product.get('selling_price')})")
    print("       -> Product test PASSED")

    # 8. Invoice Creation & Calculations
    print("\n[8/10] Testing Invoice Creation (/api/invoices)...")
    invoice_payload = {
        "customer_id": created_cust["id"],
        "invoice_date": "2026-11-04",
        "invoice_type": "CURRENT",
        "status": "ISSUED",
        "items": [
            {
                "product_id": first_product["id"],
                "quantity": 2.0,
                "unit_price": float(first_product["selling_price"]),
                "discount": 0.0,
                "tax_rate": 18.0
            }
        ],
        "notes": "Automated regression test invoice"
    }
    res = session.post(f"{BASE_URL}/invoices", json=invoice_payload, timeout=5)
    assert res.status_code in (200, 201), f"Create invoice failed: {res.text}"
    created_inv = res.json()
    print(f"       Invoice Number: {created_inv.get('invoice_number')}")
    print(f"       Subtotal: Rs. {created_inv.get('subtotal')}")
    print(f"       Grand Total: Rs. {created_inv.get('grand_total')}")
    print("       -> Invoice creation test PASSED")

    # 9. Invoice PDF Generation & Download
    print(f"\n[9/10] Testing Invoice PDF Generation (/api/invoices/{created_inv['id']}/pdf)...")
    res = session.get(f"{BASE_URL}/invoices/{created_inv['id']}/pdf", timeout=10)
    assert res.status_code == 200, f"PDF generation failed: {res.text}"
    assert res.headers.get("content-type") == "application/pdf", "Expected application/pdf"
    pdf_size = len(res.content)
    print(f"       Generated PDF size: {pdf_size} bytes")
    assert pdf_size > 1000, "PDF file too small or empty"
    print("       -> PDF generation test PASSED")

    # 10. Frontend Assets Delivery
    print(f"\n[10/10] Testing Frontend SPA delivery ({APP_URL})...")
    res = session.get(f"{APP_URL}/", timeout=5)
    assert res.status_code == 200, f"Frontend root failed: {res.text}"
    assert "<!doctype html>" in res.text.lower() or "<html" in res.text.lower(), "Expected HTML response"
    print("       Frontend index.html served successfully")
    print("       -> Frontend delivery test PASSED")

    print("\n" + "=" * 70)
    print("  ALL 10 REGRESSION TESTS PASSED CLEANLY ON STANDALONE RELEASE!")
    print("=" * 70)

if __name__ == "__main__":
    run_tests()
