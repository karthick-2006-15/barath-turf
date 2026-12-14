"""Admin-protected blocked slots management with atomic lock/booking protection."""
from datetime import datetime, timezone
from pathlib import Path
import sys
from typing import Dict, List, Set

from fastapi import APIRouter, HTTPException, Request

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from database import get_db
from models.blocked_slot import BlockedSlot, BlockedSlotCreate
from routes.auth import require_roles
from services.audit import log_audit_event
from services.pricing import CANONICAL_SLOTS, parse_booking_date
from services.slot_locks import release_expired_locks

router = APIRouter(prefix="/blocked-slots", tags=["blocked-slots"])


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _validate_date(date_str: str) -> str:
    clean = (date_str or "").strip()
    try:
        parse_booking_date(clean)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return clean


def _validate_slot_ids(slot_ids: List[int]) -> List[int]:
    if not slot_ids:
        raise HTTPException(status_code=400, detail="Select at least one slot ID")
    unique: List[int] = []
    seen: Set[int] = set()
    for sid in slot_ids:
        if sid not in CANONICAL_SLOTS:
            raise HTTPException(status_code=400, detail=f"Invalid slot_id: {sid}")
        if sid not in seen:
            seen.add(sid)
            unique.append(sid)
    return unique


async def _get_occupied_slot_map(db, booking_date: str, candidate_ids: List[int]) -> Dict[int, str]:
    """Return {slot_id: status} for any slot holding a CONFIRMED booking or active PENDING_PAYMENT lock."""
    if not candidate_ids:
        return {}
    occupied: Dict[int, str] = {}
    locks = await db.slot_locks.find(
        {"booking_date": booking_date, "slot_id": {"$in": candidate_ids}},
        {"_id": 0, "slot_id": 1, "status": 1},
    ).to_list(100)
    for l in locks:
        sid = l.get("slot_id")
        if sid in candidate_ids:
            occupied[sid] = (l.get("status") or "CONFIRMED").upper()

    # Defense-in-depth check on confirmed operational bookings directly
    confirmed_bookings = await db.bookings.find(
        {"booking_date": booking_date, "booking_status": "CONFIRMED"},
        {"_id": 0, "slots": 1},
    ).to_list(500)
    for b in confirmed_bookings:
        for s in b.get("slots", []):
            sid = s.get("slot_id")
            if sid in candidate_ids:
                occupied[sid] = "CONFIRMED"
    return occupied


@router.post("", response_model=BlockedSlot)
async def create_blocked_slots(blocked_input: BlockedSlotCreate, request: Request):
    """Block one or more open slots for maintenance/private event (OWNER / ADMIN)."""
    actor = await require_roles(request, "OWNER", "ADMIN")
    db = get_db()
    target_date = _validate_date(blocked_input.date)
    requested_ids = _validate_slot_ids(blocked_input.slot_ids)
    reason = (blocked_input.reason or "").strip()[:240] or "Maintenance / Private Event"

    await release_expired_locks(db)

    occupied = await _get_occupied_slot_map(db, target_date, requested_ids)
    if occupied:
        conflicts = sorted(occupied.keys())
        raise HTTPException(
            status_code=409,
            detail=f"Cannot block slots that are already booked or reserved: {conflicts}",
        )

    now_iso = _now_iso()
    existing = await db.blocked_slots.find_one({"date": target_date}, {"_id": 0})
    if existing:
        merged_ids = sorted(set(existing.get("slot_ids") or []) | set(requested_ids))
        await db.blocked_slots.update_one(
            {"date": target_date},
            {
                "$set": {
                    "slot_ids": merged_ids,
                    "reason": reason,
                    "updated_at": now_iso,
                }
            },
        )
        await log_audit_event(
            db,
            action="SLOT_BLOCKED",
            actor=actor,
            target_id=target_date,
            previous_value={"slot_ids": existing.get("slot_ids", []), "reason": existing.get("reason", "")},
            new_value={"slot_ids": merged_ids, "added_slot_ids": requested_ids, "reason": reason},
            reason=reason,
        )
        existing["slot_ids"] = merged_ids
        existing["reason"] = reason
        existing["updated_at"] = now_iso
        return BlockedSlot(**existing)

    blocked = BlockedSlot(
        date=target_date,
        slot_ids=sorted(requested_ids),
        reason=reason,
        created_by_user_id=actor["user_id"],
        created_by_name=actor.get("name", actor.get("email", "")),
        created_by_role=actor.get("role", "ADMIN"),
        updated_at=now_iso,
    )
    await db.blocked_slots.insert_one(blocked.dict())
    await log_audit_event(
        db,
        action="SLOT_BLOCKED",
        actor=actor,
        target_id=target_date,
        previous_value=None,
        new_value={"slot_ids": blocked.slot_ids, "reason": reason},
        reason=reason,
    )
    return blocked


