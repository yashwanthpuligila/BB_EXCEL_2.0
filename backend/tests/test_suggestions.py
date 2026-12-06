"""Customer product suggestions: ranking, empty history, excluded invoices, and adding a suggestion."""
import uuid
from datetime import date, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.db.session import SessionLocal
from app.main import app
from app.models.audit import InvoiceAuditLog
from app.models.customer import Customer
from app.models.invoice import Invoice, InvoiceItem, InvoiceStatus
from app.models.payment import Payment
from app.models.product import Product, ProductCategory
from app.services.suggestion_service import HeuristicSuggestionProvider

client = TestClient(app)
AS_OF = date(2026, 6, 30)


def _cookies():
    res = client.post(
        "/api/auth/login",
        json={"username": settings.INITIAL_ADMIN_EMAIL, "password": settings.INITIAL_ADMIN_PASSWORD},
    )
    assert res.status_code == 200
    return res.cookies


class History:
    """Builds a throwaway customer, products and invoices, and removes them afterwards."""

    def __init__(self):
        self.db = SessionLocal()
        tag = uuid.uuid4().hex[:8]
        self.tag = tag
        self.category = ProductCategory(name=f"Suggest Cat {tag}")
        self.other_category = ProductCategory(name=f"Suggest Other {tag}")
        self.db.add_all([self.category, self.other_category])
        self.customer = Customer(
            customer_code=f"SUG-{tag}", name=f"Suggest Shop {tag}", business_name=f"Suggest Shop {tag}", area="Test Area"
        )
        self.db.add(self.customer)
        self.db.flush()
        self.products: dict[str, Product] = {}
        self.extra_invoice_ids: list[uuid.UUID] = []

    def product(self, key: str, price: str = "100.00", category: ProductCategory | None = None, archived: bool = False):
        p = Product(
            sku=f"SUG-{self.tag}-{key}",
            name=f"{key} {self.tag}",
            unit="pcs",
            selling_price=Decimal(price),
            tax_rate=Decimal("0"),
            category_id=(category or self.category).id,
            is_archived=archived,
        )
        self.db.add(p)
        self.db.flush()
        self.products[key] = p
        return p

    def invoice(self, days_ago: int, lines: list[tuple[str, str]], status=InvoiceStatus.ISSUED):
        inv = Invoice(
            invoice_number=f"SUG-{self.tag}-{uuid.uuid4().hex[:6]}",
            invoice_date=AS_OF - timedelta(days=days_ago),
            status=status,
            customer_id=self.customer.id,
            customer_name_snapshot=self.customer.name,
        )
        self.db.add(inv)
        self.db.flush()
        for key, qty in lines:
            p = self.products[key]
            amount = Decimal(qty) * p.selling_price
            self.db.add(
                InvoiceItem(
                    invoice_id=inv.id,
                    product_id=p.id,
                    product_name_snapshot=p.name,
                    quantity=Decimal(qty),
                    unit_price=p.selling_price,
                    taxable_value=amount,
                    line_total=amount,
                )
            )
        self.db.flush()
        return inv

    def commit(self):
        self.db.commit()

    def cleanup(self):
        db = self.db
        db.rollback()
        invoice_ids = [i for (i,) in db.query(Invoice.id).filter(Invoice.customer_id == self.customer.id).all()]
        if invoice_ids:
            db.query(Payment).filter(Payment.invoice_id.in_(invoice_ids)).delete(synchronize_session=False)
            db.query(InvoiceAuditLog).filter(InvoiceAuditLog.invoice_id.in_(invoice_ids)).delete(synchronize_session=False)
            db.query(InvoiceItem).filter(InvoiceItem.invoice_id.in_(invoice_ids)).delete(synchronize_session=False)
            db.query(Invoice).filter(Invoice.id.in_(invoice_ids)).delete(synchronize_session=False)
        product_ids = [p.id for p in self.products.values()]
        if product_ids:
            db.query(Product).filter(Product.id.in_(product_ids)).delete(synchronize_session=False)
        db.query(Customer).filter(Customer.id == self.customer.id).delete(synchronize_session=False)
        db.query(ProductCategory).filter(
            ProductCategory.id.in_([self.category.id, self.other_category.id])
        ).delete(synchronize_session=False)
        db.commit()
        db.close()


@pytest.fixture
def history():
    h = History()
    try:
        yield h
    finally:
        h.cleanup()


def _suggest(h: History, limit: int = 10):
    return HeuristicSuggestionProvider().suggest(h.db, h.customer.id, limit=limit, as_of=AS_OF)


