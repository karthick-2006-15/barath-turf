"""Comprehensive backend test suite for flexible payments (30% ADVANCE vs 100% FULL),
RBAC (OWNER/ADMIN/STAFF), venue collections, audit logs, reports/CSV, calendar, and customers.
"""
import asyncio
import hashlib
import hmac
import json
import os
from datetime import datetime, timedelta, timezone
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
        self.order_seq = 1
        self.pay_seq = 1

    async def create_order(self, amount_paise, receipt, notes=None, currency="INR"):
        oid = f"order_flex_{self.order_seq:04d}_{uuid.uuid4().hex[:6]}"
        self.order_seq += 1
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

    def seed_payment(self, order_id, status="captured", amount_paise=None, currency="INR", error_description=""):
        pid = f"pay_flex_{self.pay_seq:04d}_{uuid.uuid4().hex[:6]}"
        self.pay_seq += 1
        if amount_paise is None:
            amount_paise = self.orders[order_id]["amount"]
        pay = {
            "id": pid,
            "order_id": order_id,
            "amount": int(amount_paise),
            "currency": currency,
            "status": status,
            "error_description": error_description,
        }
        self.payments[pid] = pay
        return pay

    async def fetch_payment(self, payment_id):
        if payment_id not in self.payments:
            raise payments_route.RazorpayError("Payment not found", status_code=404)
        return self.payments[payment_id]

    async def fetch_order_payments(self, order_id):
        return [p for p in self.payments.values() if p["order_id"] == order_id]


class FakeNotificationSender:
    def __init__(self, should_fail=False):
        self.provider = "twilio_whatsapp"
        self.should_fail = should_fail
        self.sent_calls = []

    async def send(self, booking, message):
        self.sent_calls.append(
            {
                "booking_id": booking["booking_id"],
                "phone": booking.get("customer_phone", ""),
                "message": message,
            }
        )
        if self.should_fail:
            return {
                "status": "FAILED",
                "provider": self.provider,
                "message_id": "",
                "error": "Simulated gateway failure",
            }
        return {
            "status": "SENT",
            "provider": self.provider,
            "message_id": f"SM_{uuid.uuid4().hex[:10]}",
            "error": "",
        }


def _sign_checkout(order_id: str, payment_id: str, secret: str = "unit_secret_123456") -> str:
    return hmac.new(
        secret.encode("utf-8"), f"{order_id}|{payment_id}".encode("utf-8"), hashlib.sha256
    ).hexdigest()


def _sign_webhook(raw_body: bytes, secret: str = "unit_webhook_secret_123456") -> str:
    return hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()


async def _clean_db():
    db = database.get_db()
    await database.ensure_indexes(db)
    for col in [
        "bookings",
        "payments",
        "slot_locks",
        "blocked_slots",
        "webhook_events",
        "payment_events",
        "contacts",
        "customers",
        "audit_logs",
        "arena_settings",
        "admin_users",
        "admin_sessions",
        "bootstrap_locks",
        "admin_notifications",
        "admin_push_subscriptions",
    ]:
        await db[col].delete_many({})
    return db


