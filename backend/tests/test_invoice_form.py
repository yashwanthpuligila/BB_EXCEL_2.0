"""
Customisable Create Invoice form: layout preferences (per user, business default, reset),
layout validation and permissions, custom field values on invoices (validation, persistence,
edits that keep values, PDF and Excel), the business data reset, and upgrades of databases
created before these tables existed.

Every test runs on its own throwaway SQLite database, so layouts and required fields made here
never leak into the shared demo database other test modules use.
"""
import io
import uuid

import openpyxl
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, inspect
from sqlalchemy.orm import sessionmaker

import app.models  # noqa: F401  registers all models
from app.core.config import settings
from app.core.security import get_password_hash
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models.invoice import Invoice
from app.models.invoice_form import InvoiceCustomFieldValue, InvoiceFormLayout
from app.models.settings import BusinessSettings
from app.models.user import User, UserRole, UserStatus
from app.services.pdf_service import generate_invoice_html
from app.services.seed_service import seed_initial_database

ADMIN_PASSWORD = "test-admin-password"
STAFF_EMAIL = "staff.form@example.com"
STAFF2_EMAIL = "staff2.form@example.com"
VIEWER_EMAIL = "viewer.form@example.com"
PASSWORD = "form-password-1"


def _engine(db_file):
    engine = create_engine(f"sqlite:///{db_file.as_posix()}", connect_args={"check_same_thread": False})

    @event.listens_for(engine, "connect")
    def _pragmas(conn, _):
        cur = conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    return engine


@pytest.fixture
def env(tmp_path, monkeypatch):
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path / "appdata"))
    engine = _engine(tmp_path / "form.db")
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    db = Session()
    seed_initial_database(db)
    row = db.query(BusinessSettings).one()
    row.business_name = "Form Test Traders"
    for email, role in ((STAFF_EMAIL, UserRole.STAFF), (STAFF2_EMAIL, UserRole.STAFF), (VIEWER_EMAIL, UserRole.VIEWER)):
        db.add(User(id=uuid.uuid4(), email=email, name=email.split("@")[0], role=role,
                    status=UserStatus.ACTIVE, hashed_password=get_password_hash(PASSWORD)))
    db.commit()
    db.close()

    def _get_db():
        s = Session()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = _get_db
    try:
        yield Session
    finally:
        app.dependency_overrides.pop(get_db, None)
        engine.dispose()


def login(email, password=PASSWORD):
    client = TestClient(app)
    res = client.post("/api/auth/login", json={"username": email, "password": password, "remember_me": False})
    assert res.status_code == 200, res.text
    return client


@pytest.fixture
def admin(env):
    return login(settings.primary_admin_email, ADMIN_PASSWORD)


@pytest.fixture
def staff(env):
    return login(STAFF_EMAIL)


@pytest.fixture
def staff2(env):
    return login(STAFF2_EMAIL)


@pytest.fixture
def viewer(env):
    return login(VIEWER_EMAIL)


# The built-in layout, as the app draws it (main column, then the summary side column).
def base_layout():
    return {
        "version": 1,
        "side_width": "default",
        "blocks": [
            {"id": "customer", "type": "customer", "zone": "main"},
            {"id": "suggestions", "type": "suggestions", "zone": "main"},
            {"id": "add_product", "type": "add_product", "zone": "main"},
            {"id": "line_items", "type": "line_items", "zone": "main"},
            {"id": "extra_charges", "type": "extra_charges", "zone": "main"},
            {"id": "invoice_type", "type": "invoice_type", "zone": "side"},
            {"id": "summary", "type": "summary", "zone": "side"},
        ],
    }


def layout_with_fields(*fields, block_visible=True):
    layout = base_layout()
    layout["blocks"].insert(1, {
        "id": "extra_details",
        "type": "custom_fields",
        "title": "Order details",
        "visible": block_visible,
        "fields": list(fields),
    })
    return layout


