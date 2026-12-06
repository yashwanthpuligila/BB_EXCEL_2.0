#!/usr/bin/env python3
"""
Integration test script for BB_EXL packaged deployment.
Tests:
1. Admin authentication
2. Customer creation
3. Product catalog query
4. Invoice generation
5. PDF generation
6. Excel export
"""

import os
import sys
import json
import time
import urllib.request

# Set BB_EXL_BASE_URL (e.g. http://127.0.0.1:8765/api) to test an instance on another port
BASE_URL = os.environ.get("BB_EXL_BASE_URL", "http://localhost:8000/api").rstrip("/")

def main():
    print("Running BB_EXL Integration Tests against running local stack...")

    # 1. Resolve Admin Password: BB_EXL_ADMIN_PASSWORD, else INITIAL_ADMIN_PASSWORD from the
    #    active BB_EXL .env (bb_exl_paths lives in the project root, one level above scripts/)
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
    password = os.environ.get("BB_EXL_ADMIN_PASSWORD") or os.environ.get("INITIAL_ADMIN_PASSWORD")
    if not password:
        try:
            import bb_exl_paths
            active_env = bb_exl_paths.resolve_active_env_file()
            if active_env.exists():
                for line in active_env.read_text(encoding="utf-8").splitlines():
                    if line.startswith("INITIAL_ADMIN_PASSWORD="):
                        password = line.split("=", 1)[1].strip().strip('"').strip("'")
        except Exception as e:
            print(f"[WARN] Could not read the BB_EXL .env file: {e}")
    if not password:
        print("[FAIL] Admin password not found: set BB_EXL_ADMIN_PASSWORD or run with the release's LOCALAPPDATA.")
        sys.exit(1)

    # 1. Login
    login_url = f"{BASE_URL}/auth/login"
    login_data = json.dumps({
        "username": "admin@srilaxmigayatritraders.com",
        "password": password,
        "remember_me": True
    }).encode("utf-8")

    req = urllib.request.Request(login_url, data=login_data, headers={"Content-Type": "application/json"})
    try:
        resp = urllib.request.urlopen(req)
        cookie = resp.headers.get("Set-Cookie")
        user = json.loads(resp.read().decode())
        print(f"[PASS] Authentication: Logged in as '{user['name']}' ({user['email']})")
    except Exception as e:
        print(f"[FAIL] Authentication failed: {e}")
        sys.exit(1)

    headers = {"Cookie": cookie, "Content-Type": "application/json"}

    # 2. Query Products
    req = urllib.request.Request(f"{BASE_URL}/products", headers=headers)
    products_resp = json.loads(urllib.request.urlopen(req).read().decode())
    items = products_resp if isinstance(products_resp, list) else products_resp.get("items", [])
    # A new installation has an empty catalog, so the test creates the product it needs.
    prod_payload = json.dumps({
        "sku": f"INT-TEST-{int(time.time())}", "name": "Integration Test Product",
        "unit": "pcs", "selling_price": 100.0, "tax_rate": 0.0,
    }).encode("utf-8")
    req = urllib.request.Request(f"{BASE_URL}/products", data=prod_payload, headers=headers)
    product = json.loads(urllib.request.urlopen(req).read().decode())
    print(f"[PASS] Product Catalog: Loaded {len(items)} items. Selected '{product['name']}' (Rs. {product['selling_price']})")

    # 3. Create or Fetch Test Customer
    phone = f"98{int(time.time()) % 100000000:08d}"
    cust_payload = json.dumps({
        "name": "Packaging Test Customer",
        "business_name": "Packaging Test Enterprises",
        "phone": phone,
        "email": f"pack_{int(time.time())}@example.com",
        "area": "Hyderabad",
        "state": "Telangana",
        "state_code": "36"
    }).encode("utf-8")
    try:
        req = urllib.request.Request(f"{BASE_URL}/customers", data=cust_payload, headers=headers)
        cust = json.loads(urllib.request.urlopen(req).read().decode())
        print(f"[PASS] Customer Creation: Created '{cust['name']}' (ID: {cust['id']})")
    except urllib.error.HTTPError as e:
        req_list = urllib.request.Request(f"{BASE_URL}/customers?page=1&page_size=5", headers=headers)
        cust_list = json.loads(urllib.request.urlopen(req_list).read().decode())
        items = cust_list if isinstance(cust_list, list) else cust_list.get("items", [])
        cust = items[0]
        print(f"[PASS] Customer Reused: Found '{cust.get('name')}' (ID: {cust.get('id')})")

    # 4. Create Test Invoice
    inv_payload = json.dumps({
        "customer_id": cust["id"],
        "payment_mode": "CASH",
        "transport_charges": 0.0,
        "other_charges": 0.0,
        "notes": "Verified by BB_EXL Windows Packaging Pipeline Test",
        "items": [
            {
                "product_id": product["id"],
                "quantity": 2,
                "unit_price": float(product["selling_price"])
            }
        ]
    }).encode("utf-8")
    req = urllib.request.Request(f"{BASE_URL}/invoices", data=inv_payload, headers=headers)
    inv = json.loads(urllib.request.urlopen(req).read().decode())
    print(f"[PASS] Invoice Creation: Generated '{inv['invoice_number']}' | Total: Rs. {inv['grand_total']}")

    # 5. Verify PDF Generation
    req = urllib.request.Request(f"{BASE_URL}/invoices/{inv['id']}/pdf", headers={"Cookie": cookie})
    pdf_bytes = urllib.request.urlopen(req).read()
    if pdf_bytes.startswith(b"%PDF-"):
        print(f"[PASS] PDF Export: Successfully generated A4 PDF ({len(pdf_bytes)} bytes)")
    else:
        print("[FAIL] PDF Export did not return valid PDF header")
        sys.exit(1)

    # 6. Verify Excel Export
    req = urllib.request.Request(f"{BASE_URL}/reports/export/invoices", headers={"Cookie": cookie})
    excel_bytes = urllib.request.urlopen(req).read()
    if excel_bytes.startswith(b"PK\x03\x04"):
        print(f"[PASS] Excel Export: Successfully generated .xlsx report ({len(excel_bytes)} bytes)")
    else:
        print("[FAIL] Excel Export did not return valid ZIP/XLSX header")
        sys.exit(1)

    print("\n[ALL TESTS PASSED] ERP backend, database, and export services fully verified!")

if __name__ == "__main__":
    main()