def _seed_session(client, email: str, role: str, name: str = "Test User") -> str:
    token = f"tok_{uuid.uuid4().hex}"
    uid = f"usr_{uuid.uuid4().hex[:8]}"

    async def _do_seed():
        db = database.get_db()
        now = datetime.now(timezone.utc)
        await db.admin_users.insert_one(
            {
                "user_id": uid,
                "email": email,
                "name": name,
                "role": role,
                "is_admin": True,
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

    client.portal.call(_do_seed)
    return token


def _weekday_date(days_ahead: int = 3) -> str:
    d = datetime.now(timezone.utc).date() + timedelta(days=days_ahead)
    while d.weekday() >= 5:  # Ensure weekday for predictable ₹700 / ₹900 pricing
        d += timedelta(days=1)
    return d.strftime("%Y-%m-%d")


@pytest.fixture()
def env(monkeypatch):
    database.close_db()
    fake_rzp = FakeRazorpayClient()
    fake_notif = FakeNotificationSender()
    monkeypatch.setattr(payments_route, "get_razorpay_client", lambda: fake_rzp)
    monkeypatch.setattr(notif_service, "get_notification_sender", lambda: fake_notif)

    with TestClient(srv.app) as client:
        client.portal.call(_clean_db)
        yield client, fake_rzp, fake_notif
        client.portal.call(_clean_db)

    database.close_db()


def test_flex_01_advance_30_percent_and_venue_collection_lifecycle(env):
    """Covers scenarios 1, 8, 9, 10, 13, 14, 15, 16, 19:
    30% ADVANCE -> PARTIALLY_PAID -> Partial Venue Collection -> Duplicate Idempotency -> Full Settlement -> PAID.
    """
    client, fake_rzp, fake_notif = env
    owner_tok = _seed_session(client, "owner@apex.test", "OWNER", "Owner One")
    staff_tok = _seed_session(client, "staff@apex.test", "STAFF", "Counter Staff")
    target_date = _weekday_date(2)

    # 1. Create 30% ADVANCE booking on a weekday night slot (slot 1 = 5 PM - 6 PM = ₹900)
    res = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "booking_date": target_date,
            "slot_ids": [1],
            "customer_name": "Arjun Nair",
            "customer_phone": "9876543210",
            "payment_option": "ADVANCE",
        },
    )
    assert res.status_code == 200, res.text
    order_data = res.json()
    assert order_data["payment_option"] == "ADVANCE"
    assert order_data["total_amount"] == 900.0
    assert order_data["advance_paid"] == 270.0  # 30% of ₹900
    assert order_data["remaining_amount"] == 630.0
    assert order_data["amount_paise"] == 27000

    booking_id = order_data["booking_id"]
    order_id = order_data["razorpay_order_id"]

    # Complete Razorpay checkout
    pay = fake_rzp.seed_payment(order_id, status="captured", amount_paise=27000)
    v_res = client.post(
        "/api/payments/razorpay/verify",
        json={
            "booking_id": booking_id,
            "razorpay_order_id": order_id,
            "razorpay_payment_id": pay["id"],
            "razorpay_signature": _sign_checkout(order_id, pay["id"]),
        },
    )
    assert v_res.status_code == 200, v_res.text
    v_json = v_res.json()
    assert v_json["booking_status"] == "CONFIRMED"
    assert v_json["payment_status"] == "PAID"
    assert v_json["settlement_status"] == "PARTIALLY_PAID"
    assert v_json["bookings"][0]["remaining_amount"] == 630.0
    assert v_json["bookings"][0]["remaining_balance_paise"] == 63000

    # Verify WhatsApp message contains Advance Paid & Remaining Balance
    assert len(fake_notif.sent_calls) == 1
    msg = fake_notif.sent_calls[0]["message"]
    assert "Advance Paid" in msg
    assert "630" in msg

    # Staff checks payments overview: booking appears in balance_pending & advance_paid
    client.cookies.set("session_token", owner_tok)
    p_res = client.get("/api/admin/payments")
    assert p_res.status_code == 200
    p_json = p_res.json()
    assert any(b["booking_id"] == booking_id for b in p_json["balance_pending"])
    assert any(b["booking_id"] == booking_id for b in p_json["advance_paid"])

    # Over-collection (> ₹630) rejected
    client.cookies.set("session_token", staff_tok)
    over_res = client.post(
        f"/api/admin/bookings/{booking_id}/collect-balance",
        json={"amount": 700, "method": "CASH", "idempotency_key": "idem_over_1"},
    )
    assert over_res.status_code == 400

    # 9. Partial venue collection by STAFF (₹300 CASH)
    part_res = client.post(
        f"/api/admin/bookings/{booking_id}/collect-balance",
        json={"amount": 300, "method": "CASH", "idempotency_key": "idem_part_1"},
    )
    assert part_res.status_code == 200, part_res.text
    assert part_res.json()["booking"]["remaining_balance"] == 330.0
    assert part_res.json()["booking"]["settlement_status"] == "PARTIALLY_PAID"

    # 10. Duplicate venue collection with same idempotency_key ignored safely
    dup_res = client.post(
        f"/api/admin/bookings/{booking_id}/collect-balance",
        json={"amount": 300, "method": "CASH", "idempotency_key": "idem_part_1"},
    )
    assert dup_res.status_code == 200
    assert dup_res.json()["duplicate_ignored"] is True
    assert dup_res.json()["booking"]["remaining_balance"] == 330.0

    # Settle remaining ₹330 via UPI
    final_res = client.post(
        f"/api/admin/bookings/{booking_id}/collect-balance",
        json={"amount": 330, "method": "UPI", "idempotency_key": "idem_part_2"},
    )
    assert final_res.status_code == 200, final_res.text
    settled = final_res.json()["booking"]
    assert settled["remaining_balance"] == 0.0
    assert settled["settlement_status"] == "PAID"
    assert settled["venue_amount_collected"] == 630.0
    assert settled["amount_paid_total"] == 900.0

    # Verify audit logs captured BOOKING_CREATED, BOOKING_CONFIRMED, PAYMENT_COLLECTED with balance transition
    client.cookies.clear()
    client.cookies.set("session_token", owner_tok)
    logs_res = client.get("/api/admin/audit-logs")
    assert logs_res.status_code == 200
    items = logs_res.json()["items"]
    actions = {item["action"] for item in items}
    assert {"BOOKING_CREATED", "BOOKING_CONFIRMED", "PAYMENT_COLLECTED"}.issubset(actions)
    collected_logs = [item for item in items if item["action"] == "PAYMENT_COLLECTED"]
    assert any(item["new_value"].get("remaining_balance_paise") == 0 for item in collected_logs)


