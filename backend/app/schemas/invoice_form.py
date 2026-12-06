"""
Schemas for the customisable Create Invoice form.

A layout is plain data: an ordered list of blocks drawn from a fixed allowlist, each with a
title, description, visibility, position and width, plus the custom fields it holds. There is no
way to put HTML, script or code into a layout: every string is length-capped, has control
characters removed and is shown as plain text by the app (and HTML-escaped on the PDF). Unknown
keys are rejected.
"""
import re
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator

LAYOUT_SCHEMA_VERSION = 1

BLOCK_TYPES = (
    "customer",
    "suggestions",
    "add_product",
    "line_items",
    "extra_charges",
    "notes",
    "invoice_type",
    "summary",
    "payment",
    "delivery",
    "discount",
    "terms",
    "custom_fields",
    "divider",
    "info",
)
BlockType = Literal[
    "customer",
    "suggestions",
    "add_product",
    "line_items",
    "extra_charges",
    "notes",
    "invoice_type",
    "summary",
    "payment",
    "delivery",
    "discount",
    "terms",
    "custom_fields",
    "divider",
    "info",
]

# Needed to create a valid invoice (customer, products with quantity and price, totals and the
# Create invoice action). They can be moved, renamed, resized or collapsed, never removed.
CORE_BLOCK_TYPES = frozenset({"customer", "add_product", "line_items", "summary"})
# Block types that may appear more than once (and can be duplicated).
MULTI_BLOCK_TYPES = frozenset({"custom_fields", "divider", "info"})
# Block types that hold custom fields.
FIELD_BLOCK_TYPES = frozenset({"payment", "delivery", "discount", "terms", "custom_fields"})
# Built-in on/off switches each block type understands.
BLOCK_OPTION_KEYS: dict[str, frozenset[str]] = {
    "customer": frozenset({"show_area", "show_invoice_date", "show_notes"}),
    "add_product": frozenset({"show_keyboard_hint"}),
    "line_items": frozenset({"show_sku", "show_qty_stepper"}),
    "summary": frozenset({"show_line_count", "show_gst_row", "show_shortcut_hint"}),
    "terms": frozenset({"show_business_terms"}),
}

FIELD_TYPES = ("text", "textarea", "number", "date", "select", "checkbox")
FieldType = Literal["text", "textarea", "number", "date", "select", "checkbox"]
Width = Literal["full", "half", "third"]

MAX_BLOCKS = 40
MAX_FIELDS_PER_BLOCK = 30
MAX_FIELDS_TOTAL = 80
MAX_SELECT_OPTIONS = 50

_CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_LINE_BREAKS = re.compile(r"[\r\n\t]+")


def clean_line(value: str) -> str:
    """Single-line text: no control characters or line breaks, surrounding spaces trimmed."""
    return _LINE_BREAKS.sub(" ", _CONTROL_CHARS.sub("", value)).strip()


def clean_multiline(value: str) -> str:
    """Multi-line text: line breaks kept, other control characters removed."""
    return _CONTROL_CHARS.sub("", value.replace("\r\n", "\n").replace("\r", "\n")).strip()


Line = Annotated[str, AfterValidator(clean_line)]
MultiLine = Annotated[str, AfterValidator(clean_multiline)]


MAX_TEXT_LENGTH = 255
MAX_TEXTAREA_LENGTH = 2000
MAX_NUMBER = Decimal("1000000000000")  # 1 lakh crore


def normalise_field_value(field: "CustomFieldDefinition", raw) -> str | None:
    """
    Check one submitted value against its field definition and return it as stored text.
    None means "no value" (an empty input or an unticked checkbox). Raises ValueError with a
    message a person can act on.
    """
    if raw is None:
        return None
    if isinstance(raw, (dict, list, tuple, set)):
        raise ValueError("must be a single value")

    if field.type == "checkbox":
        if isinstance(raw, bool):
            ticked = raw
        elif isinstance(raw, str) and raw.strip().lower() in ("true", "false", ""):
            ticked = raw.strip().lower() == "true"
        else:
            raise ValueError("must be ticked or not ticked")
        return "true" if ticked else None

    if isinstance(raw, bool):
        raise ValueError("must be text, not true/false")
    text = str(raw)

    if field.type == "textarea":
        text = clean_multiline(text)
        if len(text) > MAX_TEXTAREA_LENGTH:
            raise ValueError(f"must be at most {MAX_TEXTAREA_LENGTH} characters")
        return text or None

    text = clean_line(text)
    if not text:
        return None

    if field.type == "text":
        if len(text) > MAX_TEXT_LENGTH:
            raise ValueError(f"must be at most {MAX_TEXT_LENGTH} characters")
        return text
    if field.type == "number":
        try:
            num = Decimal(text.replace(",", ""))
        except InvalidOperation:
            raise ValueError("must be a number") from None
        if not num.is_finite() or len(text) > 30:
            raise ValueError("must be a number")
        if abs(num) >= MAX_NUMBER:
            raise ValueError("is too large")
        return format(num, "f")
    if field.type == "date":
        try:
            d = date.fromisoformat(text)
        except ValueError:
            raise ValueError("must be a date (YYYY-MM-DD)") from None
        if not 1900 <= d.year <= 2100:
            raise ValueError("must be a date between 1900 and 2100")
        return d.isoformat()
    if field.type == "select":
        if text not in field.options:
            raise ValueError("must be one of the listed options")
        return text
    raise ValueError("has an unknown field type")


