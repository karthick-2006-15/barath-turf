"""Comprehensive tests for Admin Manual Booking, Atomic Slot Locking,
Offline Payments (CASH/UPI/CARD/OTHER), Balance Collection, RBAC, Calendar, and Reports.
"""
import asyncio
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import os
from pathlib import Path
import sys
import uuid

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:27017")
os.environ.setdefault("DB_NAME", "apex_sports_arena_test")
os.environ["RAZORPAY_KEY_ID"] = "rzp_test_unit_key"
os.environ["RAZORPAY_KEY_SECRET"] = "unit_secret_123456"
os.environ["RAZORPAY_WEBHOOK_SECRET"] = "unit_webhook_secret_123456"

import database
import server as srv
from routes import auth as auth_route
from routes import payments as payments_route
from services import notifications as notif_service


class FakeRazorpayClient:
    def __init__(self):
        self.orders = {}
        self.payments = {}
        self.seq = 1

    async def create_order(self, amount_paise, receipt, notes=None, currency="INR"):
        oid = f"order_man_{self.seq:04d}_{uuid.uuid4().hex[:6]}"
        self.seq += 1
        order = {
            "id": oid,
            "amount": int(amount_paise),
            "currency": currency,
            "receipt": receipt,
            "status": "created",
            "notes": notes or {},
        }
        self.orders[oid] = order
        return order

    def seed_payment(self, order_id, status="captured", amount_paise=None, currency="INR"):
        pid = f"pay_man_{self.seq:04d}_{uuid.uuid4().hex[:6]}"
        self.seq += 1
        if amount_paise is None:
            amount_paise = self.orders[order_id]["amount"]
        pay = {
            "id": pid,
            "order_id": order_id,
            "amount": int(amount_paise),
            "currency": currency,
            "status": status,
        }
        self.payments[pid] = pay
        return pay

    async def fetch_payment(self, payment_id):
        return self.payments[payment_id]

    async def fetch_order_payments(self, order_id):
        return [p for p in self.payments.values() if p["order_id"] == order_id]


class FakeNotificationSender:
    def __init__(self):
        self.provider = "twilio_whatsapp"
        self.sent_calls = []

    async def send(self, booking, message):
        self.sent_calls.append({"booking_id": booking["booking_id"], "message": message})
        return {
            "status": "SENT",
            "delivery_status": "QUEUED",
            "provider": self.provider,
            "message_id": f"SM_{uuid.uuid4().hex[:10]}",
            "error": "",
        }


def _sign_checkout(order_id: str, payment_id: str, secret: str = "unit_secret_123456") -> str:
    return hmac.new(
        secret.encode("utf-8"), f"{order_id}|{payment_id}".encode("utf-8"), hashlib.sha256
    ).hexdigest()


async def _clean_db():
    db = database.get_db()
    await database.ensure_indexes(db)
    for col in [
        "bookings",
        "payments",
        "slot_locks",
        "blocked_slots",
        "payment_events",
        "customers",
        "audit_logs",
        "admin_users",
        "admin_sessions",
        "admin_notifications",
        "notifications",
    ]:
        await db[col].delete_many({})
    return db


def _seed_session(client, email: str, role: str, name: str = "Test Staff") -> str:
    token = f"tok_{uuid.uuid4().hex}"
    uid = f"usr_{uuid.uuid4().hex[:8]}"

    async def _do():
        db = database.get_db()
        now = datetime.now(timezone.utc)
        await db.admin_users.insert_one(
            {
                "user_id": uid,
                "email": email,
                "name": name,
                "role": role,
                "is_admin": role in ("OWNER", "ADMIN"),
                "is_active": True,
                "password_hash": auth_route.hash_password("Pass1234!"),
                "created_at": now.isoformat(),
            }
        )
        await db.admin_sessions.insert_one(
            {
                "session_token": token,
                "user_id": uid,
                "expires_at": (now + timedelta(days=1)).isoformat(),
                "created_at": now.isoformat(),
            }
        )

    client.portal.call(_do)
    return token


