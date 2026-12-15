"""End-to-end verification tests for in-person CASH/UPI balance collection
on 30% Razorpay advance bookings and RBAC / idempotency / over-collection guards.
"""
import asyncio
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import os
from pathlib import Path
import sys
import uuid

import httpx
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


class FakeRazorpayClient:
    def __init__(self):
        self.orders = {}
        self.payments = {}
        self.seq = 1

    async def create_order(self, amount_paise, receipt, notes=None, currency="INR"):
        oid = f"order_adv_{self.seq:04d}_{uuid.uuid4().hex[:6]}"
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
        pid = f"pay_adv_{self.seq:04d}_{uuid.uuid4().hex[:6]}"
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


def _seed_session(
    client, email: str, role: str, name: str = "Test Staff", is_active: bool = True
) -> str:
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
                "is_active": is_active,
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


def _weekday_date(days_ahead: int = 5) -> str:
    d = datetime.now(timezone.utc).date() + timedelta(days=days_ahead)
    while d.weekday() >= 5:
        d += timedelta(days=1)
    return d.strftime("%Y-%m-%d")


def _create_verified_razorpay_booking(
    client, fake_rzp, booking_date: str, slot_id: int = 1, payment_option: str = "ADVANCE"
):
    order_res = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": f"Player Slot {slot_id}",
            "customer_phone": "9876543210",
            "booking_date": booking_date,
            "slot_ids": [slot_id],
            "payment_option": payment_option,
        },
    )
    assert order_res.status_code == 200, order_res.text
    order = order_res.json()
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
    v = verify_res.json()
    assert v["verified"] is True
    assert v["booking_status"] == "CONFIRMED"
    return v["booking_id"], pay["id"], v


@pytest.fixture()
def env(monkeypatch):
    database.close_db()
    fake_rzp = FakeRazorpayClient()
    monkeypatch.setattr(payments_route, "get_razorpay_client", lambda: fake_rzp)

    with TestClient(srv.app) as client:
        client.portal.call(_clean_db)
        yield client, fake_rzp
        client.portal.call(_clean_db)

    database.close_db()


def test_case_01_advance_30_percent_plus_cash_collection(env):
    """Case 1: 30% Razorpay advance (₹270/₹900) + remaining 70% (₹630) paid in CASH."""
    client, fake_rzp = env
    staff_tok = _seed_session(client, "staff@apex.test", "STAFF", "Turf Staff")
    headers = {"Authorization": f"Bearer {staff_tok}"}
    target_date = _weekday_date(4)

    # Slot 1 on weekday = ₹900; 30% advance = ₹270; remaining = ₹630
    booking_id, rzp_pid, _ = _create_verified_razorpay_booking(
        client, fake_rzp, target_date, slot_id=1, payment_option="ADVANCE"
    )

    # Verify it appears in /api/admin/payments balance_pending for STAFF
    pay_dir = client.get("/api/admin/payments", headers=headers).json()
    pending_ids = [b["booking_id"] for b in pay_dir["balance_pending"]]
    assert booking_id in pending_ids

    # Collect remaining ₹630 via CASH
    res = client.post(
        f"/api/admin/bookings/{booking_id}/collect-balance",
        headers=headers,
        json={
            "amount": 630,
            "method": "CASH",
            "notes": "Collected remaining cash at turf desk",
            "idempotency_key": "cash_full_630",
        },
    )
    assert res.status_code == 200, res.text
    data = res.json()
    b = data["booking"]
    assert b["online_amount_paid"] == 270
    assert b["venue_amount_collected"] == 630
    assert b["amount_paid_total"] == 900
    assert b["remaining_balance"] == 0
    assert b["settlement_status"] == "PAID"
    assert b["payment_id"] == rzp_pid
    assert data["payment_record"]["method"] == "CASH"
    assert data["payment_record"]["amount_paise"] == 63000

    # Verify booking details payment_breakdown & collection history
    det = client.get(f"/api/admin/bookings/{booking_id}/details", headers=headers).json()
    bd = det["payment_breakdown"]
    assert bd["total_amount"] == 900
    assert bd["online_advance_paid"] == 270
    assert bd["cash_collected"] == 630
    assert bd["upi_collected"] == 0
    assert bd["total_collected"] == 900
    assert bd["outstanding_balance"] == 0
    assert bd["payment_status"] == "PAID"
    assert len(det["payment_history"]) == 2
    assert det["payment_history"][0]["payment_type"] == "ONLINE_ADVANCE"
    assert det["payment_history"][0]["amount"] == 270
    assert det["payment_history"][1]["payment_type"] == "VENUE_BALANCE"
    assert det["payment_history"][1]["method"] == "CASH"
    assert det["payment_history"][1]["amount"] == 630


