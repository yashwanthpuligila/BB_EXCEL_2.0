"""
Clean first installation, safe upgrades, and the administrator-only business data reset.

Each test here builds its own throwaway SQLite database, separate from the shared test
database that conftest.py fills with demo data.
"""
import os
import sqlite3
import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

import app.models  # noqa: F401  registers all models
from app.core.config import settings
from app.core.security import get_password_hash
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models.audit import ImportJob, InvoiceAuditLog
from app.models.customer import Customer
from app.models.invoice import Invoice, InvoiceItem
from app.models.payment import Payment
from app.models.product import Product, ProductCategory
from app.models.settings import BusinessSettings
from app.models.user import Invitation, User, UserRole, UserStatus
from app.services.seed_service import seed_initial_database

BUSINESS_MODELS = [Customer, Product, ProductCategory, Invoice, InvoiceItem, Payment, InvoiceAuditLog, ImportJob]
DEMO_NAMES = ("vinayaka sanitory", "sri balaji", "wallmixur", "Sri Laxmi Gayatri Traders", "36ABCDE1234F1Z5", "SBIN0001234")


@pytest.fixture
def fresh_db(tmp_path):
    """A brand-new, empty SQLite database file: what a first installation starts from."""
    db_file = tmp_path / "bb_exl.db"
    engine = create_engine(f"sqlite:///{db_file.as_posix()}", connect_args={"check_same_thread": False})

    @event.listens_for(engine, "connect")
    def _pragmas(conn, _):
        cur = conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.execute("PRAGMA journal_mode=WAL")
        cur.close()

    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    yield Session, db_file
    engine.dispose()


def _counts(db):
    return {m.__tablename__: db.query(m).count() for m in BUSINESS_MODELS}


def test_first_run_creates_no_business_data(fresh_db):
    Session, _ = fresh_db
    db = Session()
    try:
        seed_initial_database(db)
        assert all(n == 0 for n in _counts(db).values()), _counts(db)

        admins = db.query(User).filter(User.role == UserRole.ADMIN).all()
        assert [a.email for a in admins] == [settings.primary_admin_email]

        biz = db.query(BusinessSettings).one()
        assert biz.business_name == ""
        for field in ("owner_name", "gstin", "phone", "email", "address", "city", "bank_name", "account_number", "ifsc_code"):
            assert getattr(biz, field) is None, field
    finally:
        db.close()


def test_no_demo_values_anywhere_in_a_fresh_database(fresh_db):
    Session, db_file = fresh_db
    db = Session()
    try:
        seed_initial_database(db)
    finally:
        db.close()
    con = sqlite3.connect(db_file)
    try:
        tables = [r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")]
        for table in tables:
            for row in con.execute(f'SELECT * FROM "{table}"'):
                text = " ".join(str(v) for v in row)
                for demo in DEMO_NAMES:
                    assert demo not in text, f"{demo!r} found in {table}"
    finally:
        con.close()


def test_first_run_is_idempotent(fresh_db):
    Session, _ = fresh_db
    db = Session()
    try:
        seed_initial_database(db)
        seed_initial_database(db)
        assert db.query(User).count() == 1
        assert db.query(BusinessSettings).count() == 1
        assert all(n == 0 for n in _counts(db).values())
    finally:
        db.close()


def _add_business_records(db):
    admin = db.query(User).filter(User.role == UserRole.ADMIN).first()
    cat = ProductCategory(name="Pipes")
    db.add(cat)
    db.flush()
    prod = Product(sku="P-1", name="Elbow 1in", category_id=cat.id, unit="pcs", selling_price=Decimal("10.00"), tax_rate=Decimal("0"))
    cust = Customer(customer_code="CUST-900", name="Existing Shop", business_name="Existing Shop", area="Town", state="Telangana", state_code="36")
    db.add_all([prod, cust])
    db.flush()
    inv = Invoice(invoice_number="INV-UPG-1", invoice_date=date(2026, 1, 5), customer_id=cust.id, customer_name_snapshot=cust.name, created_by=admin.id,
                  subtotal=Decimal("10"), taxable_value=Decimal("10"), grand_total=Decimal("10"), balance_due=Decimal("10"))
    db.add(inv)
    db.flush()
    db.add(InvoiceItem(invoice_id=inv.id, product_id=prod.id, product_name_snapshot=prod.name, sku_snapshot="P-1",
                       quantity=Decimal("1"), unit_price=Decimal("10"), taxable_value=Decimal("10"), line_total=Decimal("10")))
    biz = db.query(BusinessSettings).one()
    biz.business_name = "My Real Shop"
    biz.gstin = "36REAL0000A1Z1"
    db.commit()


def test_upgrade_keeps_existing_records_and_settings(fresh_db):
    """Starting a new version on an existing database (upgrade or reinstall) changes nothing."""
    Session, _ = fresh_db
    db = Session()
    try:
        seed_initial_database(db)
        _add_business_records(db)
        before = _counts(db)
        admin_hash = db.query(User).one().hashed_password

        Base.metadata.create_all(bind=db.get_bind())  # what every launch does
        seed_initial_database(db)

        assert _counts(db) == before
        biz = db.query(BusinessSettings).one()
        assert (biz.business_name, biz.gstin) == ("My Real Shop", "36REAL0000A1Z1")
        assert db.query(User).one().hashed_password == admin_hash
    finally:
        db.close()


def test_deleting_every_customer_does_not_bring_back_sample_data(fresh_db):
    """The old seed re-inserted demo customers whenever the customers table was empty."""
    Session, _ = fresh_db
    db = Session()
    try:
        seed_initial_database(db)
        _add_business_records(db)
        db.query(InvoiceItem).delete()
        db.query(Invoice).delete()
        db.query(Customer).delete()
        db.commit()
        seed_initial_database(db)
        assert db.query(Customer).count() == 0
        assert db.query(Product).count() == 1
    finally:
        db.close()


# --------------------------------------------------------------------------------------
# Reset business data (admin only, typed confirmation, backup first)
# --------------------------------------------------------------------------------------

STAFF_EMAIL = "staff.reset@example.com"
STAFF_PASSWORD = "staff-password-1"


@pytest.fixture
def reset_client(fresh_db, tmp_path, monkeypatch):
    Session, db_file = fresh_db
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path / "appdata"))
    db = Session()
    seed_initial_database(db)
    _add_business_records(db)
    db.add(User(id=uuid.uuid4(), email=STAFF_EMAIL, name="Staff", role=UserRole.STAFF,
                status=UserStatus.ACTIVE, hashed_password=get_password_hash(STAFF_PASSWORD)))
    db.add(Invitation(email="pending@example.com", role=UserRole.STAFF, token="tok-1",
                      expires_at=datetime.now(timezone.utc) + timedelta(days=7)))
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
        yield TestClient(app), Session, tmp_path
    finally:
        app.dependency_overrides.pop(get_db, None)


