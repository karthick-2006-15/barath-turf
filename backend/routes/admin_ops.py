"""Extended admin & operations APIs: overview, daily schedule, balance collection, reports, staff, calendar, customers, audit logs, settings."""
import csv
from datetime import date as date_cls, datetime, timedelta, timezone
import io
from pathlib import Path
import re
import sys
from typing import Any, Dict, List, Optional, Tuple
import uuid

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from database import get_db
from routes.auth import VALID_ROLES, hash_password, require_roles
from services.audit import emit_admin_alert, log_audit_event, sync_customer_summary
from services.notifications import normalize_indian_phone, send_venue_collection_receipt
from services.pricing import CANONICAL_SLOTS, parse_booking_date
from services.slot_locks import release_expired_locks

router = APIRouter(prefix="/admin", tags=["admin-operations"])

VALID_COLLECTION_METHODS = ("CASH", "UPI", "CARD", "OTHER")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _today_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _resolve_date_range(
    range_name: str,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
) -> Tuple[str, str]:
    today = datetime.now(timezone.utc).date()
    r = (range_name or "today").strip().lower()
    if r == "today":
        s = e = today
    elif r == "yesterday":
        s = e = today - timedelta(days=1)
    elif r in ("week", "weekly", "this_week"):
        s = today - timedelta(days=today.weekday())
        e = s + timedelta(days=6)
    elif r in ("month", "monthly", "this_month"):
        s = today.replace(day=1)
        if today.month == 12:
            e = today.replace(year=today.year + 1, month=1, day=1) - timedelta(days=1)
        else:
            e = today.replace(month=today.month + 1, day=1) - timedelta(days=1)
    elif r == "custom":
        if not start_date or not end_date:
            raise HTTPException(status_code=400, detail="start_date and end_date are required for custom range")
        try:
            s = parse_booking_date(start_date).date()
            e = parse_booking_date(end_date).date()
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if e < s:
            raise HTTPException(status_code=400, detail="end_date cannot precede start_date")
    else:
        raise HTTPException(status_code=400, detail="Invalid date range filter")
    return s.isoformat(), e.isoformat()


def _booking_paise_snapshot(doc: dict) -> Dict[str, int]:
    """Safely extract integer-paise financial amounts for both new and legacy booking docs."""
    tot_p = int(doc.get("total_amount_paise") or int(doc.get("total_amount", 0)) * 100)
    online_p = int(
        doc.get("online_amount_paid_paise")
        if doc.get("online_amount_paid_paise") is not None
        else (int(doc.get("advance_paid", 0)) * 100 if doc.get("payment_status") == "PAID" else 0)
    )
    venue_p = int(doc.get("venue_amount_collected_paise") or 0)
    paid_p = online_p + venue_p
    rem_p = max(0, tot_p - paid_p)
    return {
        "total_paise": tot_p,
        "online_paise": online_p,
        "venue_paise": venue_p,
        "paid_paise": paid_p,
        "remaining_paise": rem_p,
    }


def _enrich_booking_view(doc: dict) -> dict:
    item = dict(doc)
    snap = _booking_paise_snapshot(item)
    p_opt = (item.get("payment_option") or ("FULL" if snap["remaining_paise"] == 0 and snap["online_paise"] > 0 else "ADVANCE")).upper()
    if "settlement_status" not in item:
        if item.get("payment_status") != "PAID":
            settlement = item.get("payment_status", "PENDING")
        elif snap["remaining_paise"] == 0:
            settlement = "PAID"
        else:
            settlement = "PARTIALLY_PAID"
    else:
        settlement = item["settlement_status"]

    item["payment_option"] = p_opt
    item["settlement_status"] = settlement
    item["online_amount_paid"] = snap["online_paise"] // 100
    item["venue_amount_collected"] = snap["venue_paise"] // 100
    item["amount_paid_total"] = snap["paid_paise"] // 100
    item["remaining_amount"] = snap["remaining_paise"] // 100
    item["remaining_balance"] = snap["remaining_paise"] // 100
    return item


# ---------- 2.1 Overview ----------