def _weekday_date(days_ahead: int = 4) -> str:
    d = datetime.now(timezone.utc).date() + timedelta(days=days_ahead)
    while d.weekday() >= 5:
        d += timedelta(days=1)
    return d.strftime("%Y-%m-%d")


@pytest.fixture()
def env(monkeypatch):
    database.close_db()
    fake_rzp = FakeRazorpayClient()
    fake_notif = FakeNotificationSender()
    monkeypatch.setattr(payments_route, "get_razorpay_client", lambda: fake_rzp)

    with TestClient(srv.app) as client:
        client.portal.call(_clean_db)
        yield client, fake_rzp, fake_notif
        client.portal.call(_clean_db)

    database.close_db()


def test_manual_01_full_cash_and_upi_scenarios_and_slot_blocking(env):
    """Covers Scenarios A & B (Full CASH & Full UPI), server pricing, live lock & customer exclusion."""
    client, fake_rzp, _ = env
    admin_tok = _seed_session(client, "admin@apex.test", "ADMIN", "Desk Admin")
    headers = {"Authorization": f"Bearer {admin_tok}"}
    target_date = _weekday_date(3)

    # Check admin manual availability (slot 1 weekday night = ₹900; slot 15 weekday morning = ₹700)
    avail_res = client.get(
        f"/api/admin/manual-bookings/availability?date={target_date}",
        headers=headers,
    )
    assert avail_res.status_code == 200
    assert avail_res.json()["available_count"] == 24

    # Scenario A: Full Cash payment on slot 1 (₹900)
    r_cash = client.post(
        "/api/admin/manual-bookings",
        headers=headers,
        json={
            "customer_name": "Walkin Cash Player",
            "customer_phone": "9876543210",
            "booking_date": target_date,
            "slot_ids": [1],
            "booking_source": "WALK_IN",
            "payment_method": "CASH",
            "payment_amount": 900,
            "notes": "Paid cash at reception",
            "idempotency_key": "idem_cash_1",
        },
    )
    assert r_cash.status_code == 200, r_cash.text
    cash_data = r_cash.json()
    assert cash_data["duplicate_ignored"] is False
    b_cash = cash_data["booking"]
    assert b_cash["booking_status"] == "CONFIRMED"
    assert b_cash["payment_status"] == "PAID"
    assert b_cash["settlement_status"] == "PAID"
    assert b_cash["booking_source"] == "WALK_IN"
    assert b_cash["total_amount"] == 900
    assert b_cash["online_amount_paid"] == 0
    assert b_cash["venue_amount_collected"] == 900
    assert b_cash["remaining_balance"] == 0
    assert cash_data["payment_record"]["payment_type"] == "MANUAL_COLLECTION"
    assert cash_data["payment_record"]["method"] == "CASH"

    # Duplicate manual booking with same idempotency_key is idempotent
    r_dup = client.post(
        "/api/admin/manual-bookings",
        headers=headers,
        json={
            "customer_name": "Walkin Cash Player",
            "customer_phone": "9876543210",
            "booking_date": target_date,
            "slot_ids": [1],
            "booking_source": "WALK_IN",
            "payment_method": "CASH",
            "payment_amount": 900,
            "idempotency_key": "idem_cash_1",
        },
    )
    assert r_dup.status_code == 200
    assert r_dup.json()["duplicate_ignored"] is True
    assert r_dup.json()["booking"]["booking_id"] == b_cash["booking_id"]

    # Scenario B: Full UPI payment on slot 2 & slot 3 consecutive (2 * ₹900 = ₹1800) with UTR
    r_upi = client.post(
        "/api/admin/manual-bookings",
        headers=headers,
        json={
            "customer_name": "Phone UPI Team",
            "customer_phone": "+91 98765 00011",
            "booking_date": target_date,
            "slot_ids": [2, 3],
            "booking_source": "PHONE",
            "payment_method": "UPI",
            "payment_amount": 1800,
            "transaction_ref": "UPIREF432100",
            "notes": "GPay screenshot verified",
        },
    )
    assert r_upi.status_code == 200, r_upi.text
    b_upi = r_upi.json()["booking"]
    assert b_upi["total_amount"] == 1800
    assert b_upi["venue_amount_collected"] == 1800
    assert b_upi["remaining_balance"] == 0
    assert b_upi["settlement_status"] == "PAID"
    assert r_upi.json()["payment_record"]["transaction_ref"] == "UPIREF432100"

    # Public availability immediately shows slots 1, 2, 3 as BOOKED
    pub_avail = client.get(f"/api/bookings/availability/{target_date}").json()
    for sid in (1, 2, 3):
        assert sid in pub_avail["booked_slots"]

    # Public Razorpay order on slot 1 must be blocked (409)
    cust_conflict = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Online Customer",
            "customer_phone": "9988776655",
            "booking_date": target_date,
            "slot_ids": [1],
            "payment_option": "ADVANCE",
        },
    )
    assert cust_conflict.status_code == 409
    assert len(fake_rzp.orders) == 0


