"""Comprehensive test suite for Razorpay payment flow, webhooks, slot locking, and notifications."""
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
from routes import payments as payments_route
from services import notifications as notif_service


class FakeRazorpayClient:
    """In-memory Razorpay Test-Mode simulator implementing orders & payments REST contracts."""

    def __init__(self):
        self.orders = {}
        self.payments = {}
        self.order_seq = 1
        self.pay_seq = 1

    async def create_order(self, amount_paise, receipt, notes=None, currency="INR"):
        oid = f"order_test_{self.order_seq:04d}_{uuid.uuid4().hex[:6]}"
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
        pid = f"pay_test_{self.pay_seq:04d}_{uuid.uuid4().hex[:6]}"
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
    """Captures sent confirmation messages and simulates delivery failures on demand."""

    def __init__(self, should_fail=False):
        self.provider = "twilio_whatsapp"
        self.should_fail = should_fail
        self.sent_calls = []

    async def send(self, booking, message):
        self.sent_calls.append({"booking_id": booking["booking_id"], "phone": booking["customer_phone"], "message": message})
        if self.should_fail:
            return {
                "status": "FAILED",
                "provider": self.provider,
                "message_id": "",
                "error": "Simulated gateway timeout",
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


def _future_weekday(offset_days: int = 10) -> str:
    d = datetime.now(timezone.utc).date() + timedelta(days=offset_days)
    while d.weekday() in (5, 6):
        d += timedelta(days=1)
    return d.isoformat()


@pytest.fixture(autouse=True)
def reset_db_and_fakes(monkeypatch):
    # Reset Motor client on each test to bind to TestClient's event loop cleanly
    database.close_db()

    fake_rzp = FakeRazorpayClient()
    fake_notif = FakeNotificationSender(should_fail=False)

    monkeypatch.setattr(payments_route, "get_razorpay_client", lambda: fake_rzp)
    monkeypatch.setattr(notif_service, "get_notification_sender", lambda: fake_notif)

    with TestClient(srv.app) as client:
        # Clean test collections before each test
        async def _clean():
            db = database.get_db()
            await db.bookings.delete_many({})
            await db.slot_locks.delete_many({})
            await db.payment_events.delete_many({})
            await db.blocked_slots.delete_many({})
            await db.admin_users.delete_many({})
            await db.admin_sessions.delete_many({})

        client.portal.call(_clean)
        yield client, fake_rzp, fake_notif

    database.close_db()


def _create_admin_session(client):
    token = f"adm_tok_{uuid.uuid4().hex}"
    uid = f"adm_{uuid.uuid4().hex[:8]}"

    async def _seed():
        db = database.get_db()
        await db.admin_users.insert_one(
            {"user_id": uid, "email": "admin@apex.test", "name": "Admin Tester", "is_admin": True}
        )
        await db.admin_sessions.insert_one(
            {
                "user_id": uid,
                "session_token": token,
                "expires_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
            }
        )

    client.portal.call(_seed)
    return {"Authorization": f"Bearer {token}"}


def test_direct_unverified_booking_endpoints_disabled(reset_db_and_fakes):
    client, _, _ = reset_db_and_fakes
    date_str = _future_weekday(11)
    r1 = client.post(
        "/api/bookings",
        json={
            "customer_name": "Attacker",
            "customer_phone": "9876543210",
            "booking_date": date_str,
            "slots": [{"slot_id": 15, "time": "07:00 AM - 08:00 AM", "type": "morning", "price": 1}],
            "total_amount": 1,
            "advance_paid": 0,
        },
    )
    assert r1.status_code == 403

    r2 = client.post("/api/bookings/recurring", json={})
    assert r2.status_code == 403


def test_01_successful_razorpay_payment_and_notification(reset_db_and_fakes):
    client, fake_rzp, fake_notif = reset_db_and_fakes
    date_str = _future_weekday(12)

    # Create order for weekday morning slot 15 (₹700 total, ₹210 advance)
    res = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Arjun Mehta",
            "customer_phone": "9876543210",
            "booking_date": date_str,
            "slot_ids": [15],
        },
    )
    assert res.status_code == 200, res.text
    order = res.json()
    assert order["total_amount"] == 700
    assert order["advance_paid"] == 210
    assert order["remaining_amount"] == 490
    assert order["amount_paise"] == 21000
    assert order["booking_status"] == "PENDING_PAYMENT"
    assert order["payment_status"] == "PENDING"

    # Simulate captured Razorpay payment
    pay = fake_rzp.seed_payment(order["razorpay_order_id"], status="captured")
    sig = _sign_checkout(order["razorpay_order_id"], pay["id"])

    verify_res = client.post(
        "/api/payments/razorpay/verify",
        json={
            "booking_id": order["booking_id"],
            "razorpay_order_id": order["razorpay_order_id"],
            "razorpay_payment_id": pay["id"],
            "razorpay_signature": sig,
        },
    )
    assert verify_res.status_code == 200, verify_res.text
    vdata = verify_res.json()
    assert vdata["verified"] is True
    assert vdata["booking_status"] == "CONFIRMED"
    assert vdata["payment_status"] == "PAID"

    b = vdata["bookings"][0]
    assert b["payment_id"] == pay["id"]
    assert b["notification_status"] == "SENT"

    # Verify exact confirmation message format
    assert len(fake_notif.sent_calls) == 1
    msg = fake_notif.sent_calls[0]["message"]
    assert "APEX SPORTS ARENA" in msg
    assert "Booking Confirmed Successfully!" in msg
    assert f"Booking ID: {order['booking_id']}" in msg
    assert "Total Amount: ₹700" in msg
    assert "Advance Paid: ₹210" in msg
    assert "Balance at Venue: ₹490" in msg

    # Slot remains unavailable
    avail = client.get(f"/api/bookings/availability/{date_str}").json()
    assert 15 in avail["unavailable_slots"]