@router.get("/overview")
async def admin_overview(
    request: Request,
    range: str = "today",
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
):
    """Real MongoDB KPI cards and daily revenue trend for Overview dashboard."""
    await require_roles(request, "OWNER", "ADMIN", "STAFF")
    db = get_db()
    await release_expired_locks(db)

    s_date, e_date = _resolve_date_range(range, start_date, end_date)
    today = _today_str()

    bookings = await db.bookings.find(
        {"booking_date": {"$gte": s_date, "$lte": e_date}},
        {"_id": 0},
    ).to_list(5000)

    confirmed = [
        b for b in bookings
        if (b.get("booking_status") or b.get("status", "")).upper() == "CONFIRMED"
        and (b.get("payment_status") or "").upper() in ("PAID", "VERIFIED")
    ]
    cancelled = [
        b for b in bookings
        if (b.get("booking_status") or b.get("status", "")).upper() == "CANCELLED"
    ]

    total_rev_p = 0
    online_p = 0
    online_advance_p = 0
    full_online_p = 0
    venue_p = 0
    pending_p = 0
    trend_map: Dict[str, Dict[str, int]] = {}

    for b in confirmed:
        snap = _booking_paise_snapshot(b)
        p_opt = (b.get("payment_option") or ("FULL" if snap["remaining_paise"] == 0 and snap["online_paise"] > 0 else "ADVANCE")).upper()
        total_rev_p += snap["total_paise"]
        online_p += snap["online_paise"]
        if p_opt == "FULL":
            full_online_p += snap["online_paise"]
        else:
            online_advance_p += snap["online_paise"]
        venue_p += snap["venue_paise"]
        pending_p += snap["remaining_paise"]

        d = b.get("booking_date", s_date)
        row = trend_map.setdefault(
            d,
            {
                "booking_value": 0,
                "online_collected": 0,
                "venue_collected": 0,
                "collected_total": 0,
                "pending_balance": 0,
                "bookings_count": 0,
            },
        )
        row["booking_value"] += snap["total_paise"] // 100
        row["online_collected"] += snap["online_paise"] // 100
        row["venue_collected"] += snap["venue_paise"] // 100
        row["collected_total"] += snap["paid_paise"] // 100
        row["pending_balance"] += snap["remaining_paise"] // 100
        row["bookings_count"] += 1

    confirmed_ids = [b["booking_id"] for b in confirmed]
    cash_collected_p = 0
    upi_collected_p = 0
    card_other_collected_p = 0
    if confirmed_ids:
        venue_txs = await db.payments.find(
            {"booking_id": {"$in": confirmed_ids}, "payment_type": "VENUE_BALANCE"},
            {"_id": 0, "method": 1, "amount_paise": 1, "amount": 1},
        ).to_list(5000)
        for tx in venue_txs:
            amt_p = int(tx.get("amount_paise") or int(tx.get("amount", 0)) * 100)
            m = (tx.get("method") or "").upper()
            if m == "CASH":
                cash_collected_p += amt_p
            elif m == "UPI":
                upi_collected_p += amt_p
            else:
                card_other_collected_p += amt_p

    # Slot counts for target day (today, or single selected day when range is today/yesterday/custom single)
    slot_ref_date = s_date if s_date == e_date else today
    locks = await db.slot_locks.find({"booking_date": slot_ref_date}, {"_id": 0}).to_list(100)
    blocked_doc = await db.blocked_slots.find_one({"date": slot_ref_date}, {"_id": 0})
    blocked_ids = set((blocked_doc or {}).get("slot_ids", []))
    booked_ids = {l["slot_id"] for l in locks if l.get("status") == "CONFIRMED"}
    reserved_ids = {l["slot_id"] for l in locks if l.get("status") != "CONFIRMED"}
    unavailable_ids = blocked_ids | booked_ids | reserved_ids
    available_slots = max(0, len(CANONICAL_SLOTS) - len(unavailable_ids))

    trend = [{"date": d, **vals} for d, vals in sorted(trend_map.items())]

    return {
        "range": range,
        "start_date": s_date,
        "end_date": e_date,
        "slot_reference_date": slot_ref_date,
        "total_bookings": len(confirmed),
        "total_revenue": total_rev_p // 100,
        "online_collected": online_p // 100,
        "online_advance_collected": online_advance_p // 100,
        "full_online_payments": full_online_p // 100,
        "venue_collected": venue_p // 100,
        "cash_collected": cash_collected_p // 100,
        "upi_collected": upi_collected_p // 100,
        "card_other_collected": card_other_collected_p // 100,
        "pending_balance": pending_p // 100,
        "available_slots": available_slots,
        "booked_slots": len(booked_ids),
        "reserved_slots": len(reserved_ids),
        "blocked_slots": len(blocked_ids),
        "cancelled_bookings": len(cancelled),
        "revenue_trend": trend,
    }


# ---------- 2.2 Daily Booking Management ----------

@router.get("/daily-schedule")
async def admin_daily_schedule(
    request: Request,
    date: Optional[str] = None,
    payment_status: Optional[str] = None,
    booking_status: Optional[str] = None,
    search: Optional[str] = None,
):
    """Return every slot for a date with attached booking info + filtered booking table."""
    await require_roles(request, "OWNER", "ADMIN", "STAFF")
    db = get_db()
    await release_expired_locks(db)

    target_date = date or _today_str()
    try:
        parse_booking_date(target_date)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    locks = await db.slot_locks.find({"booking_date": target_date}, {"_id": 0}).to_list(100)
    blocked_doc = await db.blocked_slots.find_one({"date": target_date}, {"_id": 0})
    blocked_ids = set((blocked_doc or {}).get("slot_ids", []))

    day_bookings_raw = await db.bookings.find(
        {"booking_date": target_date}, {"_id": 0}
    ).sort("created_at", -1).to_list(500)
    day_bookings = [_enrich_booking_view(b) for b in day_bookings_raw]
    booking_by_id = {b["booking_id"]: b for b in day_bookings}
    lock_by_slot = {l["slot_id"]: l for l in locks}

    slot_rows = []
    for sid, meta in CANONICAL_SLOTS.items():
        lock = lock_by_slot.get(sid)
        attached = booking_by_id.get(lock["booking_id"]) if lock else None
        if sid in blocked_ids:
            slot_state = "BLOCKED"
        elif lock and lock.get("status") == "CONFIRMED":
            slot_state = "BOOKED"
        elif lock:
            slot_state = "TEMPORARILY_RESERVED"
        else:
            slot_state = "AVAILABLE"

        slot_rows.append(
            {
                "slot_id": sid,
                "time": meta["time"],
                "type": meta["type"],
                "slot_status": slot_state,
                "booking": attached,
                "block_reason": (blocked_doc or {}).get("reason", "") if sid in blocked_ids else "",
            }
        )

    # Filter booking list for table/search
    filtered_bookings = day_bookings
    if booking_status:
        bs_u = booking_status.strip().upper()
        filtered_bookings = [
            b for b in filtered_bookings
            if (b.get("booking_status") or b.get("status", "")).upper() == bs_u
        ]
    if payment_status:
        ps_u = payment_status.strip().upper()
        filtered_bookings = [
            b for b in filtered_bookings
            if (b.get("settlement_status") or b.get("payment_status", "")).upper() == ps_u
            or (b.get("payment_status") or "").upper() == ps_u
        ]
    if search and search.strip():
        q = search.strip().lower()
        filtered_bookings = [
            b for b in filtered_bookings
            if q in (b.get("customer_name") or "").lower()
            or q in (b.get("customer_phone") or "").lower()
            or q in (b.get("booking_id") or "").lower()
        ]

    return {
        "date": target_date,
        "slots": slot_rows,
        "bookings": filtered_bookings,
    }


# ---------- 2.3 Balance Collection, Arrival & Adjustments ----------

class CollectBalanceRequest(BaseModel):
    amount: int = Field(..., gt=0)
    method: str = "CASH"
    notes: Optional[str] = ""
    send_whatsapp_receipt: bool = False
    idempotency_key: Optional[str] = None


class AdjustmentRequest(BaseModel):
    action_type: str  # REFUND_PENDING | REFUNDED | ADJUSTMENT
    amount: int = Field(..., ge=0)
    reason: str = Field(..., min_length=3)