def test_flex_02_full_100_percent_payment_option(env):
    """Covers scenarios 2 & 14: Customer pays 100% online -> zero remaining balance."""
    client, fake_rzp, fake_notif = env
    owner_tok = _seed_session(client, "owner@apex.test", "OWNER")
    target_date = _weekday_date(3)

    # Weekday morning slot (slot 16 = 08:00 AM = ₹700) with payment_option=FULL
    res = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "booking_date": target_date,
            "slot_ids": [16],
            "customer_name": "Kiran Rao",
            "customer_phone": "9988776655",
            "payment_option": "FULL",
        },
    )
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["payment_option"] == "FULL"
    assert data["total_amount"] == 700.0
    assert data["required_online_amount"] == 700.0
    assert data["remaining_amount"] == 0.0
    assert data["amount_paise"] == 70000

    order_id = data["razorpay_order_id"]
    pay = fake_rzp.seed_payment(order_id, status="captured", amount_paise=70000)
    v_res = client.post(
        "/api/payments/razorpay/verify",
        json={
            "booking_id": data["booking_id"],
            "razorpay_order_id": order_id,
            "razorpay_payment_id": pay["id"],
            "razorpay_signature": _sign_checkout(order_id, pay["id"]),
        },
    )
    assert v_res.status_code == 200, v_res.text
    v_json = v_res.json()
    assert v_json["settlement_status"] == "PAID"
    assert v_json["bookings"][0]["remaining_amount"] == 0.0
    assert v_json["bookings"][0]["remaining_balance_paise"] == 0

    assert len(fake_notif.sent_calls) == 1
    assert "Full Amount Paid" in fake_notif.sent_calls[0]["message"]
    assert "Remaining Balance: ₹0" in fake_notif.sent_calls[0]["message"]

    client.cookies.set("session_token", owner_tok)
    p_res = client.get("/api/admin/payments")
    p_json = p_res.json()
    assert any(b["booking_id"] == data["booking_id"] for b in p_json["fully_paid"])
    assert not any(b["booking_id"] == data["booking_id"] for b in p_json["balance_pending"])


