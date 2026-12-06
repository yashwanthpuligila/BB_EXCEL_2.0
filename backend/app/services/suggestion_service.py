"""
Product suggestions for the invoice editor, based on a customer's own purchase history.

The API and the UI depend only on ``SuggestionProvider`` and ``ProductSuggestion``, so the
ranking strategy can be swapped (for example for a trained model) without changing the
response shape. Everything is computed from the local database; nothing leaves the app.

Which invoices count as purchases: ISSUED, PARTIALLY_PAID and PAID. CANCELLED invoices
(including issued invoices "deleted" from the list, which are kept as CANCELLED) and
DRAFT invoices (never issued) are ignored. Permanently deleted drafts no longer exist.
Lines typed without a catalog product, and archived products, are never suggested.
"""
from __future__ import annotations

import math
import uuid
from abc import ABC, abstractmethod
from collections import Counter
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP

from sqlalchemy.orm import Session, joinedload

from app.models.invoice import Invoice, InvoiceItem, InvoiceStatus
from app.models.product import Product

COUNTED_STATUSES = (InvoiceStatus.ISSUED, InvoiceStatus.PARTIALLY_PAID, InvoiceStatus.PAID)


@dataclass(frozen=True)
class ProductSuggestion:
    product: Product
    suggested_quantity: Decimal
    score: float
    times_purchased: int
    last_purchased_on: date
    days_since_last_purchase: int
    last_quantity: Decimal
    average_quantity: Decimal
    usual_quantity: Decimal
    reasons: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class SuggestionResult:
    strategy: str
    invoices_considered: int
    suggestions: list[ProductSuggestion]


class SuggestionProvider(ABC):
    """Ranks catalog products a customer is likely to order next."""

    #: Short identifier reported in API responses
    strategy: str = "base"

    @abstractmethod
    def suggest(
        self,
        db: Session,
        customer_id: uuid.UUID,
        *,
        limit: int = 6,
        as_of: date | None = None,
    ) -> SuggestionResult:
        """Return up to ``limit`` suggestions, best first. Must not modify the database."""


@dataclass
class _ProductHistory:
    """One product's purchases by one customer: quantity per invoice, oldest first."""

    product_id: uuid.UUID
    purchases: list[tuple[date, datetime, Decimal]] = field(default_factory=list)

    @property
    def times(self) -> int:
        return len(self.purchases)

    @property
    def last(self) -> tuple[date, datetime, Decimal]:
        return self.purchases[-1]


def _q(value: Decimal | float) -> Decimal:
    """Quantity rounded to 2 decimals, without trailing zeros (12.00 -> 12)."""
    d = Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return d.to_integral_value() if d == d.to_integral_value() else d.normalize()


def _fmt_qty(qty: Decimal, unit: str | None) -> str:
    text = f"{qty:f}"
    return f"{text} {unit}".strip() if unit else text


def _ago(days: int) -> str:
    if days <= 0:
        return "today"
    if days == 1:
        return "yesterday"
    return f"{days} days ago"


