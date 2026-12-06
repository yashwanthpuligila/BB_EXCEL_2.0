# Customer product suggestions

The invoice editor shows **Suggested for this customer** once an existing customer is selected.
Suggestions are ranked by fixed, explainable rules from that customer's own invoices in the local
database. Nothing is sent to an external service, and nothing is added to the invoice until the
user clicks a suggestion (and the invoice is only saved when they save it).

## API

`GET /api/customers/{customer_id}/suggestions?limit=6` (signed-in users; read-only; `limit` 1–20)

```json
{
  "customer_id": "…",
  "strategy": "purchase_history",
  "invoices_considered": 12,
  "suggestions": [
    {
      "product_id": "…", "product_name": "wallmixur", "sku": "SKU-MIX-01", "unit": "pcs",
      "category": "Fittings", "unit_price": "1343.33", "suggested_quantity": "12",
      "score": 0.7412, "times_purchased": 8, "last_purchased_on": "2026-11-22",
      "days_since_last_purchase": 14, "last_quantity": "14", "average_quantity": "12.5",
      "usual_quantity": "12",
      "reasons": ["Purchased 8 times", "Last purchased 14 days ago", "Usually orders 12 pcs"]
    }
  ]
}
```

`unit_price` is the product's current catalog price.

## What counts as history

- Invoices with status **ISSUED**, **PARTIALLY_PAID** or **PAID**.
- Ignored: **CANCELLED** invoices (an issued invoice "deleted" from the list is kept as cancelled),
  **DRAFT** invoices (never issued), and drafts that were deleted permanently.
- Only lines linked to a catalog product. Archived products are never suggested.

## Ranking (`HeuristicSuggestionProvider`)

For each product the customer has bought:

| Signal | Meaning | Weight |
| --- | --- | --- |
| frequency | share of the customer's invoices that include the product (0–1) | 0.50 |
| recency | `0.5 ^ (days since last purchase / 30)`: 1 today, 0.5 after 30 days | 0.35 |
| category affinity | share of the customer's purchased lines in the product's category (0–1) | 0.15 |

`score = 0.5 × frequency + 0.35 × recency + 0.15 × category affinity`, rounded to 4 decimals.
Ties are broken by times purchased, then the most recent purchase, then product name, so the same
data always gives the same order.

**Suggested quantity**: once a product has been bought three or more times, the customer's usual
quantity (the most frequent quantity if one repeats, latest wins a tie, otherwise the rounded
average); before that, the quantity of the most recent purchase. A product listed twice on one
invoice counts as one purchase of the combined quantity.

## Changing the strategy

The endpoint depends only on `SuggestionProvider` (`backend/app/services/suggestion_service.py`)
through `get_suggestion_provider()`. A different implementation, for example a trained model, can be
returned there without changing the response shape or the UI.

Tests: `backend/tests/test_suggestions.py`.