def test_02_failed_payment_releases_slot(reset_db_and_fakes):
    client, fake_rzp, fake_notif = reset_db_and_fakes
    date_str = _future_weekday(13)

    order = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Kiran",
            "customer_phone": "9876500001",
            "booking_date": date_str,
            "slot_ids": [16],
        },
    ).json()

    fake_rzp.seed_payment(order["razorpay_order_id"], status="failed", error_description="Insufficient funds")

    # Slot is temporarily locked before failure
    assert 16 in client.get(f"/api/bookings/availability/{date_str}").json()["unavailable_slots"]

    fail_res = client.post(
        "/api/payments/razorpay/mark-failed",
        json={
            "booking_id": order["booking_id"],
            "razorpay_order_id": order["razorpay_order_id"],
            "reason": "Insufficient funds",
        },
    )
    assert fail_res.status_code == 200
    assert fail_res.json()["booking_status"] == "FAILED"
    assert len(fake_notif.sent_calls) == 0

    # Slot is immediately free again
    assert 16 not in client.get(f"/api/bookings/availability/{date_str}").json()["unavailable_slots"]


def test_03_customer_closes_checkout_without_paying_releases_slot(reset_db_and_fakes):
    client, _, _ = reset_db_and_fakes
    date_str = _future_weekday(14)

    order = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Vikram",
            "customer_phone": "9876500002",
            "booking_date": date_str,
            "slot_ids": [17],
        },
    ).json()

    assert 17 in client.get(f"/api/bookings/availability/{date_str}").json()["unavailable_slots"]

    cancel_res = client.post(f"/api/payments/razorpay/cancel-pending/{order['booking_id']}")
    assert cancel_res.status_code == 200
    assert cancel_res.json()["released"] is True
    assert cancel_res.json()["booking_status"] == "CANCELLED"
    assert 17 not in client.get(f"/api/bookings/availability/{date_str}").json()["unavailable_slots"]


def test_04_refresh_payment_page_and_12_lost_connection_polls_and_confirms(reset_db_and_fakes):
    client, fake_rzp, fake_notif = reset_db_and_fakes
    date_str = _future_weekday(15)

    order = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Neha",
            "customer_phone": "9876500003",
            "booking_date": date_str,
            "slot_ids": [18],
        },
    ).json()

    # Before payment: polling shows PENDING_PAYMENT
    s1 = client.get(f"/api/payments/razorpay/status/{order['booking_id']}").json()
    assert s1["verified"] is False
    assert s1["booking_status"] == "PENDING_PAYMENT"

    # Payment captures at Razorpay while frontend disconnected (no /verify called)
    pay = fake_rzp.seed_payment(order["razorpay_order_id"], status="captured")

    # Refresh / reconnect poll automatically verifies with Razorpay API and confirms!
    s2 = client.get(f"/api/payments/razorpay/status/{order['booking_id']}").json()
    assert s2["verified"] is True
    assert s2["booking_status"] == "CONFIRMED"
    assert s2["payment_status"] == "PAID"
    assert s2["bookings"][0]["payment_id"] == pay["id"]
    assert len(fake_notif.sent_calls) == 1


