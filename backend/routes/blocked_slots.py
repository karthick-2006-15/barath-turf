"""Admin-protected blocked slots management with atomic lock/booking protection."""
from datetime import datetime, timezone
from pathlib import Path
import sys
from typing import Any, Dict, List, Set

from fastapi import APIRouter, HTTPException, Request
from pymongo import ReturnDocument

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from database import get_db
from models.blocked_slot import BlockedSlot, BlockedSlotCreate, BlockedSlotsUnblockRequest
from routes.auth import require_roles
from services.audit import log_audit_event
from services.pricing import CANONICAL_SLOTS, parse_booking_date
from services.slot_locks import release_expired_locks

router = APIRouter(prefix="/blocked-slots", tags=["blocked-slots"])
DEFAULT_BLOCK_REASON = "Maintenance / Private Event"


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
    for raw_sid in slot_ids:
        try:
            sid = int(raw_sid)
        except (TypeError, ValueError) as exc:
            raise HTTPException(status_code=400, detail=f"Invalid slot_id: {raw_sid}") from exc
        if sid not in CANONICAL_SLOTS:
            raise HTTPException(status_code=400, detail=f"Invalid slot_id: {sid}")
        if sid not in seen:
            seen.add(sid)
            unique.append(sid)
    return unique


def _normalize_slot_ids(raw_ids: Any) -> List[int]:
    unique: List[int] = []
    seen: Set[int] = set()
    for raw in (raw_ids or []):
        try:
            sid = int(raw)
        except (TypeError, ValueError):
            continue
        if sid in CANONICAL_SLOTS and sid not in seen:
            seen.add(sid)
            unique.append(sid)
    return sorted(unique)


def _build_slot_reasons(doc: dict, slot_ids: List[int]) -> Dict[str, str]:
    fallback = (doc.get("reason") or "").strip() or DEFAULT_BLOCK_REASON
    stored = doc.get("slot_reasons") if isinstance(doc.get("slot_reasons"), dict) else {}
    return {
        str(sid): ((stored.get(str(sid)) or "").strip() or fallback)
        for sid in slot_ids
    }


def _pull_match_variants(slot_ids: List[int]) -> List[Any]:
    variants: List[Any] = []
    for sid in slot_ids:
        variants.append(sid)
        variants.append(str(sid))
    return variants


async def _get_occupied_slot_map(db, booking_date: str, candidate_ids: List[int]) -> Dict[int, str]:
    """Return {slot_id: status} for any slot holding a CONFIRMED booking or active PENDING_PAYMENT lock."""
    if not candidate_ids:
        return {}
    candidate_set = set(candidate_ids)
    occupied: Dict[int, str] = {}
    locks = await db.slot_locks.find(
        {"booking_date": booking_date, "slot_id": {"$in": candidate_ids}},
        {"_id": 0, "slot_id": 1, "status": 1},
    ).to_list(100)
    for lock in locks:
        try:
            sid = int(lock.get("slot_id"))
        except (TypeError, ValueError):
            continue
        if sid in candidate_set:
            occupied[sid] = (lock.get("status") or "CONFIRMED").upper()

    # Defense-in-depth check on confirmed operational bookings directly (including legacy records)
    confirmed_bookings = await db.bookings.find(
        {
            "booking_date": booking_date,
            "$or": [
                {"booking_status": "CONFIRMED"},
                {
                    "booking_status": {"$exists": False},
                    "status": "confirmed",
                    "payment_status": {"$ne": "rejected"},
                },
            ],
        },
        {"_id": 0, "slots": 1},
    ).to_list(500)
    for booking in confirmed_bookings:
        for s in booking.get("slots", []):
            try:
                sid = int(s.get("slot_id"))
            except (TypeError, ValueError):
                continue
            if sid in candidate_set:
                occupied[sid] = "CONFIRMED"
    return occupied


def _conflict_detail_for_occupied(occupied: Dict[int, str]) -> str:
    if any(status == "CONFIRMED" for status in occupied.values()):
        return "Cannot unblock a slot containing a confirmed booking."
    return "Cannot unblock a slot containing an active customer reservation."


