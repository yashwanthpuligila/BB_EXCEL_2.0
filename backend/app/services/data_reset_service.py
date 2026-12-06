"""
Administrator-requested "Reset business data".

Never runs automatically: the only caller is POST /api/settings/reset-business-data, which is
admin-only and requires the word RESET to be typed. Before anything is deleted a backup is made:
- SQLite: a consistent copy of the whole database file (sqlite3 backup API, safe in WAL mode);
- PostgreSQL: a JSON export of every row in the tables the reset touches.
If the backup fails, nothing is deleted.
"""
import json
import os
import sqlite3
from datetime import datetime
from pathlib import Path

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.audit import ImportJob, InvoiceAuditLog
from app.models.customer import Customer
from app.models.invoice import Invoice, InvoiceItem
from app.models.invoice_form import InvoiceCustomFieldValue, InvoiceFormLayout
from app.models.payment import Payment
from app.models.product import Product, ProductCategory
from app.models.settings import BusinessSettings
from app.models.user import Invitation, User, UserSession

RESET_CONFIRMATION_WORD = "RESET"

# Deleted in this order (children before parents) inside one transaction.
BUSINESS_TABLES = [
    ("payments", Payment),
    ("invoice_audit_logs", InvoiceAuditLog),
    ("invoice_items", InvoiceItem),
    ("invoice_custom_field_values", InvoiceCustomFieldValue),
    ("invoices", Invoice),
    ("import_jobs", ImportJob),
    ("products", Product),
    ("product_categories", ProductCategory),
    ("customers", Customer),
]


def get_backup_dir(db: Session) -> Path:
    """%LOCALAPPDATA%\\BB_EXL\\backups, or a backups folder beside the SQLite file."""
    appdata = os.environ.get("LOCALAPPDATA")
    if appdata:
        return Path(appdata) / "BB_EXL" / "backups"
    url = db.get_bind().url
    if url.get_backend_name() == "sqlite" and url.database:
        return Path(url.database).resolve().parent / "backups"
    return Path.home() / ".bb_exl" / "backups"


def _backup_sqlite(db: Session, target: Path) -> Path:
    src_path = db.get_bind().url.database
    if not src_path or src_path == ":memory:":
        raise RuntimeError("The SQLite database is not stored in a file, so it cannot be backed up.")
    src = sqlite3.connect(src_path)
    try:
        dst = sqlite3.connect(str(target))
        try:
            src.backup(dst)
        finally:
            dst.close()
    finally:
        src.close()
    return target


def _backup_rows_as_json(db: Session, target: Path, full: bool) -> Path:
    models = [m for _, m in BUSINESS_TABLES] + [BusinessSettings]
    if full:
        models += [InvoiceFormLayout, User, Invitation]
    dump = {}
    for model in models:
        cols = [c.name for c in model.__table__.columns]
        rows = db.execute(select(model.__table__)).mappings().all()
        dump[model.__tablename__] = [{c: row[c] for c in cols} for row in rows]
    target.write_text(json.dumps(dump, default=str, indent=1), encoding="utf-8")
    return target


def create_backup(db: Session, full: bool) -> Path:
    backup_dir = get_backup_dir(db)
    backup_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    if db.get_bind().dialect.name == "sqlite":
        return _backup_sqlite(db, backup_dir / f"bb_exl-before-reset-{stamp}.db")
    return _backup_rows_as_json(db, backup_dir / f"bb_exl-before-reset-{stamp}.json", full)


def count_business_records(db: Session) -> dict[str, int]:
    return {name: db.query(model).count() for name, model in BUSINESS_TABLES}


def reset_business_data(db: Session, acting_admin: User, full: bool = False) -> dict:
    """
    Back up, then delete all business records. Users and invoice form layouts are kept. With
    full=True the company details and invoice form layouts are cleared too, and every other user
    account and pending invitation is removed; the administrator performing the reset is always kept.
    """
    backup_path = create_backup(db, full)

    deleted: dict[str, int] = {}
    try:
        for name, model in BUSINESS_TABLES:
            result = db.execute(delete(model))
            deleted[name] = result.rowcount or 0

        if full:
            row = db.query(BusinessSettings).filter(BusinessSettings.id == 1).first()
            if row:
                for col in BusinessSettings.__table__.columns:
                    if col.name in ("id", "updated_at"):
                        continue
                    default = col.default.arg if col.default is not None else None
                    setattr(row, col.name, default if not callable(default) else None)
            else:
                db.add(BusinessSettings(id=1))
            # Invoice form layouts (the business default and every user's own) go with a full reset.
            deleted["invoice_form_layouts"] = db.execute(delete(InvoiceFormLayout)).rowcount or 0
            others = [u.id for u in db.query(User.id).filter(User.id != acting_admin.id).all()]
            if others:
                db.execute(delete(UserSession).where(UserSession.user_id.in_(others)))
                deleted["users"] = db.execute(delete(User).where(User.id.in_(others))).rowcount or 0
            else:
                deleted["users"] = 0
            deleted["invitations"] = db.execute(delete(Invitation)).rowcount or 0

        db.commit()
    except Exception:
        db.rollback()
        raise

    return {"backup_path": str(backup_path), "deleted": deleted, "full": full}