def test_05_duplicate_webhook_and_11_duplicate_notification_prevention(reset_db_and_fakes):
    client, fake_rzp, fake_notif = reset_db_and_fakes
    date_str = _future_weekday(16)

    order = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Rahul",
            "customer_phone": "9876500004",
            "booking_date": date_str,
            "slot_ids": [19],
        },
    ).json()
    pay = fake_rzp.seed_payment(order["razorpay_order_id"], status="captured")

    body_bytes = json.dumps(
        {
            "event": "payment.captured",
            "payload": {"payment": {"entity": {"id": pay["id"], "order_id": order["razorpay_order_id"]}}},
        }
    ).encode("utf-8")
    sig = _sign_webhook(body_bytes)

    r1 = client.post(
        "/api/payments/razorpay/webhook",
        content=body_bytes,
        headers={"X-Razorpay-Signature": sig, "X-Razorpay-Event-Id": "evt_dup_001"},
    )
    assert r1.status_code == 200
    assert r1.json()["booking_status"] == "CONFIRMED"

    # Same event ID retried by Razorpay
    r2 = client.post(
        "/api/payments/razorpay/webhook",
        content=body_bytes,
        headers={"X-Razorpay-Signature": sig, "X-Razorpay-Event-Id": "evt_dup_001"},
    )
    assert r2.status_code == 200
    assert r2.json()["status"] == "duplicate_ignored"

    # Different event ID (e.g., order.paid) for the same payment
    body2 = json.dumps(
        {
            "event": "order.paid",
            "payload": {
                "order": {"entity": {"id": order["razorpay_order_id"]}},
                "payment": {"entity": {"id": pay["id"], "order_id": order["razorpay_order_id"]}},
            },
        }
    ).encode("utf-8")
    r3 = client.post(
        "/api/payments/razorpay/webhook",
        content=body2,
        headers={"X-Razorpay-Signature": _sign_webhook(body2), "X-Razorpay-Event-Id": "evt_dup_002"},
    )
    assert r3.status_code == 200
    assert r3.json()["already_processed"] is True

    # Customer must receive exactly ONE confirmation message
    assert len(fake_notif.sent_calls) == 1


def test_06_delayed_webhook_after_verify_or_poll(reset_db_and_fakes):
    client, fake_rzp, fake_notif = reset_db_and_fakes
    date_str = _future_weekday(17)

    order = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Deepak",
            "customer_phone": "9876500005",
            "booking_date": date_str,
            "slot_ids": [20],
        },
    ).json()
    pay = fake_rzp.seed_payment(order["razorpay_order_id"], status="captured")

    # Poll resolves first while webhook is delayed
    s = client.get(f"/api/payments/razorpay/status/{order['booking_id']}").json()
    assert s["booking_status"] == "CONFIRMED"

    # Delayed webhook arrives later
    body = json.dumps(
        {
            "event": "payment.captured",
            "payload": {"payment": {"entity": {"id": pay["id"], "order_id": order["razorpay_order_id"]}}},
        }
    ).encode("utf-8")
    wh = client.post(
        "/api/payments/razorpay/webhook",
        content=body,
        headers={"X-Razorpay-Signature": _sign_webhook(body), "X-Razorpay-Event-Id": "evt_delayed_1"},
    )
    assert wh.status_code == 200
    assert wh.json()["already_processed"] is True
    assert len(fake_notif.sent_calls) == 1


def test_07_invalid_payment_and_webhook_signatures(reset_db_and_fakes):
    client, fake_rzp, fake_notif = reset_db_and_fakes
    date_str = _future_weekday(18)

    order = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Sonia",
            "customer_phone": "9876500006",
            "booking_date": date_str,
            "slot_ids": [21],
        },
    ).json()
    pay = fake_rzp.seed_payment(order["razorpay_order_id"], status="captured")

    bad_verify = client.post(
        "/api/payments/razorpay/verify",
        json={
            "booking_id": order["booking_id"],
            "razorpay_order_id": order["razorpay_order_id"],
            "razorpay_payment_id": pay["id"],
            "razorpay_signature": "forged_signature",
        },
    )
    assert bad_verify.status_code == 400

    # Invalid webhook signature
    body = json.dumps({"event": "payment.captured"}).encode("utf-8")
    bad_wh = client.post(
        "/api/payments/razorpay/webhook",
        content=body,
        headers={"X-Razorpay-Signature": "wrong_sig"},
    )
    assert bad_wh.status_code == 400
    assert len(fake_notif.sent_calls) == 0


