"""Public availability, booking lookup, and admin-protected booking endpoints."""
from datetime import datetime, timezone
from pathlib import Path
import sys
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Request

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from database import get_db
from models.booking import Booking, BookingCreate
from routes.auth import get_current_user, require_roles
from routes.payments import mask_phone_number
from services.audit import emit_admin_alert, log_audit_event, sync_customer_summary
from services.pricing import CANONICAL_SLOTS, get_slot_price, is_weekend_date, parse_booking_date
from services.slot_locks import release_expired_locks, release_locks_for_bookings

router = APIRouter(prefix="/bookings", tags=["bookings"])


def deserialize_booking(doc: dict) -> dict:
    """Convert MongoDB doc to Booking model fields, removing _id and parsing dates."""
    doc = dict(doc)
    doc.pop("_id", None)
    if isinstance(doc.get("created_at"), str):
        doc["created_at"] = datetime.fromisoformat(doc["created_at"])
    if isinstance(doc.get("updated_at"), str):
        doc["updated_at"] = datetime.fromisoformat(doc["updated_at"])
    if "booking_status" not in doc and doc.get("status"):
        doc["booking_status"] = doc["status"].upper()
    return doc


@router.post("")
async def create_booking(_: BookingCreate):
    """Disabled: direct unverified booking confirmation is a security vulnerability."""
    raise HTTPException(
        status_code=403,
        detail="Direct unverified booking is disabled. Initiate payment via /api/payments/razorpay/create-order.",
    )


@router.post("/recurring")
async def create_recurring_booking():
    """Disabled: recurring bookings must be paid and verified through Razorpay Checkout."""
    raise HTTPException(
        status_code=403,
        detail="Direct unverified recurring booking is disabled. Initiate payment via /api/payments/razorpay/create-order.",
    )


@router.get("", response_model=List[Booking])
async def get_bookings(
    request: Request, date: Optional[str] = None, status: Optional[str] = None
):
    """Get all bookings (admin-authenticated to protect customer PII)."""
    await get_current_user(request)
    db = get_db()
    await release_expired_locks(db)
    query = {}
    if date:
        query["booking_date"] = date
    if status:
        query["$or"] = [{"booking_status": status}, {"status": status}]

    bookings = await db.bookings.find(query).sort("created_at", -1).to_list(1000)
    return [Booking(**deserialize_booking(b)) for b in bookings]


