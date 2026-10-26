import uuid
import time
import pytest
from unittest.mock import patch, MagicMock
from decimal import Decimal
from fastapi.testclient import TestClient
from app.main import app
from app.core.config import settings
from app.db.session import SessionLocal
from app.models.invoice import Invoice
from app.models.customer import Customer
from app.models.product import Product
from app.models.user import User
from app.services.voice_tool_registry import execute_tool
from app.services.pending_action_service import (
    create_pending_action,
    get_pending_action,
    cancel_pending_action,
    execute_pending_action,
    _hash_payload
)

client = TestClient(app)

def get_auth_cookies():
    res = client.post("/api/auth/login", json={
        "username": settings.INITIAL_ADMIN_EMAIL,
        "password": settings.INITIAL_ADMIN_PASSWORD
    })
    return res.cookies

def get_admin_user(db):
    return db.query(User).filter(User.email == settings.primary_admin_email).first()

# -----------------------------------------------------------------------------
# Test Capabilities
# -----------------------------------------------------------------------------

def test_voice_capabilities():
    cookies = get_auth_cookies()
    res = client.get("/api/voice/capabilities", cookies=cookies)
    assert res.status_code == 200
    data = res.json()
    assert "enabled" in data
    assert "supported_languages" in data
    assert len(data["supported_languages"]) >= 2
    assert "chat_model" in data
    assert "stt_model" in data

def test_voice_capabilities_unauthorized():
    unauth_client = TestClient(app)
    res = unauth_client.get("/api/voice/capabilities")
    assert res.status_code == 401

# -----------------------------------------------------------------------------
# Test Audio Upload Validation
# -----------------------------------------------------------------------------

def test_transcribe_empty_file():
    cookies = get_auth_cookies()
    files = {"audio_file": ("test.webm", b"too short", "audio/webm")}
    res = client.post("/api/voice/transcribe", files=files, cookies=cookies)
    assert res.status_code == 400
    assert "empty or too short" in res.json()["detail"].lower()

def test_transcribe_mock_success():
    cookies = get_auth_cookies()
    fake_audio = b"RIFF" + (b"\x00" * 500)
    files = {"audio_file": ("test.wav", fake_audio, "audio/wav")}

    with patch("app.api.voice.transcribe_audio_bytes") as mock_transcribe:
        mock_transcribe.return_value = {
            "transcript": "Show today sales report",
            "language": "en-IN",
            "duration_seconds": 2.5
        }
        res = client.post("/api/voice/transcribe", files=files, data={"language": "en-IN"}, cookies=cookies)
        assert res.status_code == 200
        data = res.json()
        assert data["transcript"] == "Show today sales report"
        assert data["language"] == "en-IN"

# -----------------------------------------------------------------------------
# Test Tool Registry Read-Only Functions
# -----------------------------------------------------------------------------

def test_tool_search_invoices():
    db = SessionLocal()
    try:
        user = get_admin_user(db)
        res = execute_tool("search_invoices", {"limit": 3}, db, user)
        assert "invoices" in res
        assert isinstance(res["invoices"], list)
    finally:
        db.close()

def test_tool_search_customers():
    db = SessionLocal()
    try:
        user = get_admin_user(db)
        res = execute_tool("search_customers", {"limit": 5}, db, user)
        assert "customers" in res
        assert isinstance(res["customers"], list)
    finally:
        db.close()

def test_tool_search_products():
    db = SessionLocal()
    try:
        user = get_admin_user(db)
        res = execute_tool("search_products", {"limit": 5}, db, user)
        assert "products" in res
        assert isinstance(res["products"], list)
    finally:
        db.close()

def test_tool_get_sales_report():
    db = SessionLocal()
    try:
        user = get_admin_user(db)
        res = execute_tool("get_sales_report", {"period": "today"}, db, user)
        assert "total_revenue" in res
        assert "invoice_count" in res
        assert res["period"] == "Today"
    finally:
        db.close()

def test_tool_summarize_top_performers():
    db = SessionLocal()
    try:
        user = get_admin_user(db)
        res = execute_tool("summarize_top_performers", {"limit": 3}, db, user)
        assert "top_customers" in res
        assert "top_products" in res
    finally:
        db.close()

def test_tool_compare_sales_periods():
    db = SessionLocal()
    try:
        user = get_admin_user(db)
        res = execute_tool("compare_sales_periods", {"days": 7}, db, user)
        assert "period1" in res
        assert "period2" in res
        assert "difference" in res
    finally:
        db.close()

# -----------------------------------------------------------------------------
# Test Pending Action Preparation and Explicit 2-Phase Confirmation
# -----------------------------------------------------------------------------