@router.get("/{date}")
async def get_blocked_slots(date: str):
    """Get maintenance/private-event blocked slots for a YYYY-MM-DD date."""
    target_date = _validate_date(date)
    db = get_db()
    await release_expired_locks(db)
    blocked = await db.blocked_slots.find_one({"date": target_date}, {"_id": 0})
    if not blocked or not blocked.get("slot_ids"):
        return {
            "date": target_date,
            "slot_ids": [],
            "eligible_slot_ids": [],
            "locked_overlap_slot_ids": [],
            "blocked_count": 0,
            "reason": "",
        }
    slot_ids = list(blocked.get("slot_ids") or [])
    occupied = await _get_occupied_slot_map(db, target_date, slot_ids)
    eligible = [sid for sid in slot_ids if sid not in occupied]
    return {
        "date": target_date,
        "slot_ids": slot_ids,
        "eligible_slot_ids": eligible,
        "locked_overlap_slot_ids": sorted(occupied.keys()),
        "blocked_count": len(eligible),
        "reason": blocked.get("reason", ""),
    }


@router.delete("/{date}/slots/{slot_id}")
async def unblock_single_slot(date: str, slot_id: int, request: Request):
    """
    Remove a single admin-created maintenance block (OWNER / ADMIN only).
    Never removes or modifies confirmed bookings or active customer reservations.
    """
    actor = await require_roles(request, "OWNER", "ADMIN")
    target_date = _validate_date(date)
    if slot_id not in CANONICAL_SLOTS:
        raise HTTPException(status_code=400, detail=f"Invalid slot_id: {slot_id}")

    db = get_db()
    await release_expired_locks(db)

    occupied = await _get_occupied_slot_map(db, target_date, [slot_id])
    if slot_id in occupied:
        if occupied[slot_id] == "CONFIRMED":
            raise HTTPException(
                status_code=409,
                detail="Cannot unblock a slot containing a confirmed booking.",
            )
        raise HTTPException(
            status_code=409,
            detail="Cannot unblock a slot containing an active customer reservation.",
        )

    existing = await db.blocked_slots.find_one({"date": target_date}, {"_id": 0})
    if not existing or slot_id not in (existing.get("slot_ids") or []):
        raise HTTPException(status_code=404, detail="No maintenance blocks exist for this date.")

    now_iso = _now_iso()
    updated = await db.blocked_slots.find_one_and_update(
        {"date": target_date, "slot_ids": slot_id},
        {"$pull": {"slot_ids": slot_id}, "$set": {"updated_at": now_iso}},
        return_document=True,
    )
    remaining_ids = list((updated or {}).get("slot_ids") or [])
    if not remaining_ids:
        await db.blocked_slots.delete_one({"date": target_date, "slot_ids": []})

    await log_audit_event(
        db,
        action="SLOT_UNBLOCKED",
        actor=actor,
        target_id=f"{target_date}:{slot_id}",
        previous_value={"date": target_date, "slot_ids": existing.get("slot_ids", [])},
        new_value={"date": target_date, "slot_ids": remaining_ids, "removed_slot_id": slot_id},
        reason=f"Unblocked single slot {slot_id}",
    )
    return {
        "message": "Successfully removed 1 blocked slot.",
        "date": target_date,
        "slot_id": slot_id,
        "removed_count": 1,
        "remaining_slot_ids": remaining_ids,
    }


@router.delete("/{date}")
async def delete_blocked_slots(date: str, request: Request):
    """
    Clear all eligible maintenance/private-event slot blocks for a date (OWNER / ADMIN only).
    Never removes confirmed bookings, active payment locks, or customer records.
    """
    actor = await require_roles(request, "OWNER", "ADMIN")
    target_date = _validate_date(date)
    db = get_db()
    await release_expired_locks(db)

    existing = await db.blocked_slots.find_one({"date": target_date}, {"_id": 0})
    raw_ids = list((existing or {}).get("slot_ids") or [])
    if not existing or not raw_ids:
        raise HTTPException(status_code=404, detail="No maintenance blocks exist for this date.")

    occupied = await _get_occupied_slot_map(db, target_date, raw_ids)
    eligible_ids = [sid for sid in raw_ids if sid not in occupied]
    skipped_ids = sorted(occupied.keys())

    if not eligible_ids:
        raise HTTPException(
            status_code=409,
            detail="Cannot unblock a slot containing a confirmed booking.",
        )

    now_iso = _now_iso()
    if skipped_ids:
        await db.blocked_slots.update_one(
            {"date": target_date},
            {"$pull": {"slot_ids": {"$in": eligible_ids}}, "$set": {"updated_at": now_iso}},
        )
    else:
        result = await db.blocked_slots.delete_one({"date": target_date})
        if result.deleted_count == 0:
            raise HTTPException(status_code=404, detail="No maintenance blocks exist for this date.")

    removed_count = len(eligible_ids)
    await log_audit_event(
        db,
        action="SLOT_UNBLOCKED",
        actor=actor,
        target_id=target_date,
        previous_value=existing,
        new_value={"remaining_slot_ids": skipped_ids, "removed_slot_ids": eligible_ids},
        reason=f"Cleared {removed_count} maintenance block(s)",
    )
    plural = "" if removed_count == 1 else "s"
    return {
        "message": f"Successfully removed {removed_count} blocked slot{plural}.",
        "date": target_date,
        "removed_count": removed_count,
        "removed_slot_ids": eligible_ids,
        "skipped_locked_slots": skipped_ids,
    }