class HeuristicSuggestionProvider(SuggestionProvider):
    """
    Deterministic scoring from the customer's invoice history.

    score = W_FREQUENCY * frequency + W_RECENCY * recency + W_CATEGORY * category_affinity

    - frequency: share of the customer's invoices that include the product (0-1)
    - recency: halves every RECENCY_HALF_LIFE_DAYS since the last purchase (1 = today)
    - category_affinity: share of the customer's purchased lines in the product's category (0-1)

    Ties are broken by times purchased, then most recent purchase, then product name.
    The suggested quantity is the customer's usual quantity once they have bought the product
    three or more times, otherwise the quantity of their most recent purchase.
    """

    strategy = "purchase_history"

    W_FREQUENCY = 0.5
    W_RECENCY = 0.35
    W_CATEGORY = 0.15
    RECENCY_HALF_LIFE_DAYS = 30
    USUAL_QUANTITY_MIN_PURCHASES = 3

    def suggest(self, db: Session, customer_id: uuid.UUID, *, limit: int = 6, as_of: date | None = None) -> SuggestionResult:
        as_of = as_of or date.today()

        invoices_considered = (
            db.query(Invoice.id)
            .filter(Invoice.customer_id == customer_id, Invoice.status.in_(COUNTED_STATUSES))
            .count()
        )
        if invoices_considered == 0:
            return SuggestionResult(self.strategy, 0, [])

        rows = (
            db.query(
                InvoiceItem.product_id,
                InvoiceItem.quantity,
                Invoice.id,
                Invoice.invoice_date,
                Invoice.created_at,
            )
            .join(Invoice, Invoice.id == InvoiceItem.invoice_id)
            .filter(
                Invoice.customer_id == customer_id,
                Invoice.status.in_(COUNTED_STATUSES),
                InvoiceItem.product_id.isnot(None),
            )
            .all()
        )
        if not rows:
            return SuggestionResult(self.strategy, invoices_considered, [])

        # Quantity per (product, invoice); a product listed twice on one invoice counts once
        per_invoice: dict[tuple[uuid.UUID, uuid.UUID], list] = {}
        for product_id, qty, invoice_id, invoice_date, created_at in rows:
            key = (product_id, invoice_id)
            if key in per_invoice:
                per_invoice[key][2] += Decimal(qty)
            else:
                per_invoice[key] = [invoice_date, created_at, Decimal(qty)]

        histories: dict[uuid.UUID, _ProductHistory] = {}
        for (product_id, _invoice_id), (invoice_date, created_at, qty) in per_invoice.items():
            histories.setdefault(product_id, _ProductHistory(product_id)).purchases.append((invoice_date, created_at, qty))
        for h in histories.values():
            h.purchases.sort(key=lambda p: (p[0], p[1] or datetime.min))

        products = {
            p.id: p
            for p in db.query(Product).options(joinedload(Product.category)).filter(Product.id.in_(list(histories))).all()
        }

        # Category affinity counts every purchased line, archived products included
        category_counts: Counter = Counter()
        for product_id, h in histories.items():
            product = products.get(product_id)
            if product is not None and product.category_id is not None:
                category_counts[product.category_id] += h.times
        total_lines = sum(h.times for h in histories.values())

        scored: list[ProductSuggestion] = []
        for product_id, h in histories.items():
            product = products.get(product_id)
            if product is None or product.is_archived:
                continue
            scored.append(self._score(product, h, invoices_considered, category_counts, total_lines, as_of))

        scored.sort(
            key=lambda s: (
                -s.score,
                -s.times_purchased,
                -s.last_purchased_on.toordinal(),
                s.product.name.lower(),
                str(s.product.id),
            )
        )
        return SuggestionResult(self.strategy, invoices_considered, scored[: max(0, limit)])

    def _score(
        self,
        product: Product,
        h: _ProductHistory,
        invoices_considered: int,
        category_counts: Counter,
        total_lines: int,
        as_of: date,
    ) -> ProductSuggestion:
        last_date, _, last_qty = h.last
        days_since = max(0, (as_of - last_date).days)

        frequency = min(1.0, h.times / invoices_considered)
        recency = math.pow(0.5, days_since / self.RECENCY_HALF_LIFE_DAYS)
        affinity = (category_counts[product.category_id] / total_lines) if product.category_id and total_lines else 0.0
        score = round(self.W_FREQUENCY * frequency + self.W_RECENCY * recency + self.W_CATEGORY * affinity, 4)

        quantities = [q for _, _, q in h.purchases]
        average = sum(quantities, Decimal("0")) / len(quantities)
        usual = self._usual_quantity(quantities, average)
        suggested = usual if h.times >= self.USUAL_QUANTITY_MIN_PURCHASES else _q(last_qty)

        reasons = [
            "Purchased once" if h.times == 1 else f"Purchased {h.times} times",
            f"Last purchased {_ago(days_since)}",
        ]
        if h.times >= 2:
            reasons.append(f"Usually orders {_fmt_qty(usual, product.unit)}")
        else:
            reasons.append(f"Last ordered {_fmt_qty(_q(last_qty), product.unit)}")

        return ProductSuggestion(
            product=product,
            suggested_quantity=suggested,
            score=score,
            times_purchased=h.times,
            last_purchased_on=last_date,
            days_since_last_purchase=days_since,
            last_quantity=_q(last_qty),
            average_quantity=_q(average),
            usual_quantity=usual,
            reasons=reasons,
        )

    @staticmethod
    def _usual_quantity(quantities: list[Decimal], average: Decimal) -> Decimal:
        """Most frequent quantity when one repeats (latest wins a tie), else the rounded average."""
        counts = Counter(quantities)
        top = max(counts.values())
        if top >= 2:
            tied = {q for q, c in counts.items() if c == top}
            for q in reversed(quantities):
                if q in tied:
                    return _q(q)
        return _q(average)


_default_provider: SuggestionProvider = HeuristicSuggestionProvider()


def get_suggestion_provider() -> SuggestionProvider:
    """FastAPI dependency: the active suggestion strategy (overridable in tests or later)."""
    return _default_provider
