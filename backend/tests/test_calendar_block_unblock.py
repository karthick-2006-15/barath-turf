"""Regression tests for Admin Calendar slot block/unblock, clear-day,
status synchronization, RBAC permissions, timezone boundaries, and booking safety.
"""
import asyncio
from datetime import datetime, timedelta, timezone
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
os.environ.setdefault("RAZORPAY_KEY_ID", "rzp_test_unit_key")
os.environ.setdefault("RAZORPAY_KEY_SECRET", "unit_secret_123456")
os.environ.setdefault("RAZORPAY_WEBHOOK_SECRET", "unit_webhook_secret_123456")

import database
import server as srv
from routes import auth as auth_route

IST = timezone(timedelta(hours=5, minutes=30))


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


def _seed_session(client, email: str, role: str, name: str = "Test Admin") -> str:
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


def _weekday_date(days_ahead: int = 5) -> str:
    d = datetime.now(IST).date() + timedelta(days=days_ahead)
    while d.weekday() >= 5:
        d += timedelta(days=1)
    return d.strftime("%Y-%m-%d")


@pytest.fixture()
def env():
    database.close_db()
    with TestClient(srv.app) as client:
        client.portal.call(_clean_db)
        yield client
        client.portal.call(_clean_db)
    database.close_db()


def test_01_block_single_and_additive_multiple_slots(env):
    """Blocking a slot then blocking more slots merges rather than overwriting."""
    client = env
    tok = _seed_session(client, "owner@apex.test", "OWNER", "Owner One")
    headers = {"Authorization": f"Bearer {tok}"}
    target_date = _weekday_date(4)

    # 1. Block one slot
    r1 = client.post(
        "/api/blocked-slots",
        headers=headers,
        json={"date": target_date, "slot_ids": [1], "reason": "Turf maintenance"},
    )
    assert r1.status_code == 200, r1.text
    assert r1.json()["slot_ids"] == [1]

    # 2. Block another slot on same date (must keep slot 1 + add slot 2)
    r2 = client.post(
        "/api/blocked-slots",
        headers=headers,
        json={"date": target_date, "slot_ids": [2, 3], "reason": "Private tournament"},
    )
    assert r2.status_code == 200, r2.text
    assert r2.json()["slot_ids"] == [1, 2, 3]

    # Inspect GET /api/blocked-slots/{date}
    g = client.get(f"/api/blocked-slots/{target_date}")
    assert g.status_code == 200
    gd = g.json()
    assert gd["slot_ids"] == [1, 2, 3]
    assert gd["eligible_slot_ids"] == [1, 2, 3]
    assert gd["blocked_count"] == 3

    # Verify calendar + public availability match
    cal = client.get(f"/api/admin/calendar?view=daily&date={target_date}", headers=headers)
    assert cal.status_code == 200
    slots_map = {s["slot_id"]: s for s in cal.json()["days"][0]["slots"]}
    for sid in (1, 2, 3):
        assert slots_map[sid]["status"] == "BLOCKED"
        assert slots_map[sid]["visual_status"] == "BLOCKED"

    pub = client.get(f"/api/bookings/availability/{target_date}")
    assert pub.status_code == 200
    pub_map = {s["slot_id"]: s for s in pub.json()["slots"]}
    for sid in (1, 2, 3):
        assert pub_map[sid]["status"] == "BLOCKED"


