"""Razorpay Checkout order creation, verification, webhook handling, and status polling."""
import json
import logging
import os
import re
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys
from typing import Any, Dict, List, Optional, Tuple

from fastapi import APIRouter, HTTPException, Header, Request
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from database import get_db
from models.booking import Booking
from services.audit import emit_admin_alert, log_audit_event, sync_customer_summary
from services.notifications import (
    build_customer_notification_summary,
    normalize_indian_phone,
)
from services.pricing import (
    calculate_booking_pricing_details,
    normalize_payment_option,
    parse_booking_date,
)
from services.razorpay_client import (
    RazorpayError,
    get_razorpay_client,
    get_razorpay_config,
    verify_checkout_signature,
    verify_webhook_signature,
)
from services.slot_locks import (
    acquire_slot_locks,
    confirm_slot_locks,
    release_expired_locks,
    release_locks_for_bookings,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/payments/razorpay", tags=["payments"])

DEFAULT_RESERVATION_MINUTES = int(os.environ.get("PAYMENT_RESERVATION_MINUTES", "15"))


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _now_iso() -> str:
    return _now_utc().isoformat()


def _validate_customer(name: str, phone: str):
    if not name or len(name.strip()) < 2:
        raise HTTPException(status_code=400, detail="Valid customer name is required")
    try:
        normalize_indian_phone(phone)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def mask_phone_number(phone: str) -> str:
    """Mask middle digits on public endpoints while keeping last 4 digits recognizable."""
    raw = (phone or "").strip()
    if not raw:
        return ""
    digits = re.sub(r"\D", "", raw)
    if len(digits) <= 4:
        return "****"
    tail = digits[-4:]
    if len(digits) == 12 and digits.startswith("91"):
        return f"+91 ******{tail}"
    if raw.startswith("+"):
        return f"+******{tail}"
    return f"******{tail}"


def _sanitize_public_bookings(docs: List[dict]) -> List[dict]:
    """Return booking summaries safe for unauthenticated confirmation/status display."""
    sanitized = []
    for doc in docs:
        item = dict(doc)
        item.pop("_id", None)
        item["customer_phone"] = mask_phone_number(item.get("customer_phone", ""))
        item["whatsapp_sent"] = False
        item["notification_status"] = "DISABLED"
        item["notification_delivery_status"] = "MANUAL_ONLY"
        item["notification_user_message"] = build_customer_notification_summary(item)
        sanitized.append(item)
    return sanitized


def _serialize_booking_doc(booking: Booking) -> dict:
    doc = booking.dict()
    if isinstance(doc.get("created_at"), datetime):
        doc["created_at"] = doc["created_at"].isoformat()
    if isinstance(doc.get("updated_at"), datetime):
        doc["updated_at"] = doc["updated_at"].isoformat()
    return doc


class CreateOrderRequest(BaseModel):
    customer_name: str
    customer_phone: str
    booking_date: str
    slot_ids: List[int] = Field(..., min_length=1)
    special_notes: Optional[str] = ""
    recurring: bool = False
    weeks: int = 1
    payment_option: str = "ADVANCE"  # ADVANCE (30%) or FULL (100%)


class VerifyPaymentRequest(BaseModel):
    booking_id: str
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class MarkFailedRequest(BaseModel):
    booking_id: str
    razorpay_order_id: Optional[str] = ""
    reason: Optional[str] = ""


async def _find_order_bookings(db, order_id: str) -> List[dict]:
    return await db.bookings.find(
        {"payment_order_id": order_id}, {"_id": 0}
    ).sort("booking_date", 1).to_list(20)


async def _record_event_once(db, event_key: str, payload: dict) -> bool:
    """Return True if this event_key has not been processed yet."""
    try:
        await db.payment_events.insert_one(
            {
                "event_key": event_key,
                "payload": payload,
                "created_at": _now_iso(),
            }
        )
        return True
    except DuplicateKeyError:
        return False


async def _verify_and_confirm_captured_payment(
    db,
    order_id: str,
    payment_id: str,
    source: str,
    razorpay_signature: str = "",
) -> Dict[str, Any]:
    """
    Core server-side verification pipeline shared by checkout verification,
    webhook processing, and status polling. Idempotent & atomic.
    """
    booking_docs = await _find_order_bookings(db, order_id)
    if not booking_docs:
        raise HTTPException(status_code=404, detail="No booking found for this Razorpay order")

    if all(
        b.get("booking_status") == "CONFIRMED" and b.get("payment_status") == "PAID"
        for b in booking_docs
    ):
        refreshed = await _find_order_bookings(db, order_id)
        return {
            "verified": True,
            "already_processed": True,
            "booking_status": "CONFIRMED",
            "payment_status": "PAID",
            "payment_method": (refreshed[0].get("payment_method") or ""),
            "payment_provider": (refreshed[0].get("payment_provider") or "RAZORPAY"),
            "whatsapp_sent": False,
            "notification_status": "DISABLED",
            "booking_id": refreshed[0]["booking_id"],
            "bookings": _sanitize_public_bookings(refreshed),
        }

    # Verify payment directly with Razorpay API
    rzp = get_razorpay_client()
    payment = await rzp.fetch_payment(payment_id)

    if payment.get("order_id") != order_id:
        logger.warning(
            "Order mismatch for payment %s: expected %s, got %s",
            payment_id,
            order_id,
            payment.get("order_id"),
        )
        raise HTTPException(status_code=400, detail="Payment does not belong to this order")

    if (payment.get("currency") or "").upper() != "INR":
        raise HTTPException(status_code=400, detail="Invalid payment currency (expected INR)")

    expected_online_paise = sum(
        int(b.get("required_online_paise") or int(b.get("advance_paid", 0)) * 100)
        for b in booking_docs
    )
    expected_advance_inr = expected_online_paise // 100
    actual_amount_paise = int(payment.get("amount", 0))

    if actual_amount_paise != expected_online_paise:
        logger.warning(
            "Amount mismatch for order %s: expected %s paise, got %s paise",
            order_id,
            expected_online_paise,
            actual_amount_paise,
        )
        raise HTTPException(
            status_code=400,
            detail=f"Payment amount mismatch (expected ₹{expected_advance_inr})",
        )

    rzp_status = (payment.get("status") or "").lower()
    if rzp_status != "captured":
        if rzp_status == "failed":
            await _mark_order_failed(
                db,
                order_id,
                payment.get("error_description") or "Payment failed at Razorpay",
                payment_id=payment_id,
            )
            return {
                "verified": False,
                "booking_status": "FAILED",
                "payment_status": "FAILED",
                "booking_id": booking_docs[0]["booking_id"],
                "message": payment.get("error_description") or "Payment failed",
            }
        return {
            "verified": False,
            "booking_status": booking_docs[0].get("booking_status", "PENDING_PAYMENT"),
            "payment_status": "PENDING",
            "booking_id": booking_docs[0]["booking_id"],
            "message": f"Payment status is '{rzp_status}', waiting for capture",
        }

    # Prevent duplicate concurrent confirmation for the same payment_id
    first_capture = await _record_event_once(
        db,
        f"capture:{payment_id}",
        {"order_id": order_id, "payment_id": payment_id, "source": source, "amount": actual_amount_paise},
    )
    if not first_capture:
        refreshed = await _find_order_bookings(db, order_id)
        if all(b.get("booking_status") == "CONFIRMED" for b in refreshed):
            return {
                "verified": True,
                "already_processed": True,
                "booking_status": "CONFIRMED",
                "payment_status": "PAID",
                "booking_id": refreshed[0]["booking_id"],
                "bookings": _sanitize_public_bookings(refreshed),
            }

    # Confirm slot locks safely (handles expired/cancelled-then-reacquired or taken conflicts)
    all_confirmed, conflict_pairs = await confirm_slot_locks(db, booking_docs)
    now_iso = _now_iso()

    if not all_confirmed:
        logger.error(
            "Payment %s captured for order %s, but slots %s were taken by another booking",
            payment_id,
            order_id,
            conflict_pairs,
        )
        await db.bookings.update_many(
            {"payment_order_id": order_id},
            {
                "$set": {
                    "booking_status": "CONFLICT_REFUND_REQUIRED",
                    "status": "CONFLICT_REFUND_REQUIRED",
                    "payment_status": "PAID_CONFLICT",
                    "payment_id": payment_id,
                    "payment_amount_paise": actual_amount_paise,
                    "payment_verified_at": now_iso,
                    "payment_failure_reason": f"Slots {conflict_pairs} became unavailable before settlement; refund required.",
                    "updated_at": now_iso,
                }
            },
        )
        refreshed = await _find_order_bookings(db, order_id)
        return {
            "verified": False,
            "booking_status": "CONFLICT_REFUND_REQUIRED",
            "payment_status": "PAID_CONFLICT",
            "booking_id": refreshed[0]["booking_id"],
            "bookings": _sanitize_public_bookings(refreshed),
            "message": "Slot expired or was cancelled and booked by another user before payment settled. Refund required.",
        }

    # Atomically transition bookings to CONFIRMED + PAID (including CANCELLED if dismissed mid-UPI settlement)
    rzp_method = (payment.get("method") or "RAZORPAY").upper()
    for b in booking_docs:
        bid = b["booking_id"]
        tot_p = int(b.get("total_amount_paise") or int(b.get("total_amount", 0)) * 100)
        req_p = int(b.get("required_online_paise") or int(b.get("advance_paid", 0)) * 100)
        venue_p = int(b.get("venue_amount_collected_paise") or 0)
        paid_total_p = req_p + venue_p
        rem_p = max(0, tot_p - paid_total_p)
        tot = tot_p // 100
        req_inr = req_p // 100
        paid_total_inr = paid_total_p // 100
        rem_inr = rem_p // 100
        p_opt = (b.get("payment_option") or ("FULL" if req_p >= tot_p else "ADVANCE")).upper()
        settlement = "PAID" if rem_p == 0 else "PARTIALLY_PAID"

        await db.bookings.update_one(
            {
                "booking_id": bid,
                "booking_status": {"$in": ["PENDING_PAYMENT", "EXPIRED", "FAILED", "CANCELLED"]},
            },
            {
                "$set": {
                    "booking_status": "CONFIRMED",
                    "status": "CONFIRMED",
                    "payment_status": "PAID",
                    "settlement_status": settlement,
                    "payment_verification_status": "VERIFIED",
                    "payment_method": rzp_method,
                    "payment_provider": "RAZORPAY",
                    "payment_id": payment_id,
                    "payment_currency": "INR",
                    "payment_amount_paise": req_p,
                    "advance_paid": req_inr,
                    "online_amount_paid": req_inr,
                    "online_amount_paid_paise": req_p,
                    "amount_paid_total": paid_total_inr,
                    "amount_paid_total_paise": paid_total_p,
                    "remaining_amount": rem_inr,
                    "remaining_balance_paise": rem_p,
                    "payment_verified_at": now_iso,
                    "payment_failure_reason": "",
                    "notification_status": "DISABLED",
                    "notification_delivery_status": "MANUAL_ONLY",
                    "whatsapp_sent": False,
                    "updated_at": now_iso,
                }
            },
        )

        # Immutable payment ledger record (idempotent)
        try:
            await db.payments.insert_one(
                {
                    "payment_record_id": f"PAY-{uuid.uuid4().hex[:12].upper()}",
                    "idempotency_key": f"rzp:{payment_id}:{bid}",
                    "booking_id": bid,
                    "customer_name": b.get("customer_name", ""),
                    "customer_phone": b.get("customer_phone", ""),
                    "booking_date": b.get("booking_date", ""),
                    "payment_type": "ONLINE_FULL" if p_opt == "FULL" else "ONLINE_ADVANCE",
                    "payment_option": p_opt,
                    "method": rzp_method,
                    "amount": req_inr,
                    "amount_paise": req_p,
                    "currency": "INR",
                    "status": "CAPTURED",
                    "razorpay_order_id": order_id,
                    "razorpay_payment_id": payment_id,
                    "collected_by_user_id": "razorpay",
                    "collected_by_name": "Razorpay Checkout",
                    "collected_by_role": "GATEWAY",
                    "source": source,
                    "created_at": now_iso,
                }
            )
        except DuplicateKeyError:
            pass

    confirmed_docs = await _find_order_bookings(db, order_id)
    for cd in confirmed_docs:
        await sync_customer_summary(db, cd.get("customer_phone", ""), cd.get("customer_name", ""))
        await log_audit_event(
            db,
            action="BOOKING_CONFIRMED",
            target_id=cd["booking_id"],
            booking_id=cd["booking_id"],
            previous_value={"booking_status": "PENDING_PAYMENT", "payment_status": "PENDING"},
            new_value={
                "booking_status": "CONFIRMED",
                "payment_option": cd.get("payment_option", "ADVANCE"),
                "online_amount_paid_paise": cd.get("online_amount_paid_paise", 0),
                "remaining_balance_paise": cd.get("remaining_balance_paise", 0),
                "settlement_status": cd.get("settlement_status", "PARTIALLY_PAID"),
                "payment_id": payment_id,
            },
            reason=f"Verified via {source}",
        )
        p_opt_cd = (cd.get("payment_option") or "ADVANCE").upper()
        paid_inr_cd = int(cd.get("online_amount_paid") or cd.get("advance_paid") or 0)
        plan_label = "100% Full Payment" if p_opt_cd == "FULL" else "30% Advance"
        await emit_admin_alert(
            db,
            event_type="BOOKING_CONFIRMED",
            title=f"Booking Confirmed · {cd['booking_id']}",
            body=f"{cd.get('booking_date', '')} · ₹{paid_inr_cd} online ({plan_label}) verified.",
            booking_id=cd["booking_id"],
            target_route="/admin/bookings",
        )
        await emit_admin_alert(
            db,
            event_type="ONLINE_PAYMENT_RECEIVED",
            title=f"Online Payment ₹{paid_inr_cd}",
            body=f"{plan_label} verified for {cd['booking_id']} ({cd.get('booking_date', '')}).",
            booking_id=cd["booking_id"],
            target_route="/admin/payments",
        )

    confirmed_docs = await _find_order_bookings(db, order_id)

    return {
        "verified": True,
        "already_processed": False,
        "booking_status": "CONFIRMED",
        "payment_status": "PAID",
        "payment_option": (confirmed_docs[0].get("payment_option") or "ADVANCE"),
        "settlement_status": (confirmed_docs[0].get("settlement_status") or "PARTIALLY_PAID"),
        "payment_method": (confirmed_docs[0].get("payment_method") or ""),
        "payment_provider": (confirmed_docs[0].get("payment_provider") or "RAZORPAY"),
        "whatsapp_sent": False,
        "notification_status": "DISABLED",
        "booking_id": confirmed_docs[0]["booking_id"],
        "bookings": _sanitize_public_bookings(confirmed_docs),
    }


async def _mark_order_failed(
    db, order_id: str, reason: str, payment_id: str = ""
) -> None:
    """Mark PENDING_PAYMENT bookings for an order as FAILED and release unpaid slot locks."""
    now_iso = _now_iso()
    booking_docs = await _find_order_bookings(db, order_id)
    pending_ids = [
        b["booking_id"]
        for b in booking_docs
        if b.get("booking_status") == "PENDING_PAYMENT" and b.get("payment_status") == "PENDING"
    ]
    if not pending_ids:
        return

    update_set: Dict[str, Any] = {
        "booking_status": "FAILED",
        "status": "FAILED",
        "payment_status": "FAILED",
        "payment_failure_reason": (reason or "Payment failed")[:300],
        "updated_at": now_iso,
    }
    if payment_id:
        update_set["payment_id"] = payment_id

    await db.bookings.update_many(
        {
            "booking_id": {"$in": pending_ids},
            "booking_status": "PENDING_PAYMENT",
            "payment_status": "PENDING",
        },
        {"$set": update_set},
    )
    await release_locks_for_bookings(db, pending_ids, status_filter="PENDING_PAYMENT")


@router.post("/create-order")
async def create_razorpay_order(payload: CreateOrderRequest):
    """
    Create PENDING_PAYMENT booking(s), lock slot(s) atomically with TTL,
    and create a Razorpay Order with backend-calculated 30% advance.
    """
    db = get_db()
    _validate_customer(payload.customer_name, payload.customer_phone)

    try:
        payment_option = normalize_payment_option(payload.payment_option)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    try:
        start_dt = parse_booking_date(payload.booking_date)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    weeks = payload.weeks if payload.recurring else 1
    if weeks < 1 or weeks > 4:
        raise HTTPException(status_code=400, detail="Weeks must be between 1 and 4")

    await release_expired_locks(db)
    expires_at = _now_utc() + timedelta(minutes=DEFAULT_RESERVATION_MINUTES)
    expires_at_iso = expires_at.isoformat()
    recurring_group_id = f"REC-{uuid.uuid4().hex[:10].upper()}" if weeks > 1 else ""

    candidate_bookings: List[Booking] = []
    skipped_weeks: List[dict] = []

    for w in range(weeks):
        date_str = (start_dt + timedelta(weeks=w)).strftime("%Y-%m-%d")
        try:
            details = calculate_booking_pricing_details(date_str, payload.slot_ids, payment_option)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

        slots = details["slots"]
        total_amount = details["total_amount_inr"]
        total_amount_paise = details["total_amount_paise"]
        required_online_inr = details["required_online_inr"]
        required_online_paise = details["required_online_paise"]
        remaining_amount = details["remaining_inr"]
        remaining_paise = details["remaining_paise"]
        is_weekend = details["is_weekend"]

        if weeks > 1:
            existing_locks = await db.slot_locks.find(
                {"booking_date": date_str, "slot_id": {"$in": [s["slot_id"] for s in slots]}},
                {"_id": 0, "slot_id": 1},
            ).to_list(50)
            blocked_doc = await db.blocked_slots.find_one({"date": date_str}, {"_id": 0, "slot_ids": 1})
            taken = {l["slot_id"] for l in existing_locks} | set(
                (blocked_doc or {}).get("slot_ids", [])
            )
            conflicts = [s["slot_id"] for s in slots if s["slot_id"] in taken]
            if conflicts:
                skipped_weeks.append(
                    {"week": w + 1, "date": date_str, "status": "skipped", "reason": f"Slots {conflicts} unavailable"}
                )
                continue

        booking = Booking(
            customer_name=payload.customer_name.strip(),
            customer_phone=payload.customer_phone.strip(),
            booking_date=date_str,
            slots=slots,
            total_amount=total_amount,
            advance_paid=required_online_inr,
            remaining_amount=remaining_amount,
            payment_option=payment_option,
            total_amount_paise=total_amount_paise,
            required_online_amount=required_online_inr,
            required_online_paise=required_online_paise,
            online_amount_paid=0,
            online_amount_paid_paise=0,
            venue_amount_collected=0,
            venue_amount_collected_paise=0,
            amount_paid_total=0,
            amount_paid_total_paise=0,
            remaining_balance_paise=total_amount_paise,
            booking_status="PENDING_PAYMENT",
            status="PENDING_PAYMENT",
            payment_status="PENDING",
            settlement_status="PENDING",
            payment_verification_status="PENDING",
            payment_provider="RAZORPAY",
            payment_expires_at=expires_at_iso,
            recurring_group_id=recurring_group_id,
            special_notes=(payload.special_notes or "").strip(),
            is_weekend=is_weekend,
        )
        candidate_bookings.append(booking)

    if not candidate_bookings:
        raise HTTPException(
            status_code=409,
            detail="Selected slot(s) are already reserved or unavailable. Please choose different slots.",
        )

    reservations: List[Tuple[str, int, str]] = []
    for b in candidate_bookings:
        for s in b.slots:
            reservations.append((b.booking_date, s.slot_id, b.booking_id))

    locked, conflicts, reason = await acquire_slot_locks(
        db,
        reservations,
        expires_at_iso=expires_at_iso,
        recurring_group_id=recurring_group_id or None,
    )
    if not locked:
        if reason == "blocked":
            raise HTTPException(status_code=409, detail=f"Selected slot(s) are blocked for maintenance: {conflicts}")
        raise HTTPException(
            status_code=409,
            detail="Selected slot(s) are currently reserved or booked by another customer. Please refresh slots.",
        )

    total_sum_paise = sum(b.total_amount_paise for b in candidate_bookings)
    required_online_sum_paise = sum(b.required_online_paise for b in candidate_bookings)
    remaining_sum_paise = total_sum_paise - required_online_sum_paise
    total_sum = total_sum_paise // 100
    advance_sum = required_online_sum_paise // 100
    remaining_sum = remaining_sum_paise // 100
    amount_paise = required_online_sum_paise
    primary_booking_id = candidate_bookings[0].booking_id

    rzp = get_razorpay_client()
    try:
        order = await rzp.create_order(
            amount_paise=amount_paise,
            receipt=primary_booking_id,
            notes={
                "booking_id": primary_booking_id,
                "payment_option": payment_option,
                "recurring_group_id": recurring_group_id,
                "customer_phone": payload.customer_phone.strip(),
                "booking_date": payload.booking_date,
            },
        )
    except RazorpayError as exc:
        await release_locks_for_bookings(db, [b.booking_id for b in candidate_bookings])
        raise HTTPException(status_code=exc.status_code, detail=str(exc))
    except Exception as exc:
        await release_locks_for_bookings(db, [b.booking_id for b in candidate_bookings])
        logger.exception("Unexpected error creating Razorpay order")
        raise HTTPException(status_code=502, detail="Payment gateway error while creating order") from exc

    order_id = order["id"]
    docs_to_insert = []
    for b in candidate_bookings:
        b.payment_order_id = order_id
        b.payment_amount_paise = b.required_online_paise
        docs_to_insert.append(_serialize_booking_doc(b))

    try:
        await db.bookings.insert_many(docs_to_insert)
    except Exception as exc:
        await release_locks_for_bookings(db, [b.booking_id for b in candidate_bookings])
        raise HTTPException(status_code=500, detail="Failed to save pending booking") from exc

    await log_audit_event(
        db,
        action="BOOKING_CREATED",
        target_id=primary_booking_id,
        booking_id=primary_booking_id,
        new_value={
            "payment_option": payment_option,
            "total_amount_paise": total_sum_paise,
            "required_online_paise": required_online_sum_paise,
            "booking_date": payload.booking_date,
        },
        reason="Order created via Razorpay Checkout",
    )

    cfg = get_razorpay_config()
    return {
        "booking_id": primary_booking_id,
        "recurring_group_id": recurring_group_id,
        "payment_option": payment_option,
        "bookings": [
            {
                "booking_id": d["booking_id"],
                "booking_date": d["booking_date"],
                "slots": d["slots"],
                "total_amount": d["total_amount"],
                "advance_paid": d["advance_paid"],
                "required_online_amount": d["required_online_amount"],
                "remaining_amount": d["remaining_amount"],
                "payment_option": d["payment_option"],
            }
            for d in docs_to_insert
        ],
        "skipped_weeks": skipped_weeks,
        "razorpay_order_id": order_id,
        "razorpay_key_id": cfg["key_id"],
        "amount_paise": amount_paise,
        "currency": "INR",
        "total_amount": total_sum,
        "advance_paid": advance_sum,
        "required_online_amount": advance_sum,
        "remaining_amount": remaining_sum,
        "booking_status": "PENDING_PAYMENT",
        "payment_status": "PENDING",
        "settlement_status": "PENDING",
        "expires_at": expires_at_iso,
    }


@router.post("/verify")
async def verify_razorpay_payment(payload: VerifyPaymentRequest):
    """
    Verify Razorpay checkout callback signature AND independently verify payment
    capture, amount, and currency with Razorpay API before confirming the booking.
    """
    db = get_db()

    if not verify_checkout_signature(
        payload.razorpay_order_id,
        payload.razorpay_payment_id,
        payload.razorpay_signature,
    ):
        logger.warning("Invalid Razorpay checkout signature for order %s", payload.razorpay_order_id)
        raise HTTPException(status_code=400, detail="Invalid payment signature")

    booking = await db.bookings.find_one(
        {"booking_id": payload.booking_id, "payment_order_id": payload.razorpay_order_id},
        {"_id": 0},
    )
    if not booking:
        raise HTTPException(status_code=404, detail="Booking and Razorpay order mismatch")

    try:
        return await _verify_and_confirm_captured_payment(
            db,
            order_id=payload.razorpay_order_id,
            payment_id=payload.razorpay_payment_id,
            source="checkout_verify",
            razorpay_signature=payload.razorpay_signature,
        )
    except RazorpayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.post("/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: Optional[str] = Header(None),
    x_razorpay_event_id: Optional[str] = Header(None),
):
    """
    Handle Razorpay server-to-server webhooks using raw request body HMAC-SHA256 verification.
    Records webhook event_id ONLY after successful processing so transient gateway errors retry safely.
    """
    raw_body = await request.body()
    if not verify_webhook_signature(raw_body, x_razorpay_signature or ""):
        logger.warning("Rejected Razorpay webhook with invalid signature")
        raise HTTPException(status_code=400, detail="Invalid webhook signature")

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid JSON webhook payload") from exc

    db = get_db()
    event_type = payload.get("event", "")
    event_id = (x_razorpay_event_id or "").strip()

    if event_id:
        already_processed = await db.payment_events.find_one(
            {"event_key": f"webhook:{event_id}"}, {"_id": 1}
        )
        if already_processed:
            return {"status": "duplicate_ignored", "event_id": event_id}

    payment_entity = payload.get("payload", {}).get("payment", {}).get("entity", {}) or {}
    order_entity = payload.get("payload", {}).get("order", {}).get("entity", {}) or {}

    order_id = payment_entity.get("order_id") or order_entity.get("id") or ""
    payment_id = payment_entity.get("id") or ""

    if not order_id:
        return {"status": "ignored", "reason": "missing_order_id", "event": event_type}

    response_payload: Dict[str, Any]

    if event_type in ("payment.captured", "order.paid"):
        try:
            if not payment_id:
                rzp = get_razorpay_client()
                items = await rzp.fetch_order_payments(order_id)
                captured = [p for p in items if (p.get("status") or "").lower() == "captured"]
                if not captured:
                    return {"status": "pending", "order_id": order_id}
                payment_id = captured[0]["id"]

            result = await _verify_and_confirm_captured_payment(
                db, order_id=order_id, payment_id=payment_id, source=f"webhook:{event_type}"
            )
        except RazorpayError as exc:
            # Do NOT commit webhook:{event_id} on transient API errors so Razorpay retries
            raise HTTPException(status_code=exc.status_code, detail=str(exc))

        response_payload = {"status": "ok", "event": event_type, **result}
    elif event_type == "payment.failed":
        existing = await _find_order_bookings(db, order_id)
        if existing and any(b.get("payment_status") == "PAID" for b in existing):
            response_payload = {"status": "ignored", "reason": "already_paid"}
        else:
            reason = (
                payment_entity.get("error_description")
                or payment_entity.get("error_reason")
                or "Payment failed"
            )
            await _mark_order_failed(db, order_id, reason, payment_id=payment_id)
            response_payload = {"status": "failed_recorded", "order_id": order_id}
    else:
        response_payload = {"status": "ignored", "event": event_type}

    if event_id:
        await _record_event_once(db, f"webhook:{event_id}", {"event": event_type, "order_id": order_id})

    return response_payload


@router.get("/status/{booking_id}")
async def get_payment_status(booking_id: str):
    """
    Poll booking & payment status. Queries Razorpay API even if local TTL just expired
    so genuine captured payments (or delayed webhooks) are still verified and resolved.
    """
    db = get_db()
    await release_expired_locks(db)

    booking = await db.bookings.find_one({"booking_id": booking_id}, {"_id": 0})
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    order_id = booking.get("payment_order_id") or ""
    group_id = booking.get("recurring_group_id") or ""

    if (
        booking.get("booking_status") in ("PENDING_PAYMENT", "EXPIRED")
        and booking.get("payment_status") in ("PENDING", "EXPIRED")
        and order_id
    ):
        try:
            rzp = get_razorpay_client()
            payments = await rzp.fetch_order_payments(order_id)
            captured = [p for p in payments if (p.get("status") or "").lower() == "captured"]
            if captured:
                return await _verify_and_confirm_captured_payment(
                    db, order_id=order_id, payment_id=captured[0]["id"], source="status_poll"
                )
            failed = [p for p in payments if (p.get("status") or "").lower() == "failed"]
            if failed and not any(
                (p.get("status") or "").lower() in ("created", "authorized", "captured")
                for p in payments
            ):
                await _mark_order_failed(
                    db,
                    order_id,
                    failed[-1].get("error_description") or "Payment failed",
                    payment_id=failed[-1].get("id", ""),
                )
        except RazorpayError:
            pass

    if group_id:
        group_bookings = await db.bookings.find(
            {"recurring_group_id": group_id}, {"_id": 0}
        ).sort("booking_date", 1).to_list(10)
        booking = group_bookings[0]
    else:
        booking = await db.bookings.find_one({"booking_id": booking_id}, {"_id": 0})
        group_bookings = [booking]

    return {
        "verified": booking.get("booking_status") == "CONFIRMED" and booking.get("payment_status") == "PAID",
        "booking_id": booking["booking_id"],
        "booking_status": booking.get("booking_status"),
        "payment_status": booking.get("payment_status"),
        "payment_option": booking.get("payment_option", "ADVANCE"),
        "settlement_status": booking.get("settlement_status", "PENDING"),
        "payment_method": booking.get("payment_method", ""),
        "payment_provider": booking.get("payment_provider", "RAZORPAY"),
        "booking_source": booking.get("booking_source", "ONLINE_RAZORPAY"),
        "payment_order_id": booking.get("payment_order_id", ""),
        "payment_id": booking.get("payment_id", ""),
        "payment_expires_at": booking.get("payment_expires_at", ""),
        "payment_failure_reason": booking.get("payment_failure_reason", ""),
        "whatsapp_sent": False,
        "notification_status": "DISABLED",
        "notification_delivery_status": "MANUAL_ONLY",
        "notification_user_message": build_customer_notification_summary(booking),
        "bookings": _sanitize_public_bookings(group_bookings),
    }


@router.post("/mark-failed")
async def mark_checkout_failed(payload: MarkFailedRequest):
    """
    Handle checkout payment.failed callback from frontend.
    Checks Razorpay API first so genuine captured payments are never marked failed.
    """
    db = get_db()
    booking = await db.bookings.find_one({"booking_id": payload.booking_id}, {"_id": 0})
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    order_id = booking.get("payment_order_id") or payload.razorpay_order_id or ""
    if booking.get("payment_status") == "PAID":
        return {"booking_status": "CONFIRMED", "payment_status": "PAID"}

    if order_id:
        try:
            rzp = get_razorpay_client()
            payments = await rzp.fetch_order_payments(order_id)
            captured = [p for p in payments if (p.get("status") or "").lower() == "captured"]
            if captured:
                return await _verify_and_confirm_captured_payment(
                    db, order_id=order_id, payment_id=captured[0]["id"], source="mark_failed_check"
                )
        except RazorpayError:
            pass

        await _mark_order_failed(db, order_id, payload.reason or "Payment failed")

    return {"booking_status": "FAILED", "payment_status": "FAILED", "booking_id": payload.booking_id}


@router.post("/cancel-pending/{booking_id}")
async def cancel_pending_reservation(booking_id: str):
    """
    Release an unpaid PENDING_PAYMENT reservation if the user dismisses Razorpay Checkout.
    Never cancels or releases locks if payment is captured OR in-flight (authorized/created).
    """
    db = get_db()
    booking = await db.bookings.find_one({"booking_id": booking_id}, {"_id": 0})
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.get("payment_status") == "PAID" or booking.get("booking_status") == "CONFIRMED":
        return {"booking_status": "CONFIRMED", "payment_status": "PAID", "released": False}

    order_id = booking.get("payment_order_id") or ""
    if order_id:
        try:
            rzp = get_razorpay_client()
            payments = await rzp.fetch_order_payments(order_id)
            captured = [p for p in payments if (p.get("status") or "").lower() == "captured"]
            if captured:
                return await _verify_and_confirm_captured_payment(
                    db, order_id=order_id, payment_id=captured[0]["id"], source="cancel_check"
                )
            in_flight = [
                p
                for p in payments
                if (p.get("status") or "").lower() in ("authorized", "created")
            ]
            if in_flight:
                return {
                    "booking_status": booking.get("booking_status", "PENDING_PAYMENT"),
                    "payment_status": "PENDING",
                    "released": False,
                    "message": "Payment is currently processing with Razorpay; reservation retained.",
                }
        except RazorpayError:
            pass

    group_id = booking.get("recurring_group_id") or ""
    query = (
        {"recurring_group_id": group_id, "booking_status": "PENDING_PAYMENT", "payment_status": "PENDING"}
        if group_id
        else {"booking_id": booking_id, "booking_status": "PENDING_PAYMENT", "payment_status": "PENDING"}
    )
    target_docs = await db.bookings.find(query, {"_id": 0, "booking_id": 1}).to_list(10)
    target_ids = [d["booking_id"] for d in target_docs]
    if target_ids:
        now_iso = _now_iso()
        await db.bookings.update_many(
            {"booking_id": {"$in": target_ids}, "booking_status": "PENDING_PAYMENT"},
            {
                "$set": {
                    "booking_status": "CANCELLED",
                    "status": "CANCELLED",
                    "payment_status": "CANCELLED",
                    "payment_failure_reason": "Checkout cancelled by customer",
                    "updated_at": now_iso,
                }
            },
        )
        await release_locks_for_bookings(db, target_ids, status_filter="PENDING_PAYMENT")

    return {"booking_status": "CANCELLED", "payment_status": "CANCELLED", "released": True}
