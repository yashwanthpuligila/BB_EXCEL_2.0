"""
Customers and products saved from the Create Invoice screen: new customers and products are
created with the invoice in one transaction, likely duplicates are reported (409) instead of
created, existing records are reused and never changed, a failed invoice saves nothing, the
onboarding checklist follows, and older databases gain the new columns on start-up.

Every test uses its own throwaway SQLite database (fixtures from test_invoice_form).
"""
import uuid
from decimal import Decimal

import pytest
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import sessionmaker

from app.db.base import Base
from app.db.schema_upgrade import prepare_database, upgrade_schema
from app.models.customer import Customer
from app.models.invoice import Invoice
from app.models.product import Product, ProductCategory
from test_invoice_form import (  # noqa: F401  fixtures
    PO,
    admin,
    env,
    layout_with_fields,
    login,
    staff,
    STAFF_EMAIL,
)


def counts(Session):
    db = Session()
    try:
        return {
            "customers": db.query(Customer).count(),
            "products": db.query(Product).count(),
            "categories": db.query(ProductCategory).count(),
            "invoices": db.query(Invoice).count(),
        }
    finally:
        db.close()


def line(name="PVC pipe 1 inch", qty=2, price=150, **extra):
    return {"product_name": name, "quantity": qty, "unit_price": price, **extra}


def new_line(name="PVC pipe 1 inch", qty=2, price=150, **details):
    return line(name, qty, price, save_to_catalog=True, product_details=details or None)


def create(client, **body):
    payload = {"shop_name": "Sai Ram Hardware", "area": "Mancherial", "items": [line()]}
    payload.update(body)
    return client.post("/api/invoices", json=payload)


FULL_CUSTOMER = {
    "phone": "+91 98480 22338",
    "email": "Owner@SaiRam.in",
    "gstin": "36aabcs1429b1zb",
    "address": "Shop 4, Main Road",
    "state": "telangana",
    "notes": "Pays on Fridays",
}


# ---- New customers ---------------------------------------------------------------------------

def test_new_customer_is_saved_with_all_details(staff, env):
    res = create(staff, customer_details=FULL_CUSTOMER)
    assert res.status_code == 201, res.text
    inv = res.json()
    assert inv["created_customer"] == "Sai Ram Hardware" and inv["created_products"] == []

    customers = staff.get("/api/customers").json()
    c = next(c for c in customers if c["name"] == "Sai Ram Hardware")
    assert c["phone"] == "9848022338"
    assert c["email"] == "owner@sairam.in"
    assert c["gstin"] == "36AABCS1429B1ZB"
    assert c["billing_address"] == "Shop 4, Main Road"
    assert c["area"] == "Mancherial"
    assert c["state"] == "Telangana" and c["state_code"] == "36"
    assert c["notes"] == "Pays on Fridays"
    assert c["invoices_count"] == 1 and inv["customer_id"] == c["id"]


@pytest.mark.parametrize("details, message", [
    ({"phone": "12345"}, "Phone number must have 10 digits"),
    ({"gstin": "36ABC"}, "GSTIN must be 15 characters"),
    ({"email": "not-an-email"}, "valid email address"),
    ({"state": "Atlantis"}, "is not an Indian state"),
])
def test_invalid_customer_details_save_nothing(staff, env, details, message):
    before = counts(env)
    res = create(staff, customer_details=details, items=[new_line()])
    assert res.status_code == 400, res.text
    assert message in res.json()["detail"]
    assert counts(env) == before


def test_exact_name_reuses_customer_and_never_changes_it(staff, env):
    first = create(staff, customer_details={"phone": "9848022338"}).json()
    res = create(staff, shop_name="  sai ram HARDWARE ", customer_details={"phone": "9000000001", "notes": "x"})
    assert res.status_code == 201, res.text
    assert res.json()["customer_id"] == first["customer_id"]
    assert res.json()["created_customer"] is None
    db = env()
    c = db.query(Customer).one()
    assert c.phone == "9848022338" and c.notes is None
    db.close()


