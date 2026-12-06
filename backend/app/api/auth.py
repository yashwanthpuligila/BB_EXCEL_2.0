import uuid
import secrets
import logging
from datetime import datetime, timedelta, timezone
from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, status, Response, Request
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.core.config import settings
from app.core.security import (
    verify_password,
    generate_session_token,
    verify_google_id_token,
    google_client_id_status,
    GoogleTokenError,
)
from app.core.auth import get_current_user, require_admin
from app.models.user import User, UserSession, UserRole, UserStatus, Invitation
from app.schemas.auth import GoogleLoginRequest, LocalLoginRequest, UserResponse, InviteUserRequest

logger = logging.getLogger("bb_exl.auth")

router = APIRouter(prefix="/auth", tags=["Authentication"])

def create_user_session_and_set_cookie(
    response: Response,
    db: Session,
    user: User,
    request: Request,
    remember_me: bool = True
) -> UserSession:
    days = settings.SESSION_EXPIRE_DAYS if remember_me else 1
    expires_at = datetime.now(timezone.utc) + timedelta(days=days)
    
    session_token = generate_session_token()
    session = UserSession(
        user_id=user.id,
        session_token=session_token,
        expires_at=expires_at,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
    )
    db.add(session)
    db.commit()

    # Set secure HttpOnly cookie
    max_age = int(timedelta(days=days).total_seconds())
    response.set_cookie(
        key=settings.SESSION_COOKIE_NAME,
        value=session_token,
        max_age=max_age,
        expires=expires_at,
        path="/",
        httponly=True,
        samesite="lax",
        secure=settings.COOKIE_SECURE,
    )
    return session

@router.get("/config")
def get_auth_config():
    """
    Public runtime authentication configuration (no secrets).
    google_client_id is only returned when it is configured and well formed, so the
    login page never renders a Google button that cannot work.
    """
    client_id, problem = google_client_id_status()
    return {
        "google_client_id": client_id,
        "google_enabled": problem is None,
        "google_config_problem": problem,
    }

_GOOGLE_ERROR_STATUS = {
    "not_configured": status.HTTP_503_SERVICE_UNAVAILABLE,
    "invalid_client_id": status.HTTP_503_SERVICE_UNAVAILABLE,
    "google_unreachable": status.HTTP_503_SERVICE_UNAVAILABLE,
    "expired_token": status.HTTP_401_UNAUTHORIZED,
    "invalid_token": status.HTTP_401_UNAUTHORIZED,
}

@router.post("/google", response_model=UserResponse)
async def google_login(
    req: GoogleLoginRequest,
    response: Response,
    request: Request,
    db: Annotated[Session, Depends(get_db)]
):
    _, problem = google_client_id_status()
    if problem:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Google Sign-In is not configured on this server. Ask the administrator to set a valid "
                "GOOGLE_CLIENT_ID, or sign in with your email and password."
            ),
        )

    # Server-side cryptographic verification of the Google ID token
    try:
        google_data = verify_google_id_token(req.id_token)
    except GoogleTokenError as e:
        raise HTTPException(status_code=_GOOGLE_ERROR_STATUS.get(e.code, 401), detail=e.message)

    google_sub = google_data["sub"]
    email = google_data["email"].lower()
    name = google_data["name"]
    picture = google_data["picture"]
    email_verified = google_data["email_verified"]

    # Accounts are matched only by the stable Google subject ID, or by a Google-verified email.
    if not email_verified:
        logger.warning("[Auth] Google sign-in rejected: email not verified by Google.")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Google account email is not verified. Verify it with Google, then try again.",
        )

    # 1. Returning Google user
    user = db.query(User).filter(User.google_sub == google_sub).first()

    # 2. Link an existing BB_EXL account by verified email
    if not user:
        user = db.query(User).filter(func.lower(User.email) == email).first()
        if user:
            if user.google_sub and user.google_sub != google_sub:
                logger.warning("[Auth] Google sign-in rejected: account already linked to another Google identity.")
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        "This BB_EXL account is already linked to a different Google account. "
                        "Sign in with that Google account or with your email and password."
                    ),
                )
            if user.status != UserStatus.ACTIVE:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Your account has been deactivated. Please contact the administrator.",
                )
            user.google_sub = google_sub
            if picture and not user.picture:
                user.picture = picture
            if email in settings.admin_emails:
                user.role = UserRole.ADMIN
            db.commit()
            logger.info("[Auth] Linked Google identity to existing account (role: %s).", user.role.value)

    # 3. New user: only with a valid invitation or a configured admin email
    if not user:
        now = datetime.now(timezone.utc)
        invitation = db.query(Invitation).filter(
            func.lower(Invitation.email) == email,
            Invitation.status == "PENDING",
        ).first()
        if invitation is not None and _as_utc(invitation.expires_at) <= now:
            invitation.status = "EXPIRED"
            db.commit()
            invitation = None
            expired_invite = True
        else:
            expired_invite = False

        if invitation:
            role = invitation.role
            invitation.status = "ACCEPTED"
            logger.info("[Auth] Provisioning invited user with role %s.", role.value)
        elif email in settings.admin_emails:
            role = UserRole.ADMIN
            logger.info("[Auth] Provisioning configured administrator account.")
        else:
            logger.warning("[Auth] Google sign-in rejected: no account or pending invitation for this email.")
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Your invitation for '{email}' has expired. Ask the administrator to invite you again."
                    if expired_invite else
                    f"Access restricted: '{email}' has not been invited to BB_EXL yet. Ask the administrator to invite this email address."
                ),
            )

        user = User(
            google_sub=google_sub,
            email=email,
            name=name,
            picture=picture,
            role=role,
            status=UserStatus.ACTIVE,
        )
        db.add(user)
        db.commit()
        db.refresh(user)

    if user.status != UserStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been deactivated. Please contact the administrator."
        )

    create_user_session_and_set_cookie(response, db, user, request, req.remember_me)
    return user

