import uuid
import time
import json
import hashlib
import threading
from typing import Dict, Any, Optional
from decimal import Decimal
from sqlalchemy.orm import Session
from fastapi import HTTPException, status

from app.models.user import User, UserRole
from app.models.invoice import Invoice, InvoiceItem, InvoiceType, InvoiceStatus
from app.models.customer import Customer
from app.models.product import Product
from app.models.settings import BusinessSettings
from app.models.audit import InvoiceAuditLog
from app.services.invoice_service import (
    generate_invoice_number,
    generate_customer_code,
    calculate_invoice_totals,
    log_invoice_action,
    quantize_amount
)
from app.schemas.invoice import InvoiceItemCreate

# Thread-safe in-memory store for pending actions with expiry
_pending_actions_lock = threading.Lock()
_pending_actions: Dict[str, Dict[str, Any]] = {}

def _hash_payload(payload: Dict[str, Any]) -> str:
    """Generate SHA-256 integrity hash of canonical payload representation."""
    def serialize_obj(obj):
        if isinstance(obj, Decimal):
            return str(obj)
        if isinstance(obj, uuid.UUID):
            return str(obj)
        return str(obj)
    
    canonical_json = json.dumps(payload, sort_keys=True, default=serialize_obj)
    return hashlib.sha256(canonical_json.encode("utf-8")).hexdigest()

def create_pending_action(
    user_id: uuid.UUID,
    action_type: str,
    payload: Dict[str, Any],
    title: str,
    description: str,
    payload_preview: Dict[str, Any],
    ttl_seconds: int = 300
) -> Dict[str, Any]:
    """
    Registers a pending mutation action requiring explicit confirmation.
    Payload is sealed with a SHA-256 integrity hash.
    """
    action_id = str(uuid.uuid4())
    now = time.time()
    expires_at = now + ttl_seconds
    payload_hash = _hash_payload(payload)

    action_record = {
        "action_id": action_id,
        "user_id": str(user_id),
        "action_type": action_type,
        "payload": payload,
        "payload_hash": payload_hash,
        "title": title,
        "description": description,
        "payload_preview": payload_preview,
        "status": "PENDING",
        "created_at": now,
        "expires_at": expires_at,
    }

    with _pending_actions_lock:
        # Clean up expired actions
        expired_keys = [k for k, v in _pending_actions.items() if v["expires_at"] < now]
        for k in expired_keys:
            del _pending_actions[k]
        
        _pending_actions[action_id] = action_record

    return {
        "action_id": action_id,
        "action_type": action_type,
        "title": title,
        "description": description,
        "expires_at": expires_at,
        "payload_preview": payload_preview,
        "status": "PENDING"
    }

def get_pending_action(action_id: str) -> Optional[Dict[str, Any]]:
    """Retrieve action record and check expiry."""
    now = time.time()
    with _pending_actions_lock:
        action = _pending_actions.get(action_id)
        if not action:
            return None
        if action["expires_at"] < now and action["status"] == "PENDING":
            action["status"] = "EXPIRED"
        return dict(action)

def cancel_pending_action(action_id: str, user_id: uuid.UUID) -> Dict[str, Any]:
    """Explicitly cancels a pending action."""
    with _pending_actions_lock:
        action = _pending_actions.get(action_id)
        if not action:
            raise HTTPException(status_code=404, detail="Pending action not found or already expired.")
        
        if action["user_id"] != str(user_id):
            raise HTTPException(status_code=403, detail="Unauthorized: Action does not belong to the current user.")
        
        if action["status"] == "CONFIRMED":
            raise HTTPException(status_code=400, detail="Action has already been executed.")
        
        action["status"] = "CANCELLED"
        return {"success": True, "action_id": action_id, "message": "Action cancelled successfully."}

