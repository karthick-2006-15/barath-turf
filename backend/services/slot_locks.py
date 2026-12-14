"""Atomic slot reservation and expiration management using MongoDB unique indexes."""
from datetime import datetime, timezone
from typing import Iterable, List, Optional, Tuple
from pymongo.errors import DuplicateKeyError


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


async def release_expired_locks(db) -> int:
    """
    Expire unpaid PENDING_PAYMENT reservations past payment_expires_at and free their slot locks.
    Never touches CONFIRMED or PAID locks.
    """
    now_iso = _now_iso()
    expired_locks = await db.slot_locks.find(
        {
            "status": "PENDING_PAYMENT",
            "expires_at": {"$lte": now_iso},
        },
        {"_id": 0, "booking_id": 1, "booking_date": 1, "slot_id": 1},
    ).to_list(1000)

    if not expired_locks:
        return 0

    expired_booking_ids = list({lock["booking_id"] for lock in expired_locks if lock.get("booking_id")})
    if expired_booking_ids:
        await db.bookings.update_many(
            {
                "booking_id": {"$in": expired_booking_ids},
                "booking_status": "PENDING_PAYMENT",
                "payment_status": "PENDING",
            },
            {
                "$set": {
                    "booking_status": "EXPIRED",
                    "status": "EXPIRED",
                    "payment_status": "EXPIRED",
                    "updated_at": now_iso,
                }
            },
        )

    result = await db.slot_locks.delete_many(
        {
            "status": "PENDING_PAYMENT",
            "expires_at": {"$lte": now_iso},
        }
    )
    return result.deleted_count


async def get_blocked_slot_ids(db, booking_date: str) -> List[int]:
    """Fetch admin-blocked slot IDs for a given YYYY-MM-DD date."""
    blocked = await db.blocked_slots.find_one({"date": booking_date}, {"_id": 0, "slot_ids": 1})
    if not blocked:
        return []
    result: List[int] = []
    for raw in blocked.get("slot_ids") or []:
        try:
            result.append(int(raw))
        except (TypeError, ValueError):
            continue
    return result


async def acquire_slot_locks(
    db,
    reservations: List[Tuple[str, int, str]],
    expires_at_iso: str,
    recurring_group_id: Optional[str] = None,
) -> Tuple[bool, List[Tuple[str, int]], str]:
    """
    Atomically reserve (booking_date, slot_id) pairs in db.slot_locks.
    `reservations` is a list of (booking_date, slot_id, booking_id).
    Returns (success, conflict_pairs, reason). Rolls back partial locks on failure.
    """
    await release_expired_locks(db)

    dates = {d for d, _, _ in reservations}
    blocked_by_date = {d: set(await get_blocked_slot_ids(db, d)) for d in dates}
    blocked_conflicts = [
        (d, sid) for d, sid, _ in reservations if sid in blocked_by_date.get(d, set())
    ]
    if blocked_conflicts:
        return False, blocked_conflicts, "blocked"

    acquired: List[Tuple[str, int, str]] = []
    now_iso = _now_iso()
    for booking_date, slot_id, booking_id in reservations:
        doc = {
            "booking_date": booking_date,
            "slot_id": slot_id,
            "booking_id": booking_id,
            "recurring_group_id": recurring_group_id,
            "status": "PENDING_PAYMENT",
            "expires_at": expires_at_iso,
            "created_at": now_iso,
            "updated_at": now_iso,
        }
        try:
            await db.slot_locks.insert_one(doc)
            acquired.append((booking_date, slot_id, booking_id))
        except DuplicateKeyError:
            if acquired:
                await release_locks_for_bookings(
                    db, [b for _, _, b in acquired], status_filter="PENDING_PAYMENT"
                )
            return False, [(booking_date, slot_id)], "already_reserved"

    return True, [], ""