@pytest.mark.parametrize("second, reason", [
    ({"shop_name": "Venkateshwara Traders", "customer_details": {"phone": "098480 22338"}}, "same phone number"),
    ({"shop_name": "Venkateshwara Traders", "customer_details": {"gstin": "36AABCS1429B1ZB"}}, "same GSTIN"),
    ({"shop_name": "Venkateshwara Traders", "customer_details": {"email": "OWNER@sairam.in"}}, "same email"),
    ({"shop_name": "Sai-Ram  Hardware."}, "same name"),
])
def test_likely_duplicate_customer_asks_first(staff, env, second, reason):
    create(staff, customer_details=FULL_CUSTOMER)
    before = counts(env)

    res = create(staff, **second)
    assert res.status_code == 409, res.text
    detail = res.json()["detail"]
    assert detail["code"] == "possible_duplicates"
    cand = detail["customer"]["candidates"][0]
    assert cand["name"] == "Sai Ram Hardware" and reason in cand["reasons"]
    assert counts(env) == before

    # "Use existing customer"
    used = create(staff, **{**second, "customer_id": cand["id"]})
    assert used.status_code == 201 and used.json()["customer_id"] == cand["id"]
    assert counts(env)["customers"] == before["customers"]

    # "Create a separate customer"
    separate = create(staff, **second, create_new_customer=True)
    assert separate.status_code == 201, separate.text
    assert separate.json()["customer_id"] != cand["id"]
    assert counts(env)["customers"] == before["customers"] + 1


def test_possible_duplicates_endpoint(staff):
    create(staff, customer_details=FULL_CUSTOMER)
    res = staff.get("/api/customers/possible-duplicates", params={"name": "New Shop", "phone": "98480-22338"})
    assert res.status_code == 200
    assert res.json()["candidates"][0]["reasons"] == ["same phone number"]
    # half-typed details are not an error, just not compared
    res = staff.get("/api/customers/possible-duplicates", params={"name": "Other", "phone": "984", "gstin": "36A"})
    assert res.json()["candidates"] == []


# ---- New products ----------------------------------------------------------------------------

def test_new_product_is_saved_and_linked(staff, env):
    res = create(staff, items=[new_line(
        "CPVC Elbow 1/2\"", 10, 12.5,
        category="Fittings", unit="PCS", tax_rate=18, hsn_code="3917", description="Ashirvad",
    )])
    assert res.status_code == 201, res.text
    inv = res.json()
    assert inv["created_products"] == ["CPVC Elbow 1/2\""]
    # totals and GST are calculated as before: no GST applied
    assert float(inv["grand_total"]) == 125.0 and float(inv["total_tax"]) == 0.0

    products = staff.get("/api/products").json()
    p = next(p for p in products if p["name"] == "CPVC Elbow 1/2\"")
    assert p["sku"] == "ITM-0001"
    assert p["category_name"] == "Fittings" and p["unit"] == "pcs"
    assert float(p["selling_price"]) == 12.5 and float(p["tax_rate"]) == 18.0
    assert p["hsn_code"] == "3917" and p["description"] == "Ashirvad"
    assert inv["items"][0]["product_id"] == p["id"] and inv["items"][0]["sku_snapshot"] == "ITM-0001"

    # chosen on a later invoice by id: the saved product is reused, not copied
    res = create(staff, items=[line("CPVC Elbow 1/2\"", 1, 12.5, product_id=p["id"])])
    assert res.status_code == 201 and res.json()["created_products"] == []
    assert counts(env)["products"] == 1


def test_typed_product_without_save_stays_off_the_catalog(staff, env):
    res = create(staff, items=[line("One-off labour charge", 1, 300)])
    assert res.status_code == 201
    assert res.json()["items"][0]["product_id"] is None
    assert counts(env)["products"] == 0


def test_same_new_product_on_two_lines_is_created_once(staff, env):
    res = create(staff, items=[new_line("Gate valve", 1, 400), new_line("gate  valve", 2, 400)])
    assert res.status_code == 201, res.text
    ids = {i["product_id"] for i in res.json()["items"]}
    assert len(ids) == 1 and None not in ids
    assert counts(env)["products"] == 1


def test_categories_are_matched_ignoring_case(staff, env):
    create(staff, items=[new_line("Gate valve", category="Valves")])
    create(staff, shop_name="Other Shop", items=[new_line("Ball valve", category="  valves ")])
    assert counts(env)["categories"] == 1


