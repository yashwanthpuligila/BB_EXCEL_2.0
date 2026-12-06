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
import re

from google.auth import exceptions as google_exceptions

logger = logging.getLogger("bb_exl.auth")

GOOGLE_ISSUERS = ("accounts.google.com", "https://accounts.google.com")
# Google OAuth web client IDs always look like "<digits>-<id>.apps.googleusercontent.com".
_GOOGLE_CLIENT_ID_RE = re.compile(r"^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$")
# Tolerate small clock drift on desktop PCs ("Token used too early" / just-expired tokens).
GOOGLE_CLOCK_SKEW_SECONDS = 10


class GoogleTokenError(Exception):
    """A Google ID token was rejected. `code` is stable; `message` is safe to show users."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


def google_client_id_status() -> tuple[str, str | None]:
    """
    Returns (client_id, problem). client_id is "" unless it is configured and well formed;
    problem is None, "not_configured" or "invalid_client_id".
    """
    raw = (settings.GOOGLE_CLIENT_ID or "").strip()
    if not raw:
        return "", "not_configured"
    if not _GOOGLE_CLIENT_ID_RE.match(raw):
        return "", "invalid_client_id"
    return raw, None


def verify_google_id_token(token: str) -> dict:
    """
    Verifies a Google ID token server-side: signature (Google's public certs), expiry,
    audience (must equal our GOOGLE_CLIENT_ID), issuer and required claims.
    Returns sub, email, name, picture and email_verified. Raises GoogleTokenError otherwise.
    """
    if not token or not isinstance(token, str) or len(token) > 8192:
        raise GoogleTokenError("invalid_token", "Google did not return a valid sign-in token. Please try again.")

    client_id, problem = google_client_id_status()
    if problem:
        logger.warning("[Auth] Google token rejected: GOOGLE_CLIENT_ID is %s.", problem.replace("_", " "))
        raise GoogleTokenError(problem, "Google Sign-In is not set up correctly on this server.")

    try:
        id_info = id_token.verify_oauth2_token(
            token, requests.Request(), client_id, clock_skew_in_seconds=GOOGLE_CLOCK_SKEW_SECONDS
        )
    except google_exceptions.TransportError as e:
        logger.warning("[Auth] Could not reach Google to verify sign-in (%s).", type(e).__name__)
        raise GoogleTokenError(
            "google_unreachable",
            "Could not reach Google to verify your sign-in. Check the internet connection and try again.",
        )
    except (ValueError, google_exceptions.GoogleAuthError) as e:
        text = str(e).lower()
        if "expired" in text or "too early" in text:
            logger.info("[Auth] Google token rejected: expired or not yet valid.")
            raise GoogleTokenError(
                "expired_token",
                "Your Google sign-in has expired. Please sign in again. If this keeps happening, check this computer's date and time.",
            )
        logger.warning("[Auth] Google token rejected (%s).", type(e).__name__)
        raise GoogleTokenError("invalid_token", "Google sign-in could not be verified. Please try again.")

    if id_info.get("iss") not in GOOGLE_ISSUERS:
        logger.warning("[Auth] Google token rejected: unexpected issuer.")
        raise GoogleTokenError("invalid_token", "Google sign-in could not be verified. Please try again.")

    sub = id_info.get("sub")
    email = id_info.get("email")
    if not sub or not email:
        logger.warning("[Auth] Google token rejected: missing sub or email claim.")
        raise GoogleTokenError("invalid_token", "Google did not share an email address for this account.")

    # email_verified must be exactly True (Google sends a JSON boolean)
    email_verified = id_info.get("email_verified") is True

    return {
        "sub": str(sub),
        "email": str(email).strip().lower(),
        "name": id_info.get("name") or str(email).split("@")[0],
        "picture": id_info.get("picture"),
        "email_verified": email_verified,
    }
