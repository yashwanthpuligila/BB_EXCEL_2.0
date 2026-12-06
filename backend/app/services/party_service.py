"""
Customers and products created from the Create Invoice screen.

Validation of new customer/product details, duplicate detection and creation. Nothing here
commits: the invoice API adds the new records to the same session as the invoice, so they are
saved together with it or not at all. Existing records are only ever read, never changed.
"""
import re
from dataclasses import dataclass, field
from decimal import Decimal

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.customer import Customer
from app.models.product import Product, ProductCategory

# Indian states and union territories with their GST state codes
INDIAN_STATES: dict[str, str] = {
    "Jammu and Kashmir": "01", "Himachal Pradesh": "02", "Punjab": "03", "Chandigarh": "04",
    "Uttarakhand": "05", "Haryana": "06", "Delhi": "07", "Rajasthan": "08", "Uttar Pradesh": "09",
    "Bihar": "10", "Sikkim": "11", "Arunachal Pradesh": "12", "Nagaland": "13", "Manipur": "14",
    "Mizoram": "15", "Tripura": "16", "Meghalaya": "17", "Assam": "18", "West Bengal": "19",
    "Jharkhand": "20", "Odisha": "21", "Chhattisgarh": "22", "Madhya Pradesh": "23", "Gujarat": "24",
    "Dadra and Nagar Haveli and Daman and Diu": "26", "Maharashtra": "27", "Karnataka": "29",
    "Goa": "30", "Lakshadweep": "31", "Kerala": "32", "Tamil Nadu": "33", "Puducherry": "34",
    "Andaman and Nicobar Islands": "35", "Telangana": "36", "Andhra Pradesh": "37", "Ladakh": "38",
}
DEFAULT_STATE = "Telangana"

GSTIN_RE = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
HSN_RE = re.compile(r"^[0-9]{4,8}$")
SKU_RE = re.compile(r"^[A-Z0-9][A-Z0-9\-_/.]{0,63}$")
MAX_GST_RATE = Decimal("40")


class PartyValidationError(ValueError):
    """A new customer/product detail that cannot be saved; the message is shown to the user."""


def clean(value: str | None, max_len: int | None = None) -> str | None:
    if value is None:
        return None
    v = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", str(value)).strip()
    if max_len is not None and len(v) > max_len:
        raise PartyValidationError(f"is longer than {max_len} characters")
    return v or None


def name_key(name: str | None) -> str:
    """Comparable form of a shop or product name: lower case, letters and digits only."""
    return re.sub(r"[^0-9a-z]+", "", (name or "").lower())


def phone_key(phone: str | None) -> str:
    """Last 10 digits of a phone number ('' when there are fewer than 10 digits)."""
    digits = re.sub(r"\D", "", phone or "")
    return digits[-10:] if len(digits) >= 10 else ""


def normalise_phone(phone: str | None) -> str | None:
    """
    Accept Indian mobile and landline numbers in common forms (+91 98480 22338, 098480-22338,
    040 2345 6789). Returns the number with country/trunk prefix removed, or raises.
    """
    raw = clean(phone, 32)
    if not raw:
        return None
    digits = re.sub(r"\D", "", raw)
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if len(digits) != 10:
        raise PartyValidationError("Phone number must have 10 digits (for example 98480 22338).")
    return digits


def normalise_gstin(gstin: str | None) -> str | None:
    raw = clean(gstin, 32)
    if not raw:
        return None
    v = re.sub(r"\s+", "", raw).upper()
    if not GSTIN_RE.match(v):
        raise PartyValidationError("GSTIN must be 15 characters, like 36ABCDE1234F1Z5.")
    return v


def normalise_email(email: str | None) -> str | None:
    raw = clean(email, 255)
    if not raw:
        return None
    v = raw.lower()
    if not EMAIL_RE.match(v):
        raise PartyValidationError("Enter a valid email address, like name@example.com.")
    return v


def normalise_state(state: str | None) -> tuple[str, str]:
    raw = clean(state, 128)
    if not raw:
        return DEFAULT_STATE, INDIAN_STATES[DEFAULT_STATE]
    for name, code in INDIAN_STATES.items():
        if name.lower() == raw.lower():
            return name, code
    raise PartyValidationError(f'"{raw}" is not an Indian state or union territory.')


