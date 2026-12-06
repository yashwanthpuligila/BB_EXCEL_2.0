"""
Layout preferences for the customisable Create Invoice form.

GET    /invoice-form/layout             the layout this user sees, where it comes from, and the business default
PUT    /invoice-form/layout             save this user's own layout (staff and administrators)
DELETE /invoice-form/layout             forget this user's layout: back to the business default
PUT    /invoice-form/business-default   set the business-wide default (administrators)
DELETE /invoice-form/business-default   remove the business default: back to the original layout (administrators)
"""
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.auth import get_current_user, require_admin, require_staff
from app.db.session import get_db
from app.models.user import User, UserRole
from app.schemas.invoice_form import InvoiceFormLayoutResponse, InvoiceFormLayoutSave
from app.services.invoice_form_service import (
    BUSINESS_SCOPE_KEY,
    delete_layout,
    resolve_layout,
    save_business_layout,
    save_user_layout,
    user_scope_key,
)

router = APIRouter(prefix="/invoice-form", tags=["Invoice form"])


def _response(db: Session, user: User) -> InvoiceFormLayoutResponse:
    r = resolve_layout(db, user)
    return InvoiceFormLayoutResponse(
        layout=r.layout,
        source=r.source,
        has_user_layout=r.has_user_layout,
        business_default=r.business_default,
        business_default_updated_at=r.business_default_updated_at,
        can_edit_business_default=user.role == UserRole.ADMIN,
        updated_at=r.updated_at,
        warning=r.warning,
    )


@router.get("/layout", response_model=InvoiceFormLayoutResponse)
async def get_layout(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
):
    return _response(db, current_user)


@router.put("/layout", response_model=InvoiceFormLayoutResponse)
async def put_layout(
    req: InvoiceFormLayoutSave,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_staff)],
):
    save_user_layout(db, current_user, req.layout)
    return _response(db, current_user)


@router.delete("/layout", response_model=InvoiceFormLayoutResponse)
async def reset_layout(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_staff)],
):
    delete_layout(db, user_scope_key(current_user.id))
    return _response(db, current_user)


@router.put("/business-default", response_model=InvoiceFormLayoutResponse)
async def put_business_default(
    req: InvoiceFormLayoutSave,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_admin)],
):
    save_business_layout(db, current_user, req.layout)
    return _response(db, current_user)


@router.delete("/business-default", response_model=InvoiceFormLayoutResponse)
async def remove_business_default(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(require_admin)],
):
    delete_layout(db, BUSINESS_SCOPE_KEY)
    return _response(db, current_user)