def execute_pending_action(action_id: str, user: User, db: Session) -> Dict[str, Any]:
    """
    Validates, re-verifies integrity, and commits the pending mutation within a database transaction.
    Enforces idempotency and logs to audit.
    """
    now = time.time()
    with _pending_actions_lock:
        action = _pending_actions.get(action_id)
        if not action:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Pending action not found or has expired. Please request the action again."
            )

        if action["user_id"] != str(user.id):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Unauthorized: You cannot confirm an action created by another user."
            )

        # Voice actions create or change records, so they need the same role as the REST routes.
        if user.role not in (UserRole.ADMIN, UserRole.STAFF):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your account has read-only access. Ask an administrator or staff member to make this change."
            )

        if action["status"] == "CONFIRMED":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This action has already been confirmed and executed."
            )

        if action["status"] == "CANCELLED":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This action was cancelled."
            )

        if action["expires_at"] < now:
            action["status"] = "EXPIRED"
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This pending action has expired. Please speak or submit the request again."
            )

        # Integrity check
        current_hash = _hash_payload(action["payload"])
        if current_hash != action["payload_hash"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Action payload integrity check failed. The prepared details were modified."
            )

        action_type = action["action_type"]
        payload = action["payload"]

        # Mark confirmed in memory lock to prevent duplicate concurrent executions
        action["status"] = "CONFIRMED"

    # Execute inside DB transaction
    try:
        if action_type == "create_invoice":
            result = _execute_create_invoice(payload, user, db)
        elif action_type == "create_customer":
            result = _execute_create_customer(payload, user, db)
        elif action_type == "update_customer":
            result = _execute_update_customer(payload, user, db)
        elif action_type == "create_product":
            result = _execute_create_product(payload, user, db)
        elif action_type == "update_product":
            result = _execute_update_product(payload, user, db)
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported action type: {action_type}"
            )
        
        return result
    except Exception as e:
        # Revert status in case of DB failure so it's not falsely marked confirmed
        with _pending_actions_lock:
            if action_id in _pending_actions:
                _pending_actions[action_id]["status"] = "FAILED"
        db.rollback()
        raise e