def test_flex_03_tampered_option_or_amount_and_webhook_edge_cases(env):
    """Covers scenarios 3, 4, 5, 6, 7: invalid option rejected, amount tamper rejected,
    failed/dismissed releases slot, delayed & duplicate webhook idempotent."""
    client, fake_rzp, _ = env
    target_date = _weekday_date(4)

    # 7. Invalid payment option rejected
    bad_opt = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "booking_date": target_date,
            "slot_ids": [18],
            "customer_name": "Bad Option",
            "customer_phone": "9876543210",
            "payment_option": "ZERO",
        },
    )
    assert bad_opt.status_code in (400, 422)

    # Valid order (ADVANCE on slot 18 morning ₹700 = ₹210 -> 21000 paise)
    res = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "booking_date": target_date,
            "slot_ids": [18],
            "customer_name": "Aman Verma",
            "customer_phone": "9123456780",
            "payment_option": "ADVANCE",
        },
    )
    assert res.status_code == 200
    d = res.json()
    d_oid = d["razorpay_order_id"]

    # 7. Manipulated Razorpay payment amount (e.g., 100 paise instead of 21000 paise) rejected
    short_pay = fake_rzp.seed_payment(d_oid, status="captured", amount_paise=100)
    verify_bad = client.post(
        "/api/payments/razorpay/verify",
        json={
            "booking_id": d["booking_id"],
            "razorpay_order_id": d_oid,
            "razorpay_payment_id": short_pay["id"],
            "razorpay_signature": _sign_checkout(d_oid, short_pay["id"]),
        },
    )
    assert verify_bad.status_code == 400

    # 6. Customer dismisses checkout on a clean unpaid order -> releases slot lock cleanly
    res_dismiss = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "booking_date": target_date,
            "slot_ids": [20],
            "customer_name": "Dismiss User",
            "customer_phone": "9123456799",
            "payment_option": "ADVANCE",
        },
    )
    assert res_dismiss.status_code == 200
    dis_bid = res_dismiss.json()["booking_id"]
    dis = client.post(f"/api/payments/razorpay/cancel-pending/{dis_bid}")
    assert dis.status_code == 200
    avail = client.get(f"/api/bookings/availability/{target_date}").json()
    assert 20 not in avail["unavailable_slots"]

    # 4 & 5. Full order confirmed via delayed webhook + duplicate webhook event ignored
    res2 = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "booking_date": target_date,
            "slot_ids": [19],
            "customer_name": "Meera Shah",
            "customer_phone": "9123456781",
            "payment_option": "FULL",
        },
    )
    d2 = res2.json()
    d2_oid = d2["razorpay_order_id"]
    pay2 = fake_rzp.seed_payment(d2_oid, status="captured", amount_paise=70000)
    wh_payload = json.dumps(
        {
            "event": "payment.captured",
            "payload": {
                "payment": {
                    "entity": {
                        "id": pay2["id"],
                        "order_id": d2_oid,
                        "amount": 70000,
                        "currency": "INR",
                        "status": "captured",
                    }
                }
            },
        }
    ).encode("utf-8")
    headers = {
        "X-Razorpay-Signature": _sign_webhook(wh_payload),
        "X-Razorpay-Event-Id": "evt_dup_test_001",
    }
    wh1 = client.post("/api/payments/razorpay/webhook", content=wh_payload, headers=headers)
    assert wh1.status_code == 200
    wh2 = client.post("/api/payments/razorpay/webhook", content=wh_payload, headers=headers)
    assert wh2.status_code == 200
    assert wh2.json().get("status") == "duplicate_ignored"