@router.patch("/bookings/{booking_id}/arrival")
async def mark_customer_arrival(booking_id: str, request: Request):
    """Mark customer arrival at the arena (OWNER, ADMIN, STAFF)."""
    actor = await require_roles(request, "OWNER", "ADMIN", "STAFF")
    db = get_db()
    booking = await db.bookings.find_one({"booking_id": booking_id}, {"_id": 0})
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.get("booking_status") != "CONFIRMED":
        raise HTTPException(status_code=400, detail="Only confirmed bookings can be marked arrived")

    now_iso = _now_iso()
    await db.bookings.update_one(
        {"booking_id": booking_id},
        {
            "$set": {
                "customer_arrived": True,
                "arrived_at": now_iso,
                "arrived_by": actor.get("name", actor.get("email", "")),
                "handled_by_user_id": actor["user_id"],
                "handled_by_name": actor.get("name", actor.get("email", "")),
                "updated_at": now_iso,
            }
        },
    )
    await log_audit_event(
        db,
        action="CUSTOMER_ARRIVED",
        actor=actor,
        target_id=booking_id,
        booking_id=booking_id,
        previous_value={"customer_arrived": bool(booking.get("customer_arrived"))},
        new_value={"customer_arrived": True, "arrived_at": now_iso},
        reason="Player checked in at venue",
    )
    updated = await db.bookings.find_one({"booking_id": booking_id}, {"_id": 0})
    return _enrich_booking_view(updated)


@router.post("/bookings/{booking_id}/collect-balance")
async def collect_remaining_balance(
    booking_id: str, payload: CollectBalanceRequest, request: Request
):
    """
    Atomically collect remaining venue balance (OWNER, ADMIN, STAFF).
    Enforces amount <= remaining balance, idempotency, and immutable ledger logging.
    """
    actor = await require_roles(request, "OWNER", "ADMIN", "STAFF")
    db = get_db()

    method = (payload.method or "").strip().upper()
    if method not in VALID_COLLECTION_METHODS:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid collection method. Expected one of {', '.join(VALID_COLLECTION_METHODS)}",
        )

    amount_paise = int(payload.amount) * 100
    if amount_paise <= 0:
        raise HTTPException(status_code=400, detail="Collection amount must be greater than zero")

    if payload.idempotency_key:
        existing_ledger = await db.payments.find_one(
            {"idempotency_key": payload.idempotency_key.strip()}, {"_id": 0}
        )
        if existing_ledger:
            booking_now = await db.bookings.find_one({"booking_id": booking_id}, {"_id": 0})
            return {
                "duplicate_ignored": True,
                "payment_record": existing_ledger,
                "booking": _enrich_booking_view(booking_now) if booking_now else None,
            }

    booking = await db.bookings.find_one({"booking_id": booking_id}, {"_id": 0})
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.get("booking_status") != "CONFIRMED" or booking.get("payment_status") != "PAID":
        raise HTTPException(status_code=400, detail="Only verified confirmed bookings can accept venue balance collection")

    snap = _booking_paise_snapshot(booking)
    if snap["remaining_paise"] <= 0:
        raise HTTPException(status_code=400, detail="This booking has no remaining balance due")
    if amount_paise > snap["remaining_paise"]:
        raise HTTPException(
            status_code=400,
            detail=f"Amount ₹{payload.amount} exceeds remaining balance ₹{snap['remaining_paise'] // 100}",
        )

    now_iso = _now_iso()
    new_venue_paise = snap["venue_paise"] + amount_paise
    new_paid_total_paise = snap["online_paise"] + new_venue_paise
    new_remaining_paise = max(0, snap["total_paise"] - new_paid_total_paise)
    new_settlement = "PAID" if new_remaining_paise == 0 else "PARTIALLY_PAID"

    # Atomic guard ensuring concurrent staff clicks cannot over-collect
    updated_booking = await db.bookings.find_one_and_update(
        {
            "booking_id": booking_id,
            "booking_status": "CONFIRMED",
            "payment_status": "PAID",
            "$or": [
                {"remaining_balance_paise": {"$gte": amount_paise}},
                {"remaining_balance_paise": {"$exists": False}, "remaining_amount": {"$gte": payload.amount}},
            ],
        },
        {
            "$set": {
                "venue_amount_collected": new_venue_paise // 100,
                "venue_amount_collected_paise": new_venue_paise,
                "amount_paid_total": new_paid_total_paise // 100,
                "amount_paid_total_paise": new_paid_total_paise,
                "remaining_amount": new_remaining_paise // 100,
                "remaining_balance_paise": new_remaining_paise,
                "settlement_status": new_settlement,
                "last_collected_at": now_iso,
                "last_collected_by_name": actor.get("name", actor.get("email", "")),
                "last_collection_method": method,
                "handled_by_user_id": actor["user_id"],
                "handled_by_name": actor.get("name", actor.get("email", "")),
                "updated_at": now_iso,
            }
        },
        return_document=True,
    )
    if not updated_booking:
        raise HTTPException(
            status_code=409,
            detail="Remaining balance changed concurrently. Refresh and try again.",
        )
    updated_booking.pop("_id", None)

    payment_record_id = f"PAY-{uuid.uuid4().hex[:12].upper()}"
    idem_key = (
        payload.idempotency_key.strip()
        if payload.idempotency_key and payload.idempotency_key.strip()
        else f"venue:{booking_id}:{payment_record_id}"
    )
    ledger_doc = {
        "payment_record_id": payment_record_id,
        "idempotency_key": idem_key,
        "booking_id": booking_id,
        "customer_name": booking.get("customer_name", ""),
        "customer_phone": booking.get("customer_phone", ""),
        "booking_date": booking.get("booking_date", ""),
        "payment_type": "VENUE_BALANCE",
        "payment_option": booking.get("payment_option", "ADVANCE"),
        "method": method,
        "amount": int(payload.amount),
        "amount_paise": amount_paise,
        "currency": "INR",
        "status": "CAPTURED",
        "collected_by_user_id": actor["user_id"],
        "collected_by_name": actor.get("name", actor.get("email", "")),
        "collected_by_role": actor.get("role", "STAFF"),
        "notes": (payload.notes or "").strip()[:300],
        "created_at": now_iso,
    }
    try:
        await db.payments.insert_one(dict(ledger_doc))
    except DuplicateKeyError:
        pass

    await sync_customer_summary(db, booking.get("customer_phone", ""), booking.get("customer_name", ""))
    await log_audit_event(
        db,
        action="PAYMENT_COLLECTED",
        actor=actor,
        target_id=payment_record_id,
        booking_id=booking_id,
        previous_value={"remaining_balance_paise": snap["remaining_paise"], "settlement_status": booking.get("settlement_status", "PARTIALLY_PAID")},
        new_value={"collected_paise": amount_paise, "method": method, "remaining_balance_paise": new_remaining_paise, "settlement_status": new_settlement},
        reason=(payload.notes or f"Venue {method} collection").strip(),
    )
    await emit_admin_alert(
        db,
        event_type="VENUE_BALANCE_COLLECTED",
        title=f"Venue Collection ₹{int(payload.amount)} ({method})",
        body=f"Collected for {booking_id}. Remaining balance: ₹{new_remaining_paise // 100}.",
        booking_id=booking_id,
        target_route="/admin/payments",
    )

    receipt_result = None
    if payload.send_whatsapp_receipt:
        receipt_result = await send_venue_collection_receipt(
            db, updated_booking, int(payload.amount), method, payment_record_id
        )

    return {
        "duplicate_ignored": False,
        "payment_record": ledger_doc,
        "booking": _enrich_booking_view(updated_booking),
        "receipt_notification": receipt_result,
    }


