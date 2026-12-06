"""
Layout preferences and custom field values for the customisable Create Invoice form.

Which layout a user sees: their own saved layout, else the administrator's business default,
else the built-in layout (layout None; the app draws the page as it was before customisation).
A stored layout that no longer passes validation is skipped, never fatal.

Custom field values are checked against the field definitions of the layout the submitting user
sees. Only submitted keys are changed: values of fields that are hidden or not in this user's
layout are kept as they are.
"""
import uuid
from dataclasses import dataclass
from datetime import datetime

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.models.invoice import Invoice
from app.models.invoice_form import (
    LAYOUT_SCOPE_BUSINESS,
    LAYOUT_SCOPE_USER,
    InvoiceCustomFieldValue,
    InvoiceFormLayout,
)
from app.models.user import User
from app.schemas.invoice_form import (
    CustomFieldDefinition,
    InvoiceFormLayoutData,
    normalise_field_value,
)

BUSINESS_SCOPE_KEY = "business"
MAX_VALUES_PER_INVOICE = 100


def user_scope_key(user_id: uuid.UUID) -> str:
    return f"user:{user_id}"


def _row(db: Session, scope_key: str) -> InvoiceFormLayout | None:
    return db.query(InvoiceFormLayout).filter(InvoiceFormLayout.scope_key == scope_key).first()


def _parse(row: InvoiceFormLayout | None) -> InvoiceFormLayoutData | None:
    if row is None:
        return None
    try:
        return InvoiceFormLayoutData.model_validate(row.layout)
    except (ValidationError, ValueError, TypeError):
        return None


@dataclass
class ResolvedLayout:
    layout: InvoiceFormLayoutData | None
    source: str  # user | business | system
    has_user_layout: bool
    business_default: InvoiceFormLayoutData | None
    business_default_updated_at: datetime | None
    updated_at: datetime | None
    warning: str | None = None


def resolve_layout(db: Session, user: User) -> ResolvedLayout:
    user_row = _row(db, user_scope_key(user.id))
    business_row = _row(db, BUSINESS_SCOPE_KEY)
    user_layout = _parse(user_row)
    business_layout = _parse(business_row)

    warning = None
    if user_row is not None and user_layout is None:
        warning = "Your saved invoice form layout could not be read, so the default layout is shown. Save a new layout to replace it."
    elif business_row is not None and business_layout is None and user_layout is None:
        warning = "The business default invoice form layout could not be read, so the original layout is shown."

    common = dict(
        has_user_layout=user_layout is not None,
        business_default=business_layout,
        business_default_updated_at=business_row.updated_at if business_layout is not None else None,
        warning=warning,
    )
    if user_layout is not None:
        return ResolvedLayout(layout=user_layout, source="user", updated_at=user_row.updated_at, **common)
    if business_layout is not None:
        return ResolvedLayout(layout=business_layout, source="business", updated_at=business_row.updated_at, **common)
    return ResolvedLayout(layout=None, source="system", updated_at=None, **common)


def _save(db: Session, scope_key: str, scope: str, owner: uuid.UUID | None, layout: InvoiceFormLayoutData, by: User):
    row = _row(db, scope_key)
    data = layout.model_dump(mode="json")
    if row is None:
        row = InvoiceFormLayout(scope_key=scope_key, scope=scope, user_id=owner)
        db.add(row)
    row.layout = data
    row.schema_version = layout.version
    row.updated_by = by.id
    db.commit()
    db.refresh(row)
    return row


def save_user_layout(db: Session, user: User, layout: InvoiceFormLayoutData) -> InvoiceFormLayout:
    return _save(db, user_scope_key(user.id), LAYOUT_SCOPE_USER, user.id, layout, user)


def save_business_layout(db: Session, admin: User, layout: InvoiceFormLayoutData) -> InvoiceFormLayout:
    return _save(db, BUSINESS_SCOPE_KEY, LAYOUT_SCOPE_BUSINESS, None, layout, admin)


def delete_layout(db: Session, scope_key: str) -> bool:
    row = _row(db, scope_key)
    if row is None:
        return False
    db.delete(row)
    db.commit()
    return True


# ---- Custom field values ----------------------------------------------------------------------

@dataclass
class FieldSlot:
    field: CustomFieldDefinition
    active: bool  # shown on the form: the block and the field are both visible
    order: int


def field_slots(layout: InvoiceFormLayoutData | None) -> dict[str, FieldSlot]:
    slots: dict[str, FieldSlot] = {}
    if layout is None:
        return slots
    order = 0
    for block in layout.blocks:
        for f in block.fields:
            slots[f.key] = FieldSlot(field=f, active=block.visible and f.visible, order=order)
            order += 1
    return slots


def apply_custom_field_values(
    db: Session,
    invoice: Invoice,
    user: User,
    submitted: dict | None,
    *,
    creating: bool,
) -> None:
    """
    Validate submitted custom field values and store them on the invoice.

    submitted None on an edit leaves every stored value unchanged (older clients do not send
    custom fields). On create, and on an edit that sends custom fields, every required field the
    user's form shows must end up with a value.
    """
    if submitted is None and not creating:
        return
    submitted = submitted or {}
    if not isinstance(submitted, dict):
        raise HTTPException(status_code=422, detail="custom_fields must be an object of field keys and values.")

    slots = field_slots(resolve_layout(db, user).layout)
    existing = {v.field_key: v for v in invoice.custom_field_values} if not creating else {}

    errors: list[str] = []
    cleaned: dict[str, str | None] = {}
    for key, raw in submitted.items():
        slot = slots.get(key)
        if slot is None:
            errors.append(f'"{str(key)[:48]}" is not a field on your invoice form.')
            continue
        try:
            cleaned[key] = normalise_field_value(slot.field, raw)
        except ValueError as e:
            errors.append(f"{slot.field.label} {e}.")

    for key, slot in slots.items():
        if not (slot.active and slot.field.required):
            continue
        if key in cleaned:
            has_value = cleaned[key] is not None
        else:
            has_value = key in existing
        if not has_value:
            errors.append(f"{slot.field.label} is required.")

    if errors:
        raise HTTPException(status_code=400, detail="Please check the extra invoice details: " + " ".join(errors))

    remaining = len(existing) + sum(1 for k, v in cleaned.items() if v is not None and k not in existing)
    if remaining > MAX_VALUES_PER_INVOICE:
        raise HTTPException(status_code=400, detail=f"An invoice can hold at most {MAX_VALUES_PER_INVOICE} extra details.")

    for key, value in cleaned.items():
        slot = slots[key]
        row = existing.get(key)
        if value is None:
            if row is not None:
                invoice.custom_field_values.remove(row)
            continue
        if row is None:
            row = InvoiceCustomFieldValue(field_key=key)
            invoice.custom_field_values.append(row)
        row.label = slot.field.label
        row.field_type = slot.field.type
        row.show_on_pdf = slot.field.show_on_pdf
        row.sort_order = slot.order
        row.value = value


def custom_field_values_payload(invoice: Invoice) -> list[dict]:
    return [
        {
            "key": v.field_key,
            "label": v.label,
            "type": v.field_type,
            "value": v.value,
            "show_on_pdf": bool(v.show_on_pdf),
        }
        for v in invoice.custom_field_values
    ]


def display_value(field_type: str, value: str) -> str:
    """Human-readable form of a stored value, for the PDF and exports."""
    if field_type == "checkbox":
        return "Yes" if value == "true" else "No"
    if field_type == "date":
        try:
            return datetime.fromisoformat(value).strftime("%d %b %Y")
        except ValueError:
            return value
    return value
