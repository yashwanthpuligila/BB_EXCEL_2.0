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
from app.core.security import verify_password, generate_session_token, verify_google_id_token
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
        secure=False, # Set to True when running behind HTTPS in production
    )
    return session

@router.get("/config")
def get_auth_config():
    """
    Public runtime authentication configuration.
    Returns configured Google Client ID to allow runtime configuration
    without frontend asset recompilation.
    """
    return {
        "google_client_id": settings.GOOGLE_CLIENT_ID or ""
    }

@router.post("/google", response_model=UserResponse)
async def google_login(
    req: GoogleLoginRequest,
    response: Response,
    request: Request,
    db: Annotated[Session, Depends(get_db)]
):
    # Verify that Google OAuth is configured on this server
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google Sign-In is not configured on this server. Please configure GOOGLE_CLIENT_ID in the application environment."
        )

    # Server-side cryptographic verification of Google ID token
    google_data = verify_google_id_token(req.id_token)
    if not google_data:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Google ID token signature, audience mismatch, or token expired."
        )

    google_sub = google_data["sub"]
    email = google_data["email"].lower()
    name = google_data["name"]
    picture = google_data["picture"]
    email_verified = google_data["email_verified"]

    logger.info(f"[Auth Access Control] Authenticated Google identity: email='{email}', verified={email_verified}")

    # 1. Look up by google_sub first (returning verified Google user)
    user = db.query(User).filter(User.google_sub == google_sub).first()
    
    # 2. If not found by google_sub, link existing user by email ONLY if email is verified
    if not user:
        if not email_verified:
            logger.warning(f"[Auth Access Control] Rejection: Google account email '{email}' is not verified.")
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Google account email is not verified. Unverified accounts cannot be linked."
            )
        user = db.query(User).filter(func.lower(User.email) == email).first()
        if user:
            user.google_sub = google_sub
            if picture and not user.picture:
                user.picture = picture
            if email in settings.admin_emails:
                user.role = UserRole.ADMIN
            db.commit()
            logger.info(f"[Auth Access Control] Linked google_sub to existing account '{email}' (role: {user.role}).")

    # 3. If user does not exist yet, provision only if invited or in admin_emails
    if not user:
        if not email_verified:
            logger.warning(f"[Auth Access Control] Rejection: Google account email '{email}' is not verified.")
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Google account email is not verified."
            )

        # Check for explicit admin invitation
        invitation = db.query(Invitation).filter(
            func.lower(Invitation.email) == email,
            Invitation.status == "PENDING"
        ).first()

        if invitation:
            role = invitation.role
            invitation.status = "ACCEPTED"
            logger.info(f"[Auth Access Control] Provisioning invited user '{email}' with role: {role}.")
        elif email in settings.admin_emails:
            # Designated initial admin email from environment configuration
            role = UserRole.ADMIN
            logger.info(f"[Auth Access Control] Provisioning initial administrator '{email}' with role: ADMIN.")
        else:
            # Rule 8: Do not grant administrator access automatically to arbitrary Google accounts
            logger.warning(
                f"[Auth Access Control] Access denied for '{email}'. "
                f"Account is not in configured admin emails ({settings.admin_emails}) and has no pending invitation."
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Access restricted for '{email}'. Please request an invitation from the administrator to join BB_EXL, "
                    f"or add this email to INITIAL_ADMIN_EMAIL in %LOCALAPPDATA%\\BB_EXL\\.env."
                )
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

    token = secrets.token_urlsafe(32)
    invitation = Invitation(
        email=req.email.lower(),
        role=req.role,
        token=token,
        invited_by=admin_user.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=7)
    )
    db.add(invitation)
    db.commit()
    return {"message": f"Invitation created for {req.email}", "token": token}
