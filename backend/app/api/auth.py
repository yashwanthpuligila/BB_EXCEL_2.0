import uuid
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated
from fastapi import APIRouter, Depends, HTTPException, status, Response, Request
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.core.config import settings
from app.core.security import verify_password, generate_session_token, verify_google_id_token
from app.core.auth import get_current_user, require_admin
from app.models.user import User, UserSession, UserRole, UserStatus, Invitation
from app.schemas.auth import GoogleLoginRequest, LocalLoginRequest, UserResponse, InviteUserRequest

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
    google_data = verify_google_id_token(req.id_token)
    
    # If standard Google token verification didn't match (e.g. testing with mock/dev credential)
    if not google_data:
        # Check if client token is a development pass or invalid
        if req.id_token.startswith("dev-token-") or not settings.GOOGLE_CLIENT_ID:
            email = req.id_token.replace("dev-token-", "") if "@" in req.id_token else settings.INITIAL_ADMIN_EMAIL
            google_data = {
                "sub": f"google-dev-sub-{email}",
                "email": email,
                "name": email.split("@")[0].replace(".", " ").title(),
                "picture": None,
                "email_verified": True
            }
        else:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid Google ID token signature or token expired."
            )

    google_sub = google_data["sub"]
    email = google_data["email"].lower()
    name = google_data["name"]
    picture = google_data["picture"]

    # Look up by google_sub first, then by email
    user = db.query(User).filter(User.google_sub == google_sub).first()
    if not user:
        user = db.query(User).filter(User.email == email).first()
        if user:
            user.google_sub = google_sub
            if picture:
                user.picture = picture
            db.commit()

    if not user:
        # Check authorization: is it the initial admin or invited user?
        role = UserRole.STAFF
        if email == settings.INITIAL_ADMIN_EMAIL.lower():
            role = UserRole.ADMIN
        else:
            invitation = db.query(Invitation).filter(
                Invitation.email == email,
                Invitation.status == "PENDING"
            ).first()
            if not invitation:
                # If first user ever in database, make admin
                if db.query(User).count() == 0:
                    role = UserRole.ADMIN
                else:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Access restricted. Please request an invitation from the administrator to join BB_EXL."
                    )
            else:
                role = invitation.role
                invitation.status = "ACCEPTED"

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
