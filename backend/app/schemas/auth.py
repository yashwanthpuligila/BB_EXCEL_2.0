import uuid
from datetime import datetime
from pydantic import BaseModel, EmailStr
from app.models.user import UserRole, UserStatus

class GoogleLoginRequest(BaseModel):
    id_token: str
    remember_me: bool = True

class LocalLoginRequest(BaseModel):
    username: str
    password: str
    remember_me: bool = True

class UserResponse(BaseModel):
    id: uuid.UUID
    email: str
    name: str
    picture: str | None = None
    role: UserRole
    status: UserStatus
    created_at: datetime

    class Config:
        from_attributes = True

class InviteUserRequest(BaseModel):
    email: EmailStr
    role: UserRole = UserRole.STAFF