def test_case_02_advance_30_percent_plus_upi_collection(env):
    """Case 2: 30% Razorpay advance (₹270/₹900) + remaining 70% (₹630) paid via UPI."""
    client, fake_rzp = env
    admin_tok = _seed_session(client, "admin@apex.test", "ADMIN", "Arena Admin")
    headers = {"Authorization": f"Bearer {admin_tok}"}
    target_date = _weekday_date(5)

    booking_id, rzp_pid, _ = _create_verified_razorpay_booking(
        client, fake_rzp, target_date, slot_id=2, payment_option="ADVANCE"
    )

    res = client.post(
        f"/api/admin/bookings/{booking_id}/collect-balance",
        headers=headers,
        json={
            "amount": 630,
            "method": "UPI",
            "transaction_ref": "UPIUTR43218900",
            "notes": "GPay scanned at counter",
            "idempotency_key": "upi_full_630",
        },
    )
    assert res.status_code == 200, res.text
    b = res.json()["booking"]
    assert b["online_amount_paid"] == 270
    assert b["venue_amount_collected"] == 630
    assert b["amount_paid_total"] == 900
    assert b["remaining_balance"] == 0
    assert b["settlement_status"] == "PAID"
    assert b["payment_id"] == rzp_pid

    det = client.get(f"/api/admin/bookings/{booking_id}/details", headers=headers).json()
    bd = det["payment_breakdown"]
    assert bd["online_advance_paid"] == 270
    assert bd["cash_collected"] == 0
    assert bd["upi_collected"] == 630
    assert bd["total_collected"] == 900
    assert bd["outstanding_balance"] == 0
    assert bd["payment_status"] == "PAID"
    assert det["payment_history"][1]["transaction_ref"] == "UPIUTR43218900"


def test_case_03_partial_collection_then_second_collection(env):
    """Case 3: ₹270 online + ₹300 partial Cash -> ₹330 left -> ₹330 UPI -> ₹0 left & PAID."""
    client, fake_rzp = env
    owner_tok = _seed_session(client, "owner@apex.test", "OWNER", "Owner")
    headers = {"Authorization": f"Bearer {owner_tok}"}
    target_date = _weekday_date(6)

    booking_id, _, _ = _create_verified_razorpay_booking(
        client, fake_rzp, target_date, slot_id=3, payment_option="ADVANCE"
    )

    # First partial collection: ₹300 CASH
    r1 = client.post(
        f"/api/admin/bookings/{booking_id}/collect-balance",
        headers=headers,
        json={
            "amount": 300,
            "method": "CASH",
            "notes": "First partial cash",
            "idempotency_key": "part_cash_300",
        },
    )
    assert r1.status_code == 200, r1.text
    b1 = r1.json()["booking"]
    assert b1["online_amount_paid"] == 270
    assert b1["venue_amount_collected"] == 300
    assert b1["amount_paid_total"] == 570
    assert b1["remaining_balance"] == 330
    assert b1["settlement_status"] == "PARTIALLY_PAID"

    # Second collection: ₹330 UPI
    r2 = client.post(
        f"/api/admin/bookings/{booking_id}/collect-balance",
        headers=headers,
        json={
            "amount": 330,
            "method": "UPI",
            "transaction_ref": "UPIUTR330",
            "notes": "Remaining balance UPI",
            "idempotency_key": "part_upi_330",
        },
    )
    assert r2.status_code == 200, r2.text
    b2 = r2.json()["booking"]
    assert b2["online_amount_paid"] == 270
    assert b2["venue_amount_collected"] == 630
    assert b2["amount_paid_total"] == 900
    assert b2["remaining_balance"] == 0
    assert b2["settlement_status"] == "PAID"

    det = client.get(f"/api/admin/bookings/{booking_id}/details", headers=headers).json()
    assert det["payment_breakdown"]["cash_collected"] == 300
    assert det["payment_breakdown"]["upi_collected"] == 330
    assert det["payment_breakdown"]["total_collected"] == 900
    assert len(det["payment_history"]) == 3