def test_08_incorrect_payment_amount_rejected(reset_db_and_fakes):
    client, fake_rzp, fake_notif = reset_db_and_fakes
    date_str = _future_weekday(19)

    # Server ignores client price tampering because CreateOrderRequest only takes slot_ids
    order = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Manipulator",
            "customer_phone": "9876500007",
            "booking_date": date_str,
            "slot_ids": [22],
        },
    ).json()
    assert order["advance_paid"] == 210

    # Underpaid Razorpay payment (₹100 instead of ₹210) must be rejected
    underpaid = fake_rzp.seed_payment(order["razorpay_order_id"], status="captured", amount_paise=10000)
    sig = _sign_checkout(order["razorpay_order_id"], underpaid["id"])
    res = client.post(
        "/api/payments/razorpay/verify",
        json={
            "booking_id": order["booking_id"],
            "razorpay_order_id": order["razorpay_order_id"],
            "razorpay_payment_id": underpaid["id"],
            "razorpay_signature": sig,
        },
    )
    assert res.status_code == 400
    assert "mismatch" in res.json()["detail"].lower()
    assert len(fake_notif.sent_calls) == 0


def test_09_two_customers_same_slot_prevented(reset_db_and_fakes):
    client, _, _ = reset_db_and_fakes
    date_str = _future_weekday(20)

    r1 = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Player One",
            "customer_phone": "9876500008",
            "booking_date": date_str,
            "slot_ids": [1],
        },
    )
    assert r1.status_code == 200

    r2 = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Player Two",
            "customer_phone": "9876500009",
            "booking_date": date_str,
            "slot_ids": [1],
        },
    )
    assert r2.status_code == 409


def test_10_payment_succeeds_but_notification_fails_and_admin_retries(reset_db_and_fakes, monkeypatch):
    client, fake_rzp, _ = reset_db_and_fakes
    date_str = _future_weekday(21)

    failing_sender = FakeNotificationSender(should_fail=True)
    monkeypatch.setattr(notif_service, "get_notification_sender", lambda: failing_sender)

    order = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Priya",
            "customer_phone": "9876500010",
            "booking_date": date_str,
            "slot_ids": [23],
        },
    ).json()
    pay = fake_rzp.seed_payment(order["razorpay_order_id"], status="captured")
    sig = _sign_checkout(order["razorpay_order_id"], pay["id"])

    verify_res = client.post(
        "/api/payments/razorpay/verify",
        json={
            "booking_id": order["booking_id"],
            "razorpay_order_id": order["razorpay_order_id"],
            "razorpay_payment_id": pay["id"],
            "razorpay_signature": sig,
        },
    )
    assert verify_res.status_code == 200
    vdata = verify_res.json()
    # Booking MUST remain confirmed & paid despite notification failure
    assert vdata["booking_status"] == "CONFIRMED"
    assert vdata["payment_status"] == "PAID"
    assert vdata["bookings"][0]["notification_status"] == "FAILED"

    # Now provider recovers and admin retries notification
    ok_sender = FakeNotificationSender(should_fail=False)
    monkeypatch.setattr(notif_service, "get_notification_sender", lambda: ok_sender)
    headers = _create_admin_session(client)
    retry_res = client.post(
        f"/api/admin/bookings/{order['booking_id']}/retry-notification",
        headers=headers,
    )
    assert retry_res.status_code == 200
    assert retry_res.json()["sent"] is True
    assert len(ok_sender.sent_calls) == 1


