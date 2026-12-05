import pytest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from fastapi.testclient import TestClient
from app.main import app
from app.core.config import settings
from app.db.session import SessionLocal
from app.models.user import User, UserSession, UserRole, UserStatus, Invitation

client = TestClient(app)

def test_coop_header_present():
    """Verify Cross-Origin-Opener-Policy allows Google OAuth popups."""
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.headers.get("Cross-Origin-Opener-Policy") == "same-origin-allow-popups"

def test_auth_config_endpoint():
    """Verify public runtime auth config returns google_client_id without exposing secrets."""
    res = client.get("/api/auth/config")
    assert res.status_code == 200
    data = res.json()
    assert "google_client_id" in data
    assert "google_client_secret" not in data
    assert "GOOGLE_CLIENT_SECRET" not in data

def test_google_login_unconfigured_error():
    """When GOOGLE_CLIENT_ID is unset, /api/auth/google must return 503 Service Unavailable."""
    with patch.object(settings, "GOOGLE_CLIENT_ID", ""):
        res = client.post("/api/auth/google", json={"id_token": "some_token"})
        assert res.status_code == 503
        assert "not configured" in res.json()["detail"].lower()

def test_google_login_invalid_token():
    """Invalid Google tokens must return 401 Unauthorized."""
    with patch.object(settings, "GOOGLE_CLIENT_ID", "123456789-test.apps.googleusercontent.com"):
        res = client.post("/api/auth/google", json={"id_token": "invalid.bogus.jwt"})
        assert res.status_code == 401
        assert "invalid" in res.json()["detail"].lower()

def test_google_login_unverified_email_rejected():
    """Google accounts with unverified emails must be rejected with 400 Bad Request."""
    mock_payload = {
        "sub": "mock-sub-unverified-123",
        "email": "unverified@example.com",
        "name": "Unverified User",
        "picture": None,
        "email_verified": False,
    }
    with patch.object(settings, "GOOGLE_CLIENT_ID", "123456789-test.apps.googleusercontent.com"):
        with patch("app.api.auth.verify_google_id_token", return_value=mock_payload):
            res = client.post("/api/auth/google", json={"id_token": "mock_valid_token"})
            assert res.status_code == 400
            assert "not verified" in res.json()["detail"].lower()

def test_google_login_uninvited_user_rejected():
    """Unknown Google accounts without an admin invitation must be rejected with 403 Forbidden."""
    mock_payload = {
        "sub": "mock-sub-uninvited-999",
        "email": "stranger_random_user@example.com",
        "name": "Random Stranger",
        "picture": None,
        "email_verified": True,
    }
    with patch.object(settings, "GOOGLE_CLIENT_ID", "123456789-test.apps.googleusercontent.com"):
        with patch("app.api.auth.verify_google_id_token", return_value=mock_payload):
            res = client.post("/api/auth/google", json={"id_token": "mock_valid_token"})
            assert res.status_code == 403
            assert "access restricted" in res.json()["detail"].lower()

def test_google_login_admin_provisioning_and_session():
    """Designated initial admin can log in via Google, receiving active session and cookie."""
    admin_email = "admin@srilaxmigayatritraders.com"
    mock_payload = {
        "sub": "google-admin-sub-001",
        "email": admin_email,
        "name": "Sri Laxmi Gayatri (Admin)",
        "picture": "https://lh3.googleusercontent.com/photo.jpg",
        "email_verified": True,
    }
    with patch.object(settings, "GOOGLE_CLIENT_ID", "123456789-test.apps.googleusercontent.com"):
        with patch("app.api.auth.verify_google_id_token", return_value=mock_payload):
            res = client.post("/api/auth/google", json={"id_token": "mock_valid_admin_token", "remember_me": True})
            assert res.status_code == 200
            data = res.json()
            assert data["email"] == admin_email
            assert data["role"] == "ADMIN"
            assert settings.SESSION_COOKIE_NAME in res.cookies

            # Verify session works with /api/auth/me
            session_cookie = res.cookies[settings.SESSION_COOKIE_NAME]
            me_res = client.get("/api/auth/me", cookies={settings.SESSION_COOKIE_NAME: session_cookie})
            assert me_res.status_code == 200
            assert me_res.json()["email"] == admin_email

