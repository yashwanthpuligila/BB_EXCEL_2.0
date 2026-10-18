from datetime import datetime, timezone
from typing import Annotated
from fastapi import Depends, HTTPException, status, Request
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.core.config import settings
from app.models.user import User, UserSession, UserRole, UserStatus

async def get_current_user_optional(
    request: Request,
    db: Annotated[Session, Depends(get_db)]
) -> User | None:
    session_token = request.cookies.get(settings.SESSION_COOKIE_NAME)
    
    if not session_token:
        # Check Authorization header as fallback
        auth_header = request.headers.get("Authorization")
        if auth_header and auth_header.startswith("Bearer "):
            session_token = auth_header[len("Bearer "):].strip()

    if not session_token:
        return None

    # Find active session
    session = db.query(UserSession).filter(
        UserSession.session_token == session_token,
        UserSession.expires_at > datetime.now(timezone.utc)
    ).first()

    if not session:
        return None

    user = db.query(User).filter(User.id == session.user_id).first()
    if not user or user.status != UserStatus.ACTIVE:
        return None

    return user

async def get_current_user(
    user: Annotated[User | None, Depends(get_current_user_optional)]
) -> User:
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated. Please sign in to access BB_EXL.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user

def require_role(allowed_roles: list[UserRole]):
    def role_checker(current_user: Annotated[User, Depends(get_current_user)]) -> User:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access forbidden. Role required: {[r.value for r in allowed_roles]}, but user has role: {current_user.role.value}"
            )
        return current_user
    return role_checker

require_admin = require_role([UserRole.ADMIN])
require_staff = require_role([UserRole.ADMIN, UserRole.STAFF])
require_viewer = require_role([UserRole.ADMIN, UserRole.STAFF, UserRole.VIEWER])