def _execute_create_invoice(payload: Dict[str, Any], user: User, db: Session) -> Dict[str, Any]:
    """Execute invoice creation with server-side recalculation and audit logging."""
    customer_id_str = payload.get("customer_id")
    shop_name = payload.get("shop_name")
    area = payload.get("area", "Wholesale")
    items_data = payload.get("items", [])
    notes = payload.get("notes")
    extra_charges = Decimal(str(payload.get("extra_charges", "0.00")))

    # Resolve customer
    customer = None
    if customer_id_str:
        try:
            cid = uuid.UUID(customer_id_str)
            customer = db.query(Customer).filter(Customer.id == cid).first()
        except ValueError:
            pass

    if not customer and shop_name:
        customer = db.query(Customer).filter(Customer.name.ilike(shop_name.strip())).first()
        if not customer:
            code = generate_customer_code(db)
            customer = Customer(
                customer_code=code,
                name=shop_name.strip(),
                business_name=shop_name.strip(),
                area=area.strip() if area else "Wholesale",
                billing_address=f"Location: {area}",
                shipping_address=f"Location: {area}",
                state="Telangana",
                state_code="36"
            )
            db.add(customer)
            db.flush()

    if not customer:
        raise HTTPException(status_code=400, detail="Customer could not be resolved.")

    # Re-validate products and prices
    validated_items: list[InvoiceItemCreate] = []
    for it in items_data:
        p_id = it.get("product_id")
        p_name = it.get("product_name")
        p_sku = it.get("sku")
        qty = Decimal(str(it.get("quantity", "1")))
        price = Decimal(str(it.get("unit_price", "0")))
        disc = Decimal(str(it.get("discount", "0.00")))

        if p_id:
            try:
                prod = db.query(Product).filter(Product.id == uuid.UUID(p_id)).first()
                if prod:
                    p_name = prod.name
                    p_sku = prod.sku
                    if price <= Decimal("0.00"):
                        price = prod.selling_price
            except Exception:
                pass

        if not p_name:
            raise HTTPException(status_code=400, detail="Item missing product name.")

        validated_items.append(InvoiceItemCreate(
            product_id=uuid.UUID(p_id) if p_id else None,
            product_name=p_name,
            sku=p_sku,
            quantity=qty,
            unit_price=price,
            discount=disc
        ))

    business = db.query(BusinessSettings).filter(BusinessSettings.id == 1).first()
    if not business:
        business = BusinessSettings(id=1)
        db.add(business)
        db.flush()

    # Recalculate totals on server
    calc = calculate_invoice_totals(
        customer=customer,
        business=business,
        items_data=validated_items,
        extra_charges=extra_charges
    )

    inv_num = generate_invoice_number(db, prefix=business.invoice_prefix or "INV")

    invoice = Invoice(
        invoice_number=inv_num,
        invoice_date=date_from_payload(payload.get("invoice_date")),
        invoice_type=InvoiceType.CURRENT,
        status=InvoiceStatus.ISSUED,
        customer_id=customer.id,
        customer_name_snapshot=customer.name,
        customer_area_snapshot=customer.area,
        customer_phone_snapshot=customer.phone,
        customer_gstin_snapshot=customer.gstin,
        customer_address_snapshot=customer.billing_address,
        subtotal=calc["subtotal"],
        discount_amount=Decimal("0.00"),
        taxable_value=calc["taxable_value"],
        cgst_amount=Decimal("0.00"),
        sgst_amount=Decimal("0.00"),
        igst_amount=Decimal("0.00"),
        total_tax=Decimal("0.00"),
        extra_charges=calc["extra_charges"],
        extra_charges_description=payload.get("extra_charges_description"),
        grand_total=calc["grand_total"],
        amount_paid=Decimal("0.00"),
        balance_due=calc["grand_total"],
        notes=notes,
        created_by=user.id
    )
    db.add(invoice)
    db.flush()

    for item_data in calc["items"]:
        item_obj = InvoiceItem(
            invoice_id=invoice.id,
            product_id=item_data["product_id"],
            product_name_snapshot=item_data["product_name_snapshot"],
            sku_snapshot=item_data["sku_snapshot"],
            quantity=item_data["quantity"],
            unit_price=item_data["unit_price"],
            discount=item_data["discount"],
            taxable_value=item_data["taxable_value"],
            cgst_rate=Decimal("0.00"),
            cgst_amount=Decimal("0.00"),
            sgst_rate=Decimal("0.00"),
            sgst_amount=Decimal("0.00"),
            igst_rate=Decimal("0.00"),
            igst_amount=Decimal("0.00"),
            line_total=item_data["line_total"]
        )
        db.add(item_obj)

    log_invoice_action(
        db,
        invoice.id,
        "CREATED_VIA_VOICE_AGENT",
        user.id,
        {"invoice_number": inv_num, "grand_total": str(calc["grand_total"])}
    )

    db.commit()
    db.refresh(invoice)

    return {
        "success": True,
        "action_id": payload.get("action_id", ""),
        "action_type": "create_invoice",
        "message": f"Invoice {inv_num} created successfully for {customer.name} (Total: ₹{calc['grand_total']:,}).",
        "record_id": str(invoice.id),
        "record_data": {
            "invoice_number": inv_num,
            "customer_name": customer.name,
            "grand_total": float(calc["grand_total"]),
            "items_count": len(calc["items"])
        }
    }

def _execute_create_customer(payload: Dict[str, Any], user: User, db: Session) -> Dict[str, Any]:
    name = payload.get("name", "").strip()
    business_name = payload.get("business_name", name).strip()
    phone = payload.get("phone")
    area = payload.get("area", "Wholesale").strip()
    gstin = payload.get("gstin")

    if not name:
        raise HTTPException(status_code=400, detail="Customer name is required.")

    code = generate_customer_code(db)
    cust = Customer(
        customer_code=code,
        name=name,
        business_name=business_name or name,
        phone=phone,
        area=area or "Wholesale",
        gstin=gstin,
        billing_address=payload.get("billing_address") or f"Location: {area}",
        shipping_address=payload.get("shipping_address") or f"Location: {area}",
        state="Telangana",
        state_code="36"
    )
    db.add(cust)
    db.commit()
    db.refresh(cust)

    return {
        "success": True,
        "action_id": payload.get("action_id", ""),
        "action_type": "create_customer",
        "message": f"Customer '{cust.name}' ({cust.customer_code}) created successfully.",
        "record_id": str(cust.id),
        "record_data": {
            "customer_code": cust.customer_code,
            "name": cust.name,
            "area": cust.area,
            "phone": cust.phone
        }
    }