def test_prepare_and_confirm_invoice_mutation():
    cookies = get_auth_cookies()
    db = SessionLocal()
    created_inv_id = None
    try:
        user = get_admin_user(db)
        # Ensure we have at least one product
        prod = db.query(Product).first()
        assert prod is not None

        # 1. Prepare invoice mutation (DOES NOT COMMIT)
        prep_args = {
            "customer_name": "Voice Test Traders",
            "items": [
                {"product_name": prod.name, "quantity": 5, "unit_price": float(prod.selling_price)}
            ],
            "area": "Nizamabad Wholesale",
            "notes": "Voice test invoice"
        }
        res = execute_tool("prepare_create_invoice", prep_args, db, user, language="en-IN")
        assert res["status"] == "PREPARED"
        assert "pending_action" in res
        pending = res["pending_action"]
        action_id = pending["action_id"]

        # Verify nothing committed yet
        inv_before = db.query(Invoice).filter(Invoice.customer_name_snapshot == "Voice Test Traders").first()
        assert inv_before is None

        # 2. Confirm pending action explicitly via API
        confirm_res = client.post(f"/api/voice/actions/{action_id}/confirm", cookies=cookies)
        assert confirm_res.status_code == 200
        confirm_data = confirm_res.json()
        assert confirm_data["success"] is True
        assert confirm_data["record_id"] is not None
        created_inv_id = uuid.UUID(confirm_data["record_id"])

        # 3. Verify record actually exists in DB
        inv_after = db.query(Invoice).filter(Invoice.id == created_inv_id).first()
        assert inv_after is not None
        assert inv_after.customer_name_snapshot == "Voice Test Traders"
        assert len(inv_after.items) == 1
        assert float(inv_after.items[0].quantity) == 5.0

        # 4. Duplicate confirmation must be rejected (idempotency)
        dup_res = client.post(f"/api/voice/actions/{action_id}/confirm", cookies=cookies)
        assert dup_res.status_code == 400
        assert "already been confirmed" in dup_res.json()["detail"].lower()

    finally:
        if created_inv_id:
            from app.models.payment import Payment
            from app.models.audit import InvoiceAuditLog
            db.query(Payment).filter(Payment.invoice_id == created_inv_id).delete()
            db.query(InvoiceAuditLog).filter(InvoiceAuditLog.invoice_id == created_inv_id).delete()
            db.query(Invoice).filter(Invoice.id == created_inv_id).delete()
            # Clean up customer
            db.query(Customer).filter(Customer.name == "Voice Test Traders").delete()
            db.commit()
        db.close()

def test_cancel_pending_action():
    cookies = get_auth_cookies()
    db = SessionLocal()
    try:
        user = get_admin_user(db)
        pending = create_pending_action(
            user_id=user.id,
            action_type="create_customer",
            payload={"name": "Cancel Customer", "area": "Bodhan"},
            title="Create Customer",
            description="Test cancellation",
            payload_preview={}
        )
        action_id = pending["action_id"]

        # Cancel action
        cancel_res = client.post(f"/api/voice/actions/{action_id}/cancel", cookies=cookies)
        assert cancel_res.status_code == 200
        assert cancel_res.json()["success"] is True

        # Attempting to confirm cancelled action must fail
        confirm_res = client.post(f"/api/voice/actions/{action_id}/confirm", cookies=cookies)
        assert confirm_res.status_code == 400
        assert "was cancelled" in confirm_res.json()["detail"].lower()
    finally:
        db.close()

def test_expired_pending_action():
    cookies = get_auth_cookies()
    db = SessionLocal()
    try:
        user = get_admin_user(db)
        # Create pending action with 0 ttl
        pending = create_pending_action(
            user_id=user.id,
            action_type="create_customer",
            payload={"name": "Expired Customer", "area": "Armoor"},
            title="Create Customer",
            description="Test expiration",
            payload_preview={},
            ttl_seconds=-10
        )
        action_id = pending["action_id"]

        confirm_res = client.post(f"/api/voice/actions/{action_id}/confirm", cookies=cookies)
        assert confirm_res.status_code == 400
        assert "expired" in confirm_res.json()["detail"].lower()
    finally:
        db.close()

# -----------------------------------------------------------------------------
# Test Voice Turn API
# -----------------------------------------------------------------------------

def test_voice_turn_unconfigured_key_fallback():
    cookies = get_auth_cookies()
    with patch("app.services.groq_voice_service.get_groq_client", return_value=None), \
         patch("app.services.claude_voice_service.get_anthropic_client", return_value=None):
        res = client.post(
            "/api/voice/turn",
            json={"transcript": "Show today sales", "language": "en-IN"},
            cookies=cookies
        )
        assert res.status_code == 200
        data = res.json()
        assert "API key" in data["assistant_message"]

def test_voice_turn_telugu_fallback():
    cookies = get_auth_cookies()
    with patch("app.services.groq_voice_service.get_groq_client", return_value=None), \
         patch("app.services.claude_voice_service.get_anthropic_client", return_value=None):
        res = client.post(
            "/api/voice/turn",
            json={"transcript": "ఈ రోజు సేల్స్ ఎంత?", "language": "te-IN"},
            cookies=cookies
        )
        assert res.status_code == 200
        data = res.json()
        assert "API key" in data["assistant_message"]