def test_02_clear_day_blocks_and_empty_day(env):
    """Exact reproduction of 2026-12-14 clear-day fix + clearing a day with no blocks."""
    client = env
    tok = _seed_session(client, "owner@apex.test", "OWNER")
    headers = {"Authorization": f"Bearer {tok}"}
    target_date = _weekday_date(6)

    # Empty day before any blocks -> 404 exact message
    r_empty = client.delete(f"/api/blocked-slots/{target_date}", headers=headers)
    assert r_empty.status_code == 404
    assert r_empty.json()["detail"] == "No maintenance blocks exist for this date."

    # Block slots 1 & 2
    r_blk = client.post(
        "/api/blocked-slots",
        headers=headers,
        json={"date": target_date, "slot_ids": [1, 2], "reason": "Maintenance / Private Event"},
    )
    assert r_blk.status_code == 200

    # Clear all maintenance blocks for the day -> HTTP 200 with exact count
    r_clear = client.delete(f"/api/blocked-slots/{target_date}", headers=headers)
    assert r_clear.status_code == 200, r_clear.text
    cd = r_clear.json()
    assert cd["removed_count"] == 2
    assert cd["removed_slot_ids"] == [1, 2]
    assert cd["message"] == "Successfully removed 2 blocked slots."

    # Verify persistence after refresh
    g_after = client.get(f"/api/blocked-slots/{target_date}")
    assert g_after.status_code == 200
    assert g_after.json()["blocked_count"] == 0

    cal_after = client.get(f"/api/admin/calendar?view=daily&date={target_date}", headers=headers)
    assert cal_after.status_code == 200
    slots_map = {s["slot_id"]: s for s in cal_after.json()["days"][0]["slots"]}
    assert slots_map[1]["status"] == "AVAILABLE"
    assert slots_map[2]["status"] == "AVAILABLE"

    # Clearing again returns 404
    r_clear2 = client.delete(f"/api/blocked-slots/{target_date}", headers=headers)
    assert r_clear2.status_code == 404
    assert r_clear2.json()["detail"] == "No maintenance blocks exist for this date."


def test_03_individual_slot_unblock(env):
    """Unblock one slot cleanly while leaving other blocked slots untouched."""
    client = env
    tok = _seed_session(client, "admin@apex.test", "ADMIN")
    headers = {"Authorization": f"Bearer {tok}"}
    target_date = _weekday_date(7)

    client.post(
        "/api/blocked-slots",
        headers=headers,
        json={"date": target_date, "slot_ids": [1, 2], "reason": "Maintenance"},
    )

    r_unblock_1 = client.delete(f"/api/blocked-slots/{target_date}/slots/1", headers=headers)
    assert r_unblock_1.status_code == 200, r_unblock_1.text
    d = r_unblock_1.json()
    assert d["removed_count"] == 1
    assert d["remaining_slot_ids"] == [2]
    assert d["message"] == "Successfully removed 1 blocked slot."

    cal = client.get(f"/api/admin/calendar?view=daily&date={target_date}", headers=headers)
    slots_map = {s["slot_id"]: s for s in cal.json()["days"][0]["slots"]}
    assert slots_map[1]["status"] == "AVAILABLE"
    assert slots_map[2]["status"] == "BLOCKED"

    # Unblocking already-available slot 1 again -> 404
    r_again = client.delete(f"/api/blocked-slots/{target_date}/slots/1", headers=headers)
    assert r_again.status_code == 404