def test_manual_02_partial_and_pending_then_collect_balance_and_guards(env):
    """Covers Scenarios C & D (Partial UPI ₹300 + Pending ₹0), later collection, over-collection & unverified guard."""
    client, fake_rzp, _ = env
    staff_tok = _seed_session(client, "staff@apex.test", "STAFF", "Counter Staff")
    owner_tok = _seed_session(client, "owner@apex.test", "OWNER", "Arena Owner")
    staff_h = {"Authorization": f"Bearer {staff_tok}"}
    owner_h = {"Authorization": f"Bearer {owner_tok}"}
    target_date = _weekday_date(5)

    # Scenario C: Partial UPI advance ₹300 on ₹900 slot 4 -> remaining ₹600
    r_part = client.post(
        "/api/admin/manual-bookings",
        headers=staff_h,
        json={
            "customer_name": "Partial Advance Player",
            "customer_phone": "9876543212",
            "booking_date": target_date,
            "slot_ids": [4],
            "booking_source": "WALK_IN",
            "payment_method": "UPI",
            "payment_amount": 300,
            "transaction_ref": "PARTIALUTR300",
        },
    )
    assert r_part.status_code == 200, r_part.text
    b_part = r_part.json()["booking"]
    assert b_part["payment_status"] == "PARTIALLY_PAID"
    assert b_part["settlement_status"] == "PARTIALLY_PAID"
    assert b_part["venue_amount_collected"] == 300
    assert b_part["remaining_balance"] == 600

    # Scenario D: No payment at booking (₹0) on slot 5 (₹900) -> PENDING, remaining ₹900
    r_pend = client.post(
        "/api/admin/manual-bookings",
        headers=staff_h,
        json={
            "customer_name": "Pay Later Player",
            "customer_phone": "9876543213",
            "booking_date": target_date,
            "slot_ids": [5],
            "booking_source": "PHONE",
            "payment_method": "CASH",
            "payment_amount": 0,
        },
    )
    assert r_pend.status_code == 200, r_pend.text
    b_pend = r_pend.json()["booking"]
    assert b_pend["payment_status"] == "PENDING"
    assert b_pend["settlement_status"] == "PENDING"
    assert b_pend["venue_amount_collected"] == 0
    assert b_pend["remaining_balance"] == 900
    assert r_pend.json()["payment_record"] is None

    # Reject negative / over-collection on manual booking creation
    r_over_create = client.post(
        "/api/admin/manual-bookings",
        headers=staff_h,
        json={
            "customer_name": "Bad Amount",
            "customer_phone": "9876543214",
            "booking_date": target_date,
            "slot_ids": [6],
            "payment_method": "CASH",
            "payment_amount": 1200,
        },
    )
    assert r_over_create.status_code == 400

    r_neg = client.post(
        "/api/admin/manual-bookings",
        headers=staff_h,
        json={
            "customer_name": "Neg Amount",
            "customer_phone": "9876543214",
            "booking_date": target_date,
            "slot_ids": [6],
            "payment_method": "CASH",
            "payment_amount": -100,
        },
    )
    assert r_neg.status_code == 422

    # Over-collection on balance collection must be rejected
    over_col = client.post(
        f"/api/admin/bookings/{b_part['booking_id']}/collect-balance",
        headers=staff_h,
        json={"amount": 601, "method": "CASH"},
    )
    assert over_col.status_code == 400

    # Collect remaining ₹600 via CASH on Scenario C booking (with idempotency)
    col_ok = client.post(
        f"/api/admin/bookings/{b_part['booking_id']}/collect-balance",
        headers=staff_h,
        json={
            "amount": 600,
            "method": "CASH",
            "notes": "Balance paid at venue",
            "idempotency_key": "bal_col_part_600",
        },
    )
    assert col_ok.status_code == 200, col_ok.text
    assert col_ok.json()["booking"]["remaining_balance"] == 0
    assert col_ok.json()["booking"]["settlement_status"] == "PAID"
    assert col_ok.json()["booking"]["payment_status"] == "PAID"
    assert col_ok.json()["booking"]["venue_amount_collected"] == 900
    assert col_ok.json()["booking"]["online_amount_paid"] == 0

    # Duplicate collection with same idempotency_key ignored cleanly
    col_dup = client.post(
        f"/api/admin/bookings/{b_part['booking_id']}/collect-balance",
        headers=staff_h,
        json={"amount": 600, "method": "CASH", "idempotency_key": "bal_col_part_600"},
    )
    assert col_dup.status_code == 200
    assert col_dup.json()["duplicate_ignored"] is True

    # Collect ₹400 CARD on Scenario D booking -> PARTIALLY_PAID (remaining ₹500)
    col_card = client.post(
        f"/api/admin/bookings/{b_pend['booking_id']}/collect-balance",
        headers=staff_h,
        json={"amount": 400, "method": "CARD", "transaction_ref": "POS9988"},
    )
    assert col_card.status_code == 200
    assert col_card.json()["booking"]["settlement_status"] == "PARTIALLY_PAID"
    assert col_card.json()["booking"]["remaining_balance"] == 500

    # Verify booking details returns full chronological immutable payment history (₹300 UPI + ₹600 CASH)
    details = client.get(f"/api/admin/bookings/{b_part['booking_id']}/details", headers=staff_h)
    assert details.status_code == 200
    hist = details.json()["payment_history"]
    assert len(hist) == 2
    assert [h["amount"] for h in hist] == [300, 600]
    assert [h["method"] for h in hist] == ["UPI", "CASH"]
    # STAFF should not receive admin audit history
    assert details.json()["audit_history"] == []

    # OWNER receives audit history in booking details
    owner_details = client.get(f"/api/admin/bookings/{b_part['booking_id']}/details", headers=owner_h)
    assert len(owner_details.json()["audit_history"]) >= 2

    # Unpaid PENDING_PAYMENT Razorpay booking MUST NOT accept venue collection
    rzp_order = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Unpaid Online",
            "customer_phone": "9876543299",
            "booking_date": target_date,
            "slot_ids": [15],
            "payment_option": "ADVANCE",
        },
    ).json()
    col_unpaid_rzp = client.post(
        f"/api/admin/bookings/{rzp_order['booking_id']}/collect-balance",
        headers=owner_h,
        json={"amount": 200, "method": "CASH"},
    )
    assert col_unpaid_rzp.status_code == 400