def _as_utc(value: datetime) -> datetime:
    """SQLite returns naive datetimes; treat them as UTC for comparisons."""
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)

@router.post("/login", response_model=UserResponse)
async def local_login(
    req: LocalLoginRequest,
    response: Response,
    request: Request,
    db: Annotated[Session, Depends(get_db)]
):
    email = req.username.strip().lower()
    user = db.query(User).filter(User.email == email).first()

    if not user or not user.hashed_password or not verify_password(req.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username/email or password."
        )

    if user.status != UserStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is suspended or pending approval."
        )

    create_user_session_and_set_cookie(response, db, user, request, req.remember_me)
    return user

@router.get("/me", response_model=UserResponse)
async def get_me(current_user: Annotated[User, Depends(get_current_user)]):
    return current_user

@router.post("/logout")
async def logout(
    request: Request,
    response: Response,
    db: Annotated[Session, Depends(get_db)]
):
    session_token = request.cookies.get(settings.SESSION_COOKIE_NAME)
    if session_token:
        db.query(UserSession).filter(UserSession.session_token == session_token).delete()
        db.commit()

    response.delete_cookie(settings.SESSION_COOKIE_NAME, path="/")
    return {"message": "Logged out successfully."}

@router.get("/users", response_model=list[UserResponse])
async def list_users(
    db: Annotated[Session, Depends(get_db)],
    admin_user: Annotated[User, Depends(require_admin)]
):
    return db.query(User).order_by(User.created_at.desc()).all()

@router.post("/invite")
async def invite_user(
    req: InviteUserRequest,
    db: Annotated[Session, Depends(get_db)],
    admin_user: Annotated[User, Depends(require_admin)]
):
    existing = db.query(User).filter(User.email == req.email.lower()).first()
    if existing:
        raise HTTPException(status_code=400, detail="User with this email already exists.")

    email = req.email.lower()
    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(days=7)

    # One invitation per email: re-inviting refreshes it (role, token, 7-day expiry)
    invitation = db.query(Invitation).filter(func.lower(Invitation.email) == email).first()
    if invitation:
        invitation.role = req.role
        invitation.token = token
        invitation.invited_by = admin_user.id
        invitation.status = "PENDING"
        invitation.expires_at = expires_at
        message = f"Invitation renewed for {req.email}"
    else:
        db.add(Invitation(
            email=email,
            role=req.role,
            token=token,
            invited_by=admin_user.id,
            expires_at=expires_at,
        ))
        message = f"Invitation created for {req.email}"
    db.commit()
    return {"message": message, "token": token}