def test_expired_reservation_releases_slot_and_protects_paid_slots(reset_db_and_fakes):
    client, fake_rzp, _ = reset_db_and_fakes
    date_str = _future_weekday(22)

    order1 = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Slow User",
            "customer_phone": "9876500011",
            "booking_date": date_str,
            "slot_ids": [24],
        },
    ).json()

    # Force expiry in DB
    past_iso = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()

    async def _expire():
        db = database.get_db()
        await db.slot_locks.update_many(
            {"booking_id": order1["booking_id"]}, {"$set": {"expires_at": past_iso}}
        )
        await db.bookings.update_many(
            {"booking_id": order1["booking_id"]}, {"$set": {"payment_expires_at": past_iso}}
        )

    client.portal.call(_expire)

    # Availability auto-releases expired slot
    avail = client.get(f"/api/bookings/availability/{date_str}").json()
    assert 24 not in avail["unavailable_slots"]

    # Another user reserves and pays for slot 24
    order2 = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Fast User",
            "customer_phone": "9876500012",
            "booking_date": date_str,
            "slot_ids": [24],
        },
    ).json()
    pay2 = fake_rzp.seed_payment(order2["razorpay_order_id"], status="captured")
    sig2 = _sign_checkout(order2["razorpay_order_id"], pay2["id"])
    r2 = client.post(
        "/api/payments/razorpay/verify",
        json={
            "booking_id": order2["booking_id"],
            "razorpay_order_id": order2["razorpay_order_id"],
            "razorpay_payment_id": pay2["id"],
            "razorpay_signature": sig2,
        },
    )
    assert r2.json()["booking_status"] == "CONFIRMED"

    # Delayed webhook arrives for expired order1: must NOT double-book!
    pay1 = fake_rzp.seed_payment(order1["razorpay_order_id"], status="captured")
    wh_body = json.dumps(
        {
            "event": "payment.captured",
            "payload": {"payment": {"entity": {"id": pay1["id"], "order_id": order1["razorpay_order_id"]}}},
        }
    ).encode("utf-8")
    wh = client.post(
        "/api/payments/razorpay/webhook",
        content=wh_body,
        headers={"X-Razorpay-Signature": _sign_webhook(wh_body), "X-Razorpay-Event-Id": "evt_late_conflict"},
    )
    assert wh.status_code == 200
    assert wh.json()["booking_status"] == "CONFLICT_REFUND_REQUIRED"
    assert wh.json()["payment_status"] == "PAID_CONFLICT"


def test_admin_endpoints_and_blocked_slots_require_auth(reset_db_and_fakes):
    client, _, _ = reset_db_and_fakes
    date_str = _future_weekday(23)

    assert client.get("/api/bookings").status_code == 401
    assert client.post("/api/blocked-slots", json={"date": date_str, "slot_ids": [1]}).status_code == 401
    assert client.delete(f"/api/bookings/APX_FAKE").status_code == 401

    headers = _create_admin_session(client)
    blk = client.post(
        "/api/blocked-slots",
        json={"date": date_str, "slot_ids": [2], "reason": "Maintenance"},
        headers=headers,
    )
    assert blk.status_code == 200
    assert 2 in client.get(f"/api/bookings/availability/{date_str}").json()["unavailable_slots"]


def test_reg1_checkout_dismiss_inflight_upi_and_late_capture_from_cancelled(reset_db_and_fakes):
    client, fake_rzp, fake_notif = reset_db_and_fakes
    date_str = _future_weekday(24)

    # Part A: In-flight authorized payment must NOT be cancelled on checkout dismiss
    order_a = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "UPI InFlight",
            "customer_phone": "9876500021",
            "booking_date": date_str,
            "slot_ids": [3],
        },
    ).json()
    pay_a = fake_rzp.seed_payment(order_a["razorpay_order_id"], status="authorized")

    dismiss_res = client.post(f"/api/payments/razorpay/cancel-pending/{order_a['booking_id']}")
    assert dismiss_res.status_code == 200
    assert dismiss_res.json()["released"] is False
    assert dismiss_res.json()["booking_status"] == "PENDING_PAYMENT"
    assert 3 in client.get(f"/api/bookings/availability/{date_str}").json()["unavailable_slots"]

    # UPI settles to captured -> webhook confirms booking
    fake_rzp.payments[pay_a["id"]]["status"] = "captured"
    wh_body_a = json.dumps(
        {
            "event": "payment.captured",
            "payload": {"payment": {"entity": {"id": pay_a["id"], "order_id": order_a["razorpay_order_id"]}}},
        }
    ).encode("utf-8")
    wh_a = client.post(
        "/api/payments/razorpay/webhook",
        content=wh_body_a,
        headers={"X-Razorpay-Signature": _sign_webhook(wh_body_a), "X-Razorpay-Event-Id": "evt_inflight_a"},
    )
    assert wh_a.status_code == 200
    assert wh_a.json()["booking_status"] == "CONFIRMED"

    # Part B: Booking cancelled before payment showed up, then genuine payment.captured arrives while slot still free
    order_b = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Late Webhook",
            "customer_phone": "9876500022",
            "booking_date": date_str,
            "slot_ids": [4],
        },
    ).json()
    cancel_b = client.post(f"/api/payments/razorpay/cancel-pending/{order_b['booking_id']}")
    assert cancel_b.json()["booking_status"] == "CANCELLED"

    pay_b = fake_rzp.seed_payment(order_b["razorpay_order_id"], status="captured")
    wh_body_b = json.dumps(
        {
            "event": "payment.captured",
            "payload": {"payment": {"entity": {"id": pay_b["id"], "order_id": order_b["razorpay_order_id"]}}},
        }
    ).encode("utf-8")
    wh_b = client.post(
        "/api/payments/razorpay/webhook",
        content=wh_body_b,
        headers={"X-Razorpay-Signature": _sign_webhook(wh_body_b), "X-Razorpay-Event-Id": "evt_late_cancel_b"},
    )
    assert wh_b.status_code == 200
    assert wh_b.json()["booking_status"] == "CONFIRMED"
    assert wh_b.json()["payment_status"] == "PAID"
    assert 4 in client.get(f"/api/bookings/availability/{date_str}").json()["unavailable_slots"]
    assert len(fake_notif.sent_calls) == 2


