import secrets
import bcrypt
from google.oauth2 import id_token
from google.auth.transport import requests
from app.core.config import settings

def verify_password(plain_password: str, hashed_password: str) -> bool:
    if not hashed_password:
        return False
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8")[:72],
            hashed_password.encode("utf-8")
        )
    except Exception:
        return False

def get_password_hash(password: str) -> str:
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8")[:72], salt).decode("utf-8")

def generate_session_token() -> str:
    return secrets.token_hex(32)

def verify_google_id_token(token: str) -> dict | None:
    """
    Verifies Google ID Token server-side.
    Returns payload containing sub, email, name, picture if valid.
    """
    try:
        client_id = settings.GOOGLE_CLIENT_ID if settings.GOOGLE_CLIENT_ID else None
        id_info = id_token.verify_oauth2_token(token, requests.Request(), client_id)
        
        if id_info.get("iss") not in ["accounts.google.com", "https://accounts.google.com"]:
            return None
            
        return {
            "sub": id_info["sub"],
            "email": id_info["email"],
            "name": id_info.get("name", id_info["email"]),
            "picture": id_info.get("picture"),
            "email_verified": id_info.get("email_verified", True),
        }
    except Exception as e:
        print(f"Google token verification failed: {e}")
        return None
