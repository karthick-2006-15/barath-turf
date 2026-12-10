"""Immutable audit logging and customer summary aggregation helpers."""
from datetime import datetime, timezone
import logging
from typing import Any, Dict, Optional
import uuid

from services.notifications import normalize_indian_phone

logger = logging.getLogger(__name__)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


async def log_audit_event(
    db,
    *,
    action: str,
    actor: Optional[Dict[str, Any]] = None,
    target_id: str = "",
    booking_id: str = "",
    previous_value: Any = None,
    new_value: Any = None,
    reason: str = "",
) -> str:
    """Append an immutable audit log entry in db.audit_logs."""
    actor = actor or {}
    audit_id = f"AUD-{uuid.uuid4().hex[:12].upper()}"
    doc = {
        "audit_id": audit_id,
        "action": action,
        "actor_id": actor.get("user_id", "system"),
        "actor_name": actor.get("name", "System"),
        "actor_email": actor.get("email", ""),
        "actor_role": actor.get("role", "SYSTEM"),
        "target_id": target_id or booking_id,
        "booking_id": booking_id,
        "previous_value": previous_value,
        "new_value": new_value,
        "reason": (reason or "")[:300],
        "timestamp": _now_iso(),
    }
    try:
        await db.audit_logs.insert_one(doc)
    except Exception as exc:
        logger.warning("Failed to insert audit log (%s): %s", action, exc)
    return audit_id


async def sync_customer_summary(db, raw_phone: str, fallback_name: str = "") -> None:
    """Recompute customer directory record from authoritative confirmed bookings."""
    try:
        phone_e164 = normalize_indian_phone(raw_phone)
    except ValueError:
        phone_e164 = (raw_phone or "").strip()
    if not phone_e164:
        return

    digits10 = phone_e164[-10:] if len(phone_e164) >= 10 else phone_e164
    docs = await db.bookings.find(
        {
            "booking_status": "CONFIRMED",
            "payment_status": "PAID",
            "customer_phone": {"$regex": f"{digits10}$"},
        },
        {"_id": 0},
    ).sort("booking_date", -1).to_list(500)

    if not docs:
        return

    total_amount_paise = 0
    total_paid_paise = 0
    pending_balance_paise = 0
    latest_name = fallback_name or docs[0].get("customer_name", "")
    last_booking_date = max((d.get("booking_date", "") for d in docs), default="")

    for d in docs:
        tot_p = int(d.get("total_amount_paise") or int(d.get("total_amount", 0)) * 100)
        paid_p = int(
            d.get("amount_paid_total_paise")
            if d.get("amount_paid_total_paise") is not None
            else (int(d.get("online_amount_paid_paise") or int(d.get("advance_paid", 0)) * 100)
                  + int(d.get("venue_amount_collected_paise") or 0))
        )
        rem_p = max(0, tot_p - paid_p)
        total_amount_paise += tot_p
        total_paid_paise += paid_p
        pending_balance_paise += rem_p

    await db.customers.update_one(
        {"phone_e164": phone_e164},
        {
            "$set": {
                "phone_e164": phone_e164,
                "name": latest_name,
                "total_bookings": len(docs),
                "total_amount_paise": total_amount_paise,
                "total_paid_paise": total_paid_paise,
                "pending_balance_paise": pending_balance_paise,
                "last_booking_date": last_booking_date,
                "updated_at": _now_iso(),
            }
        },
        upsert=True,
    )


async def emit_admin_alert(
    db,
    *,
    event_type: str,
    title: str,
    body: str,
    booking_id: str = "",
    target_route: str = "/admin/bookings",
) -> str:
    """
    Create a privacy-safe operational notification for staff/admins.
    SECURITY: Never store customer phone numbers or private PII in alert payloads.
    """
    notif_id = f"NTF-{uuid.uuid4().hex[:12].upper()}"
    doc = {
        "notif_id": notif_id,
        "event_type": event_type,
        "title": (title or "")[:100],
        "body": (body or "")[:180],
        "booking_id": booking_id,
        "target_route": target_route if target_route.startswith("/admin") else "/admin/bookings",
        "read_by": [],
        "created_at": _now_iso(),
    }
    try:
        await db.admin_notifications.insert_one(doc)
    except Exception as exc:
        logger.warning("Failed to record admin alert (%s): %s", event_type, exc)
    return notif_id