def test_manual_03_unavailable_slots_concurrency_and_past_date_rejected(env):
    """Covers unavailable slot rejections (booked, blocked, temp locked, past date) and concurrent attempts."""
    client, _, _ = env
    owner_tok = _seed_session(client, "owner@apex.test", "OWNER", "Owner")
    headers = {"Authorization": f"Bearer {owner_tok}"}
    target_date = _weekday_date(6)

    # Past date rejected
    past_date = (datetime.now(timezone.utc).date() - timedelta(days=2)).strftime("%Y-%m-%d")
    r_past = client.post(
        "/api/admin/manual-bookings",
        headers=headers,
        json={
            "customer_name": "Past Player",
            "customer_phone": "9876543210",
            "booking_date": past_date,
            "slot_ids": [1],
            "payment_amount": 0,
        },
    )
    assert r_past.status_code == 400

    # Admin blocked slot rejected (409)
    assert client.post(
        "/api/blocked-slots",
        headers=headers,
        json={"date": target_date, "slot_ids": [16], "reason": "Turf maintenance"},
    ).status_code == 200

    r_blk = client.post(
        "/api/admin/manual-bookings",
        headers=headers,
        json={
            "customer_name": "Blocked Test",
            "customer_phone": "9876543210",
            "booking_date": target_date,
            "slot_ids": [16],
            "payment_amount": 700,
        },
    )
    assert r_blk.status_code == 409

    # Temporarily locked (online PENDING_PAYMENT) slot rejected (409)
    client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Holding Online",
            "customer_phone": "9876543215",
            "booking_date": target_date,
            "slot_ids": [17],
            "payment_option": "ADVANCE",
        },
    )
    r_held = client.post(
        "/api/admin/manual-bookings",
        headers=headers,
        json={
            "customer_name": "Walkin Over Held",
            "customer_phone": "9876543216",
            "booking_date": target_date,
            "slot_ids": [17],
            "payment_amount": 700,
        },
    )
    assert r_held.status_code == 409

    # Concurrent slot locking on same slot -> exactly 1 winner, 1 conflict
    async def _race():
        from services.slot_locks import acquire_confirmed_slot_locks

        db = database.get_db()
        return await asyncio.gather(
            acquire_confirmed_slot_locks(db, target_date, [18], "APX-RACE-1"),
            acquire_confirmed_slot_locks(db, target_date, [18], "APX-RACE-2"),
        )

    res1, res2 = client.portal.call(_race)
    assert sum(1 for ok, _, _ in (res1, res2) if ok) == 1