@router.post("/bookings/{booking_id}/adjustment")
async def record_payment_adjustment(
    booking_id: str, payload: AdjustmentRequest, request: Request
):
    """OWNER-only explicit refund or adjustment ledger entry (never deletes financial history)."""
    actor = await require_roles(request, "OWNER")
    db = get_db()

    action_type = (payload.action_type or "").strip().upper()
    if action_type not in ("REFUND_PENDING", "REFUNDED", "ADJUSTMENT"):
        raise HTTPException(status_code=400, detail="Invalid action_type")

    booking = await db.bookings.find_one({"booking_id": booking_id}, {"_id": 0})
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    now_iso = _now_iso()
    amount_paise = int(payload.amount) * 100
    record_id = f"ADJ-{uuid.uuid4().hex[:12].upper()}"
    snap = _booking_paise_snapshot(booking)

    ledger_doc = {
        "payment_record_id": record_id,
        "idempotency_key": f"adj:{booking_id}:{record_id}",
        "booking_id": booking_id,
        "customer_name": booking.get("customer_name", ""),
        "customer_phone": booking.get("customer_phone", ""),
        "booking_date": booking.get("booking_date", ""),
        "payment_type": "REFUND" if action_type.startswith("REFUND") else "ADJUSTMENT",
        "method": "REFUND" if action_type.startswith("REFUND") else "ADJUSTMENT",
        "amount": int(payload.amount),
        "amount_paise": amount_paise,
        "currency": "INR",
        "status": action_type,
        "collected_by_user_id": actor["user_id"],
        "collected_by_name": actor.get("name", actor.get("email", "")),
        "collected_by_role": actor.get("role", "OWNER"),
        "notes": payload.reason.strip(),
        "created_at": now_iso,
    }
    await db.payments.insert_one(dict(ledger_doc))

    update_set: Dict[str, Any] = {"updated_at": now_iso}
    if action_type in ("REFUND_PENDING", "REFUNDED"):
        update_set["settlement_status"] = action_type
        if action_type == "REFUNDED":
            update_set["payment_status"] = "REFUNDED"
    else:
        new_rem = max(0, snap["remaining_paise"] - amount_paise)
        update_set["remaining_balance_paise"] = new_rem
        update_set["remaining_amount"] = new_rem // 100
        update_set["settlement_status"] = "PAID" if new_rem == 0 else "PARTIALLY_PAID"

    await db.bookings.update_one({"booking_id": booking_id}, {"$set": update_set})
    await sync_customer_summary(db, booking.get("customer_phone", ""), booking.get("customer_name", ""))
    await log_audit_event(
        db,
        action="REFUND_INITIATED" if action_type.startswith("REFUND") else "PAYMENT_ADJUSTMENT",
        actor=actor,
        target_id=record_id,
        booking_id=booking_id,
        previous_value={"settlement_status": booking.get("settlement_status"), "remaining_balance_paise": snap["remaining_paise"]},
        new_value={"action_type": action_type, "amount_paise": amount_paise, **update_set},
        reason=payload.reason.strip(),
    )

    updated = await db.bookings.find_one({"booking_id": booking_id}, {"_id": 0})
    return {"payment_record": ledger_doc, "booking": _enrich_booking_view(updated)}


# ---------- 2.3 Payments Directory ----------

@router.get("/payments")
async def admin_payments_overview(
    request: Request,
    date: Optional[str] = None,
    method: Optional[str] = None,
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
):
    """
    Payments section returning Fully Paid, Advance Paid, Balance Pending,
    Venue Collections, and immutable payment ledger.
    STAFF sees operational venue collections limited to their own collections.
    """
    user = await require_roles(request, "OWNER", "ADMIN", "STAFF")
    db = get_db()

    booking_query: Dict[str, Any] = {
        "booking_status": "CONFIRMED",
        "payment_status": "PAID",
    }
    if date:
        booking_query["booking_date"] = date

    confirmed_docs = await db.bookings.find(booking_query, {"_id": 0}).sort("booking_date", -1).to_list(1000)
    enriched = [_enrich_booking_view(d) for d in confirmed_docs]

    fully_paid = [b for b in enriched if b["remaining_amount"] == 0 and b["payment_option"] == "FULL"]
    advance_paid = [b for b in enriched if b["payment_option"] == "ADVANCE"]
    balance_pending = [b for b in enriched if b["remaining_amount"] > 0]

    tx_query: Dict[str, Any] = {}
    if date:
        tx_query["booking_date"] = date
    if method:
        tx_query["method"] = method.strip().upper()
    if user["role"] == "STAFF":
        tx_query["payment_type"] = "VENUE_BALANCE"
        tx_query["collected_by_user_id"] = user["user_id"]

    total_tx = await db.payments.count_documents(tx_query)
    skip = (page - 1) * limit
    transactions = (
        await db.payments.find(tx_query, {"_id": 0})
        .sort("created_at", -1)
        .skip(skip)
        .limit(limit)
        .to_list(limit)
    )
    venue_collections = [t for t in transactions if t.get("payment_type") == "VENUE_BALANCE"]

    return {
        "fully_paid": fully_paid if user["role"] in ("OWNER", "ADMIN") else [],
        "advance_paid": advance_paid if user["role"] in ("OWNER", "ADMIN") else [],
        "balance_pending": balance_pending,
        "venue_collections": venue_collections,
        "transactions": transactions,
        "pagination": {"page": page, "limit": limit, "total": total_tx},
    }


# ---------- 2.4 Financial Reports & CSV ----------

