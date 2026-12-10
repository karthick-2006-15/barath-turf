"""Admin-protected blocked slots management."""
from pathlib import Path
import sys

from fastapi import APIRouter, HTTPException, Request

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from database import get_db
from models.blocked_slot import BlockedSlot, BlockedSlotCreate
from routes.auth import require_roles
from services.audit import log_audit_event
from services.slot_locks import release_expired_locks

router = APIRouter(prefix="/blocked-slots", tags=["blocked-slots"])


@router.post("", response_model=BlockedSlot)
async def create_blocked_slots(blocked_input: BlockedSlotCreate, request: Request):
    """Block slots for maintenance (admin/owner only)."""
    actor = await require_roles(request, "OWNER", "ADMIN")
    db = get_db()
    await release_expired_locks(db)

    active_locks = await db.slot_locks.find(
        {"booking_date": blocked_input.date, "slot_id": {"$in": blocked_input.slot_ids}},
        {"_id": 0, "slot_id": 1, "booking_id": 1, "status": 1},
    ).to_list(50)
    if active_locks:
        conflicts = sorted({l["slot_id"] for l in active_locks})
        raise HTTPException(
            status_code=409,
            detail=f"Cannot block slots that are already booked or reserved: {conflicts}",
        )

    existing = await db.blocked_slots.find_one({"date": blocked_input.date})
    if existing:
        await db.blocked_slots.update_one(
            {"date": blocked_input.date},
            {"$set": {"slot_ids": blocked_input.slot_ids, "reason": blocked_input.reason}},
        )
        await log_audit_event(
            db,
            action="SLOT_BLOCKED",
            actor=actor,
            target_id=blocked_input.date,
            previous_value={"slot_ids": existing.get("slot_ids", []), "reason": existing.get("reason", "")},
            new_value={"slot_ids": blocked_input.slot_ids, "reason": blocked_input.reason},
            reason=blocked_input.reason or "Updated blocked slots",
        )
        existing["slot_ids"] = blocked_input.slot_ids
        existing["reason"] = blocked_input.reason
        return BlockedSlot(**existing)

    blocked = BlockedSlot(**blocked_input.dict())
    await db.blocked_slots.insert_one(blocked.dict())
    await log_audit_event(
        db,
        action="SLOT_BLOCKED",
        actor=actor,
        target_id=blocked_input.date,
        previous_value=None,
        new_value={"slot_ids": blocked_input.slot_ids, "reason": blocked_input.reason},
        reason=blocked_input.reason or "Blocked slots",
    )
    return blocked


@router.get("/{date}")
async def get_blocked_slots(date: str):
    """Get blocked slots for a specific date."""
    db = get_db()
    blocked = await db.blocked_slots.find_one({"date": date})
    if not blocked:
        return {"date": date, "slot_ids": []}
    return {"date": date, "slot_ids": blocked["slot_ids"], "reason": blocked.get("reason", "")}


@router.delete("/{date}")
async def delete_blocked_slots(date: str, request: Request):
    """Remove blocked slots for a date (admin/owner only)."""
    actor = await require_roles(request, "OWNER", "ADMIN")
    db = get_db()
    await release_expired_locks(db)

    active_locks = await db.slot_locks.find(
        {"booking_date": blocked_input.date, "slot_id": {"$in": blocked_input.slot_ids}},
        {"_id": 0, "slot_id": 1, "booking_id": 1, "status": 1},
    ).to_list(50)
    if active_locks:
        conflicts = sorted({l["slot_id"] for l in active_locks})
        raise HTTPException(
            status_code=409,
            detail=f"Cannot block slots that are already booked or reserved: {conflicts}",
        )
    existing = await db.blocked_slots.find_one({"date": date}, {"_id": 0})
    result = await db.blocked_slots.delete_one({"date": date})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="No blocked slots found for this date")
    await log_audit_event(
        db,
        action="SLOT_UNBLOCKED",
        actor=actor,
        target_id=date,
        previous_value=existing,
        new_value=None,
        reason="Removed blocked slots",
    )
    return {"message": "Blocked slots removed successfully"}