def _login(client, email, password):
    res = client.post("/api/auth/login", json={"username": email, "password": password, "remember_me": False})
    assert res.status_code == 200, res.text
    return client


def test_reset_is_admin_only(reset_client):
    client, Session, _ = reset_client
    _login(client, STAFF_EMAIL, STAFF_PASSWORD)
    res = client.post("/api/settings/reset-business-data", json={"confirm": "RESET"})
    assert res.status_code == 403
    db = Session()
    assert db.query(Customer).count() == 1
    db.close()


def test_reset_requires_typed_confirmation(reset_client):
    client, Session, _ = reset_client
    _login(client, settings.primary_admin_email, "test-admin-password")
    for word in ("", "reset", "yes", "RESET "):
        res = client.post("/api/settings/reset-business-data", json={"confirm": word})
        assert res.status_code == 400, word
    db = Session()
    assert db.query(Customer).count() == 1 and db.query(Invoice).count() == 1
    db.close()


def test_reset_backs_up_then_clears_business_data_and_keeps_admin_and_settings(reset_client):
    client, Session, tmp_path = reset_client
    _login(client, settings.primary_admin_email, "test-admin-password")

    status = client.get("/api/settings/setup-status").json()
    assert status["customers"] == 1 and status["business_details_complete"] is True

    res = client.post("/api/settings/reset-business-data", json={"confirm": "RESET"})
    assert res.status_code == 200, res.text
    body = res.json()

    backup = Path(body["backup_path"])
    assert backup.exists() and backup.parent == tmp_path / "appdata" / "BB_EXL" / "backups"
    con = sqlite3.connect(backup)
    assert con.execute("SELECT count(*) FROM customers").fetchone()[0] == 1
    assert con.execute("SELECT count(*) FROM invoices").fetchone()[0] == 1
    con.close()

    db = Session()
    try:
        assert all(n == 0 for n in _counts(db).values()), _counts(db)
        assert db.query(User).count() == 2  # admin and staff kept on a normal reset
        assert db.query(BusinessSettings).one().business_name == "My Real Shop"
    finally:
        db.close()

    # The administrator is still signed in and can carry on.
    assert client.get("/api/settings").status_code == 200
    status = client.get("/api/settings/setup-status").json()
    assert (status["customers"], status["products"], status["invoices"]) == (0, 0, 0)


def test_full_reset_clears_company_details_and_other_accounts_but_keeps_caller(reset_client):
    client, Session, _ = reset_client
    _login(client, settings.primary_admin_email, "test-admin-password")
    res = client.post("/api/settings/reset-business-data", json={"confirm": "RESET", "full": True})
    assert res.status_code == 200, res.text

    db = Session()
    try:
        assert all(n == 0 for n in _counts(db).values())
        users = db.query(User).all()
        assert [u.email for u in users] == [settings.primary_admin_email]
        assert db.query(Invitation).count() == 0
        biz = db.query(BusinessSettings).one()
        assert biz.business_name == "" and biz.gstin is None
        assert biz.invoice_prefix == "INV"
    finally:
        db.close()
    assert client.get("/api/auth/me").status_code == 200