async def _compute_financial_report(
    db,
    range_name: str,
    start_date: Optional[str],
    end_date: Optional[str],
    method: Optional[str],
    booking_status: Optional[str],
) -> Dict[str, Any]:
    s_date, e_date = _resolve_date_range(range_name, start_date, end_date)
    b_query: Dict[str, Any] = {"booking_date": {"$gte": s_date, "$lte": e_date}}
    if booking_status:
        b_query["booking_status"] = booking_status.strip().upper()

    all_bookings = await db.bookings.find(b_query, {"_id": 0}).sort("booking_date", 1).to_list(5000)
    target_bookings = (
        all_bookings
        if booking_status
        else [
            b for b in all_bookings
            if (b.get("booking_status") or b.get("status", "")).upper() == "CONFIRMED"
            and (b.get("payment_status") or "").upper() in ("PAID", "VERIFIED")
        ]
    )

    booking_ids = [b["booking_id"] for b in target_bookings]
    tx_query: Dict[str, Any] = {"booking_id": {"$in": booking_ids}} if booking_ids else {"booking_id": "__none__"}
    if method:
        tx_query["method"] = method.strip().upper()
    tx_docs = await db.payments.find(tx_query, {"_id": 0}).to_list(10000)

    total_booking_value_p = 0
    total_online_p = 0
    total_advance_p = 0
    total_full_p = 0
    total_outstanding_p = 0
    daily_map: Dict[str, Dict[str, int]] = {}

    for b in target_bookings:
        snap = _booking_paise_snapshot(b)
        p_opt = (b.get("payment_option") or ("FULL" if snap["remaining_paise"] == 0 else "ADVANCE")).upper()
        total_booking_value_p += snap["total_paise"]
        total_online_p += snap["online_paise"]
        if p_opt == "FULL":
            total_full_p += snap["online_paise"]
        else:
            total_advance_p += snap["online_paise"]
        total_outstanding_p += snap["remaining_paise"]

        d = b.get("booking_date", s_date)
        row = daily_map.setdefault(
            d,
            {
                "booking_value": 0,
                "online_payments": 0,
                "venue_collections": 0,
                "outstanding_balance": 0,
                "refunds": 0,
                "net_collected": 0,
                "bookings": 0,
            },
        )
        row["booking_value"] += snap["total_paise"] // 100
        row["online_payments"] += snap["online_paise"] // 100
        row["venue_collections"] += snap["venue_paise"] // 100
        row["outstanding_balance"] += snap["remaining_paise"] // 100
        row["net_collected"] += snap["paid_paise"] // 100
        row["bookings"] += 1

    cash_p = 0
    upi_venue_p = 0
    other_venue_p = 0
    refunds_p = 0

    for tx in tx_docs:
        ptype = tx.get("payment_type", "")
        amt_p = int(tx.get("amount_paise") or int(tx.get("amount", 0)) * 100)
        m = (tx.get("method") or "").upper()
        d = tx.get("booking_date", s_date)
        if ptype == "VENUE_BALANCE":
            if m == "CASH":
                cash_p += amt_p
            elif m == "UPI":
                upi_venue_p += amt_p
            else:
                other_venue_p += amt_p
        elif ptype == "REFUND":
            refunds_p += amt_p
            if d in daily_map:
                daily_map[d]["refunds"] += amt_p // 100
                daily_map[d]["net_collected"] = max(0, daily_map[d]["net_collected"] - (amt_p // 100))

    venue_total_p = cash_p + upi_venue_p + other_venue_p
    net_collected_p = max(0, total_online_p + venue_total_p - refunds_p)

    return {
        "range": range_name,
        "start_date": s_date,
        "end_date": e_date,
        "total_bookings": len(target_bookings),
        "total_booking_value": total_booking_value_p // 100,
        "total_online_payments": total_online_p // 100,
        "total_advance_payments": total_advance_p // 100,
        "total_full_payments": total_full_p // 100,
        "total_cash_collections": cash_p // 100,
        "total_upi_collections": upi_venue_p // 100,
        "total_card_other_collections": other_venue_p // 100,
        "total_venue_collections": venue_total_p // 100,
        "total_outstanding_balance": total_outstanding_p // 100,
        "total_refunds": refunds_p // 100,
        "net_collected_amount": net_collected_p // 100,
        "daily_breakdown": [{"date": d, **v} for d, v in sorted(daily_map.items())],
        "bookings": [_enrich_booking_view(b) for b in target_bookings],
    }


@router.get("/reports")
async def admin_financial_reports(
    request: Request,
    range: str = "monthly",
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    method: Optional[str] = None,
    booking_status: Optional[str] = None,
):
    """Financial reporting distinguishing booking value, collected money, outstanding, and refunds (OWNER / ADMIN)."""
    await require_roles(request, "OWNER", "ADMIN")
    db = get_db()
    report = await _compute_financial_report(db, range, start_date, end_date, method, booking_status)
    report.pop("bookings", None)
    return report


@router.get("/reports/csv")
async def admin_financial_reports_csv(
    request: Request,
    range: str = "monthly",
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    method: Optional[str] = None,
    booking_status: Optional[str] = None,
):
    """Downloadable CSV financial report (OWNER / ADMIN)."""
    await require_roles(request, "OWNER", "ADMIN")
    db = get_db()
    report = await _compute_financial_report(db, range, start_date, end_date, method, booking_status)

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "Booking ID",
        "Date",
        "Customer Name",
        "Phone",
        "Payment Option",
        "Booking Status",
        "Settlement Status",
        "Total Amount (INR)",
        "Paid Online (INR)",
        "Collected at Venue (INR)",
        "Remaining Balance (INR)",
        "Razorpay Payment ID",
    ])
    for b in report["bookings"]:
        writer.writerow([
            b.get("booking_id", ""),
            b.get("booking_date", ""),
            b.get("customer_name", ""),
            b.get("customer_phone", ""),
            b.get("payment_option", ""),
            b.get("booking_status", ""),
            b.get("settlement_status", ""),
            b.get("total_amount", 0),
            b.get("online_amount_paid", 0),
            b.get("venue_amount_collected", 0),
            b.get("remaining_amount", 0),
            b.get("payment_id", ""),
        ])

    buf.seek(0)
    filename = f"apex-financial-report-{report['start_date']}-to-{report['end_date']}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ---------- Part 4: Calendar ----------