def test_flex_04_rbac_staff_management_and_permissions(env):
    """Covers scenarios 16, 17, 18:
    - OWNER creates ADMIN & STAFF via API
    - STAFF signs in via /api/auth/staff-login
    - STAFF is forbidden from reports, customers, settings, staff mutations, slot blocking, adjustments, cancel
    - ADMIN is forbidden from OWNER-only adjustments, settings, staff mutations
    - Deactivated STAFF cannot log in; password reset by OWNER works.
    """
    client, _, _ = env
    owner_tok = _seed_session(client, "owner@apex.test", "OWNER", "Boss")

    # Owner creates ADMIN and STAFF
    client.cookies.set("session_token", owner_tok)
    c_admin = client.post(
        "/api/admin/staff",
        json={"name": "Arena Admin", "email": "admin2@apex.test", "role": "ADMIN", "password": "AdminPass123!"},
    )
    assert c_admin.status_code == 200, c_admin.text

    c_staff = client.post(
        "/api/admin/staff",
        json={"name": "Front Desk", "email": "desk@apex.test", "role": "STAFF", "password": "StaffPass123!"},
    )
    assert c_staff.status_code == 200, c_staff.text
    staff_uid = c_staff.json()["user_id"]

    # Login as STAFF
    client.cookies.clear()
    s_login = client.post(
        "/api/auth/staff-login",
        json={"email": "desk@apex.test", "password": "StaffPass123!"},
    )
    assert s_login.status_code == 200
    assert s_login.json()["role"] == "STAFF"

    # STAFF allowed endpoints
    assert client.get("/api/admin/overview").status_code == 200
    assert client.get(f"/api/admin/daily-schedule?date={_weekday_date(2)}").status_code == 200
    assert client.get("/api/admin/payments").status_code == 200
    assert client.get("/api/admin/calendar").status_code == 200
    assert client.get("/api/admin/staff/activity").status_code == 200

    # 17. STAFF forbidden endpoints (403)
    assert client.get("/api/admin/reports").status_code == 403
    assert client.get("/api/admin/reports/csv").status_code == 403
    assert client.get("/api/admin/customers").status_code == 403
    assert client.get("/api/admin/settings").status_code == 403
    assert client.get("/api/admin/audit-logs").status_code == 403
    assert client.post(
        "/api/blocked-slots",
        json={"date": _weekday_date(2), "slot_ids": [12], "reason": "Test"},
    ).status_code == 403
    assert client.post(
        "/api/admin/bookings/APX_NONE/adjustment",
        json={"action_type": "ADJUSTMENT", "amount": 100, "reason": "Try"},
    ).status_code == 403
    assert client.delete("/api/bookings/APX_NONE").status_code == 403

    # Login as ADMIN -> Reports & Customers allowed, OWNER-only blocked
    client.cookies.clear()
    a_login = client.post(
        "/api/auth/staff-login",
        json={"email": "admin2@apex.test", "password": "AdminPass123!"},
    )
    assert a_login.status_code == 200
    assert client.get("/api/admin/reports").status_code == 200
    assert client.get("/api/admin/customers").status_code == 200
    assert client.get("/api/admin/settings").status_code == 403
    assert client.post(
        "/api/admin/bookings/APX_NONE/adjustment",
        json={"action_type": "ADJUSTMENT", "amount": 100, "reason": "Try"},
    ).status_code == 403

    # OWNER deactivates STAFF -> login denied; reactivates + resets password -> new password works
    client.cookies.clear()
    client.cookies.set("session_token", owner_tok)
    assert (
        client.patch(
            f"/api/admin/staff/{staff_uid}",
            json={"is_active": False},
        ).status_code
        == 200
    )
    client.cookies.clear()
    assert (
        client.post(
            "/api/auth/staff-login",
            json={"email": "desk@apex.test", "password": "StaffPass123!"},
        ).status_code
        == 403
    )

    client.cookies.clear()
    client.cookies.set("session_token", owner_tok)
    assert (
        client.patch(
            f"/api/admin/staff/{staff_uid}",
            json={"is_active": True},
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/admin/staff/{staff_uid}/reset-password",
            json={"new_password": "NewStaffPass99!"},
        ).status_code
        == 200
    )
    client.cookies.clear()
    assert (
        client.post(
            "/api/auth/staff-login",
            json={"email": "desk@apex.test", "password": "NewStaffPass99!"},
        ).status_code
        == 200
    )