PO = {"key": "po_number_k3f9", "label": "PO number", "type": "text", "required": True}
QTY_BOXES = {"key": "boxes_a1b2", "label": "Boxes", "type": "number"}
DELIVERY = {"key": "delivery_date_c3d4", "label": "Delivery date", "type": "date"}
SALES = {"key": "salesperson_e5f6", "label": "Salesperson", "type": "select", "options": ["Ravi", "Anil"]}
FRAGILE = {"key": "fragile_g7h8", "label": "Fragile goods", "type": "checkbox"}
INTERNAL = {"key": "internal_i9j0", "label": "Internal remarks", "type": "textarea", "show_on_pdf": False}


def invoice_payload(**extra):
    body = {
        "shop_name": f"Form Shop {uuid.uuid4().hex[:6]}",
        "area": "Mancherial",
        "items": [{"product_name": "PVC pipe", "quantity": 2, "unit_price": 150}],
    }
    body.update(extra)
    return body


# ---- Layout preferences ----------------------------------------------------------------------

def test_existing_user_gets_original_layout_until_they_customise(staff):
    res = staff.get("/api/invoice-form/layout")
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["layout"] is None and body["source"] == "system"
    assert body["has_user_layout"] is False and body["can_edit_business_default"] is False


def test_save_and_load_layout_keeps_block_order_and_settings(staff):
    layout = base_layout()
    # move the summary first, rename and resize the customer block, hide suggestions
    layout["blocks"].insert(0, layout["blocks"].pop(6))
    layout["blocks"][1].update(title="Buyer", description="Who is buying", width="half")
    layout["blocks"][2]["visible"] = False
    layout["side_width"] = "wide"

    res = staff.put("/api/invoice-form/layout", json={"layout": layout})
    assert res.status_code == 200, res.text

    body = staff.get("/api/invoice-form/layout").json()
    assert body["source"] == "user" and body["has_user_layout"] is True
    saved = body["layout"]
    assert [b["id"] for b in saved["blocks"]] == [b["id"] for b in layout["blocks"]]
    assert saved["blocks"][1]["title"] == "Buyer" and saved["blocks"][1]["width"] == "half"
    assert saved["blocks"][2]["visible"] is False
    assert saved["side_width"] == "wide"


def test_layouts_are_per_user(staff, staff2):
    layout = base_layout()
    layout["blocks"].reverse()
    assert staff.put("/api/invoice-form/layout", json={"layout": layout}).status_code == 200
    assert staff2.get("/api/invoice-form/layout").json()["source"] == "system"


def test_reset_removes_own_layout(staff):
    staff.put("/api/invoice-form/layout", json={"layout": base_layout()})
    res = staff.delete("/api/invoice-form/layout")
    assert res.status_code == 200
    assert res.json()["source"] == "system" and res.json()["has_user_layout"] is False
    # resetting again is harmless
    assert staff.delete("/api/invoice-form/layout").status_code == 200


def test_business_default_applies_until_user_customises_and_after_reset(admin, staff):
    business = base_layout()
    business["blocks"][0]["title"] = "Business customer"
    res = admin.put("/api/invoice-form/business-default", json={"layout": business})
    assert res.status_code == 200, res.text
    assert res.json()["can_edit_business_default"] is True

    body = staff.get("/api/invoice-form/layout").json()
    assert body["source"] == "business"
    assert body["layout"]["blocks"][0]["title"] == "Business customer"

    mine = base_layout()
    mine["blocks"][0]["title"] = "My customer"
    staff.put("/api/invoice-form/layout", json={"layout": mine})
    body = staff.get("/api/invoice-form/layout").json()
    assert body["source"] == "user" and body["business_default"]["blocks"][0]["title"] == "Business customer"

    # "Restore administrator default"
    body = staff.delete("/api/invoice-form/layout").json()
    assert body["source"] == "business" and body["layout"]["blocks"][0]["title"] == "Business customer"

    # Removing the business default brings back the original layout
    assert admin.delete("/api/invoice-form/business-default").status_code == 200
    assert staff.get("/api/invoice-form/layout").json()["source"] == "system"


def test_permissions(staff, viewer, env):
    assert viewer.get("/api/invoice-form/layout").status_code == 200
    assert viewer.put("/api/invoice-form/layout", json={"layout": base_layout()}).status_code == 403
    assert viewer.delete("/api/invoice-form/layout").status_code == 403
    assert staff.put("/api/invoice-form/business-default", json={"layout": base_layout()}).status_code == 403
    assert staff.delete("/api/invoice-form/business-default").status_code == 403
    assert TestClient(app).get("/api/invoice-form/layout").status_code == 401
    db = env()
    assert db.query(InvoiceFormLayout).count() == 0
    db.close()