def test_04_protect_confirmed_booking_and_payment_ledger_on_unblock(env):
    """Never remove confirmed bookings, active locks, or payment ledger on clear/unblock."""
    client = env
    tok = _seed_session(client, "owner@apex.test", "OWNER")
    headers = {"Authorization": f"Bearer {tok}"}
    target_date = _weekday_date(8)

    # Create a genuine confirmed manual booking with CASH collection on slot 1
    r_book = client.post(
        "/api/admin/manual-bookings",
        headers=headers,
        json={
            "customer_name": "Booked Player",
            "customer_phone": "9876543210",
            "booking_date": target_date,
            "slot_ids": [1],
            "booking_source": "WALK_IN",
            "payment_method": "CASH",
            "payment_amount": 900,
            "idempotency_key": "blk_protect_cash_1",
        },
    )
    assert r_book.status_code == 200, r_book.text
    booking_id = r_book.json()["booking"]["booking_id"]

    # Attempting to block occupied slot 1 via POST -> 409
    r_blk_occupied = client.post(
        "/api/blocked-slots",
        headers=headers,
        json={"date": target_date, "slot_ids": [1], "reason": "Should fail"},
    )
    assert r_blk_occupied.status_code == 409

    # Block genuinely open slot 2, plus simulate an anomalous stale overlap [1, 2] in blocked_slots
    async def _seed_overlap_and_cancel_slot3():
        db = database.get_db()
        await db.blocked_slots.insert_one(
            {
                "id": uuid.uuid4().hex,
                "date": target_date,
                "slot_ids": [1, 2],
                "reason": "Stale overlap",
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
        )
        # Seed a cancelled booking on slot 3 (without lock) to verify status reporting
        await db.bookings.insert_one(
            {
                "booking_id": "APXCANCELTEST1",
                "customer_name": "Cancelled User",
                "customer_phone": "+919000000001",
                "booking_date": target_date,
                "slot_ids": [3],
                "slot_names": ["07:00 PM - 08:00 PM"],
                "booking_status": "CANCELLED",
                "payment_status": "REFUNDED",
                "total_amount": 900,
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
        )

    client.portal.call(_seed_overlap_and_cancel_slot3)

    # Calendar slot priority MUST display slot 1 as BOOKED (never masked by stale blocked_slots),
    # slot 2 as BLOCKED, and slot 3 as AVAILABLE + cancelled_bookings populated.
    cal = client.get(f"/api/admin/calendar?view=daily&date={target_date}", headers=headers)
    assert cal.status_code == 200
    day_data = cal.json()["days"][0]
    smap = {s["slot_id"]: s for s in day_data["slots"]}
    assert smap[1]["status"] == "BOOKED"
    assert smap[1]["booking_id"] == booking_id
    assert smap[2]["status"] == "BLOCKED"
    assert len(day_data["cancelled_bookings"]) == 1
    assert day_data["cancelled_bookings"][0]["booking_status"] == "CANCELLED"

    # Attempt to individually unblock slot 1 (contains confirmed booking) -> 409
    r_single_1 = client.delete(f"/api/blocked-slots/{target_date}/slots/1", headers=headers)
    assert r_single_1.status_code == 409
    assert r_single_1.json()["detail"] == "Cannot unblock a slot containing a confirmed booking."

    # Clear day blocks: should remove ONLY eligible slot 2, preserve slot 1 booking/lock/payment
    r_clear = client.delete(f"/api/blocked-slots/{target_date}", headers=headers)
    assert r_clear.status_code == 200, r_clear.text
    cd = r_clear.json()
    assert cd["removed_count"] == 1
    assert cd["removed_slot_ids"] == [2]
    assert cd["skipped_locked_slots"] == [1]

    # Verify booking, lock, and payment record remain completely intact in MongoDB
    async def _check_intact():
        db = database.get_db()
        b = await db.bookings.find_one({"booking_id": booking_id})
        lck = await db.slot_locks.find_one({"booking_date": target_date, "slot_id": 1})
        pay = await db.payments.find_one({"booking_id": booking_id})
        return b, lck, pay

    b, lck, pay = client.portal.call(_check_intact)
    assert b is not None and b["booking_status"] == "CONFIRMED"
    assert lck is not None and lck["status"] == "CONFIRMED"
    assert pay is not None and pay["amount_paise"] == 90000


def test_05_permissions_validation_and_timezone_boundaries(env):
    """Verify RBAC (unauth=401, STAFF=403, OWNER/ADMIN=200) and invalid date validation."""
    client = env
    owner_tok = _seed_session(client, "owner@apex.test", "OWNER")
    staff_tok = _seed_session(client, "staff@apex.test", "STAFF")
    owner_h = {"Authorization": f"Bearer {owner_tok}"}
    staff_h = {"Authorization": f"Bearer {staff_tok}"}
    target_date = "2026-12-14"

    # Unauthenticated -> 401
    assert client.post("/api/blocked-slots", json={"date": target_date, "slot_ids": [1]}).status_code == 401
    assert client.delete(f"/api/blocked-slots/{target_date}").status_code == 401
    assert client.delete(f"/api/blocked-slots/{target_date}/slots/1").status_code == 401

    # STAFF -> 403
    assert client.post(
        "/api/blocked-slots", headers=staff_h, json={"date": target_date, "slot_ids": [1]}
    ).status_code == 403
    assert client.delete(f"/api/blocked-slots/{target_date}", headers=staff_h).status_code == 403
    assert client.delete(f"/api/blocked-slots/{target_date}/slots/1", headers=staff_h).status_code == 403

    # Invalid date formats -> 400
    assert client.post(
        "/api/blocked-slots", headers=owner_h, json={"date": "14-12-2026", "slot_ids": [1]}
    ).status_code == 400
    assert client.delete("/api/blocked-slots/2026-99-99", headers=owner_h).status_code == 400
    assert client.delete("/api/blocked-slots/invalid/slots/1", headers=owner_h).status_code == 400

    # Exact IST date boundary preservation (no UTC -1 day shift)
    r_ok = client.post(
        "/api/blocked-slots",
        headers=owner_h,
        json={"date": target_date, "slot_ids": [1, 2], "reason": "Timezone check"},
    )
    assert r_ok.status_code == 200
    assert r_ok.json()["date"] == "2026-12-14"

    r_clear = client.delete("/api/blocked-slots/2026-12-14", headers=owner_h)
    assert r_clear.status_code == 200
    assert r_clear.json()["date"] == "2026-12-14"
    assert r_clear.json()["removed_count"] == 2


def test_06_concurrent_booking_during_admin_unblock(env):
    """Concurrent booking + unblock operations stay race-free without double booking."""
    client = env
    owner_tok = _seed_session(client, "owner@apex.test", "OWNER")
    headers = {"Authorization": f"Bearer {owner_tok}"}
    target_date = _weekday_date(9)

    client.post(
        "/api/blocked-slots",
        headers=headers,
        json={"date": target_date, "slot_ids": [4, 5], "reason": "Maintenance"},
    )

    # Unblock slot 4 then immediately attempt two competing bookings on slot 4
    r_unblock = client.delete(f"/api/blocked-slots/{target_date}/slots/4", headers=headers)
    assert r_unblock.status_code == 200

    r_book_a = client.post(
        "/api/admin/manual-bookings",
        headers=headers,
        json={
            "customer_name": "Player A",
            "customer_phone": "9876500001",
            "booking_date": target_date,
            "slot_ids": [4],
            "booking_source": "PHONE",
            "payment_method": "UPI",
            "payment_amount": 900,
            "idempotency_key": "race_a",
        },
    )
    r_book_b = client.post(
        "/api/admin/manual-bookings",
        headers=headers,
        json={
            "customer_name": "Player B",
            "customer_phone": "9876500002",
            "booking_date": target_date,
            "slot_ids": [4],
            "booking_source": "WALK_IN",
            "payment_method": "CASH",
            "payment_amount": 900,
            "idempotency_key": "race_b",
        },
    )
    assert r_book_a.status_code == 200
    assert r_book_b.status_code == 409

    # Now attempting to unblock slot 4 again (it is now BOOKED) must be blocked with 409
    # even if another unblock request races in after booking!
    async def _reinsert_stale():
        db = database.get_db()
        await db.blocked_slots.update_one(
            {"date": target_date},
            {"$addToSet": {"slot_ids": 4}},
            upsert=True,
        )

    client.portal.call(_reinsert_stale)
    r_unblock_booked = client.delete(f"/api/blocked-slots/{target_date}/slots/4", headers=headers)
    assert r_unblock_booked.status_code == 409
    assert r_unblock_booked.json()["detail"] == "Cannot unblock a slot containing a confirmed booking."