def test_reg2_status_poll_recovers_captured_payment_after_local_expiry(reset_db_and_fakes):
    client, fake_rzp, fake_notif = reset_db_and_fakes
    date_str = _future_weekday(25)

    order = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Boundary User",
            "customer_phone": "9876500023",
            "booking_date": date_str,
            "slot_ids": [5],
        },
    ).json()
    pay = fake_rzp.seed_payment(order["razorpay_order_id"], status="captured")

    past_iso = (datetime.now(timezone.utc) - timedelta(minutes=2)).isoformat()

    async def _expire():
        db = database.get_db()
        await db.slot_locks.update_many(
            {"booking_id": order["booking_id"]}, {"$set": {"expires_at": past_iso}}
        )

    client.portal.call(_expire)

    # Even though release_expired_locks marks it EXPIRED, status polling checks Razorpay and confirms
    poll_res = client.get(f"/api/payments/razorpay/status/{order['booking_id']}")
    assert poll_res.status_code == 200
    pdata = poll_res.json()
    assert pdata["verified"] is True
    assert pdata["booking_status"] == "CONFIRMED"
    assert pdata["payment_status"] == "PAID"
    assert pdata["bookings"][0]["payment_id"] == pay["id"]
    assert len(fake_notif.sent_calls) == 1


def test_reg3_webhook_transient_error_allows_safe_retry_with_same_event_id(reset_db_and_fakes, monkeypatch):
    client, fake_rzp, fake_notif = reset_db_and_fakes
    date_str = _future_weekday(26)

    order = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Retry User",
            "customer_phone": "9876500024",
            "booking_date": date_str,
            "slot_ids": [6],
        },
    ).json()
    pay = fake_rzp.seed_payment(order["razorpay_order_id"], status="captured")

    wh_body = json.dumps(
        {
            "event": "payment.captured",
            "payload": {"payment": {"entity": {"id": pay["id"], "order_id": order["razorpay_order_id"]}}},
        }
    ).encode("utf-8")
    headers = {"X-Razorpay-Signature": _sign_webhook(wh_body), "X-Razorpay-Event-Id": "evt_transient_retry"}

    original_fetch = fake_rzp.fetch_payment

    async def _flaky_fetch(pid):
        raise payments_route.RazorpayError("Transient Razorpay timeout", status_code=503)

    monkeypatch.setattr(fake_rzp, "fetch_payment", _flaky_fetch)
    r_fail = client.post("/api/payments/razorpay/webhook", content=wh_body, headers=headers)
    assert r_fail.status_code == 503

    # Restore Razorpay and retry with the EXACT same X-Razorpay-Event-Id
    monkeypatch.setattr(fake_rzp, "fetch_payment", original_fetch)
    r_ok = client.post("/api/payments/razorpay/webhook", content=wh_body, headers=headers)
    assert r_ok.status_code == 200
    assert r_ok.json()["booking_status"] == "CONFIRMED"
    assert len(fake_notif.sent_calls) == 1

    # Subsequent duplicate retry with same event_id IS ignored
    r_dup = client.post("/api/payments/razorpay/webhook", content=wh_body, headers=headers)
    assert r_dup.status_code == 200
    assert r_dup.json()["status"] == "duplicate_ignored"