def normalise_hsn(hsn: str | None) -> str | None:
    raw = clean(hsn, 16)
    if not raw:
        return None
    v = re.sub(r"\s+", "", raw)
    if not HSN_RE.match(v):
        raise PartyValidationError("HSN/SAC code must be 4 to 8 digits.")
    return v


def normalise_gst_rate(rate) -> Decimal:
    if rate is None or rate == "":
        return Decimal("0.00")
    try:
        r = Decimal(str(rate))
    except Exception:
        raise PartyValidationError("GST rate must be a number, like 18.") from None
    if not r.is_finite() or r < 0 or r > MAX_GST_RATE:
        raise PartyValidationError(f"GST rate must be between 0 and {MAX_GST_RATE}%.")
    return r.quantize(Decimal("0.01"))


def normalise_sku(sku: str | None) -> str | None:
    raw = clean(sku, 64)
    if not raw:
        return None
    v = re.sub(r"\s+", "-", raw).upper()
    if not SKU_RE.match(v):
        raise PartyValidationError("Product code (SKU) may only use letters, digits and - _ / .")
    return v


# ---- Customers -------------------------------------------------------------------------------

@dataclass
class CustomerDraft:
    name: str
    area: str
    phone: str | None = None
    email: str | None = None
    gstin: str | None = None
    address: str | None = None
    state: str = DEFAULT_STATE
    state_code: str = INDIAN_STATES[DEFAULT_STATE]
    notes: str | None = None


def build_customer_draft(shop_name: str, area: str | None, details) -> CustomerDraft:
    """Validate a new customer's details. Raises PartyValidationError naming the field."""
    def field_value(name: str):
        return getattr(details, name, None) if details is not None else None

    try:
        name = clean(shop_name, 255)
    except PartyValidationError:
        raise PartyValidationError("Shop name is longer than 255 characters.") from None
    if not name:
        raise PartyValidationError("Enter the customer's shop name.")
    try:
        area_v = clean(area, 128) or "Wholesale"
    except PartyValidationError:
        raise PartyValidationError("Area is longer than 128 characters.") from None

    def labelled(label: str, fn, value):
        try:
            return fn(value)
        except PartyValidationError as e:
            msg = str(e)
            raise PartyValidationError(msg if msg[:1].isupper() else f"{label} {msg}.") from None

    state, code = labelled("State", normalise_state, field_value("state"))
    return CustomerDraft(
        name=name,
        area=area_v,
        phone=labelled("Phone", normalise_phone, field_value("phone")),
        email=labelled("Email", normalise_email, field_value("email")),
        gstin=labelled("GSTIN", normalise_gstin, field_value("gstin")),
        address=labelled("Address", lambda v: clean(v, 500), field_value("address")),
        state=state,
        state_code=code,
        notes=labelled("Notes", lambda v: clean(v, 1000), field_value("notes")),
    )


def find_exact_customer(db: Session, name: str) -> Customer | None:
    """The customer whose name matches exactly (ignoring case and surrounding spaces)."""
    return db.query(Customer).filter(func.lower(Customer.name) == name.strip().lower()).first()


def customer_candidates(db: Session, draft: CustomerDraft) -> list[dict]:
    """Existing customers that are probably the same as the draft, with the reasons."""
    nk, pk = name_key(draft.name), phone_key(draft.phone)
    found: list[dict] = []
    for c in db.query(Customer).filter(Customer.is_archived == False).all():  # noqa: E712
        reasons = []
        if nk and name_key(c.name) == nk:
            reasons.append("same name")
        if pk and phone_key(c.phone) == pk:
            reasons.append("same phone number")
        if draft.gstin and (c.gstin or "").replace(" ", "").upper() == draft.gstin:
            reasons.append("same GSTIN")
        if draft.email and (c.email or "").strip().lower() == draft.email:
            reasons.append("same email")
        if reasons:
            found.append({
                "id": str(c.id),
                "name": c.name,
                "area": c.area,
                "phone": c.phone,
                "gstin": c.gstin,
                "email": c.email,
                "reasons": reasons,
            })
    return found[:5]


