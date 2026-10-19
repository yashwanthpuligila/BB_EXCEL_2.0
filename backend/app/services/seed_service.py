import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.models.user import User, UserRole, UserStatus
from app.models.settings import BusinessSettings
from app.models.customer import Customer
from app.models.product import Product, ProductCategory
from app.models.invoice import Invoice, InvoiceItem, InvoiceType, InvoiceStatus
from app.models.payment import Payment, PaymentMode
from app.core.security import get_password_hash
from app.core.config import settings

def seed_initial_database(db: Session):
    # 1. Business Settings
    existing_settings = db.query(BusinessSettings).filter(BusinessSettings.id == 1).first()
    if not existing_settings:
        b_settings = BusinessSettings(
            id=1,
            business_name="Sri Laxmi Gayatri Traders",
            owner_name="Sri Laxmi Gayatri",
            gstin="36ABCDE1234F1Z5",
            phone="+91 98765 43210",
            email="contact@srilaxmigayatritraders.com",
            address="Shop #4, Main Market Road, Commercial Complex",
            city="Manchiryial",
            state="Telangana",
            state_code="36",
            bank_name="State Bank of India",
            account_number="30987654321",
            ifsc_code="SBIN0001234",
            invoice_prefix="INV",
            terms_and_conditions="1. Goods once sold will not be returned.\n2. Interest @ 18% p.a. on delayed payments."
        )
        db.add(b_settings)
        db.commit()

    # 2. Admin User(s)
    for admin_email in settings.admin_emails:
        admin_user = db.query(User).filter(func.lower(User.email) == admin_email).first()
        if not admin_user:
            admin_pw = settings.INITIAL_ADMIN_PASSWORD
            if not admin_pw:
                import secrets
                admin_pw = secrets.token_urlsafe(12)
                print(f"[AUTH] Provisioned administrator {admin_email} with generated password: {admin_pw}")
            admin_user = User(
                id=uuid.uuid4(),
                email=admin_email,
                name="Sri Laxmi Gayatri (Admin)",
                role=UserRole.ADMIN,
                status=UserStatus.ACTIVE,
                hashed_password=get_password_hash(admin_pw),
            )
            db.add(admin_user)
            db.commit()

    # Check if customers already exist
    if db.query(Customer).count() > 0:
        return

    # 3. Product Categories
    categories = {
        "Hardware": ProductCategory(name="Hardware", description="Pipes, neppals, and connectors"),
        "Sanitaryware": ProductCategory(name="Sanitaryware", description="Jallys, traps, faucets, showers"),
        "Fittings": ProductCategory(name="Fittings", description="Mixers, diverters, valves"),
    }
    for cat in categories.values():
        db.add(cat)
    db.commit()

    # 4. Products (Populate products including all featured best sellers)
    products_data = [
        ("SKU-NEP-01", "1_inch extention neppal ss 50D", "Hardware", "28.50", "18.00", "pcs"),
        ("SKU-JAL-01", "locking jally plain", "Sanitaryware", "30.00", "18.00", "pcs"),
        ("SKU-JAL-02", "locking jally hole", "Sanitaryware", "30.00", "18.00", "pcs"),
        ("SKU-NEP-02", "1.5_inch extention neppal ss 50D", "Hardware", "34.50", "18.00", "pcs"),
        ("SKU-MIX-01", "wallmixur", "Fittings", "1343.33", "18.00", "pcs"),
        ("SKU-BAL-01", "1/2 br balwal (H) arena gold", "Hardware", "220.00", "18.00", "pcs"),
        ("SKU-SNK-01", "shink", "Sanitaryware", "5000.00", "18.00", "pcs"),
        ("SKU-SMP-01", "Sample", "Hardware", "20.00", "18.00", "pcs"),
    ]

    # Add remaining to reach 34 catalog items
    for i in range(1, 27):
        products_data.append((
            f"SKU-GEN-{str(i).zfill(2)}",
            f"Standard Fitting Item #{i}",
            "Hardware" if i % 2 == 0 else "Sanitaryware",
            f"{50.0 + (i * 15.0):.2f}",
            "18.00",
            "pcs"
        ))

    created_products = {}
    for sku, name, cat_name, price, tax, unit in products_data:
        p = Product(
            sku=sku,
            name=name,
            category_id=categories[cat_name].id,
            unit=unit,
            selling_price=Decimal(price),
            tax_rate=Decimal("0.00")
        )
        db.add(p)
        created_products[name] = p
    db.commit()

    # 5. Customers matching light-customers.svg
    customers_data = [
        ("CUST-001", "vinayaka sanitory", "vinayaka sanitory", "+91 94401 12345", "vinayaka@sanitory.com", "manchiryial", "36AABCV1234F1Z1"),
        ("CUST-002", "sri balaji", "sri balaji", "+91 94402 23456", "balaji@wholesale.com", "Wholesale", "36AABCB2345F1Z2"),
        ("CUST-003", "sri laxmi", "sri laxmi", "+91 94403 34567", "laxmi@hyderabad.com", "hyderabad", "36AABCL3456F1Z3"),
        ("CUST-004", "ram", "ram", "+91 94404 45678", "ram@wholesale.com", "Wholesale", "36AABCR4567F1Z4"),
        ("CUST-005", "yashwanth", "yashwanth", "+91 94405 56789", "yashwanth@wholesale.com", "Wholesale", "36AABCY5678F1Z5"),
        ("CUST-006", "Test Customer", "Test Customer", "+91 94406 67890", "test@wholesale.com", "Wholesale", "36AABCT6789F1Z6"),
    ]

    created_customers = {}
    for code, name, bname, phone, email, area, gstin in customers_data:
        c = Customer(
            customer_code=code,
            name=name,
            business_name=bname,
            phone=phone,
            email=email,
            area=area,
            gstin=gstin,
            billing_address=f"Commercial Yard, {area}",
            shipping_address=f"Commercial Yard, {area}",
            state="Telangana",
            state_code="36"
        )
        db.add(c)
        created_customers[name] = c
    db.commit()

    # 6. Invoices matching light-invoices.svg
    invoices_meta = [
        # INV-20260914-150742-001 (sri laxmi, hyderabad, 14 Sep 2026, ₹12,000.00, 1 item)
        {
            "num": "INV-20260914-150742-001",
            "cust": "sri laxmi",
            "date": date(2026, 9, 14),
            "total": Decimal("12000.00"),
            "items": [("wallmixur", Decimal("8"), Decimal("1271.18"))],
            "status": InvoiceStatus.ISSUED,
            "type": InvoiceType.CURRENT
        },
        # ORD-0005 (yashwanth, Wholesale, 13 Sep 2026, ₹1,000.00, 1 item)
        {
            "num": "ORD-0005",
            "cust": "yashwanth",
            "date": date(2026, 9, 13),
            "total": Decimal("1000.00"),
            "items": [("1_inch extention neppal ss 50D", Decimal("35"), Decimal("24.15"))],
            "status": InvoiceStatus.ISSUED,
            "type": InvoiceType.CURRENT
        },
        # INV-20260913-183041-008 (vinayaka sanitory, manchiryial, 13 Sep 2026, ₹33,620.00, 22 items)
        {
            "num": "INV-20260913-183041-008",
            "cust": "vinayaka sanitory",
            "date": date(2026, 9, 13),
            "total": Decimal("33620.00"),
            "items": [
                ("1/2 br balwal (H) arena gold", Decimal("10"), Decimal("186.44")),
                ("locking jally plain", Decimal("100"), Decimal("25.42")),
                ("wallmixur", Decimal("18"), Decimal("1271.18")),
            ],
            "status": InvoiceStatus.ISSUED,
            "type": InvoiceType.CURRENT
        },
        # ORD-0004 (sri balaji, Wholesale, 28 Sep 2025, ₹20,000.00)
        {
            "num": "ORD-0004",
            "cust": "sri balaji",
            "date": date(2025, 9, 28),
            "total": Decimal("20000.00"),
            "items": [("wallmixur", Decimal("14"), Decimal("1210.60"))],
            "status": InvoiceStatus.ISSUED,
            "type": InvoiceType.CURRENT
        },
        # ORD-0003 (ram, Wholesale, 28 Sep 2025, ₹10,000.00)
        {
            "num": "ORD-0003",
            "cust": "ram",
            "date": date(2025, 9, 28),
            "total": Decimal("10000.00"),
            "items": [("shink", Decimal("2"), Decimal("4237.28"))],
            "status": InvoiceStatus.ISSUED,
            "type": InvoiceType.CURRENT
        },
        # ORD-0002 (yashwanth, Wholesale, 28 Sep 2025, ₹300.00)
        {
            "num": "ORD-0002",
            "cust": "yashwanth",
            "date": date(2025, 9, 28),
            "total": Decimal("300.00"),
            "items": [("locking jally hole", Decimal("10"), Decimal("25.42"))],
            "status": InvoiceStatus.ISSUED,
            "type": InvoiceType.CURRENT
        },
        # ORD-0001 (Test Customer, Wholesale, 28 Sep 2025, ₹20.00)
        {
            "num": "ORD-0001",
            "cust": "Test Customer",
            "date": date(2025, 9, 28),
            "total": Decimal("20.00"),
            "items": [("Sample", Decimal("1"), Decimal("16.94"))],
            "status": InvoiceStatus.ISSUED,
            "type": InvoiceType.CURRENT
        },
    ]

    for inv_data in invoices_meta:
        cust = created_customers[inv_data["cust"]]
        subtotal = Decimal("0.00")
        taxable = Decimal("0.00")
        cgst_sum = Decimal("0.00")
        sgst_sum = Decimal("0.00")

        inv = Invoice(
            invoice_number=inv_data["num"],
            invoice_date=inv_data["date"],
            invoice_type=inv_data["type"],
            status=inv_data["status"],
            customer_id=cust.id,
            customer_name_snapshot=cust.name,
            customer_area_snapshot=cust.area,
            customer_phone_snapshot=cust.phone,
            customer_gstin_snapshot=cust.gstin,
            customer_address_snapshot=cust.billing_address,
            extra_charges=Decimal("0.00"),
            created_by=admin_user.id
        )
        db.add(inv)
        db.flush()

        for p_name, qty, u_price in inv_data["items"]:
            prod = created_products.get(p_name)
            p_id = prod.id if prod else None
            sku = prod.sku if prod else "SKU-GEN"
            tax_rate = Decimal("0.00")

            t_val = (qty * u_price).quantize(Decimal("0.01"))
            c_amt = Decimal("0.00")
            s_amt = Decimal("0.00")
            l_tot = t_val

            taxable += t_val
            subtotal += (qty * u_price)

            item = InvoiceItem(
                invoice_id=inv.id,
                product_id=p_id,
                product_name_snapshot=p_name,
                sku_snapshot=sku,
                quantity=qty,
                unit_price=u_price,
                discount=Decimal("0.00"),
                taxable_value=t_val,
                cgst_rate=Decimal("0.00"),
                cgst_amount=Decimal("0.00"),
                sgst_rate=Decimal("0.00"),
                sgst_amount=Decimal("0.00"),
                igst_rate=Decimal("0.00"),
                igst_amount=Decimal("0.00"),
                line_total=l_tot
            )
            db.add(item)

        inv.subtotal = subtotal.quantize(Decimal("0.01"))
        inv.taxable_value = taxable.quantize(Decimal("0.01"))
        inv.cgst_amount = Decimal("0.00")
        inv.sgst_amount = Decimal("0.00")
        inv.total_tax = Decimal("0.00")
        inv.grand_total = subtotal.quantize(Decimal("0.01"))
        inv.amount_paid = Decimal("0.00")
        inv.balance_due = inv_data["total"]

    db.commit()
    print("Database successfully seeded with realistic business data matching SVGs.")