def test_ranking_uses_frequency_recency_and_quantities(history):
    h = history
    h.product("Regular")  # bought on 3 of 4 invoices, recently
    h.product("Occasional")  # bought twice, a while ago
    h.product("OneOff", category=h.other_category)  # bought once, long ago
    h.invoice(5, [("Regular", "10"), ("Occasional", "4")])
    h.invoice(20, [("Regular", "12")])
    h.invoice(40, [("Regular", "10"), ("Occasional", "6")])
    h.invoice(200, [("OneOff", "3")])
    h.commit()

    result = _suggest(h)
    names = [s.product.name for s in result.suggestions]
    assert names == [h.products["Regular"].name, h.products["Occasional"].name, h.products["OneOff"].name]
    assert result.invoices_considered == 4
    assert result.suggestions[0].score > result.suggestions[1].score > result.suggestions[2].score

    regular = result.suggestions[0]
    assert regular.times_purchased == 3
    assert regular.days_since_last_purchase == 5
    assert regular.last_quantity == Decimal("10")
    assert regular.usual_quantity == Decimal("10")  # 10 appears twice
    assert regular.suggested_quantity == Decimal("10")
    assert regular.reasons == ["Purchased 3 times", "Last purchased 5 days ago", "Usually orders 10 pcs"]

    occasional = result.suggestions[1]
    # fewer than 3 purchases: suggest the most recent quantity
    assert occasional.suggested_quantity == Decimal("4")
    assert occasional.average_quantity == Decimal("5")

    one_off = result.suggestions[2]
    assert one_off.reasons == ["Purchased once", "Last purchased 200 days ago", "Last ordered 3 pcs"]

    # Same input, same output
    again = _suggest(h)
    assert [(s.product.id, s.score) for s in again.suggestions] == [(s.product.id, s.score) for s in result.suggestions]
    assert [s.product.id for s in _suggest(h, limit=2).suggestions] == [s.product.id for s in result.suggestions[:2]]


def test_ties_are_broken_by_name(history):
    h = history
    h.product("Bravo")
    h.product("Alpha")
    h.invoice(10, [("Bravo", "1"), ("Alpha", "1")])
    h.commit()

    names = [s.product.name for s in _suggest(h).suggestions]
    assert names == [h.products["Alpha"].name, h.products["Bravo"].name]


def test_empty_history_returns_no_suggestions(history):
    h = history
    h.commit()

    res = client.get(f"/api/customers/{h.customer.id}/suggestions", cookies=_cookies())
    assert res.status_code == 200
    body = res.json()
    assert body["suggestions"] == []
    assert body["invoices_considered"] == 0
    assert body["strategy"] == "purchase_history"


def test_unknown_customer_is_404():
    res = client.get(f"/api/customers/{uuid.uuid4()}/suggestions", cookies=_cookies())
    assert res.status_code == 404


def test_suggestions_require_login(history):
    h = history
    h.commit()
    assert TestClient(app).get(f"/api/customers/{h.customer.id}/suggestions").status_code == 401


def test_cancelled_draft_deleted_and_archived_are_excluded(history):
    h = history
    h.product("Kept")
    h.product("OnlyCancelled")
    h.product("OnlyDraft")
    h.product("RemovedFromList")
    h.product("Archived", archived=True)
    h.invoice(3, [("Kept", "2"), ("Archived", "5")])
    h.invoice(3, [("OnlyCancelled", "9")], status=InvoiceStatus.CANCELLED)
    h.invoice(3, [("OnlyDraft", "9")], status=InvoiceStatus.DRAFT)
    removed = h.invoice(3, [("RemovedFromList", "9")])
    h.commit()

    cookies = _cookies()
    # "Deleting" an issued invoice from the list cancels it
    assert client.delete(f"/api/invoices/{removed.id}", cookies=cookies).status_code == 200

    res = client.get(f"/api/customers/{h.customer.id}/suggestions", cookies=cookies)
    assert res.status_code == 200
    body = res.json()
    assert [s["product_name"] for s in body["suggestions"]] == [h.products["Kept"].name]
    assert body["invoices_considered"] == 1


def test_adding_a_suggestion_to_an_invoice(history):
    h = history
    h.product("Tap", price="250.00")
    h.invoice(7, [("Tap", "6")])
    h.invoice(14, [("Tap", "6")])
    h.invoice(21, [("Tap", "8")])
    h.commit()
    cookies = _cookies()

    def counts():
        db = SessionLocal()
        try:
            return db.query(Invoice).count(), db.query(InvoiceItem).count()
        finally:
            db.close()

    before = counts()
    res = client.get(f"/api/customers/{h.customer.id}/suggestions", cookies=cookies)
    assert res.status_code == 200
    # Fetching suggestions never adds or saves anything
    assert counts() == before

    suggestion = res.json()["suggestions"][0]
    assert suggestion["product_id"] == str(h.products["Tap"].id)
    assert Decimal(suggestion["suggested_quantity"]) == Decimal("6")
    assert Decimal(suggestion["unit_price"]) == Decimal("250.00")

    # What the invoice editor sends after the user clicks the suggestion and saves
    payload = {
        "customer_id": str(h.customer.id),
        "shop_name": h.customer.name,
        "area": h.customer.area,
        "invoice_type": "CURRENT",
        "items": [
            {
                "product_id": suggestion["product_id"],
                "product_name": suggestion["product_name"],
                "sku": suggestion["sku"],
                "quantity": suggestion["suggested_quantity"],
                "unit_price": suggestion["unit_price"],
                "discount": 0,
                "tax_rate": 0,
            }
        ],
    }
    created = client.post("/api/invoices", json=payload, cookies=cookies)
    assert created.status_code == 201
    item = created.json()["items"][0]
    assert item["product_id"] == suggestion["product_id"]
    assert Decimal(item["quantity"]) == Decimal("6")
    assert Decimal(created.json()["grand_total"]) == Decimal("1500.00")

    after = client.get(f"/api/customers/{h.customer.id}/suggestions", cookies=cookies).json()
    assert after["suggestions"][0]["times_purchased"] == 4
    assert after["suggestions"][0]["days_since_last_purchase"] == 0