@router.post("", response_model=BlockedSlot)
async def create_blocked_slots(blocked_input: BlockedSlotCreate, request: Request):
    """Block one or more open slots for maintenance/private event (OWNER / ADMIN)."""
    actor = await require_roles(request, "OWNER", "ADMIN")
    db = get_db()
    target_date = _validate_date(blocked_input.date)
    requested_ids = _validate_slot_ids(blocked_input.slot_ids)
    reason = (blocked_input.reason or "").strip()[:240] or DEFAULT_BLOCK_REASON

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
    existing_ids = _normalize_slot_ids((existing or {}).get("slot_ids"))
    newly_added_ids = [sid for sid in requested_ids if sid not in existing_ids]

    if existing:
        merged_ids = sorted(set(existing_ids) | set(requested_ids))
        slot_reasons = _build_slot_reasons(existing, existing_ids)
        for sid in requested_ids:
            slot_reasons[str(sid)] = reason
        await db.blocked_slots.update_one(
            {"date": target_date},
            {
                "$set": {
                    "slot_ids": merged_ids,
                    "reason": reason,
                    "slot_reasons": slot_reasons,
                    "updated_at": now_iso,
                }
            },
        )
    else:
        slot_reasons = {str(sid): reason for sid in requested_ids}
        blocked = BlockedSlot(
            date=target_date,
            slot_ids=sorted(requested_ids),
            reason=reason,
            slot_reasons=slot_reasons,
            created_by_user_id=actor["user_id"],
            created_by_name=actor.get("name", actor.get("email", "")),
            created_by_role=actor.get("role", "ADMIN"),
            updated_at=now_iso,
        )
        await db.blocked_slots.insert_one(blocked.dict())

    # Race defense: if a customer reservation or confirmed booking slipped in during write, roll back newly added conflicting IDs
    post_occupied = await _get_occupied_slot_map(db, target_date, requested_ids)
    if post_occupied:
        rollback_ids = sorted(set(post_occupied.keys()) & set(newly_added_ids))
        if rollback_ids:
            unset_fields = {f"slot_reasons.{sid}": "" for sid in rollback_ids}
            rolled = await db.blocked_slots.find_one_and_update(
                {"date": target_date},
                {
                    "$pull": {"slot_ids": {"$in": _pull_match_variants(rollback_ids)}},
                    "$unset": unset_fields,
                },
                return_document=ReturnDocument.AFTER,
            )
            if rolled is not None and not _normalize_slot_ids(rolled.get("slot_ids")):
                await db.blocked_slots.delete_one({"date": target_date, "slot_ids": []})
        raise HTTPException(
            status_code=409,
            detail=f"Cannot block slots that are already booked or reserved: {sorted(post_occupied.keys())}",
        )

    await log_audit_event(
        db,
        action="SLOT_BLOCKED",
        actor=actor,
        target_id=target_date,
        previous_value=(
            {"slot_ids": existing_ids, "reason": existing.get("reason", "")}
            if existing
            else None
        ),
        new_value={"slot_ids": sorted(set(existing_ids) | set(requested_ids)), "added_slot_ids": requested_ids, "reason": reason},
        reason=reason,
    )
    saved = await db.blocked_slots.find_one({"date": target_date}, {"_id": 0})
    return BlockedSlot(**saved)


@router.get("/{date}")
async def get_blocked_slots(date: str):
    """Get maintenance/private-event blocked slots for a YYYY-MM-DD date."""
    target_date = _validate_date(date)
    db = get_db()
    await release_expired_locks(db)
    blocked = await db.blocked_slots.find_one({"date": target_date}, {"_id": 0})
    slot_ids = _normalize_slot_ids((blocked or {}).get("slot_ids"))
    if not blocked or not slot_ids:
        return {
            "date": target_date,
            "slot_ids": [],
            "eligible_slot_ids": [],
            "locked_overlap_slot_ids": [],
            "blocked_count": 0,
            "reason": "",
            "slot_reasons": {},
        }

    occupied = await _get_occupied_slot_map(db, target_date, slot_ids)
    eligible = [sid for sid in slot_ids if sid not in occupied]
    slot_reasons = _build_slot_reasons(blocked, slot_ids)
    return {
        "date": target_date,
        "slot_ids": slot_ids,
        "eligible_slot_ids": eligible,
        "locked_overlap_slot_ids": sorted(occupied.keys()),
        "blocked_count": len(eligible),
        "reason": blocked.get("reason", ""),
        "slot_reasons": slot_reasons,
    }


async def _atomic_unblock_slot_ids(
    db,
    target_date: str,
    target_slot_ids: List[int],
    actor: dict,
    audit_reason: str,
) -> Dict[str, Any]:
    """Atomically pull eligible target_slot_ids from blocked_slots without touching bookings or active locks."""
    await release_expired_locks(db)

    occupied = await _get_occupied_slot_map(db, target_date, target_slot_ids)
    if occupied:
        raise HTTPException(status_code=409, detail=_conflict_detail_for_occupied(occupied))

    existing = await db.blocked_slots.find_one({"date": target_date}, {"_id": 0})
    existing_ids = _normalize_slot_ids((existing or {}).get("slot_ids"))
    if not existing or not existing_ids:
        raise HTTPException(status_code=404, detail="No maintenance blocks exist for this date.")

    to_remove = [sid for sid in target_slot_ids if sid in existing_ids]
    if not to_remove:
        raise HTTPException(status_code=404, detail="No matching maintenance block found for this slot.")

    # Guard against overlap appearing just before atomic pull
    recheck_occupied = await _get_occupied_slot_map(db, target_date, to_remove)
    if recheck_occupied:
        raise HTTPException(status_code=409, detail=_conflict_detail_for_occupied(recheck_occupied))

    now_iso = _now_iso()
    pull_variants = _pull_match_variants(to_remove)
    unset_fields = {f"slot_reasons.{sid}": "" for sid in to_remove}

    updated = await db.blocked_slots.find_one_and_update(
        {"date": target_date, "slot_ids": {"$in": pull_variants}},
        {
            "$pull": {"slot_ids": {"$in": pull_variants}},
            "$unset": unset_fields,
            "$set": {"updated_at": now_iso},
        },
        return_document=ReturnDocument.AFTER,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="No matching maintenance block found for this slot.")

    remaining_ids = _normalize_slot_ids(updated.get("slot_ids"))
    if not remaining_ids:
        await db.blocked_slots.delete_one({"date": target_date, "slot_ids": []})

    actually_removed = [sid for sid in to_remove if sid not in remaining_ids]
    if not actually_removed:
        raise HTTPException(status_code=404, detail="No matching maintenance block found for this slot.")

    removed_count = len(actually_removed)
    await log_audit_event(
        db,
        action="SLOT_UNBLOCKED",
        actor=actor,
        target_id=f"{target_date}:{actually_removed[0]}" if removed_count == 1 else target_date,
        previous_value={"date": target_date, "slot_ids": existing_ids},
        new_value={"date": target_date, "slot_ids": remaining_ids, "removed_slot_ids": actually_removed},
        reason=audit_reason,
    )
    plural = "" if removed_count == 1 else "s"
    return {
        "message": f"Successfully removed {removed_count} blocked slot{plural}.",
        "date": target_date,
        "slot_id": actually_removed[0] if removed_count == 1 else None,
        "removed_count": removed_count,
        "removed_slot_ids": actually_removed,
        "remaining_slot_ids": remaining_ids,
    }