def test_flex_05_reports_csv_customers_calendar_blocking_and_concurrency(env):
    """Covers scenarios 11, 12, 20, 21, 22, 23, 24."""
    client, fake_rzp, _ = env
    owner_tok = _seed_session(client, "owner@apex.test", "OWNER")
    target_date = _weekday_date(5)

    # Confirm an ADVANCE booking on slot 2 (06:00 PM night = ₹900 total, ₹270 paid, ₹630 pending)
    r1 = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "booking_date": target_date,
            "slot_ids": [2],
            "customer_name": "Vikram Singh",
            "customer_phone": "9000011111",
            "payment_option": "ADVANCE",
        },
    ).json()
    r1_oid = r1["razorpay_order_id"]
    p1 = fake_rzp.seed_payment(r1_oid, status="captured", amount_paise=27000)
    client.post(
        "/api/payments/razorpay/verify",
        json={
            "booking_id": r1["booking_id"],
            "razorpay_order_id": r1_oid,
            "razorpay_payment_id": p1["id"],
            "razorpay_signature": _sign_checkout(r1_oid, p1["id"]),
        },
    )

    # 23. Concurrent booking attempt on slot 2 rejected with 409
    dup_slot = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "booking_date": target_date,
            "slot_ids": [2],
            "customer_name": "Second Player",
            "customer_phone": "9000022222",
            "payment_option": "FULL",
        },
    )
    assert dup_slot.status_code == 409

    # 21. Blocking an already booked slot rejected (409); blocking open slot 3 succeeds
    client.cookies.set("session_token", owner_tok)
    blk_conflict = client.post(
        "/api/blocked-slots",
        json={"date": target_date, "slot_ids": [2], "reason": "Conflict"},
    )
    assert blk_conflict.status_code == 409

    blk_ok = client.post(
        "/api/blocked-slots",
        json={"date": target_date, "slot_ids": [3], "reason": "Turf Maintenance"},
    )
    assert blk_ok.status_code == 200

    # 22. Calendar daily/weekly/monthly views reflect booked & blocked counts
    cal_daily = client.get(f"/api/admin/calendar?view=daily&date={target_date}")
    assert cal_daily.status_code == 200
    day_info = cal_daily.json()["days"][0]
    assert day_info["booked_count"] == 1
    assert day_info["blocked_count"] == 1

    cal_week = client.get(f"/api/admin/calendar?view=weekly&date={target_date}")
    assert cal_week.status_code == 200
    assert len(cal_week.json()["days"]) == 7

    # 12. Reports distinguish booking value (900) vs collected (270) vs outstanding (630)
    rep = client.get("/api/admin/reports?range=monthly").json()
    assert rep["total_booking_value"] == 900.0
    assert rep["net_collected_amount"] == 270.0
    assert rep["total_outstanding_balance"] == 630.0

    # 20. CSV export
    csv_res = client.get("/api/admin/reports/csv?range=monthly")
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]
    assert r1["booking_id"] in csv_res.text

    # Customer directory
    cust_res = client.get("/api/admin/customers?search=Vikram")
    assert cust_res.status_code == 200
    assert len(cust_res.json()["items"]) == 1

    # 24. Expired temporary slot lock releases slot
    held = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "booking_date": target_date,
            "slot_ids": [4],
            "customer_name": "Temp Hold",
            "customer_phone": "9000033333",
            "payment_option": "ADVANCE",
        },
    )
    assert held.status_code == 200
    held_bid = held.json()["booking_id"]

    async def _expire_lock():
        db = database.get_db()
        past = (datetime.now(timezone.utc) - timedelta(minutes=2)).isoformat()
        await db.slot_locks.update_many({"booking_id": held_bid}, {"$set": {"expires_at": past}})

    client.portal.call(_expire_lock)
    avail_after = client.get(f"/api/bookings/availability/{target_date}").json()
    assert 4 not in avail_after["unavailable_slots"]


