from pathlib import Path
from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import text
from app.db.session import get_db
from app.core.auth import get_current_user, require_admin
from app.models.user import User
from app.models.settings import BusinessSettings
from app.schemas.settings import BusinessSettingsResponse, BusinessSettingsUpdate

router = APIRouter(prefix="/settings", tags=["Settings"])

@router.get("", response_model=BusinessSettingsResponse)
async def get_settings(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)]
):
    b = db.query(BusinessSettings).filter(BusinessSettings.id == 1).first()
    if not b:
        b = BusinessSettings(id=1)
        db.add(b)
        db.commit()
        db.refresh(b)
    return b

@router.put("", response_model=BusinessSettingsResponse)
async def update_settings(
    req: BusinessSettingsUpdate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_admin)]
):
    b = db.query(BusinessSettings).filter(BusinessSettings.id == 1).first()
    if not b:
        b = BusinessSettings(id=1)
        db.add(b)

    for field, val in req.model_dump(exclude_unset=True).items():
        if val is not None:
            setattr(b, field, val)

    db.commit()
    db.refresh(b)
    return b

@router.get("/database")
async def get_database_status(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)]
):
    dialect = db.bind.dialect.name if db.bind else "postgresql"
    if dialect == "sqlite":
        version = f"SQLite {db.execute(text('SELECT sqlite_version()')).scalar()}"
    else:
        version = db.execute(text("SELECT version()")).scalar()

    tables_meta = [
        {"name": "invoices", "label": "Invoices", "description": "Customer tax invoices and billing ledger", "route": "/invoices"},
        {"name": "invoice_items", "label": "Invoice Line Items", "description": "Product line items, rates, and tax calculations", "route": "/invoices"},
        {"name": "customers", "label": "Customers", "description": "Retailers and wholesale clients with area and GSTIN", "route": "/customers"},
        {"name": "products", "label": "Products Catalog", "description": "Hardware items, selling prices, and GST rates", "route": "/products"},
        {"name": "product_categories", "label": "Product Categories", "description": "Categories for inventory organization", "route": "/products"},
        {"name": "payments", "label": "Payment Transactions", "description": "Receipts and settlements recorded against invoices", "route": "/invoices"},
        {"name": "users", "label": "Users & Staff", "description": "ERP user accounts, emails, and roles", "route": "/settings?tab=users"},
        {"name": "invoice_audit_logs", "label": "Audit Logs", "description": "Immutable log of invoice creations and edits", "route": "/invoices"},
        {"name": "business_settings", "label": "Business Settings", "description": "Firm name, GSTIN, bank details, and invoice prefix", "route": "/settings?tab=business"},
    ]

    table_stats = []
    total_rows = 0
    for tbl in tables_meta:
        try:
            cnt = db.execute(text(f"SELECT count(*) FROM {tbl['name']}")).scalar() or 0
            total_rows += cnt
            table_stats.append({
                "table_name": tbl["name"],
                "label": tbl["label"],
                "description": tbl["description"],
                "route": tbl["route"],
                "row_count": cnt
            })
        except Exception:
            db.rollback()  # keep the session usable (PostgreSQL aborts the transaction on error)

    bind_url = db.bind.url if db.bind else None
    if dialect == "sqlite":
        db_path = bind_url.database if bind_url and bind_url.database else ""
        host_str = "Local file on this computer"
        db_name = Path(db_path).name if db_path else "bb_exl.db"
        engine_name = version
    else:
        host_str = f"{bind_url.host}:{bind_url.port}" if bind_url and bind_url.port else (str(bind_url.host) if bind_url else "127.0.0.1:5432")
        db_name = bind_url.database if bind_url and bind_url.database else settings.DB_NAME
        engine_name = (version.split(",")[0] if version else "PostgreSQL").strip()

    return {
        "status": "online",
        "engine": engine_name,
        "database_name": db_name,
        "host": host_str,
        "version": version,
        "public_tables": len(table_stats),
        "total_records": total_rows,
        "tables": table_stats,
        # Backups are Excel exports made on demand; the app does not track when one was last taken.
        "last_backup": None,
        "connected": True
    }