def test_manual_04_reports_calendar_payments_rbac_and_razorpay_coexistence(env):
    """Covers mixed Razorpay + Manual CASH/UPI reports, CSV, Calendar visual statuses, and RBAC."""
    client, fake_rzp, _ = env
    owner_tok = _seed_session(client, "owner@apex.test", "OWNER", "Owner")
    staff_tok = _seed_session(client, "staff@apex.test", "STAFF", "Reception Staff")
    owner_h = {"Authorization": f"Bearer {owner_tok}"}
    staff_h = {"Authorization": f"Bearer {staff_tok}"}
    target_date = _weekday_date(7)

    # 1. Online Razorpay 30% ADVANCE booking on slot 1 (₹900 total -> ₹270 online, ₹630 pending)
    o1 = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Online Player",
            "customer_phone": "9876543201",
            "booking_date": target_date,
            "slot_ids": [1],
            "payment_option": "ADVANCE",
        },
    ).json()
    p1 = fake_rzp.seed_payment(o1["razorpay_order_id"], status="captured", amount_paise=27000)
    client.post(
        "/api/payments/razorpay/verify",
        json={
            "booking_id": o1["booking_id"],
            "razorpay_order_id": o1["razorpay_order_id"],
            "razorpay_payment_id": p1["id"],
            "razorpay_signature": _sign_checkout(o1["razorpay_order_id"], p1["id"]),
        },
    )

    # 2. Staff manual full CASH booking on slot 15 (₹700)
    client.post(
        "/api/admin/manual-bookings",
        headers=staff_h,
        json={
            "customer_name": "Walkin Cash",
            "customer_phone": "9876543202",
            "booking_date": target_date,
            "slot_ids": [15],
            "booking_source": "WALK_IN",
            "payment_method": "CASH",
            "payment_amount": 700,
        },
    )

    # 3. Owner manual pending booking on slot 16 (₹700 due)
    client.post(
        "/api/admin/manual-bookings",
        headers=owner_h,
        json={
            "customer_name": "Phone Pending",
            "customer_phone": "9876543203",
            "booking_date": target_date,
            "slot_ids": [16],
            "booking_source": "PHONE",
            "payment_amount": 0,
        },
    )

    # Verify Calendar visual statuses & sources
    cal = client.get(f"/api/admin/calendar?view=daily&date={target_date}", headers=staff_h).json()
    slots_map = {s["slot_id"]: s for s in cal["days"][0]["slots"]}
    assert slots_map[1]["visual_status"] == "CONFIRMED_PARTIAL"
    assert slots_map[1]["booking_source"] == "ONLINE_RAZORPAY"
    assert slots_map[15]["visual_status"] == "CONFIRMED_PAID"
    assert slots_map[15]["booking_source"] == "WALK_IN"
    assert slots_map[16]["visual_status"] == "CONFIRMED_PENDING"
    assert slots_map[16]["booking_source"] == "PHONE"

    # Verify Overview KPIs (2 manual + 1 online = 3 bookings; revenue 900+700+700=2300; online=270; cash=700; pending=630+700=1330)
    ov = client.get(
        f"/api/admin/overview?range=custom&start_date={target_date}&end_date={target_date}",
        headers=owner_h,
    ).json()
    assert ov["total_bookings"] == 3
    assert ov["manual_bookings"] == 2
    assert ov["online_bookings"] == 1
    assert ov["total_revenue"] == 2300
    assert ov["online_collected"] == 270
    assert ov["cash_collected"] == 700
    assert ov["pending_balance"] == 1330

    # Verify Payments Directory & Staff-wise summary
    pay_dir = client.get(f"/api/admin/payments?date={target_date}", headers=owner_h).json()
    assert pay_dir["method_totals"]["RAZORPAY"] == 270
    assert pay_dir["method_totals"]["CASH"] == 700
    assert len(pay_dir["balance_pending"]) == 2
    assert len(pay_dir["staff_wise_collections"]) == 1
    assert pay_dir["staff_wise_collections"][0]["name"] == "Reception Staff"
    assert pay_dir["staff_wise_collections"][0]["total_collected"] == 700

    # Verify Reports & CSV (no double counting!)
    rep = client.get(
        f"/api/admin/reports?range=custom&start_date={target_date}&end_date={target_date}",
        headers=owner_h,
    ).json()
    assert rep["total_booking_value"] == 2300
    assert rep["total_online_payments"] == 270
    assert rep["total_cash_collections"] == 700
    assert rep["net_collected_amount"] == 970
    assert rep["total_outstanding_balance"] == 1330
    assert rep["manual_bookings_count"] == 2
    assert rep["online_bookings_count"] == 1
    assert rep["staff_collections"][0]["cash"] == 700

    csv_resp = client.get(
        f"/api/admin/reports/csv?range=custom&start_date={target_date}&end_date={target_date}",
        headers=owner_h,
    )
    assert csv_resp.status_code == 200
    assert "WALK_IN" in csv_resp.text
    assert "ONLINE_RAZORPAY" in csv_resp.text

    # RBAC checks: STAFF can call manual-bookings/summary, MUST get 403 on restricted reports/customers/settings
    assert client.get(f"/api/admin/manual-bookings/summary?date={target_date}", headers=staff_h).status_code == 200
    assert client.get(f"/api/admin/reports?range=today", headers=staff_h).status_code == 403
    assert client.get(f"/api/admin/reports/csv?range=today", headers=staff_h).status_code == 403
    assert client.get("/api/admin/customers", headers=staff_h).status_code == 403
    assert client.get("/api/admin/settings", headers=staff_h).status_code == 403
    assert client.post(
        "/api/admin/manual-bookings",
        json={
            "customer_name": "Anon",
            "customer_phone": "9876543210",
            "booking_date": target_date,
            "slot_ids": [18],
        },
    ).status_code == 401