def test_flex_06_one_time_owner_bootstrap_and_lockout(env, monkeypatch):
    """
    Verify one-time OWNER bootstrap security:
    - Disabled (403) when OWNER_BOOTSTRAP_SECRET is unset
    - Rejects wrong bootstrap secret (403)
    - Creates initial OWNER once with valid secret & >=8 char password
    - Permanently locked (409) after first OWNER exists (even with valid secret)
    - Created OWNER can sign in at /api/auth/staff-login and access /api/admin/settings
    """
    client, _, _ = env
    monkeypatch.delenv("OWNER_BOOTSTRAP_SECRET", raising=False)

    # 1. Disabled when secret unset
    disabled_res = client.post(
        "/api/auth/bootstrap-owner",
        json={
            "name": "First Owner",
            "email": "founder@apexarena.test",
            "password": "StrongOwnerPassword123!",
            "bootstrap_secret": "anything_at_all_1234",
        },
    )
    assert disabled_res.status_code == 403

    # 2. Wrong secret rejected
    monkeypatch.setenv("OWNER_BOOTSTRAP_SECRET", "SuperSecretBootstrapKey_2026!")
    bad_secret = client.post(
        "/api/auth/bootstrap-owner",
        headers={"X-Bootstrap-Secret": "WrongSecretValue_9999999!"},
        json={
            "name": "First Owner",
            "email": "founder@apexarena.test",
            "password": "StrongOwnerPassword123!",
        },
    )
    assert bad_secret.status_code == 403

    # 3. Succeeds once with valid secret
    ok_res = client.post(
        "/api/auth/bootstrap-owner",
        headers={"X-Bootstrap-Secret": "SuperSecretBootstrapKey_2026!"},
        json={
            "name": "First Owner",
            "email": "founder@apexarena.test",
            "password": "StrongOwnerPassword123!",
            "phone": "9876543210",
        },
    )
    assert ok_res.status_code == 200, ok_res.text
    assert ok_res.json()["bootstrapped"] is True
    assert ok_res.json()["owner"]["role"] == "OWNER"

    # 4. Second bootstrap attempt permanently blocked (409), even with valid secret
    second_res = client.post(
        "/api/auth/bootstrap-owner",
        headers={"X-Bootstrap-Secret": "SuperSecretBootstrapKey_2026!"},
        json={
            "name": "Rogue Owner",
            "email": "rogue@apexarena.test",
            "password": "StrongOwnerPassword123!",
        },
    )
    assert second_res.status_code == 409

    # 5. Bootstrapped OWNER logs in via /api/auth/staff-login and accesses OWNER-only /api/admin/settings
    login_res = client.post(
        "/api/auth/staff-login",
        json={"email": "founder@apexarena.test", "password": "StrongOwnerPassword123!"},
    )
    assert login_res.status_code == 200, login_res.text
    assert login_res.json()["role"] == "OWNER"
    assert client.get("/api/admin/settings").status_code == 200

    # Verify audit event was written
    logs = client.get("/api/admin/audit-logs?action=OWNER_BOOTSTRAPPED").json()["items"]
    assert len(logs) == 1
    assert logs[0]["actor_email"] == "founder@apexarena.test"


