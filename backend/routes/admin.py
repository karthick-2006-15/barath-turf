"""Admin-protected routes for managing bookings, payment reconciliation, and notifications."""
from datetime import datetime, timezone
import os
from pathlib import Path
import re
import sys
from typing import Optional

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from database import get_db
from routes.auth import require_roles
from routes.payments import _verify_and_confirm_captured_payment
from services.audit import emit_admin_alert, log_audit_event, sync_customer_summary
from services.notifications import (
    normalize_indian_phone,
    send_booking_confirmation_once,
    send_sandbox_test_message,
    validate_notification_config,
)
from services.razorpay_client import RazorpayError
from services.slot_locks import release_expired_locks, release_locks_for_bookings

router = APIRouter(prefix="/admin", tags=["admin"])


class ReconcilePaymentRequest(BaseModel):
    razorpay_payment_id: str


class SandboxNotificationTestRequest(BaseModel):
    phone: str
    customer_name: Optional[str] = "Apex Test Player"
    booking_date: Optional[str] = None


@router.get("/bookings")
async def admin_list_bookings(
    request: Request,
    date: Optional[str] = None,
    status: Optional[str] = None,
    booking_status: Optional[str] = None,
    payment_status: Optional[str] = None,
    settlement_status: Optional[str] = None,
    payment_option: Optional[str] = None,
    search: Optional[str] = None,
    paginated: bool = False,
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
):
    """List bookings with filtering & optional pagination (OWNER, ADMIN, STAFF)."""
    await require_roles(request, "OWNER", "ADMIN", "STAFF")
    db = get_db()
    await release_expired_locks(db)

    query: dict = {}
    if date:
        query["booking_date"] = date
    target_status = booking_status or status
    if target_status:
        query["$or"] = [{"booking_status": target_status}, {"status": target_status}]
    if payment_status:
        query["payment_status"] = payment_status
    if settlement_status:
        query["settlement_status"] = settlement_status
    if payment_option:
        query["payment_option"] = payment_option.upper()
    if search and search.strip():
        escaped = re.escape(search.strip())
        query["$and"] = query.get("$and", []) + [
            {
                "$or": [
                    {"customer_name": {"$regex": escaped, "$options": "i"}},
                    {"customer_phone": {"$regex": escaped, "$options": "i"}},
                    {"booking_id": {"$regex": escaped, "$options": "i"}},
                ]
            }
        ]

    if paginated:
        total = await db.bookings.count_documents(query)
        skip = (page - 1) * limit
        docs = (
            await db.bookings.find(query, {"_id": 0})
            .sort("created_at", -1)
            .skip(skip)
            .limit(limit)
            .to_list(limit)
        )
        return {"items": docs, "total": total, "page": page, "limit": limit}

    docs = await db.bookings.find(query, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return docs


@router.post("/bookings/{booking_id}/reconcile")
async def admin_reconcile_payment(
    booking_id: str, payload: ReconcilePaymentRequest, request: Request
):
    """
    Audited reconciliation (OWNER / ADMIN only): verifies Razorpay payment_id directly
    with Razorpay API before confirming the booking. STAFF cannot modify online verification.
    """
    admin_user = await require_roles(request, "OWNER", "ADMIN")
    db = get_db()
    booking = await db.bookings.find_one({"booking_id": booking_id}, {"_id": 0})
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")

    order_id = booking.get("payment_order_id")
    if not order_id:
        raise HTTPException(status_code=400, detail="Booking has no Razorpay order ID to reconcile")

    try:
        res = await _verify_and_confirm_captured_payment(
            db,
            order_id=order_id,
            payment_id=payload.razorpay_payment_id.strip(),
            source=f"admin_reconcile:{admin_user.get('email', 'admin')}",
        )
        await log_audit_event(
            db,
            action="PAYMENT_RECONCILED",
            actor=admin_user,
            target_id=booking_id,
            booking_id=booking_id,
            previous_value={"booking_status": booking.get("booking_status"), "payment_status": booking.get("payment_status")},
            new_value={"razorpay_payment_id": payload.razorpay_payment_id.strip(), "booking_status": res.get("booking_status")},
            reason="Manual Razorpay reconciliation",
        )
        return res
    except RazorpayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))