async def acquire_confirmed_slot_locks(
    db,
    booking_date: str,
    slot_ids: List[int],
    booking_id: str,
) -> Tuple[bool, List[Tuple[str, int]], str]:
    """
    Atomically reserve and confirm (booking_date, slot_id) pairs in db.slot_locks
    for admin manual / walk-in bookings. Never overrides existing locks or blocked slots.
    Rolls back all acquired locks if any slot in a multi-slot selection conflicts.
    """
    await release_expired_locks(db)

    blocked_ids = set(await get_blocked_slot_ids(db, booking_date))
    blocked_conflicts = [(booking_date, sid) for sid in slot_ids if sid in blocked_ids]
    if blocked_conflicts:
        return False, blocked_conflicts, "blocked"

    acquired: List[int] = []
    now_iso = _now_iso()
    for sid in slot_ids:
        doc = {
            "booking_date": booking_date,
            "slot_id": sid,
            "booking_id": booking_id,
            "status": "CONFIRMED",
            "created_at": now_iso,
            "updated_at": now_iso,
        }
        try:
            await db.slot_locks.insert_one(doc)
            acquired.append(sid)
        except DuplicateKeyError:
            if acquired:
                await db.slot_locks.delete_many(
                    {
                        "booking_date": booking_date,
                        "booking_id": booking_id,
                        "slot_id": {"$in": acquired},
                        "status": "CONFIRMED",
                    }
                )
            return False, [(booking_date, sid)], "already_reserved"

    return True, [], ""


async def confirm_slot_locks(
    db,
    booking_docs: List[dict],
) -> Tuple[bool, List[Tuple[str, int]]]:
    """
    Promote slot_locks to CONFIRMED for verified paid bookings.
    If a reservation expired and its lock was deleted, re-acquire only if the slot is still free.
    Rolls back all newly acquired/promoted locks if any slot in a multi-slot booking conflicts.
    Never steals a lock owned by another booking.
    """
    now_iso = _now_iso()

    # Pre-check blocked slots across all bookings before mutating any lock
    blocked_by_date = {}
    for b in booking_docs:
        bdate = b["booking_date"]
        if bdate not in blocked_by_date:
            blocked_by_date[bdate] = set(await get_blocked_slot_ids(db, bdate))
        for slot in b.get("slots", []):
            sid = slot["slot_id"]
            if sid in blocked_by_date[bdate]:
                return False, [(bdate, sid)]

    newly_inserted: List[Tuple[str, int, str]] = []
    promoted_existing: List[Tuple[str, int, str]] = []

    async def _rollback_partial():
        for bdate, sid, bid in newly_inserted:
            await db.slot_locks.delete_one(
                {"booking_date": bdate, "slot_id": sid, "booking_id": bid, "status": "CONFIRMED"}
            )
        for bdate, sid, bid in promoted_existing:
            await db.slot_locks.delete_one(
                {"booking_date": bdate, "slot_id": sid, "booking_id": bid, "status": "CONFIRMED"}
            )

    for b in booking_docs:
        bid = b["booking_id"]
        bdate = b["booking_date"]

        for slot in b.get("slots", []):
            sid = slot["slot_id"]

            # Skip if already CONFIRMED for this booking_id
            already = await db.slot_locks.find_one(
                {"booking_date": bdate, "slot_id": sid, "booking_id": bid, "status": "CONFIRMED"},
                {"_id": 1},
            )
            if already:
                continue

            # Try promoting existing PENDING_PAYMENT lock owned by this booking_id
            res = await db.slot_locks.update_one(
                {"booking_date": bdate, "slot_id": sid, "booking_id": bid, "status": "PENDING_PAYMENT"},
                {
                    "$set": {"status": "CONFIRMED", "updated_at": now_iso},
                    "$unset": {"expires_at": ""},
                },
            )
            if res.matched_count == 1:
                promoted_existing.append((bdate, sid, bid))
                continue

            # Lock was cleaned up on expiry/cancel; try re-acquiring only if unreserved
            try:
                await db.slot_locks.insert_one(
                    {
                        "booking_date": bdate,
                        "slot_id": sid,
                        "booking_id": bid,
                        "recurring_group_id": b.get("recurring_group_id"),
                        "status": "CONFIRMED",
                        "created_at": now_iso,
                        "updated_at": now_iso,
                    }
                )
                newly_inserted.append((bdate, sid, bid))
            except DuplicateKeyError:
                await _rollback_partial()
                return False, [(bdate, sid)]

    return True, []


async def release_locks_for_bookings(
    db, booking_ids: Iterable[str], status_filter: Optional[str] = "PENDING_PAYMENT"
) -> int:
    """Release slot_locks for given booking IDs. Defaults to only releasing PENDING_PAYMENT locks."""
    ids = list(booking_ids)
    if not ids:
        return 0
    query = {"booking_id": {"$in": ids}}
    if status_filter is not None:
        query["status"] = status_filter
    res = await db.slot_locks.delete_many(query)
    return res.deleted_count