def create_customer(db: Session, draft: CustomerDraft) -> Customer:
    from app.services.invoice_service import generate_customer_code

    address = draft.address or f"Location: {draft.area}"
    customer = Customer(
        customer_code=generate_customer_code(db),
        name=draft.name,
        business_name=draft.name,
        phone=draft.phone,
        email=draft.email,
        gstin=draft.gstin,
        area=draft.area,
        billing_address=address,
        shipping_address=address,
        state=draft.state,
        state_code=draft.state_code,
        notes=draft.notes,
    )
    db.add(customer)
    db.flush()
    return customer


# ---- Products --------------------------------------------------------------------------------

@dataclass
class ProductDraft:
    name: str
    selling_price: Decimal
    sku: str | None = None
    category: str | None = None
    unit: str = "pcs"
    tax_rate: Decimal = Decimal("0.00")
    hsn_code: str | None = None
    description: str | None = None
    lines: list[int] = field(default_factory=list)


def build_product_draft(name: str | None, price: Decimal, details) -> ProductDraft:
    def field_value(n: str):
        return getattr(details, n, None) if details is not None else None

    def labelled(label: str, fn, value):
        try:
            return fn(value)
        except PartyValidationError as e:
            msg = str(e)
            raise PartyValidationError(msg if msg[:1].isupper() else f"{label} {msg}.") from None

    pname = labelled("Product name", lambda v: clean(v, 255), name)
    if not pname:
        raise PartyValidationError("Enter the product name.")
    unit = labelled("Unit", lambda v: clean(v, 32), field_value("unit")) or "pcs"
    return ProductDraft(
        name=pname,
        selling_price=price,
        sku=labelled("Product code (SKU)", normalise_sku, field_value("sku")),
        category=labelled("Category", lambda v: clean(v, 128), field_value("category")),
        unit=unit.lower(),
        tax_rate=labelled("GST rate", normalise_gst_rate, field_value("tax_rate")),
        hsn_code=labelled("HSN/SAC code", normalise_hsn, field_value("hsn_code")),
        description=labelled("Description", lambda v: clean(v, 1000), field_value("description")),
    )


def product_by_sku(db: Session, sku: str) -> Product | None:
    """Any product with this SKU, archived ones included (SKUs are unique across all products)."""
    return db.query(Product).filter(func.upper(Product.sku) == sku.upper()).first()


def product_candidates(db: Session, draft: ProductDraft) -> list[dict]:
    nk = name_key(draft.name)
    found: list[dict] = []
    for p in db.query(Product).filter(Product.is_archived == False).all():  # noqa: E712
        reasons = []
        if nk and name_key(p.name) == nk:
            reasons.append("same name")
        if draft.sku and p.sku.upper() == draft.sku:
            reasons.append("same product code (SKU)")
        if reasons:
            found.append({
                "id": str(p.id),
                "name": p.name,
                "sku": p.sku,
                "unit": p.unit,
                "selling_price": str(p.selling_price),
                "tax_rate": str(p.tax_rate),
                "hsn_code": p.hsn_code,
                "reasons": reasons,
            })
    return found[:5]


def generate_sku(db: Session, taken: set[str]) -> str:
    """Next free ITM-0001 style code, unique across every product (archived included)."""
    rows = db.query(Product.sku).filter(Product.sku.like("ITM-%")).all()
    used = {r[0].upper() for r in rows} | {t.upper() for t in taken}
    n = 1
    for code in used:
        suffix = code[4:]
        if code.startswith("ITM-") and suffix.isdigit():
            n = max(n, int(suffix) + 1)
    sku = f"ITM-{n:04d}"
    while sku in used or product_by_sku(db, sku):
        n += 1
        sku = f"ITM-{n:04d}"
    return sku


def get_or_create_category(db: Session, name: str | None) -> ProductCategory | None:
    if not name:
        return None
    existing = db.query(ProductCategory).filter(func.lower(ProductCategory.name) == name.lower()).first()
    if existing:
        return existing
    category = ProductCategory(name=name)
    db.add(category)
    db.flush()
    return category