def _rejected(client, layout):
    res = client.put("/api/invoice-form/layout", json={"layout": layout})
    assert res.status_code == 422, res.text
    return res.text


def test_core_blocks_cannot_be_removed(staff):
    for core in ("customer", "add_product", "line_items", "summary"):
        layout = base_layout()
        layout["blocks"] = [b for b in layout["blocks"] if b["type"] != core]
        assert core in _rejected(staff, layout)


def test_core_blocks_can_be_hidden_and_moved(staff):
    layout = base_layout()
    for b in layout["blocks"]:
        if b["type"] == "customer":
            b["visible"] = False
            b["zone"] = "side"
    assert staff.put("/api/invoice-form/layout", json={"layout": layout}).status_code == 200


def test_unsafe_or_malformed_layouts_are_rejected(staff):
    bad = base_layout()
    bad["blocks"].append({"id": "x", "type": "html", "text": "<script>alert(1)</script>"})
    _rejected(staff, bad)

    bad = base_layout()
    bad["blocks"].append({"id": "x", "type": "info", "html": "<b>hi</b>"})  # unknown key
    _rejected(staff, bad)

    bad = base_layout()
    bad["blocks"].append({"id": "suggestions-2", "type": "suggestions"})  # single-use block twice
    _rejected(staff, bad)

    bad = base_layout()
    bad["blocks"][1]["id"] = "customer"  # duplicate block id
    _rejected(staff, bad)

    _rejected(staff, layout_with_fields(PO, dict(PO)))  # duplicate field key
    _rejected(staff, layout_with_fields({"key": "pick_x1", "label": "Pick", "type": "select", "options": []}))
    _rejected(staff, layout_with_fields({"key": "n_x1", "label": "N", "type": "number", "default_value": "abc"}))
    _rejected(staff, layout_with_fields({"key": "Bad Key", "label": "x"}))
    _rejected(staff, layout_with_fields({"key": "k_x1", "label": "   "}))
    _rejected(staff, layout_with_fields({"key": "k_x1", "label": "x", "type": "javascript"}))

    bad = base_layout()
    bad["blocks"][0]["options"] = {"onload": True}
    _rejected(staff, bad)

    bad = base_layout()
    bad["blocks"][0]["fields"] = [QTY_BOXES]  # the customer block does not hold custom fields
    _rejected(staff, bad)

    bad = base_layout()
    bad["blocks"][0]["title"] = "x" * 81
    _rejected(staff, bad)


def test_text_is_stored_as_plain_text_without_control_characters(staff):
    layout = base_layout()
    layout["blocks"].append({"id": "note", "type": "info", "title": "Read\nme\x00", "text": "Line 1\r\nLine 2\x07"})
    assert staff.put("/api/invoice-form/layout", json={"layout": layout}).status_code == 200
    info = staff.get("/api/invoice-form/layout").json()["layout"]["blocks"][-1]
    assert info["title"] == "Read me" and info["text"] == "Line 1\nLine 2"


def test_unreadable_stored_layout_falls_back_with_warning(staff, env):
    staff.put("/api/invoice-form/layout", json={"layout": base_layout()})
    db = env()
    row = db.query(InvoiceFormLayout).one()
    row.layout = {"version": 99, "blocks": "nonsense"}
    db.commit()
    db.close()
    body = staff.get("/api/invoice-form/layout").json()
    assert body["source"] == "system" and body["warning"]


# ---- Custom field values on invoices ---------------------------------------------------------

def test_invoice_without_custom_fields_still_works(staff):
    res = staff.post("/api/invoices", json=invoice_payload())
    assert res.status_code == 201, res.text
    assert res.json()["custom_fields"] == []
    assert float(res.json()["grand_total"]) == 300.0