def test_likely_duplicate_product_asks_first(staff, env):
    first = create(staff, items=[new_line("Gate Valve 1 inch", 1, 400, sku="GV-1")]).json()
    existing_id = first["items"][0]["product_id"]
    before = counts(env)

    res = create(staff, shop_name="Other Shop", items=[line("Paint brush", 1, 50), new_line("gate-valve 1 INCH", 1, 999)])
    assert res.status_code == 409, res.text
    conflict = res.json()["detail"]["products"][0]
    assert conflict["line"] == 1 and conflict["candidates"][0]["id"] == existing_id
    assert "same name" in conflict["candidates"][0]["reasons"]
    assert counts(env) == before

    # "Use existing product": the saved product is linked and left unchanged
    res = create(staff, shop_name="Other Shop", items=[line("Gate Valve 1 inch", 1, 999, product_id=existing_id)])
    assert res.status_code == 201
    db = env()
    assert db.query(Product).filter(Product.id == uuid.UUID(existing_id)).one().selling_price == Decimal("400.00")
    db.close()

    # "Create a separate product": a new product with its own code
    res = create(staff, shop_name="Other Shop", items=[{**new_line("gate-valve 1 INCH", 1, 999), "create_new_product": True}])
    assert res.status_code == 201, res.text
    assert res.json()["items"][0]["product_id"] != existing_id
    assert counts(env)["products"] == before["products"] + 1


def test_product_codes_are_never_duplicated(staff, env):
    create(staff, items=[new_line("Gate valve", sku="gv-1")])

    res = create(staff, items=[new_line("Ball valve", sku="GV-1")])
    assert res.status_code == 409
    assert "same product code (SKU)" in res.json()["detail"]["products"][0]["candidates"][0]["reasons"]

    res = create(staff, items=[{**new_line("Ball valve", sku="GV-1"), "create_new_product": True}])
    assert res.status_code == 400 and "already belongs to" in res.json()["detail"]

    res = create(staff, items=[new_line("Tap A", sku="T-1"), new_line("Tap B", sku="t-1")])
    assert res.status_code == 400 and "two new products use the product code T-1" in res.json()["detail"]

    # an archived product still owns its code
    db = env()
    p = db.query(Product).one()
    p.is_archived = True
    db.commit()
    db.close()
    res = create(staff, items=[new_line("Ball valve", sku="GV-1")])
    assert res.status_code == 400 and "already belongs to" in res.json()["detail"]


@pytest.mark.parametrize("details, message", [
    ({"hsn_code": "39A7"}, "HSN/SAC code must be 4 to 8 digits"),
    ({"tax_rate": 55}, "GST rate must be between 0 and 40"),
    ({"sku": "bad code!"}, "Product code (SKU) may only use"),
])
def test_invalid_product_details_save_nothing(staff, env, details, message):
    before = counts(env)
    res = create(staff, items=[new_line("Good product"), new_line("Bad product", **details)])
    assert res.status_code == 400
    assert f"Line 2: {message}" in res.json()["detail"]
    assert counts(env) == before


@pytest.mark.parametrize("item", [line(qty=0), line(qty=-1), line(price=-5)])
def test_quantity_and_price_are_checked(staff, env, item):
    res = create(staff, items=[item])
    assert res.status_code == 422
    assert counts(env)["invoices"] == 0


# ---- One transaction -------------------------------------------------------------------------

def test_failed_invoice_saves_no_customer_or_product(staff, env):
    """The new customer and product are valid, but the invoice fails a later check."""
    staff.put("/api/invoice-form/layout", json={"layout": layout_with_fields(PO)})
    before = counts(env)
    res = create(staff, customer_details=FULL_CUSTOMER, items=[new_line(category="Pipes")])  # PO number missing
    assert res.status_code == 400 and "PO number is required" in res.json()["detail"]
    assert counts(env) == before

    res = create(staff, customer_details=FULL_CUSTOMER, items=[new_line(category="Pipes")], custom_fields={"po_number_k3f9": "PO-1"})
    assert res.status_code == 201, res.text
    after = counts(env)
    assert after == {k: v + 1 for k, v in before.items()}


def test_database_error_rolls_everything_back(staff, env, monkeypatch):
    import app.api.invoices as invoices_api

    def boom(*args, **kwargs):
        raise RuntimeError("disk full")

    monkeypatch.setattr(invoices_api, "log_invoice_action", boom)
    before = counts(env)
    with pytest.raises(RuntimeError):
        create(staff, customer_details=FULL_CUSTOMER, items=[new_line(category="Pipes")])
    assert counts(env) == before


