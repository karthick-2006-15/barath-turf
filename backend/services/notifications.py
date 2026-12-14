"""Customer phone normalization and manual-receipt notification helpers.

Automated Twilio WhatsApp dispatch has been removed; customers download their
PDF receipt or share details manually via WhatsApp from the confirmation page.
"""
import re
from typing import Any, Dict, Optional


def normalize_indian_phone(phone: str) -> str:
    """
    Validate and normalize Indian mobile numbers into strict E.164 format (+91XXXXXXXXXX).
    Supports:
      - 9876543210 -> +919876543210
      - 09876543210 -> +919876543210
      - 919876543210 / +91 98765 43210 -> +919876543210
      - Non-Indian E.164 explicitly prefixed with '+' (11-15 digits)
    Raises ValueError for empty or malformed phone numbers.
    """
    raw = (phone or "").strip()
    if raw.lower().startswith("whatsapp:"):
        raw = raw.split(":", 1)[1].strip()
    if not raw:
        raise ValueError("Customer phone number is missing")
    if re.search(r"[A-Za-z]", raw):
        raise ValueError("Customer phone number contains invalid characters")

    digits = re.sub(r"\D", "", raw)
    if len(digits) == 10 and re.match(r"^[6-9]\d{9}$", digits):
        return f"+91{digits}"
    if len(digits) == 11 and digits.startswith("0") and re.match(r"^0[6-9]\d{9}$", digits):
        return f"+91{digits[1:]}"
    if len(digits) == 12 and digits.startswith("91"):
        if re.match(r"^91[6-9]\d{9}$", digits):
            return f"+{digits}"
        raise ValueError("Invalid Indian mobile number (expected 10 digits starting with 6-9)")
    if raw.startswith("+") and not digits.startswith("91") and 10 <= len(digits) <= 15:
        return f"+{digits}"

    raise ValueError("Invalid customer phone number (expected valid 10-digit Indian mobile number)")


def format_whatsapp_address(phone: str) -> str:
    """Format a validated phone number as whatsapp:+91XXXXXXXXXX."""
    normalized = normalize_indian_phone(phone)
    return f"whatsapp:{normalized}"


def validate_notification_config() -> Dict[str, Any]:
    """Report disabled automated notification status (manual WhatsApp share only)."""
    return {
        "valid": True,
        "provider": "disabled",
        "missing": [],
        "warnings": [],
        "status_callback_configured": False,
        "message": "Automated Twilio WhatsApp notifications are disabled. Customers share receipts manually.",
    }


def build_customer_notification_summary(booking: Dict[str, Any]) -> str:
    """Return user-facing receipt/sharing guidance without claiming automated dispatch."""
    return "Download your PDF receipt or share your confirmed booking manually on WhatsApp."


async def send_booking_confirmation_once(
    db, booking_id: str, force_retry: bool = False
) -> Dict[str, Any]:
    """No-op stub retained for compatibility; never sends automated messages or marks whatsapp_sent."""
    return {
        "status": "DISABLED",
        "delivery_status": "MANUAL_ONLY",
        "sent": False,
        "whatsapp_sent": False,
        "skipped": True,
        "provider": "disabled",
        "error": "",
    }


async def send_venue_collection_receipt(
    db,
    booking: Dict[str, Any],
    collected_amount_inr: int,
    method: str,
    payment_record_id: str,
) -> Dict[str, Any]:
    """No-op stub; automated WhatsApp dispatch is disabled."""
    return {
        "status": "DISABLED",
        "sent": False,
        "whatsapp_sent": False,
        "skipped": True,
        "provider": "disabled",
    }


async def sync_twilio_message_status(db, booking_id: str) -> Dict[str, Any]:
    """Twilio status sync is disabled."""
    booking = await db.bookings.find_one({"booking_id": booking_id}, {"_id": 0})
    if not booking:
        return {"found": False, "status": "NOT_FOUND", "error": "Booking not found"}
    return {
        "found": True,
        "updated": False,
        "status": "DISABLED",
        "delivery_status": "MANUAL_ONLY",
        "error": "",
    }