@router.get("/availability/{date}")
async def get_availability(date: str):
    """
    Get unavailable slots for a specific YYYY-MM-DD date.
    Releases expired PENDING_PAYMENT locks first and preserves CONFIRMED locks.
    """
    db = get_db()
    await release_expired_locks(db)

    locks = await db.slot_locks.find(
        {"booking_date": date}, {"_id": 0, "slot_id": 1, "booking_id": 1, "status": 1}
    ).to_list(100)
    locked_slot_ids = [l["slot_id"] for l in locks]
    confirmed_lock_ids = [l["slot_id"] for l in locks if l.get("status") == "CONFIRMED"]
    reserved_slot_ids = sorted(
        {l["slot_id"] for l in locks if l.get("status") != "CONFIRMED"}
    )

    # Backward compatibility for any legacy pre-migration confirmed bookings without slot_locks
    legacy_bookings = await db.bookings.find(
        {
            "booking_date": date,
            "booking_status": {"$exists": False},
            "status": "confirmed",
            "payment_status": {"$ne": "rejected"},
        },
        {"_id": 0, "slots": 1},
    ).to_list(1000)
    legacy_slot_ids = [s["slot_id"] for b in legacy_bookings for s in b.get("slots", [])]

    blocked = await db.blocked_slots.find_one({"date": date}, {"_id": 0, "slot_ids": 1})
    blocked_slot_ids = sorted(
        {int(sid) for sid in ((blocked or {}).get("slot_ids") or []) if str(sid).isdigit()}
    )

    booked_slot_ids = sorted(set(confirmed_lock_ids + legacy_slot_ids))
    unavailable_slots = sorted(set(locked_slot_ids + legacy_slot_ids + blocked_slot_ids))

    booked_set = set(booked_slot_ids)
    reserved_set = set(reserved_slot_ids)
    blocked_set = set(blocked_slot_ids)

    try:
        parse_booking_date(date)
        weekend = is_weekend_date(date)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    morning_rate = get_slot_price("morning", weekend)
    night_rate = get_slot_price("night", weekend)

    canonical_slots = []
    for sid, meta in CANONICAL_SLOTS.items():
        if sid in booked_set:
            slot_status = "BOOKED"
        elif sid in reserved_set:
            slot_status = "TEMPORARILY_RESERVED"
        elif sid in blocked_set:
            slot_status = "BLOCKED"
        else:
            slot_status = "AVAILABLE"

        canonical_slots.append(
            {
                "slot_id": sid,
                "time": meta["time"],
                "type": meta["type"],
                "price": morning_rate if meta["type"] == "morning" else night_rate,
                "status": slot_status,
            }
        )

    confirmed_count = await db.bookings.count_documents(
        {
            "booking_date": date,
            "$or": [
                {"booking_status": "CONFIRMED", "payment_status": "PAID"},
                {"booking_status": {"$exists": False}, "status": "confirmed"},
            ],
        }
    )

    return {
        "date": date,
        "is_weekend": weekend,
        "rates": {
            "morning": morning_rate,
            "night": night_rate,
        },
        "advance_percent": 30,
        "slots": canonical_slots,
        "unavailable_slots": unavailable_slots,
        "booked_slots": booked_slot_ids,
        "reserved_slots": reserved_slot_ids,
        "blocked_slots": blocked_slot_ids,
        "total_bookings": confirmed_count,
    }


@router.get("/{booking_id}", response_model=Booking)
async def get_booking(booking_id: str):
    """Get a specific booking by booking_id (phone masked on public lookup)."""
    db = get_db()
    await release_expired_locks(db)
    booking = await db.bookings.find_one({"booking_id": booking_id})
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    doc = deserialize_booking(booking)
    doc["customer_phone"] = mask_phone_number(doc.get("customer_phone", ""))
    return Booking(**doc)


@router.delete("/{booking_id}")
async def cancel_booking(booking_id: str, request: Request):
    """Cancel a booking (admin-authenticated) and release its slot locks."""
    actor = await require_roles(request, "OWNER", "ADMIN")
    db = get_db()
    existing = await db.bookings.find_one({"booking_id": booking_id}, {"_id": 0})
    if not existing or existing.get("booking_status") == "CANCELLED":
        raise HTTPException(status_code=404, detail="Booking not found or already cancelled")

    now_iso = datetime.now(timezone.utc).isoformat()
    await db.bookings.update_one(
        {"booking_id": booking_id, "booking_status": {"$ne": "CANCELLED"}},
        {
            "$set": {
                "booking_status": "CANCELLED",
                "status": "CANCELLED",
                "updated_at": now_iso,
            }
        },
    )

    await release_locks_for_bookings(db, [booking_id], status_filter=None)
    await sync_customer_summary(db, existing.get("customer_phone", ""))
    await log_audit_event(
        db,
        action="BOOKING_CANCELLED",
        actor=actor,
        booking_id=booking_id,
        previous_value={"booking_status": existing.get("booking_status")},
        new_value={"booking_status": "CANCELLED"},
        reason="Cancelled via bookings endpoint",
    )
    await emit_admin_alert(
        db,
        event_type="BOOKING_CANCELLED",
        title=f"Booking Cancelled · {booking_id}",
        body=f"Slots on {existing.get('booking_date', '')} released to availability.",
        booking_id=booking_id,
        target_route="/admin/bookings",
    )
    return {"message": "Booking cancelled successfully. Slots are now available.", "booking_id": booking_id}