def test_custom_field_values_are_saved_and_returned(staff):
    staff.put("/api/invoice-form/layout", json={"layout": layout_with_fields(PO, QTY_BOXES, DELIVERY, SALES, FRAGILE, INTERNAL)})
    res = staff.post("/api/invoices", json=invoice_payload(custom_fields={
        "po_number_k3f9": "  PO-778 ",
        "boxes_a1b2": "12",
        "delivery_date_c3d4": "2026-12-24",
        "salesperson_e5f6": "Anil",
        "fragile_g7h8": True,
        "internal_i9j0": "Call before\ndelivery",
    }))
    assert res.status_code == 201, res.text
    inv = res.json()
    values = {f["key"]: f for f in inv["custom_fields"]}
    assert values["po_number_k3f9"]["value"] == "PO-778"
    assert values["po_number_k3f9"]["label"] == "PO number"
    assert values["boxes_a1b2"]["value"] == "12"
    assert values["delivery_date_c3d4"]["value"] == "2026-12-24"
    assert values["salesperson_e5f6"]["value"] == "Anil"
    assert values["fragile_g7h8"]["value"] == "true"
    assert values["internal_i9j0"]["value"] == "Call before\ndelivery"
    assert values["internal_i9j0"]["show_on_pdf"] is False
    # totals are untouched by custom fields
    assert float(inv["grand_total"]) == 300.0

    reopened = staff.get(f"/api/invoices/{inv['id']}").json()
    assert {f["key"] for f in reopened["custom_fields"]} == set(values)


@pytest.mark.parametrize("values, message", [
    ({}, "PO number is required"),
    ({"po_number_k3f9": "   "}, "PO number is required"),
    ({"po_number_k3f9": "PO-1", "boxes_a1b2": "twelve"}, "Boxes must be a number"),
    ({"po_number_k3f9": "PO-1", "boxes_a1b2": "NaN"}, "Boxes must be a number"),
    ({"po_number_k3f9": "PO-1", "delivery_date_c3d4": "24/12/2026"}, "Delivery date must be a date"),
    ({"po_number_k3f9": "PO-1", "salesperson_e5f6": "Someone else"}, "Salesperson must be one of the listed options"),
    ({"po_number_k3f9": "PO-1", "fragile_g7h8": "maybe"}, "Fragile goods must be ticked or not ticked"),
    ({"po_number_k3f9": "x" * 256}, "PO number must be at most 255 characters"),
    ({"po_number_k3f9": {"nested": 1}}, "PO number must be a single value"),
    ({"po_number_k3f9": "PO-1", "not_mine_z9": "x"}, "is not a field on your invoice form"),
])
def test_invalid_custom_field_values_are_rejected_and_nothing_is_saved(staff, env, values, message):
    staff.put("/api/invoice-form/layout", json={"layout": layout_with_fields(PO, QTY_BOXES, DELIVERY, SALES, FRAGILE)})
    db = env()
    before = db.query(Invoice).count()
    db.close()
    res = staff.post("/api/invoices", json=invoice_payload(custom_fields=values))
    assert res.status_code == 400, res.text
    assert message in res.json()["detail"]
    db = env()
    assert db.query(Invoice).count() == before
    db.close()


def test_required_field_in_hidden_block_or_hidden_field_is_not_enforced(staff):
    staff.put("/api/invoice-form/layout", json={"layout": layout_with_fields(PO, block_visible=False)})
    assert staff.post("/api/invoices", json=invoice_payload()).status_code == 201

    hidden_po = dict(PO, visible=False)
    staff.put("/api/invoice-form/layout", json={"layout": layout_with_fields(hidden_po)})
    assert staff.post("/api/invoices", json=invoice_payload()).status_code == 201