def _non_empty(value: str) -> str:
    if not value:
        raise ValueError("must not be empty")
    return value


class CustomFieldDefinition(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: str = Field(pattern=r"^[a-z][a-z0-9_]{1,47}$")
    label: Annotated[Line, AfterValidator(_non_empty)] = Field(max_length=60)
    type: FieldType = "text"
    placeholder: Line = Field(default="", max_length=100)
    help_text: Line = Field(default="", max_length=200)
    required: bool = False
    default_value: MultiLine | None = Field(default=None, max_length=500)
    options: list[Annotated[Line, AfterValidator(_non_empty)]] = Field(default_factory=list, max_length=MAX_SELECT_OPTIONS)
    visible: bool = True
    width: Width = "full"
    show_on_pdf: bool = True

    @model_validator(mode="after")
    def _check(self):
        for opt in self.options:
            if len(opt) > 60:
                raise ValueError(f'Option "{opt[:20]}…" of "{self.label}" is longer than 60 characters.')
        if len({o.lower() for o in self.options}) != len(self.options):
            raise ValueError(f'The options of "{self.label}" must be different from each other.')
        if self.type == "select" and not self.options:
            raise ValueError(f'The dropdown "{self.label}" needs at least one option.')
        if self.type != "select" and self.options:
            self.options = []
        if self.default_value in ("", None):
            self.default_value = None
        else:
            # A default must itself be a valid value for the field.
            try:
                self.default_value = normalise_field_value(self, self.default_value)
            except ValueError as e:
                raise ValueError(f'Default value of "{self.label}": {e}') from e
        return self


class FormBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^[a-z0-9][a-z0-9_-]{0,47}$")
    type: BlockType
    title: Line | None = Field(default=None, max_length=80)
    description: Line | None = Field(default=None, max_length=240)
    visible: bool = True
    zone: Literal["main", "side"] = "main"
    width: Width = "full"
    options: dict[str, bool] = Field(default_factory=dict)
    fields: list[CustomFieldDefinition] = Field(default_factory=list, max_length=MAX_FIELDS_PER_BLOCK)
    # Information/text block
    text: MultiLine | None = Field(default=None, max_length=1000)
    tone: Literal["neutral", "info", "warning", "success"] = "neutral"
    # Divider/spacer block
    spacing: Literal["small", "medium", "large"] = "medium"
    show_line: bool = True

    @model_validator(mode="after")
    def _check(self):
        allowed = BLOCK_OPTION_KEYS.get(self.type, frozenset())
        unknown = sorted(set(self.options) - allowed)
        if unknown:
            raise ValueError(f'Unknown option(s) for a {self.type} block: {", ".join(unknown)}.')
        if self.fields and self.type not in FIELD_BLOCK_TYPES:
            raise ValueError(f"A {self.type} block cannot hold custom fields.")
        if self.title == "":
            self.title = None
        if self.description == "":
            self.description = None
        return self


class InvoiceFormLayoutData(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: Literal[1] = LAYOUT_SCHEMA_VERSION
    side_width: Literal["narrow", "default", "wide"] = "default"
    blocks: list[FormBlock] = Field(min_length=1, max_length=MAX_BLOCKS)

    @model_validator(mode="after")
    def _check(self):
        ids = [b.id for b in self.blocks]
        if len(set(ids)) != len(ids):
            raise ValueError("Each block needs its own id.")

        counts: dict[str, int] = {}
        for b in self.blocks:
            counts[b.type] = counts.get(b.type, 0) + 1
        for t, n in counts.items():
            if n > 1 and t not in MULTI_BLOCK_TYPES:
                raise ValueError(f"The {t} block can appear only once.")
        missing = sorted(t for t in CORE_BLOCK_TYPES if t not in counts)
        if missing:
            raise ValueError(
                "These blocks are needed to create an invoice and cannot be removed: " + ", ".join(missing) + "."
            )

        keys: list[str] = [f.key for b in self.blocks for f in b.fields]
        if len(keys) > MAX_FIELDS_TOTAL:
            raise ValueError(f"A layout can have at most {MAX_FIELDS_TOTAL} custom fields.")
        dupes = sorted({k for k in keys if keys.count(k) > 1})
        if dupes:
            raise ValueError("Each custom field needs its own key: " + ", ".join(dupes) + ".")
        return self


class InvoiceFormLayoutSave(BaseModel):
    layout: InvoiceFormLayoutData


class InvoiceFormLayoutResponse(BaseModel):
    layout: InvoiceFormLayoutData | None = None
    source: Literal["user", "business", "system"]
    has_user_layout: bool
    business_default: InvoiceFormLayoutData | None = None
    business_default_updated_at: datetime | None = None
    can_edit_business_default: bool
    updated_at: datetime | None = None
    warning: str | None = None


class InvoiceCustomFieldValueResponse(BaseModel):
    key: str
    label: str
    type: str
    value: str
    show_on_pdf: bool = True