@router.get("/calendar")
async def admin_calendar_view(
    request: Request,
    view: str = "daily",
    date: Optional[str] = None,
):
    """Daily, Weekly, or Monthly calendar view of slot statuses & cancelled bookings."""
    await require_roles(request, "OWNER", "ADMIN", "STAFF")
    db = get_db()
    await release_expired_locks(db)

    ref_str = date or _today_str()
    try:
        ref_dt = parse_booking_date(ref_str).date()
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    v = (view or "daily").strip().lower()
    if v == "daily":
        dates = [ref_dt]
    elif v == "weekly":
        start = ref_dt - timedelta(days=ref_dt.weekday())
        dates = [start + timedelta(days=i) for i in range(7)]
    elif v == "monthly":
        start = ref_dt.replace(day=1)
        next_m = (
            ref_dt.replace(year=ref_dt.year + 1, month=1, day=1)
            if ref_dt.month == 12
            else ref_dt.replace(month=ref_dt.month + 1, day=1)
        )
        num_days = (next_m - start).days
        dates = [start + timedelta(days=i) for i in range(num_days)]
    else:
        raise HTTPException(status_code=400, detail="Invalid view. Expected daily, weekly, or monthly")

    date_strs = [d.isoformat() for d in dates]
    locks = await db.slot_locks.find({"booking_date": {"$in": date_strs}}, {"_id": 0}).to_list(2000)
    blocked_docs = await db.blocked_slots.find({"date": {"$in": date_strs}}, {"_id": 0}).to_list(100)
    bookings_docs = await db.bookings.find({"booking_date": {"$in": date_strs}}, {"_id": 0}).to_list(3000)

    blocked_by_date = {b["date"]: set(b.get("slot_ids", [])) for b in blocked_docs}
    blocked_reason_by_date = {b["date"]: b.get("reason", "") for b in blocked_docs}
    locks_by_date: Dict[str, Dict[int, dict]] = {}
    for l in locks:
        locks_by_date.setdefault(l["booking_date"], {})[l["slot_id"]] = l

    bookings_by_id = {b["booking_id"]: _enrich_booking_view(b) for b in bookings_docs}
    cancelled_by_date: Dict[str, int] = {}
    for b in bookings_docs:
        if (b.get("booking_status") or "").upper() == "CANCELLED":
            cancelled_by_date[b["booking_date"]] = cancelled_by_date.get(b["booking_date"], 0) + 1

    days_out = []
    for ds in date_strs:
        blk = blocked_by_date.get(ds, set())
        lmap = locks_by_date.get(ds, {})
        booked_c = sum(1 for sid, l in lmap.items() if sid not in blk and l.get("status") == "CONFIRMED")
        reserved_c = sum(1 for sid, l in lmap.items() if sid not in blk and l.get("status") != "CONFIRMED")
        blocked_c = len(blk)
        available_c = max(0, len(CANONICAL_SLOTS) - len(blk | set(lmap.keys())))

        day_item: Dict[str, Any] = {
            "date": ds,
            "available_count": available_c,
            "booked_count": booked_c,
            "reserved_count": reserved_c,
            "blocked_count": blocked_c,
            "cancelled_count": cancelled_by_date.get(ds, 0),
            "block_reason": blocked_reason_by_date.get(ds, ""),
        }
        if v in ("daily", "weekly"):
            slots_detail = []
            for sid, meta in CANONICAL_SLOTS.items():
                lock = lmap.get(sid)
                if sid in blk:
                    st = "BLOCKED"
                elif lock and lock.get("status") == "CONFIRMED":
                    st = "BOOKED"
                elif lock:
                    st = "TEMPORARILY_RESERVED"
                else:
                    st = "AVAILABLE"
                b_info = bookings_by_id.get(lock["booking_id"]) if lock else None
                slots_detail.append({
                    "slot_id": sid,
                    "time": meta["time"],
                    "type": meta["type"],
                    "status": st,
                    "booking_id": b_info["booking_id"] if b_info else None,
                    "customer_name": b_info["customer_name"] if b_info else None,
                })
            day_item["slots"] = slots_detail
        days_out.append(day_item)

    return {"view": v, "reference_date": ref_str, "days": days_out}


# ---------- Part 5: Customers ----------

@router.get("/customers")
async def admin_list_customers(
    request: Request,
    search: Optional[str] = None,
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
):
    """Customer directory aggregated from confirmed bookings (OWNER / ADMIN)."""
    await require_roles(request, "OWNER", "ADMIN")
    db = get_db()

    confirmed = await db.bookings.find(
        {"booking_status": "CONFIRMED", "payment_status": "PAID"},
        {"_id": 0},
    ).sort("booking_date", -1).to_list(5000)

    by_phone: Dict[str, Dict[str, Any]] = {}
    for b in confirmed:
        raw_phone = b.get("customer_phone", "")
        try:
            key = normalize_indian_phone(raw_phone)
        except ValueError:
            key = raw_phone.strip() or b["booking_id"]

        snap = _booking_paise_snapshot(b)
        entry = by_phone.setdefault(
            key,
            {
                "phone": key,
                "name": b.get("customer_name", ""),
                "total_bookings": 0,
                "total_amount_paise": 0,
                "total_paid_paise": 0,
                "pending_balance_paise": 0,
                "last_booking_date": "",
            },
        )
        entry["total_bookings"] += 1
        entry["total_amount_paise"] += snap["total_paise"]
        entry["total_paid_paise"] += snap["paid_paise"]
        entry["pending_balance_paise"] += snap["remaining_paise"]
        if b.get("booking_date", "") > entry["last_booking_date"]:
            entry["last_booking_date"] = b.get("booking_date", "")
            entry["name"] = b.get("customer_name", entry["name"])

    rows = []
    for item in by_phone.values():
        rows.append({
            "phone": item["phone"],
            "name": item["name"],
            "total_bookings": item["total_bookings"],
            "total_amount": item["total_amount_paise"] // 100,
            "total_paid": item["total_paid_paise"] // 100,
            "pending_balance": item["pending_balance_paise"] // 100,
            "last_booking_date": item["last_booking_date"],
        })

    if search and search.strip():
        q = search.strip().lower()
        rows = [r for r in rows if q in r["name"].lower() or q in r["phone"].lower()]

    rows.sort(key=lambda r: r["last_booking_date"], reverse=True)
    total = len(rows)
    start = (page - 1) * limit
    return {"items": rows[start : start + limit], "total": total, "page": page, "limit": limit}