def test_edits_keep_values_that_are_not_sent(staff):
    staff.put("/api/invoice-form/layout", json={"layout": layout_with_fields(PO, QTY_BOXES)})
    inv = staff.post("/api/invoices", json=invoice_payload(custom_fields={"po_number_k3f9": "PO-1", "boxes_a1b2": 4})).json()

    # an older client (no custom_fields) edits the invoice: values stay
    res = staff.put(f"/api/invoices/{inv['id']}", json={"notes": "changed"})
    assert res.status_code == 200, res.text
    assert {f["key"]: f["value"] for f in res.json()["custom_fields"]} == {"po_number_k3f9": "PO-1", "boxes_a1b2": "4"}

    # the user hides the Boxes field, then edits: only the shown field is sent, Boxes is kept
    staff.put("/api/invoice-form/layout", json={"layout": layout_with_fields(PO, dict(QTY_BOXES, visible=False))})
    res = staff.put(f"/api/invoices/{inv['id']}", json={"custom_fields": {"po_number_k3f9": "PO-2"}})
    assert res.status_code == 200, res.text
    assert {f["key"]: f["value"] for f in res.json()["custom_fields"]} == {"po_number_k3f9": "PO-2", "boxes_a1b2": "4"}

    # clearing a value removes it; clearing a required one is refused
    res = staff.put(f"/api/invoices/{inv['id']}", json={"custom_fields": {"boxes_a1b2": ""}})
    assert res.status_code == 200, res.text
    assert [f["key"] for f in res.json()["custom_fields"]] == ["po_number_k3f9"]
    res = staff.put(f"/api/invoices/{inv['id']}", json={"custom_fields": {"po_number_k3f9": ""}})
    assert res.status_code == 400 and "PO number is required" in res.json()["detail"]


def test_values_stay_readable_for_users_without_the_field(staff, staff2):
    staff.put("/api/invoice-form/layout", json={"layout": layout_with_fields(PO)})
    inv = staff.post("/api/invoices", json=invoice_payload(custom_fields={"po_number_k3f9": "PO-9"})).json()

    # staff2 uses the original layout: sees the value, edits the invoice, the value is kept
    detail = staff2.get(f"/api/invoices/{inv['id']}").json()
    assert detail["custom_fields"][0]["label"] == "PO number" and detail["custom_fields"][0]["value"] == "PO-9"
    res = staff2.put(f"/api/invoices/{inv['id']}", json={"items": [{"product_name": "Tap", "quantity": 1, "unit_price": 99}], "custom_fields": {}})
    assert res.status_code == 200, res.text
    assert res.json()["custom_fields"][0]["value"] == "PO-9"

    # the first user renames the field: the stored label is kept until the value is saved again
    staff.put("/api/invoice-form/layout", json={"layout": layout_with_fields(dict(PO, label="Purchase order"))})
    assert staff.get(f"/api/invoices/{inv['id']}").json()["custom_fields"][0]["label"] == "PO number"


def test_deleting_an_invoice_removes_its_custom_values(staff, env):
    staff.put("/api/invoice-form/layout", json={"layout": layout_with_fields(PO)})
    inv = staff.post("/api/invoices", json=invoice_payload(status="DRAFT", custom_fields={"po_number_k3f9": "PO-5"})).json()
    db = env()
    db.query(Invoice).filter(Invoice.id == uuid.UUID(inv["id"])).delete()
    db.commit()
    assert db.query(InvoiceCustomFieldValue).count() == 0
    db.close()


def test_pdf_and_excel_show_custom_values_escaped(staff, env):
    staff.put("/api/invoice-form/layout", json={"layout": layout_with_fields(
        {"key": "po_number_k3f9", "label": "PO <b>no</b>", "type": "text"}, INTERNAL, FRAGILE)})
    inv = staff.post("/api/invoices", json=invoice_payload(custom_fields={
        "po_number_k3f9": "<script>alert(1)</script>",
        "internal_i9j0": "secret margin",
        "fragile_g7h8": True,
    })).json()

    db = env()
    invoice = db.query(Invoice).filter(Invoice.id == uuid.UUID(inv["id"])).one()
    html = generate_invoice_html(invoice, db.query(BusinessSettings).one())
    db.close()
    assert "ADDITIONAL DETAILS" in html
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html and "<script>" not in html
    assert "PO &lt;b&gt;no&lt;/b&gt;" in html
    assert "Fragile goods" in html and "Yes" in html
    assert "secret margin" not in html  # marked "do not print"

    res = staff.get(f"/api/invoices/{inv['id']}/pdf")
    assert res.status_code == 200 and res.headers["content-type"] == "application/pdf"

    res = staff.get("/api/reports/export/invoices")
    assert res.status_code == 200
    ws = openpyxl.load_workbook(io.BytesIO(res.content)).active
    header = [c.value for c in ws[1]]
    assert header[-1] == "Additional details"
    cells = [row[-1] for row in ws.iter_rows(min_row=2, values_only=True)]
    assert any("secret margin" in (c or "") and "Fragile goods: Yes" in (c or "") for c in cells)


