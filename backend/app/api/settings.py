from pathlib import Path
from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import text
from app.core.config import settings
from app.db.session import get_db
from app.core.auth import get_current_user, require_admin
from app.models.user import User
from app.models.settings import BusinessSettings
from app.schemas.settings import BusinessSettingsResponse, BusinessSettingsUpdate, ResetBusinessDataRequest
from app.services.data_reset_service import (
    RESET_CONFIRMATION_WORD,
    count_business_records,
    reset_business_data,
)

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

@router.get("/setup-status")
async def get_setup_status(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)]
):
    """What a new installation still needs: company details, a first customer, a first product."""
    b = db.query(BusinessSettings).filter(BusinessSettings.id == 1).first()
    counts = count_business_records(db)
    business_ok = bool(b and (b.business_name or "").strip())
    return {
        "business_details_complete": business_ok,
        "customers": counts["customers"],
        "products": counts["products"],
        "invoices": counts["invoices"],
        "setup_complete": business_ok and counts["customers"] > 0 and counts["products"] > 0,
    }

@router.post("/reset-business-data")
async def reset_business_data_endpoint(
    req: ResetBusinessDataRequest,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_admin)]
):
    """
    Permanently delete customers, products, invoices, payments, imports and audit history
    (and with full=true the company details and other user accounts). Admin only; the caller
    must type RESET. A backup is written first; if it fails nothing is deleted.
    """
    if req.confirm != RESET_CONFIRMATION_WORD:
        raise HTTPException(status_code=400, detail=f"Type {RESET_CONFIRMATION_WORD} in capital letters to confirm the reset.")
    try:
        result = reset_business_data(db, acting_admin=current_user, full=req.full)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Reset was not carried out; no data was deleted. {e}")
    return result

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