def test_google_login_yashwanth_admin_provisioning():
    """Configured owner Google account (yashwanthpuligila548@gmail.com) logs in with role ADMIN."""
    yashwanth_email = "yashwanthpuligila548@gmail.com"
    mock_payload = {
        "sub": "google-yashwanth-sub-888",
        "email": yashwanth_email,
        "name": "Yashwanth Puligila",
        "picture": "https://lh3.googleusercontent.com/yashwanth.jpg",
        "email_verified": True,
    }
    with patch.object(settings, "GOOGLE_CLIENT_ID", "123456789-test.apps.googleusercontent.com"), \
         patch.object(settings, "GOOGLE_ADMIN_EMAIL", yashwanth_email):
        with patch("app.api.auth.verify_google_id_token", return_value=mock_payload):
            res = client.post("/api/auth/google", json={"id_token": "mock_valid_yashwanth_token", "remember_me": True})
            assert res.status_code == 200
            data = res.json()
            assert data["email"] == yashwanth_email
            assert data["role"] == "ADMIN"
            assert settings.SESSION_COOKIE_NAME in res.cookies

def test_google_login_invited_staff():
    """An invited user can sign in via Google and receive the designated role."""
    db = SessionLocal()
    invited_email = "staff_invited_test@srilaxmigayatritraders.com"
    try:
        # Clean up any leftover user/invitation
        db.query(User).filter(User.email == invited_email).delete()
        db.query(Invitation).filter(Invitation.email == invited_email).delete()
        db.commit()

        # Create invitation
        inv = Invitation(
            email=invited_email,
            role=UserRole.STAFF,
            token="test-invite-token-12345",
            status="PENDING",
            expires_at=datetime.now(timezone.utc) + timedelta(days=7)
        )
        db.add(inv)
        db.commit()

        mock_payload = {
            "sub": "google-staff-sub-777",
            "email": invited_email,
            "name": "Staff Member",
            "picture": None,
            "email_verified": True,
        }

        with patch.object(settings, "GOOGLE_CLIENT_ID", "123456789-test.apps.googleusercontent.com"):
            with patch("app.api.auth.verify_google_id_token", return_value=mock_payload):
                res = client.post("/api/auth/google", json={"id_token": "mock_staff_token"})
                assert res.status_code == 200
                data = res.json()
                assert data["email"] == invited_email
                assert data["role"] == "STAFF"
                assert settings.SESSION_COOKIE_NAME in res.cookies

        # Verify invitation was marked ACCEPTED
        db.expire_all()
        check_inv = db.query(Invitation).filter(Invitation.email == invited_email).first()
        assert check_inv.status == "ACCEPTED"
    finally:
        # Cleanup
        db.query(User).filter(User.email == invited_email).delete()
        db.query(Invitation).filter(Invitation.email == invited_email).delete()
        db.commit()
        db.close()

def test_local_login_and_logout_preserved():
    """Verify local email/password login and logout remain 100% operational."""
    # 1. Login
    login_res = client.post("/api/auth/login", json={
        "username": settings.INITIAL_ADMIN_EMAIL,
        "password": settings.INITIAL_ADMIN_PASSWORD,
        "remember_me": True
    })
    assert login_res.status_code == 200
    assert settings.SESSION_COOKIE_NAME in login_res.cookies
    cookie = login_res.cookies[settings.SESSION_COOKIE_NAME]

    # 2. Authenticated /me
    me_res = client.get("/api/auth/me", cookies={settings.SESSION_COOKIE_NAME: cookie})
    assert me_res.status_code == 200
    assert me_res.json()["email"] == settings.INITIAL_ADMIN_EMAIL.lower()

    # 3. Logout
    logout_res = client.post("/api/auth/logout", cookies={settings.SESSION_COOKIE_NAME: cookie})
    assert logout_res.status_code == 200

    # 4. /me after logout must be 401
    me_after = client.get("/api/auth/me", cookies={settings.SESSION_COOKIE_NAME: cookie})
    assert me_after.status_code == 401