@router.delete("/{date}/slots/{slot_id}")
async def unblock_single_slot(date: str, slot_id: int, request: Request):
    """Unblock a single maintenance/private-event slot on a date (OWNER / ADMIN only)."""
    actor = await require_roles(request, "OWNER", "ADMIN")
    target_date = _validate_date(date)
    if slot_id not in CANONICAL_SLOTS:
        raise HTTPException(status_code=400, detail=f"Invalid slot_id: {slot_id}")
    db = get_db()
    return await _atomic_unblock_slot_ids(
        db=db,
        target_date=target_date,
        target_slot_ids=[slot_id],
        actor=actor,
        audit_reason=f"Unblocked single slot {slot_id}",
    )


@router.post("/{date}/unblock")
async def unblock_selected_slots(
    date: str,
    payload: BlockedSlotsUnblockRequest,
    request: Request,
):
    """Unblock multiple selected maintenance/private-event slots for a date (OWNER / ADMIN only)."""
    actor = await require_roles(request, "OWNER", "ADMIN")
    target_date = _validate_date(date)
    requested_ids = _validate_slot_ids(payload.slot_ids)
    db = get_db()
    return await _atomic_unblock_slot_ids(
        db=db,
        target_date=target_date,
        target_slot_ids=requested_ids,
        actor=actor,
        audit_reason=f"Unblocked selected slots {requested_ids}",
    )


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
    raw_ids = _normalize_slot_ids((existing or {}).get("slot_ids"))
    if not existing or not raw_ids:
        raise HTTPException(status_code=404, detail="No maintenance blocks exist for this date.")

    occupied = await _get_occupied_slot_map(db, target_date, raw_ids)
    eligible_ids = [sid for sid in raw_ids if sid not in occupied]
    skipped_ids = sorted(occupied.keys())

    if not eligible_ids:
        raise HTTPException(status_code=409, detail=_conflict_detail_for_occupied(occupied))

    now_iso = _now_iso()
    pull_variants = _pull_match_variants(eligible_ids)
    unset_fields = {f"slot_reasons.{sid}": "" for sid in eligible_ids}
    updated = await db.blocked_slots.find_one_and_update(
        {"date": target_date, "slot_ids": {"$in": pull_variants}},
        {
            "$pull": {"slot_ids": {"$in": pull_variants}},
            "$unset": unset_fields,
            "$set": {"updated_at": now_iso},
        },
        return_document=ReturnDocument.AFTER,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="No maintenance blocks exist for this date.")

    remaining_ids = _normalize_slot_ids(updated.get("slot_ids"))
    if not remaining_ids:
        await db.blocked_slots.delete_one({"date": target_date, "slot_ids": []})

    actually_removed = [sid for sid in eligible_ids if sid not in remaining_ids]
    removed_count = len(actually_removed)
    if removed_count == 0:
        raise HTTPException(status_code=404, detail="No maintenance blocks exist for this date.")

    await log_audit_event(
        db,
        action="SLOT_UNBLOCKED",
        actor=actor,
        target_id=target_date,
        previous_value={"date": target_date, "slot_ids": raw_ids, "reason": existing.get("reason", "")},
        new_value={"remaining_slot_ids": remaining_ids, "removed_slot_ids": actually_removed},
        reason=f"Cleared {removed_count} maintenance block(s)",
    )
    plural = "" if removed_count == 1 else "s"
    return {
        "message": f"Successfully removed {removed_count} blocked slot{plural}.",
        "date": target_date,
        "removed_count": removed_count,
        "removed_slot_ids": actually_removed,
        "skipped_locked_slots": skipped_ids,
    }
