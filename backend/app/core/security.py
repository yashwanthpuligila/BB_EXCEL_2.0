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

import logging

logger = logging.getLogger("bb_exl.auth")

def verify_google_id_token(token: str) -> dict | None:
    """
    Verifies Google ID Token server-side using Google's official cryptography libraries.
    Validates token signature, audience, issuer, expiration, and required claims.
    Returns payload containing sub, email, name, picture, and email_verified.
    """
    if not token or not isinstance(token, str):
        logger.warning("[Auth Diagnostics] Token verification rejected: Empty or non-string token provided.")
        return None

    client_id = settings.GOOGLE_CLIENT_ID if settings.GOOGLE_CLIENT_ID else None
    if not client_id:
        logger.warning("[Auth Diagnostics] Token verification rejected: GOOGLE_CLIENT_ID is not configured on the backend.")
        return None

    try:
        # Validates signature using Google's live public certs, expiry (exp), issue time (iat), and audience (aud)
        id_info = id_token.verify_oauth2_token(token, requests.Request(), client_id)
        
        # Validate issuer claim
        iss = id_info.get("iss")
        if iss not in ["accounts.google.com", "https://accounts.google.com"]:
            logger.warning(f"[Auth Diagnostics] Token verification rejected: Invalid token issuer '{iss}'.")
            return None
            
        # Validate required identity claims
        sub = id_info.get("sub")
        email = id_info.get("email")
        if not sub or not email:
            logger.warning("[Auth Diagnostics] Token verification rejected: Missing required 'sub' or 'email' claims.")
            return None

        # email_verified MUST be strictly boolean from Google
        email_verified = bool(id_info.get("email_verified", False))

        return {
            "sub": str(sub),
            "email": str(email).lower(),
            "name": id_info.get("name", str(email).split("@")[0]),
            "picture": id_info.get("picture"),
            "email_verified": email_verified,
        }
    except Exception as e:
        logger.warning(f"[Auth Diagnostics] Google token verification failed ({type(e).__name__}): {e}")
        return None