def test_pdf_of_invoice_without_custom_values_is_unchanged(staff, env):
    inv = staff.post("/api/invoices", json=invoice_payload()).json()
    db = env()
    invoice = db.query(Invoice).filter(Invoice.id == uuid.UUID(inv["id"])).one()
    html = generate_invoice_html(invoice, db.query(BusinessSettings).one())
    db.close()
    assert "ADDITIONAL DETAILS" not in html


# ---- Reset and upgrade -----------------------------------------------------------------------

def test_business_reset_keeps_layouts_and_full_reset_clears_them(admin, staff, env):
    staff.put("/api/invoice-form/layout", json={"layout": layout_with_fields(PO)})
    admin.put("/api/invoice-form/business-default", json={"layout": base_layout()})
    staff.post("/api/invoices", json=invoice_payload(custom_fields={"po_number_k3f9": "PO-1"}))

    res = admin.post("/api/settings/reset-business-data", json={"confirm": "RESET"})
    assert res.status_code == 200, res.text
    assert res.json()["deleted"]["invoice_custom_field_values"] == 1
    db = env()
    assert db.query(InvoiceCustomFieldValue).count() == 0
    assert db.query(InvoiceFormLayout).count() == 2
    db.close()

    res = admin.post("/api/settings/reset-business-data", json={"confirm": "RESET", "full": True})
    assert res.status_code == 200, res.text
    db = env()
    assert db.query(InvoiceFormLayout).count() == 0
    db.close()


def test_upgrade_adds_new_tables_and_keeps_existing_invoices(tmp_path, monkeypatch):
    """A database from before this release (no form tables) gains them on start-up, data intact."""
    from datetime import date
    from decimal import Decimal
    from app.models.customer import Customer

    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path / "appdata"))
    engine = _engine(tmp_path / "old.db")
    new_tables = {"invoice_form_layouts", "invoice_custom_field_values"}
    old_tables = [t for name, t in Base.metadata.tables.items() if name not in new_tables]
    Base.metadata.create_all(bind=engine, tables=old_tables)
    Session = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    assert not new_tables & set(inspect(engine).get_table_names())

    # the old installation has an invoice
    db = Session()
    seed_initial_database(db)
    cust = Customer(customer_code="C-OLD", name="Old Shop", business_name="Old Shop", area="Old Town")
    db.add(cust)
    db.flush()
    old = Invoice(invoice_number="INV-OLD-1", invoice_date=date(2026, 1, 5), customer_id=cust.id,
                  customer_name_snapshot="Old Shop", customer_area_snapshot="Old Town",
                  subtotal=Decimal("500"), taxable_value=Decimal("500"), grand_total=Decimal("500"),
                  balance_due=Decimal("500"), notes="kept")
    db.add(old)
    db.commit()
    old_id = old.id
    db.close()

    # start-up adds the missing tables
    Base.metadata.create_all(bind=engine)
    assert new_tables <= set(inspect(engine).get_table_names())

    def _get_db():
        s = Session()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = _get_db
    try:
        client = login(settings.primary_admin_email, ADMIN_PASSWORD)
        detail = client.get(f"/api/invoices/{old_id}").json()
        assert detail["invoice_number"] == "INV-OLD-1" and detail["notes"] == "kept"
        assert float(detail["grand_total"]) == 500.0 and detail["custom_fields"] == []
        assert client.get(f"/api/invoices/{old_id}/pdf").status_code == 200
        assert client.get("/api/invoice-form/layout").json()["source"] == "system"
        # the old invoice can be edited with the new form, adding a value
        client.put("/api/invoice-form/layout", json={"layout": layout_with_fields(PO)})
        res = client.put(f"/api/invoices/{old_id}", json={"custom_fields": {"po_number_k3f9": "PO-OLD"}})
        assert res.status_code == 200, res.text
        assert res.json()["custom_fields"][0]["value"] == "PO-OLD" and float(res.json()["grand_total"]) == 500.0
    finally:
        app.dependency_overrides.pop(get_db, None)
        engine.dispose()