def create_product(db: Session, draft: ProductDraft, taken_skus: set[str]) -> Product:
    sku = draft.sku or generate_sku(db, taken_skus)
    category = get_or_create_category(db, draft.category)
    product = Product(
        sku=sku,
        name=draft.name,
        category_id=category.id if category else None,
        description=draft.description,
        unit=draft.unit,
        selling_price=draft.selling_price,
        tax_rate=draft.tax_rate,
        hsn_code=draft.hsn_code,
    )
    db.add(product)
    db.flush()
    taken_skus.add(sku)
    return product


# ---- Invoice: resolve the customer and products before anything is saved ----------------------

@dataclass
class ResolvedParties:
    customer: Customer | None
    created_customer: str | None = None
    created_products: list[str] = field(default_factory=list)


def resolve_invoice_parties(
    db: Session,
    *,
    customer_id,
    shop_name: str | None,
    area: str | None,
    customer_details,
    create_new_customer: bool,
    items: list | None,
) -> ResolvedParties:
    """
    Work out the invoice's customer and the catalog products of its lines, creating new ones.

    Everything is checked first: invalid details raise HTTP 400, likely duplicates raise HTTP 409
    with the candidates (customer and every product line together, so the user can decide once).
    Only when all checks pass are new records added to the session (flushed, not committed): the
    caller commits them together with the invoice, or the request ends and they are rolled back.

    An exact name match (ignoring case and surrounding spaces) reuses the existing customer, as
    before. Existing customers and products are never modified.
    """
    from fastapi import HTTPException
    from app.services.invoice_service import quantize_amount

    errors: list[str] = []
    conflicts: dict = {"customer": None, "products": []}

    # Customer
    customer: Customer | None = None
    customer_draft: CustomerDraft | None = None
    if customer_id:
        customer = db.query(Customer).filter(Customer.id == customer_id).first()
        if not customer:
            raise HTTPException(status_code=400, detail="Customer not found")
    elif shop_name and shop_name.strip():
        if not create_new_customer:
            customer = find_exact_customer(db, shop_name)
        if customer is None:
            try:
                customer_draft = build_customer_draft(shop_name, area, customer_details)
            except PartyValidationError as e:
                errors.append(f"Customer: {e}")
            if customer_draft and not create_new_customer:
                candidates = customer_candidates(db, customer_draft)
                if candidates:
                    conflicts["customer"] = {"name": customer_draft.name, "candidates": candidates}

    # Products typed on the invoice that should go to the catalog
    drafts: dict[str, ProductDraft] = {}
    request_skus: dict[str, int] = {}
    for i, it in enumerate(items or []):
        if it.product_id or not it.save_to_catalog:
            continue
        line = f"Line {i + 1}"
        try:
            draft = build_product_draft(it.product_name, quantize_amount(it.unit_price), it.product_details)
        except PartyValidationError as e:
            errors.append(f"{line}: {e}")
            continue
        key = name_key(draft.name) or f"#{i}"
        if key in drafts:
            drafts[key].lines.append(i)  # the same new product on two lines: one product
            continue
        draft.lines.append(i)
        if draft.sku:
            if draft.sku in request_skus:
                errors.append(f"{line}: two new products use the product code {draft.sku}.")
                continue
            request_skus[draft.sku] = i
            owner = product_by_sku(db, draft.sku)
            if owner and (owner.is_archived or it.create_new_product):
                errors.append(
                    f"{line}: product code {draft.sku} already belongs to \"{owner.name}\". "
                    "Leave the code empty to get a new one."
                )
                continue
        if not it.create_new_product:
            candidates = product_candidates(db, draft)
            if candidates:
                conflicts["products"].append({"line": i, "name": draft.name, "candidates": candidates})
        drafts[key] = draft

    if errors:
        raise HTTPException(status_code=400, detail=" ".join(errors))
    if conflicts["customer"] or conflicts["products"]:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "possible_duplicates",
                "message": "Some details look like records you already have. Choose whether to use them or create new ones.",
                **conflicts,
            },
        )

    # All checks passed: add the new records to this transaction
    result = ResolvedParties(customer=customer)
    if customer_draft:
        result.customer = create_customer(db, customer_draft)
        result.created_customer = result.customer.name
    taken: set[str] = set()
    for draft in drafts.values():
        product = create_product(db, draft, taken)
        result.created_products.append(product.name)
        for i in draft.lines:
            items[i].product_id = product.id
            items[i].product_name = product.name
            items[i].sku = product.sku
    return result