@router.get("/customers/{phone}")
async def admin_customer_detail(phone: str, request: Request):
    """Fetch a single customer's booking & payment history (OWNER / ADMIN)."""
    await require_roles(request, "OWNER", "ADMIN")
    db = get_db()

    digits = re.sub(r"\D", "", phone or "")
    tail = digits[-10:] if len(digits) >= 10 else digits
    if not tail:
        raise HTTPException(status_code=400, detail="Invalid customer phone")

    bookings = await db.bookings.find(
        {"customer_phone": {"$regex": f"{re.escape(tail)}$"}},
        {"_id": 0},
    ).sort("booking_date", -1).to_list(200)

    return {
        "phone": phone,
        "bookings": [_enrich_booking_view(b) for b in bookings],
    }


# ---------- Part 3: Staff Management ----------

class StaffCreateRequest(BaseModel):
    name: str = Field(..., min_length=2)
    email: str
    phone: Optional[str] = ""
    role: str = "STAFF"
    password: str = Field(..., min_length=6)


class StaffUpdateRequest(BaseModel):
    name: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[str] = None
    is_active: Optional[bool] = None


class StaffResetPasswordRequest(BaseModel):
    new_password: str = Field(..., min_length=6)


@router.get("/staff")
async def admin_list_staff(request: Request):
    """List staff & admin accounts (OWNER / ADMIN)."""
    await require_roles(request, "OWNER", "ADMIN")
    db = get_db()
    docs = await db.admin_users.find({}, {"_id": 0, "password_hash": 0}).sort("created_at", -1).to_list(200)
    for d in docs:
        d["role"] = (d.get("role") or ("OWNER" if d.get("is_admin") else "STAFF")).upper()
        d["is_active"] = d.get("is_active", True)
    return docs