def test_flex_07_pwa_overview_kpis_sanitized_alerts_and_push_subscriptions(env):
    """
    Verify PWA Admin backend extensions:
    - /api/admin/overview distinguishes online_advance_collected, full_online_payments, cash_collected, upi_collected
    - /api/admin/alerts records sanitized events for booking confirmation, online pay, venue collection, and cancellation (zero PII)
    - /api/admin/push/subscribe requires auth & HTTPS endpoint
    """
    client, fake_rzp, _ = env
    owner_tok = _seed_session(client, "owner@apex.test", "OWNER", "Owner")
    target_date = _weekday_date(2)

    # 1. Confirm a 30% ADVANCE booking (slot 1 night = ₹900 -> ₹270 online, ₹630 pending)
    r_adv = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "booking_date": target_date,
            "slot_ids": [1],
            "customer_name": "Privacy Test One",
            "customer_phone": "9876501234",
            "payment_option": "ADVANCE",
        },
    ).json()
    p_adv = fake_rzp.seed_payment(r_adv["razorpay_order_id"], status="captured", amount_paise=27000)
    client.post(
        "/api/payments/razorpay/verify",
        json={
            "booking_id": r_adv["booking_id"],
            "razorpay_order_id": r_adv["razorpay_order_id"],
            "razorpay_payment_id": p_adv["id"],
            "razorpay_signature": _sign_checkout(r_adv["razorpay_order_id"], p_adv["id"]),
        },
    )

    # 2. Confirm a 100% FULL booking (slot 16 morning = ₹700)
    r_full = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "booking_date": target_date,
            "slot_ids": [16],
            "customer_name": "Privacy Test Two",
            "customer_phone": "9876505678",
            "payment_option": "FULL",
        },
    ).json()
    p_full = fake_rzp.seed_payment(r_full["razorpay_order_id"], status="captured", amount_paise=70000)
    client.post(
        "/api/payments/razorpay/verify",
        json={
            "booking_id": r_full["booking_id"],
            "razorpay_order_id": r_full["razorpay_order_id"],
            "razorpay_payment_id": p_full["id"],
            "razorpay_signature": _sign_checkout(r_full["razorpay_order_id"], p_full["id"]),
        },
    )

    # 3. Collect CASH (₹300) and UPI (₹330) for r_adv, then cancel r_full
    client.cookies.set("session_token", owner_tok)
    assert (
        client.post(
            f"/api/admin/bookings/{r_adv['booking_id']}/collect-balance",
            json={"amount": 300, "method": "CASH", "idempotency_key": "pwa_cash_1"},
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/admin/bookings/{r_adv['booking_id']}/collect-balance",
            json={"amount": 330, "method": "UPI", "idempotency_key": "pwa_upi_1"},
        ).status_code
        == 200
    )
    assert client.patch(f"/api/admin/bookings/{r_full['booking_id']}/cancel").status_code == 200

    # Verify KPI breakdown over custom range for target_date
    ov = client.get(f"/api/admin/overview?range=custom&start_date={target_date}&end_date={target_date}").json()
    assert ov["online_advance_collected"] == 270
    assert ov["full_online_payments"] == 0  # r_full was cancelled; only confirmed count toward collected totals
    assert ov["cash_collected"] == 300
    assert ov["upi_collected"] == 330
    assert ov["cancelled_bookings"] == 1

    # Verify alerts stream has all 4 event types & NEVER exposes phone numbers or customer PII
    alerts_res = client.get("/api/admin/alerts")
    assert alerts_res.status_code == 200
    items = alerts_res.json()["items"]
    ev_types = {a["event_type"] for a in items}
    assert {
        "BOOKING_CONFIRMED",
        "ONLINE_PAYMENT_RECEIVED",
        "VENUE_BALANCE_COLLECTED",
        "BOOKING_CANCELLED",
    }.issubset(ev_types)
    serialized = json.dumps(items)
    assert "9876501234" not in serialized
    assert "9876505678" not in serialized
    assert "Privacy Test" not in serialized

    assert client.post("/api/admin/alerts/read").status_code == 200
    assert client.get("/api/admin/alerts").json()["unread_count"] == 0

    # Push subscription validation & persistence
    bad_push = client.post("/api/admin/push/subscribe", json={"endpoint": "http://insecure.local"})
    assert bad_push.status_code == 400
    ok_push = client.post(
        "/api/admin/push/subscribe",
        json={"endpoint": "https://web.push.apple.com/test-sub-1", "platform": "ios-pwa"},
    )
    assert ok_push.status_code == 200 and ok_push.json()["subscribed"] is True
    del_push = client.delete("/api/admin/push/subscribe")
    assert del_push.status_code == 200 and del_push.json()["subscribed"] is False

    # Unauthenticated alerts & push access denied
    client.cookies.clear()
    assert client.get("/api/admin/alerts").status_code == 401
    assert client.post("/api/admin/push/subscribe", json={"endpoint": "https://example.com"}).status_code == 401