def test_case_04_and_05_and_07_over_collection_concurrency_idempotency_and_settled_guard(env):
    """Cases 4, 5 & 7: Reject over-collection & concurrent double-collection; idempotency; settled rejects further."""
    client, fake_rzp = env
    owner_tok = _seed_session(client, "owner2@apex.test", "OWNER", "Owner")
    headers = {"Authorization": f"Bearer {owner_tok}"}
    target_date = _weekday_date(7)

    # Booking A: Over-collection & idempotency checks
    bid_a, _, _ = _create_verified_razorpay_booking(
        client, fake_rzp, target_date, slot_id=4, payment_option="ADVANCE"
    )

    # Case 4a: Collect more than ₹630 outstanding -> 400
    r_over = client.post(
        f"/api/admin/bookings/{bid_a}/collect-balance",
        headers=headers,
        json={"amount": 631, "method": "CASH", "idempotency_key": "over_631"},
    )
    assert r_over.status_code == 400
    assert "exceeds" in r_over.json()["detail"].lower()

    # Case 5: Duplicate idempotency_key must not deduct twice
    r_first = client.post(
        f"/api/admin/bookings/{bid_a}/collect-balance",
        headers=headers,
        json={"amount": 630, "method": "UPI", "transaction_ref": "UTR1", "idempotency_key": "dup_key_1"},
    )
    assert r_first.status_code == 200
    assert r_first.json()["duplicate_ignored"] is False

    r_dup = client.post(
        f"/api/admin/bookings/{bid_a}/collect-balance",
        headers=headers,
        json={"amount": 630, "method": "UPI", "transaction_ref": "UTR1", "idempotency_key": "dup_key_1"},
    )
    assert r_dup.status_code == 200
    assert r_dup.json()["duplicate_ignored"] is True
    assert r_dup.json()["booking"]["remaining_balance"] == 0

    # Case 7: Already settled booking must reject new collection attempts
    r_after_paid = client.post(
        f"/api/admin/bookings/{bid_a}/collect-balance",
        headers=headers,
        json={"amount": 100, "method": "CASH", "idempotency_key": "new_after_paid"},
    )
    assert r_after_paid.status_code == 400
    assert "no remaining balance" in r_after_paid.json()["detail"].lower()

    # Case 4b: Concurrent collection requests with distinct idempotency keys cannot over-collect
    bid_b, _, _ = _create_verified_razorpay_booking(
        client, fake_rzp, target_date, slot_id=5, payment_option="ADVANCE"
    )

    async def _concurrent_collect():
        transport = httpx.ASGITransport(app=srv.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            p1 = ac.post(
                f"/api/admin/bookings/{bid_b}/collect-balance",
                headers=headers,
                json={"amount": 630, "method": "CASH", "idempotency_key": "race_1"},
            )
            p2 = ac.post(
                f"/api/admin/bookings/{bid_b}/collect-balance",
                headers=headers,
                json={"amount": 630, "method": "UPI", "idempotency_key": "race_2"},
            )
            return await asyncio.gather(p1, p2)

    res1, res2 = client.portal.call(_concurrent_collect)
    statuses = sorted([res1.status_code, res2.status_code])
    assert statuses[0] == 200
    assert statuses[1] in (400, 409)

    det_b = client.get(f"/api/admin/bookings/{bid_b}/details", headers=headers).json()
    assert det_b["payment_breakdown"]["venue_collected_total"] == 630
    assert det_b["payment_breakdown"]["outstanding_balance"] == 0


def test_case_06_and_08_rbac_and_full_online_booking_no_collection(env):
    """Cases 6 & 8: Unauthorized/deactivated/restricted STAFF rejected; 100% online booking rejects balance collection."""
    client, fake_rzp = env
    owner_tok = _seed_session(client, "owner3@apex.test", "OWNER", "Owner")
    staff_tok = _seed_session(client, "staff3@apex.test", "STAFF", "Active Staff", is_active=True)
    deactivated_tok = _seed_session(client, "oldstaff@apex.test", "STAFF", "Old Staff", is_active=False)
    target_date = _weekday_date(8)

    # Case 8: 100% full online payment booking (₹900 paid upfront via Razorpay)
    full_bid, _, _ = _create_verified_razorpay_booking(
        client, fake_rzp, target_date, slot_id=6, payment_option="FULL"
    )
    owner_h = {"Authorization": f"Bearer {owner_tok}"}
    staff_h = {"Authorization": f"Bearer {staff_tok}"}
    deact_h = {"Authorization": f"Bearer {deactivated_tok}"}

    pay_dir = client.get("/api/admin/payments", headers=owner_h).json()
    assert all(b["booking_id"] != full_bid for b in pay_dir["balance_pending"])
    assert any(b["booking_id"] == full_bid for b in pay_dir["fully_paid"])

    r_full_col = client.post(
        f"/api/admin/bookings/{full_bid}/collect-balance",
        headers=owner_h,
        json={"amount": 100, "method": "CASH", "idempotency_key": "full_no_due"},
    )
    assert r_full_col.status_code == 400
    assert "no remaining balance" in r_full_col.json()["detail"].lower()

    # Case 6: Create 30% advance booking for auth tests
    adv_bid, _, _ = _create_verified_razorpay_booking(
        client, fake_rzp, target_date, slot_id=7, payment_option="ADVANCE"
    )

    # Unauthenticated -> 401
    r_unauth = client.post(
        f"/api/admin/bookings/{adv_bid}/collect-balance",
        json={"amount": 630, "method": "CASH", "idempotency_key": "unauth_try"},
    )
    assert r_unauth.status_code == 401

    # Deactivated STAFF -> 401/403
    r_deact = client.post(
        f"/api/admin/bookings/{adv_bid}/collect-balance",
        headers=deact_h,
        json={"amount": 630, "method": "CASH", "idempotency_key": "deact_try"},
    )
    assert r_deact.status_code in (401, 403)

    # Active STAFF cannot access restricted OWNER/ADMIN endpoints -> 403
    assert (
        client.post(
            f"/api/admin/bookings/{adv_bid}/adjustment",
            headers=staff_h,
            json={"action_type": "ADJUSTMENT", "amount": 100, "reason": "Unauthorized adjust"},
        ).status_code
        == 403
    )
    assert client.get("/api/admin/reports", headers=staff_h).status_code == 403
    assert client.get("/api/admin/settings", headers=staff_h).status_code == 403
    assert (
        client.post(
            "/api/admin/staff",
            headers=staff_h,
            json={"name": "Rogue", "email": "rogue@apex.test", "role": "ADMIN", "password": "Pass1234!"},
        ).status_code
        == 403
    )

    # Active STAFF IS authorized to collect balance on adv_bid -> 200
    r_staff_ok = client.post(
        f"/api/admin/bookings/{adv_bid}/collect-balance",
        headers=staff_h,
        json={"amount": 630, "method": "UPI", "transaction_ref": "STAFFUPI1", "idempotency_key": "staff_ok_1"},
    )
    assert r_staff_ok.status_code == 200
    assert r_staff_ok.json()["payment_record"]["collected_by_role"] == "STAFF"