def test_reg4_partial_multislot_conflict_rolls_back_all_locks(reset_db_and_fakes):
    client, fake_rzp, _ = reset_db_and_fakes
    date_str = _future_weekday(27)

    # User 1 reserves two slots [7, 8]
    order1 = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Multi Slot Slow",
            "customer_phone": "9876500025",
            "booking_date": date_str,
            "slot_ids": [7, 8],
        },
    ).json()

    # Expire order1
    past_iso = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()

    async def _expire():
        db = database.get_db()
        await db.slot_locks.update_many(
            {"booking_id": order1["booking_id"]}, {"$set": {"expires_at": past_iso}}
        )

    client.portal.call(_expire)

    # User 2 reserves and pays ONLY for slot 8
    order2 = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Single Slot Fast",
            "customer_phone": "9876500026",
            "booking_date": date_str,
            "slot_ids": [8],
        },
    ).json()
    pay2 = fake_rzp.seed_payment(order2["razorpay_order_id"], status="captured")
    client.post(
        "/api/payments/razorpay/verify",
        json={
            "booking_id": order2["booking_id"],
            "razorpay_order_id": order2["razorpay_order_id"],
            "razorpay_payment_id": pay2["id"],
            "razorpay_signature": _sign_checkout(order2["razorpay_order_id"], pay2["id"]),
        },
    )

    # Delayed webhook arrives for order1 -> conflict on slot 8; slot 7 MUST NOT remain orphaned!
    pay1 = fake_rzp.seed_payment(order1["razorpay_order_id"], status="captured")
    wh_body = json.dumps(
        {
            "event": "payment.captured",
            "payload": {"payment": {"entity": {"id": pay1["id"], "order_id": order1["razorpay_order_id"]}}},
        }
    ).encode("utf-8")
    wh = client.post(
        "/api/payments/razorpay/webhook",
        content=wh_body,
        headers={"X-Razorpay-Signature": _sign_webhook(wh_body), "X-Razorpay-Event-Id": "evt_partial_conflict"},
    )
    assert wh.status_code == 200
    assert wh.json()["booking_status"] == "CONFLICT_REFUND_REQUIRED"

    avail = client.get(f"/api/bookings/availability/{date_str}").json()["unavailable_slots"]
    assert 8 in avail
    assert 7 not in avail


def test_reg5_twilio_content_sid_omits_body_and_stale_claim_recovers(reset_db_and_fakes, monkeypatch):
    client, _, _ = reset_db_and_fakes
    captured_requests = []

    class _MockResp:
        status_code = 201
        text = "{}"

        def json(self):
            return {"sid": "SM_TEMPLATE_OK"}

    class _MockAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, data=None, auth=None, **kwargs):
            captured_requests.append({"url": url, "data": data, "auth": auth})
            return _MockResp()

    monkeypatch.setenv("NOTIFICATION_PROVIDER", "twilio_whatsapp")
    monkeypatch.setenv("TWILIO_ACCOUNT_SID", "AC_TEST")
    monkeypatch.setenv("TWILIO_AUTH_TOKEN", "TOK_TEST")
    monkeypatch.setenv("TWILIO_WHATSAPP_FROM", "whatsapp:+14155238886")
    monkeypatch.setenv("TWILIO_CONTENT_SID", "HX_APPROVED_TEMPLATE")
    monkeypatch.setattr(notif_service, "get_notification_sender", notif_service.NotificationSender)
    monkeypatch.setattr(notif_service.httpx, "AsyncClient", _MockAsyncClient)

    bid = "APX_STALE_CLAIM_TEST"
    stale_time = (datetime.now(timezone.utc) - timedelta(seconds=120)).isoformat()

    async def _seed_and_send():
        db = database.get_db()
        await db.bookings.insert_one(
            {
                "booking_id": bid,
                "customer_name": "Template Tester",
                "customer_phone": "9876543210",
                "booking_date": "2026-12-25",
                "slots": [{"slot_id": 15, "time": "07:00 AM - 08:00 AM", "type": "morning", "price": 700}],
                "total_amount": 700,
                "advance_paid": 210,
                "remaining_amount": 490,
                "booking_status": "CONFIRMED",
                "payment_status": "PAID",
                "notification_status": "SENDING",
                "notification_claimed_at": stale_time,
                "whatsapp_sent": False,
            }
        )
        res1 = await notif_service.send_booking_confirmation_once(db, bid)
        # Second call after SENT must be skipped
        res2 = await notif_service.send_booking_confirmation_once(db, bid, force_retry=True)
        return res1, res2

    res1, res2 = client.portal.call(_seed_and_send)
    assert res1["sent"] is True
    assert res2["skipped"] is True
    assert len(captured_requests) == 1

    sent_data = captured_requests[0]["data"]
    assert sent_data["To"] == "whatsapp:+919876543210"
    assert sent_data["ContentSid"] == "HX_APPROVED_TEMPLATE"
    assert "Body" not in sent_data
    vars_json = json.loads(sent_data["ContentVariables"])
    assert vars_json == {
        "1": "Template Tester",
        "2": bid,
        "3": "2026-12-25",
        "4": "07:00 AM - 08:00 AM",
        "5": "700",
        "6": "210",
        "7": "490",
    }


