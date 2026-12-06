"""
First-run database initialisation for BB_EXL.

Creates only the technical records the app needs to work:
- the business settings row (id=1) with blank company details, which the administrator
  fills in on first sign-in (Settings -> Business);
- the configured administrator account(s).

It never creates customers, products, invoices, payments or any other business data,
and it never updates or deletes an existing row. Running it against an existing database
(an upgrade or a reinstall that kept %LOCALAPPDATA%\\BB_EXL) therefore changes nothing that
the user created. Demo data used by the automated tests lives in backend/tests, which is not
packaged into the Windows release.
"""
import os
import uuid

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import get_password_hash
from app.models.settings import BusinessSettings
from app.models.user import User, UserRole, UserStatus


def ensure_business_settings_row(db: Session) -> BusinessSettings:
    """Return the settings row, inserting a blank one (company details empty) if it is missing."""
    row = db.query(BusinessSettings).filter(BusinessSettings.id == 1).first()
    if not row:
        row = BusinessSettings(id=1)
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def ensure_admin_users(db: Session) -> None:
    """Create each configured administrator account that does not exist yet."""
    admin_name = (os.getenv("INITIAL_ADMIN_NAME") or "Administrator").strip() or "Administrator"
    for admin_email in settings.admin_emails:
        if db.query(User).filter(func.lower(User.email) == admin_email).first():
            continue
        admin_pw = settings.INITIAL_ADMIN_PASSWORD
        if not admin_pw:
            import secrets
            admin_pw = secrets.token_urlsafe(12)
            print(f"[AUTH] Provisioned administrator {admin_email} with generated password: {admin_pw}")
        db.add(User(
            id=uuid.uuid4(),
            email=admin_email,
            name=admin_name,
            role=UserRole.ADMIN,
            status=UserStatus.ACTIVE,
            hashed_password=get_password_hash(admin_pw),
        ))
        db.commit()


def seed_initial_database(db: Session) -> None:
    """
    Idempotent, additive first-run initialisation (schema must already exist).
    Inserts only what is missing: the settings row and the administrator account(s).
    """
    ensure_business_settings_row(db)
    ensure_admin_users(db)