@router.post("/staff")
async def admin_create_staff(payload: StaffCreateRequest, request: Request):
    """Create a staff/admin user with role & hashed password (OWNER only)."""
    actor = await require_roles(request, "OWNER")
    db = get_db()

    email = (payload.email or "").strip().lower()
    if "@" not in email:
        raise HTTPException(status_code=400, detail="Valid email is required")
    role = (payload.role or "STAFF").strip().upper()
    if role not in VALID_ROLES:
        raise HTTPException(status_code=400, detail=f"Invalid role. Expected {', '.join(VALID_ROLES)}")

    existing = await db.admin_users.find_one({"email": email}, {"_id": 1})
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists")

    try:
        pw_hash = hash_password(payload.password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    uid = f"staff_{uuid.uuid4().hex[:10]}"
    now_iso = _now_iso()
    doc = {
        "user_id": uid,
        "email": email,
        "name": payload.name.strip(),
        "phone": (payload.phone or "").strip(),
        "role": role,
        "is_admin": role in ("OWNER", "ADMIN"),
        "is_active": True,
        "password_hash": pw_hash,
        "picture": "",
        "created_by": actor["user_id"],
        "created_at": now_iso,
        "updated_at": now_iso,
    }
    await db.admin_users.insert_one(dict(doc))
    doc.pop("password_hash", None)

    await log_audit_event(
        db,
        action="STAFF_ACCOUNT_CREATED",
        actor=actor,
        target_id=uid,
        new_value={"email": email, "name": doc["name"], "role": role},
        reason="Staff account created by Owner",
    )
    return doc


@router.patch("/staff/{user_id}")
async def admin_update_staff(user_id: str, payload: StaffUpdateRequest, request: Request):
    """Edit staff details, activate/deactivate, or update roles (OWNER only)."""
    actor = await require_roles(request, "OWNER")
    db = get_db()

    existing = await db.admin_users.find_one({"user_id": user_id}, {"_id": 0, "password_hash": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Staff account not found")

    if user_id == actor["user_id"] and payload.is_active is False:
        raise HTTPException(status_code=400, detail="You cannot deactivate your own active account")

    updates: Dict[str, Any] = {"updated_at": _now_iso()}
    if payload.name is not None:
        updates["name"] = payload.name.strip()
    if payload.phone is not None:
        updates["phone"] = payload.phone.strip()
    if payload.is_active is not None:
        updates["is_active"] = bool(payload.is_active)
        if not payload.is_active:
            await db.admin_sessions.delete_many({"user_id": user_id})
    if payload.role is not None:
        new_role = payload.role.strip().upper()
        if new_role not in VALID_ROLES:
            raise HTTPException(status_code=400, detail="Invalid role")
        updates["role"] = new_role
        updates["is_admin"] = new_role in ("OWNER", "ADMIN")

    await db.admin_users.update_one({"user_id": user_id}, {"$set": updates})
    action_name = "STAFF_PERMISSIONS_CHANGED" if "role" in updates or "is_active" in updates else "STAFF_UPDATED"
    await log_audit_event(
        db,
        action=action_name,
        actor=actor,
        target_id=user_id,
        previous_value={"role": existing.get("role"), "is_active": existing.get("is_active", True)},
        new_value=updates,
        reason="Staff account updated by Owner",
    )
    updated = await db.admin_users.find_one({"user_id": user_id}, {"_id": 0, "password_hash": 0})
    return updated


@router.post("/staff/{user_id}/reset-password")
async def admin_reset_staff_password(
    user_id: str, payload: StaffResetPasswordRequest, request: Request
):
    """Securely reset a staff member's password and revoke old sessions (OWNER only)."""
    actor = await require_roles(request, "OWNER")
    db = get_db()
    existing = await db.admin_users.find_one({"user_id": user_id}, {"_id": 0})
    if not existing:
        raise HTTPException(status_code=404, detail="Staff account not found")
    try:
        pw_hash = hash_password(payload.new_password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    await db.admin_users.update_one(
        {"user_id": user_id},
        {"$set": {"password_hash": pw_hash, "updated_at": _now_iso()}},
    )
    await db.admin_sessions.delete_many({"user_id": user_id})
    await log_audit_event(
        db,
        action="STAFF_PASSWORD_RESET",
        actor=actor,
        target_id=user_id,
        reason="Password reset by Owner",
    )
    return {"message": "Staff password reset and active sessions cleared"}


@router.get("/staff/activity")
async def admin_staff_activity(request: Request):
    """View staff collection & booking handling activity (OWNER / ADMIN, or STAFF own history)."""
    user = await require_roles(request, "OWNER", "ADMIN", "STAFF")
    db = get_db()

    tx_query: Dict[str, Any] = {"payment_type": "VENUE_BALANCE"}
    if user["role"] == "STAFF":
        tx_query["collected_by_user_id"] = user["user_id"]

    collections = await db.payments.find(tx_query, {"_id": 0}).sort("created_at", -1).to_list(500)
    handled_query: Dict[str, Any] = {"handled_by_user_id": {"$exists": True, "$ne": ""}}
    if user["role"] == "STAFF":
        handled_query["handled_by_user_id"] = user["user_id"]

    handled = await db.bookings.find(handled_query, {"_id": 0}).sort("updated_at", -1).to_list(200)
    return {
        "collections": collections,
        "handled_bookings": [_enrich_booking_view(b) for b in handled],
    }


# ---------- Part 7: Audit Logs & System Settings ----------

@router.get("/audit-logs")
async def admin_list_audit_logs(
    request: Request,
    action: Optional[str] = None,
    booking_id: Optional[str] = None,
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
):
    """List immutable audit logs (OWNER / ADMIN only)."""
    await require_roles(request, "OWNER", "ADMIN")
    db = get_db()
    query: Dict[str, Any] = {}
    if action:
        query["action"] = action.strip().upper()
    if booking_id:
        query["booking_id"] = booking_id.strip()

    total = await db.audit_logs.count_documents(query)
    skip = (page - 1) * limit
    items = (
        await db.audit_logs.find(query, {"_id": 0})
        .sort("timestamp", -1)
        .skip(skip)
        .limit(limit)
        .to_list(limit)
    )
    return {"items": items, "total": total, "page": page, "limit": limit}


DEFAULT_SETTINGS = {
    "settings_id": "arena_config",
    "arena_name": "Apex Sports Arena",
    "contact_phone": "+91 93619 32501",
    "address": "Chennai, Tamil Nadu",
    "operating_hours": "Open 24/7",
    "advance_percentage": 30,
    "reservation_minutes": 15,
    "allow_full_payment": True,
    "allow_advance_payment": True,
}


class ArenaSettingsUpdate(BaseModel):
    arena_name: Optional[str] = None
    contact_phone: Optional[str] = None
    address: Optional[str] = None
    operating_hours: Optional[str] = None


@router.get("/settings")
async def admin_get_settings(request: Request):
    """Get system settings (OWNER only)."""
    await require_roles(request, "OWNER")
    db = get_db()
    doc = await db.settings.find_one({"settings_id": "arena_config"}, {"_id": 0})
    return {**DEFAULT_SETTINGS, **(doc or {})}


@router.put("/settings")
async def admin_update_settings(payload: ArenaSettingsUpdate, request: Request):
    """Update arena settings (OWNER only)."""
    actor = await require_roles(request, "OWNER")
    db = get_db()
    existing = await db.settings.find_one({"settings_id": "arena_config"}, {"_id": 0}) or dict(DEFAULT_SETTINGS)

    updates: Dict[str, Any] = {"settings_id": "arena_config", "updated_at": _now_iso()}
    if payload.arena_name is not None:
        updates["arena_name"] = payload.arena_name.strip()
    if payload.contact_phone is not None:
        updates["contact_phone"] = payload.contact_phone.strip()
    if payload.address is not None:
        updates["address"] = payload.address.strip()
    if payload.operating_hours is not None:
        updates["operating_hours"] = payload.operating_hours.strip()

    await db.settings.update_one(
        {"settings_id": "arena_config"},
        {"$set": updates},
        upsert=True,
    )
    await log_audit_event(
        db,
        action="SETTINGS_UPDATED",
        actor=actor,
        target_id="arena_config",
        previous_value=existing,
        new_value=updates,
        reason="Arena settings updated",
    )
    merged = await db.settings.find_one({"settings_id": "arena_config"}, {"_id": 0})
    return {**DEFAULT_SETTINGS, **(merged or {})}


# ---------- Part 8: Admin Alerts & Web Push Subscriptions (Non-PII) ----------

class PushSubscriptionRequest(BaseModel):
    endpoint: str
    keys: Optional[Dict[str, str]] = None
    platform: Optional[str] = ""


@router.get("/alerts")
async def admin_list_alerts(request: Request, limit: int = Query(25, ge=1, le=100)):
    """Fetch recent sanitized admin operational notifications (no customer PII)."""
    user = await require_roles(request, "OWNER", "ADMIN", "STAFF")
    db = get_db()
    docs = (
        await db.admin_notifications.find({}, {"_id": 0})
        .sort("created_at", -1)
        .limit(limit)
        .to_list(limit)
    )
    uid = user["user_id"]
    unread = sum(1 for d in docs if uid not in (d.get("read_by") or []))
    for d in docs:
        d["is_read"] = uid in (d.get("read_by") or [])
        d.pop("read_by", None)
    return {"items": docs, "unread_count": unread}


@router.post("/alerts/read")
async def admin_mark_alerts_read(request: Request):
    """Mark operational notifications as read for the signed-in admin/staff user."""
    user = await require_roles(request, "OWNER", "ADMIN", "STAFF")
    db = get_db()
    await db.admin_notifications.update_many(
        {"read_by": {"$ne": user["user_id"]}},
        {"$addToSet": {"read_by": user["user_id"]}},
    )
    return {"ok": True}


@router.post("/push/subscribe")
async def admin_register_push_subscription(payload: PushSubscriptionRequest, request: Request):
    """Store a browser/PWA push subscription cleanly scoped to the authenticated user."""
    user = await require_roles(request, "OWNER", "ADMIN", "STAFF")
    db = get_db()
    endpoint = (payload.endpoint or "").strip()
    if not endpoint.startswith("https://"):
        raise HTTPException(status_code=400, detail="Valid HTTPS push endpoint is required")

    await db.admin_push_subscriptions.update_one(
        {"user_id": user["user_id"], "endpoint": endpoint},
        {
            "$set": {
                "user_id": user["user_id"],
                "role": user["role"],
                "endpoint": endpoint,
                "keys": payload.keys or {},
                "platform": (payload.platform or "")[:80],
                "updated_at": _now_iso(),
            }
        },
        upsert=True,
    )
    return {"subscribed": True}


@router.delete("/push/subscribe")
async def admin_unregister_push_subscription(request: Request, endpoint: Optional[str] = None):
    """Remove push subscriptions on opt-out or logout."""
    user = await require_roles(request, "OWNER", "ADMIN", "STAFF")
    db = get_db()
    query: Dict[str, Any] = {"user_id": user["user_id"]}
    if endpoint:
        query["endpoint"] = endpoint
    await db.admin_push_subscriptions.delete_many(query)
    return {"subscribed": False}