@router.patch("/bookings/{booking_id}/cancel")
async def admin_cancel_booking(booking_id: str, request: Request):
    """Cancel a booking (OWNER / ADMIN only) and release any held slot locks."""
    actor = await require_roles(request, "OWNER", "ADMIN")
    db = get_db()
    existing = await db.bookings.find_one({"booking_id": booking_id}, {"_id": 0})
    if not existing or existing.get("booking_status") == "CANCELLED":
        raise HTTPException(status_code=404, detail="Booking not found or already cancelled")

    result = await db.bookings.update_one(
        {"booking_id": booking_id, "booking_status": {"$ne": "CANCELLED"}},
        {
            "$set": {
                "booking_status": "CANCELLED",
                "status": "CANCELLED",
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
        },
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Booking not found or already cancelled")
    await release_locks_for_bookings(db, [booking_id], status_filter=None)
    await sync_customer_summary(db, existing.get("customer_phone", ""), existing.get("customer_name", ""))
    await log_audit_event(
        db,
        action="BOOKING_CANCELLED",
        actor=actor,
        target_id=booking_id,
        booking_id=booking_id,
        previous_value={"booking_status": existing.get("booking_status"), "payment_status": existing.get("payment_status")},
        new_value={"booking_status": "CANCELLED"},
        reason="Cancelled by administrator",
    )
    await emit_admin_alert(
        db,
        event_type="BOOKING_CANCELLED",
        title=f"Booking Cancelled · {booking_id}",
        body=f"Slots on {existing.get('booking_date', '')} released to availability.",
        booking_id=booking_id,
        target_route="/admin/bookings",
    )
    return {"message": "Booking cancelled and slots released", "booking_id": booking_id}


@router.post("/bookings/{booking_id}/retry-notification")
async def admin_retry_notification(booking_id: str, request: Request):
    """Retry sending the customer confirmation notification (OWNER / ADMIN)."""
    actor = await require_roles(request, "OWNER", "ADMIN")
    db = get_db()
    booking = await db.bookings.find_one({"booking_id": booking_id}, {"_id": 0})
    if not booking:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.get("booking_status") != "CONFIRMED" or booking.get("payment_status") != "PAID":
        raise HTTPException(
            status_code=400,
            detail="Notifications can only be sent after verified payment confirmation",
        )
    res = await send_booking_confirmation_once(db, booking_id, force_retry=True)
    await log_audit_event(
        db,
        action="NOTIFICATION_RETRIED",
        actor=actor,
        target_id=booking_id,
        booking_id=booking_id,
        new_value={"status": res.get("status"), "sent": res.get("sent")},
        reason="Admin manual notification retry",
    )
    return res


@router.get("/notifications/config-status")
async def admin_notification_config_status(request: Request):
    """Return safe (secret-free) notification provider readiness (OWNER / ADMIN)."""
    await require_roles(request, "OWNER", "ADMIN")
    cfg = validate_notification_config()
    is_dev = (os.environ.get("APP_ENV") or "").strip().lower() in ("development", "local")
    sandbox_flag = (os.environ.get("ENABLE_SANDBOX_NOTIFICATION_TEST") or "").strip().lower() == "true"
    return {
        **cfg,
        "sandbox_test_enabled": bool(is_dev and sandbox_flag),
    }


@router.post("/notifications/sandbox-test")
async def admin_sandbox_notification_test(
    payload: SandboxNotificationTestRequest, request: Request
):
    """Development-only admin endpoint to test Twilio WhatsApp Sandbox delivery."""
    await require_roles(request, "OWNER", "ADMIN")
    app_env = (os.environ.get("APP_ENV") or "").strip().lower()
    enabled = (os.environ.get("ENABLE_SANDBOX_NOTIFICATION_TEST") or "").strip().lower() == "true"
    if app_env not in ("development", "local") or not enabled:
        raise HTTPException(
            status_code=403,
            detail="Sandbox notification test is disabled. Set APP_ENV=development and ENABLE_SANDBOX_NOTIFICATION_TEST=true.",
        )

    try:
        normalized = normalize_indian_phone(payload.phone)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return await send_sandbox_test_message(
        to_phone=normalized,
        customer_name=(payload.customer_name or "Apex Test Player").strip() or "Apex Test Player",
        booking_date=payload.booking_date,
    )


@router.get("/stats")
async def admin_stats(request: Request):
    """Dashboard summary statistics derived strictly from verified paid bookings."""
    await require_roles(request, "OWNER", "ADMIN", "STAFF")
    db = get_db()
    await release_expired_locks(db)
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    paid_confirmed_match = {
        "$or": [
            {"booking_status": "CONFIRMED", "payment_status": "PAID"},
            {"booking_status": {"$exists": False}, "status": "confirmed", "payment_status": "verified"},
        ]
    }

    total = await db.bookings.count_documents(paid_confirmed_match)
    today_bookings = await db.bookings.count_documents({"booking_date": today, **paid_confirmed_match})
    pending_payments = await db.bookings.count_documents(
        {"booking_status": "PENDING_PAYMENT", "payment_status": "PENDING"}
    )
    failed_payments = await db.bookings.count_documents({"booking_status": "FAILED"})
    expired_bookings = await db.bookings.count_documents({"booking_status": "EXPIRED"})
    contacts = await db.contacts.count_documents({})

    pipeline = [
        {"$match": {"booking_date": today, **paid_confirmed_match}},
        {"$group": {"_id": None, "total": {"$sum": "$total_amount"}, "paid": {"$sum": "$advance_paid"}}},
    ]
    revenue_docs = await db.bookings.aggregate(pipeline).to_list(1)
    today_revenue = revenue_docs[0]["total"] if revenue_docs else 0
    today_paid = revenue_docs[0]["paid"] if revenue_docs else 0

    return {
        "total_bookings": total,
        "today_bookings": today_bookings,
        "today_revenue": today_revenue,
        "today_paid": today_paid,
        "pending_payments": pending_payments,
        "failed_payments": failed_payments,
        "expired_bookings": expired_bookings,
        "total_contacts": contacts,
    }


@router.get("/contacts")
async def admin_list_contacts(request: Request):
    """List all contact messages (OWNER / ADMIN)."""
    await require_roles(request, "OWNER", "ADMIN")
    db = get_db()
    docs = await db.contacts.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return docs