def _execute_update_customer(payload: Dict[str, Any], user: User, db: Session) -> Dict[str, Any]:
    customer_id = payload.get("customer_id")
    cust = db.query(Customer).filter(Customer.id == uuid.UUID(customer_id)).first()
    if not cust:
        raise HTTPException(status_code=404, detail="Customer not found.")

    if "name" in payload and payload["name"]:
        cust.name = payload["name"].strip()
    if "phone" in payload:
        cust.phone = payload["phone"]
    if "area" in payload and payload["area"]:
        cust.area = payload["area"].strip()
    if "gstin" in payload:
        cust.gstin = payload["gstin"]

    db.commit()
    db.refresh(cust)

    return {
        "success": True,
        "action_id": payload.get("action_id", ""),
        "action_type": "update_customer",
        "message": f"Customer '{cust.name}' updated successfully.",
        "record_id": str(cust.id),
        "record_data": {
            "customer_code": cust.customer_code,
            "name": cust.name,
            "area": cust.area,
            "phone": cust.phone
        }
    }

def _execute_create_product(payload: Dict[str, Any], user: User, db: Session) -> Dict[str, Any]:
    name = payload.get("name", "").strip()
    sku = payload.get("sku", "").strip()
    price = Decimal(str(payload.get("selling_price", "0.00")))
    unit = payload.get("unit", "pcs").strip()
    description = payload.get("description")

    if not name:
        raise HTTPException(status_code=400, detail="Product name is required.")

    if not sku:
        # Auto-generate unique SKU
        count = db.query(Product).count() + 1
        sku = f"SKU-{str(count).zfill(4)}"

    prod = Product(
        name=name,
        sku=sku,
        selling_price=quantize_amount(price),
        unit=unit,
        description=description,
        tax_rate=Decimal("0.00")
    )
    db.add(prod)
    db.commit()
    db.refresh(prod)

    return {
        "success": True,
        "action_id": payload.get("action_id", ""),
        "action_type": "create_product",
        "message": f"Product '{prod.name}' (SKU: {prod.sku}) created at ₹{prod.selling_price}.",
        "record_id": str(prod.id),
        "record_data": {
            "sku": prod.sku,
            "name": prod.name,
            "selling_price": float(prod.selling_price),
            "unit": prod.unit
        }
    }

def _execute_update_product(payload: Dict[str, Any], user: User, db: Session) -> Dict[str, Any]:
    product_id = payload.get("product_id")
    prod = db.query(Product).filter(Product.id == uuid.UUID(product_id)).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found.")

    if "name" in payload and payload["name"]:
        prod.name = payload["name"].strip()
    if "selling_price" in payload:
        prod.selling_price = quantize_amount(Decimal(str(payload["selling_price"])))
    if "unit" in payload and payload["unit"]:
        prod.unit = payload["unit"].strip()

    db.commit()
    db.refresh(prod)

    return {
        "success": True,
        "action_id": payload.get("action_id", ""),
        "action_type": "update_product",
        "message": f"Product '{prod.name}' updated successfully.",
        "record_id": str(prod.id),
        "record_data": {
            "sku": prod.sku,
            "name": prod.name,
            "selling_price": float(prod.selling_price)
        }
    }

def date_from_payload(val: Any):
    from datetime import date
    if not val:
        return date.today()
    if isinstance(val, date):
        return val
    try:
        from datetime import datetime
        return datetime.strptime(str(val), "%Y-%m-%d").date()
    except Exception:
        return date.today()