# ---- Existing behaviour ----------------------------------------------------------------------

def test_existing_customer_and_product_by_id_work_as_before(staff, env):
    db = env()
    c = Customer(customer_code="CUST-900", name="Old Shop", business_name="Old Shop", area="X", phone="9000000009")
    p = Product(sku="OLD-1", name="Old Tap", unit="pcs", selling_price=Decimal("80"), tax_rate=Decimal("0"))
    db.add_all([c, p])
    db.commit()
    cid, pid = str(c.id), str(p.id)
    db.close()

    res = staff.post("/api/invoices", json={
        "customer_id": cid,
        "items": [{"product_id": pid, "quantity": 3, "unit_price": 80}],
    })
    assert res.status_code == 201, res.text
    inv = res.json()
    assert inv["customer_id"] == cid and inv["items"][0]["product_name_snapshot"] == "Old Tap"
    assert inv["created_customer"] is None and inv["created_products"] == []
    assert float(inv["grand_total"]) == 240.0
    assert counts(env)["customers"] == 1 and counts(env)["products"] == 1


def test_editing_an_invoice_can_add_a_new_customer(staff, env):
    inv = create(staff).json()
    res = staff.put(f"/api/invoices/{inv['id']}", json={
        "shop_name": "Brand New Traders",
        "customer_details": {"phone": "9123456780"},
        "items": [new_line("New pump", 1, 2500)],
    })
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["created_customer"] == "Brand New Traders" and body["created_products"] == ["New pump"]
    assert body["customer_name_snapshot"] == "Brand New Traders"


# ---- Onboarding ------------------------------------------------------------------------------

def test_first_invoice_completes_customer_and_product_steps(admin, env):
    status = admin.get("/api/settings/setup-status").json()
    assert status["customers"] == 0 and status["products"] == 0 and status["invoices"] == 0

    res = create(admin, items=[new_line("First product", category="General")])
    assert res.status_code == 201, res.text

    status = admin.get("/api/settings/setup-status").json()
    assert status["customers"] == 1 and status["products"] == 1 and status["invoices"] == 1
    assert status["business_details_complete"] is True  # set by the env fixture
    assert status["setup_complete"] is True


# ---- Schema upgrade --------------------------------------------------------------------------

def test_older_database_gains_new_columns_and_keeps_rows(tmp_path):
    engine = create_engine(f"sqlite:///{(tmp_path / 'old.db').as_posix()}")

    @event.listens_for(engine, "connect")
    def _fk(conn, _):
        conn.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(bind=engine)
    with engine.begin() as conn:  # make it look like a 1.6.0 database
        conn.execute(text("ALTER TABLE customers DROP COLUMN notes"))
        conn.execute(text("ALTER TABLE products DROP COLUMN hsn_code"))
        conn.execute(text(
            "INSERT INTO customers (id, customer_code, name, business_name, area, state, state_code, is_archived, created_at, updated_at) "
            f"VALUES ('{uuid.uuid4().hex}', 'CUST-001', 'Old Shop', 'Old Shop', 'X', 'Telangana', '36', 0, '2026-01-01', '2026-01-01')"
        ))
        conn.execute(text(
            "INSERT INTO products (id, sku, name, unit, selling_price, tax_rate, is_archived, created_at, updated_at) "
            f"VALUES ('{uuid.uuid4().hex}', 'OLD-1', 'Old Tap', 'pcs', 80, 0, 0, '2026-01-01', '2026-01-01')"
        ))
    assert "notes" not in {c["name"] for c in inspect(engine).get_columns("customers")}

    assert sorted(prepare_database(engine)) == ["customers.notes", "products.hsn_code"]
    assert upgrade_schema(engine) == []  # second run changes nothing

    with engine.connect() as conn:
        assert conn.execute(text("SELECT name, notes FROM customers")).all() == [("Old Shop", None)]
        assert conn.execute(text("SELECT sku, selling_price, hsn_code FROM products")).all() == [("OLD-1", 80, None)]
    Session = sessionmaker(bind=engine)
    db = Session()
    assert db.query(Customer).one().notes is None
    db.close()
    engine.dispose()