def test_reg6_single_admin_bootstrap_cookie_flags_and_public_phone_masking(reset_db_and_fakes, monkeypatch):
    client, fake_rzp, _ = reset_db_and_fakes
    from routes import auth as auth_route

    monkeypatch.setenv("ADMIN_EMAILS", "")

    mock_profiles = {
        "sess_first": {"email": "owner@apex.com", "name": "Owner", "picture": ""},
        "sess_second": {"email": "intruder@gmail.com", "name": "Intruder", "picture": ""},
    }

    class _AuthResp:
        def __init__(self, code, data):
            self.status_code = code
            self._data = data

        def json(self):
            return self._data

    class _MockAuthClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, headers=None, **kwargs):
            sid = (headers or {}).get("X-Session-ID")
            if sid in mock_profiles:
                return _AuthResp(200, mock_profiles[sid])
            return _AuthResp(401, {})

    monkeypatch.setattr(auth_route.httpx, "AsyncClient", _MockAuthClient)

    # First user bootstraps successfully (HTTP -> no Secure cookie)
    r_first = client.post("/api/auth/session", headers={"X-Session-ID": "sess_first"})
    assert r_first.status_code == 200
    cookie_header_http = r_first.headers.get("set-cookie", "").lower()
    assert "httponly" in cookie_header_http
    assert "samesite=lax" in cookie_header_http

    # Second Google user MUST be rejected with 403 even when ADMIN_EMAILS is empty!
    r_second = client.post("/api/auth/session", headers={"X-Session-ID": "sess_second"})
    assert r_second.status_code == 403

    # Original bootstrapped owner can still log in over HTTPS -> Secure; SameSite=None
    r_https = client.post(
        "/api/auth/session",
        headers={"X-Session-ID": "sess_first", "X-Forwarded-Proto": "https"},
    )
    assert r_https.status_code == 200
    cookie_header_https = r_https.headers.get("set-cookie", "").lower()
    assert "secure" in cookie_header_https
    assert "samesite=none" in cookie_header_https

    # Verify public endpoints mask customer_phone while admin endpoint retains full phone
    date_str = _future_weekday(28)
    order = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Privacy Check",
            "customer_phone": "+919876543210",
            "booking_date": date_str,
            "slot_ids": [9],
        },
    ).json()
    pay = fake_rzp.seed_payment(order["razorpay_order_id"], status="captured")
    verify_res = client.post(
        "/api/payments/razorpay/verify",
        json={
            "booking_id": order["booking_id"],
            "razorpay_order_id": order["razorpay_order_id"],
            "razorpay_payment_id": pay["id"],
            "razorpay_signature": _sign_checkout(order["razorpay_order_id"], pay["id"]),
        },
    ).json()
    assert verify_res["bookings"][0]["customer_phone"] == "+91 ******3210"

    pub_get = client.get(f"/api/bookings/{order['booking_id']}").json()
    assert pub_get["customer_phone"] == "+91 ******3210"

    admin_headers = _create_admin_session(client)
    adm_list = client.get("/api/admin/bookings", headers=admin_headers).json()
    matched = [b for b in adm_list if b["booking_id"] == order["booking_id"]]
    assert matched[0]["customer_phone"] == "+919876543210"
