"""Idempotent customer booking confirmation notification service (Twilio WhatsApp & extensible providers)."""
import asyncio
import json
import logging
import os
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import httpx

logger = logging.getLogger(__name__)

STALE_SENDING_SECONDS = 60
SANDBOX_DEFAULT_FROM = "whatsapp:+14155238886"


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
    """
    Inspect backend notification environment variables without logging secrets.
    Returns {valid: bool, provider: str, missing: list[str], message: str}.
    """
    provider = (os.environ.get("NOTIFICATION_PROVIDER") or "disabled").strip().lower()
    if provider in ("", "disabled", "none"):
        return {
            "valid": True,
            "provider": "disabled",
            "missing": [],
            "message": "Notifications disabled (NOTIFICATION_PROVIDER=disabled).",
        }

    if provider == "twilio_whatsapp":
        missing: List[str] = []
        sid = (os.environ.get("TWILIO_ACCOUNT_SID") or "").strip()
        token = (os.environ.get("TWILIO_AUTH_TOKEN") or "").strip()
        from_num = (os.environ.get("TWILIO_WHATSAPP_FROM") or "").strip()
        if not sid:
            missing.append("TWILIO_ACCOUNT_SID")
        if not token:
            missing.append("TWILIO_AUTH_TOKEN")
        if not from_num:
            missing.append("TWILIO_WHATSAPP_FROM")

        if missing:
            return {
                "valid": False,
                "provider": provider,
                "missing": missing,
                "message": f"Missing Twilio WhatsApp configuration: {', '.join(missing)}",
            }

        if not sid.startswith("AC"):
            return {
                "valid": False,
                "provider": provider,
                "missing": [],
                "message": "Invalid TWILIO_ACCOUNT_SID format (expected value starting with 'AC')",
            }

        content_sid = (os.environ.get("TWILIO_CONTENT_SID") or "").strip()
        mode = f"template ({content_sid})" if content_sid else "free-form / Sandbox"
        return {
            "valid": True,
            "provider": provider,
            "missing": [],
            "message": f"Twilio WhatsApp configured in {mode} mode (sender={from_num}).",
        }

    return {
        "valid": True,
        "provider": provider,
        "missing": [],
        "message": f"Notification provider set to '{provider}'.",
    }


def _slot_times_text(booking: Dict[str, Any]) -> str:
    slots = booking.get("slots") or []
    return ", ".join(s.get("time", "") for s in slots if s.get("time")) or "N/A"


def format_confirmation_message(booking: Dict[str, Any]) -> str:
    """Build Apex Sports Arena WhatsApp confirmation message from verified MongoDB booking fields."""
    customer_name = booking.get("customer_name", "")
    slot_times = _slot_times_text(booking)
    payment_option = (booking.get("payment_option") or "ADVANCE").upper()
    total_amt = booking.get("total_amount", 0)
    paid_online = booking.get("online_amount_paid") or booking.get("advance_paid", 0)
    remaining_amt = booking.get("remaining_amount", 0)

    if payment_option == "FULL" or remaining_amt == 0:
        payment_lines = (
            f"Total Amount: ₹{total_amt}\n"
            f"Full Amount Paid: ₹{paid_online}\n"
            f"Remaining Balance: ₹0"
        )
    else:
        payment_lines = (
            f"Total Amount: ₹{total_amt}\n"
            f"Advance Paid: ₹{paid_online}\n"
            f"Balance at Venue: ₹{remaining_amt}"
        )

    return (
        "APEX SPORTS ARENA\n"
        "Booking Confirmed Successfully!\n\n"
        f"Hello {customer_name},\n\n"
        "Your sports slot has been successfully booked!\n\n"
        f"Booking ID: {booking.get('booking_id', '')}\n"
        f"Booking Date: {booking.get('booking_date', '')}\n"
        f"Time Slot: {slot_times}\n\n"
        f"{payment_lines}\n\n"
        "Please arrive a few minutes before your scheduled slot.\n\n"
        "Thank you for choosing Apex Sports Arena!"
    )


def build_twilio_content_variables(booking: Dict[str, Any]) -> str:
    """Build JSON ContentVariables mapping {{1}}..{{7}} for approved Twilio WhatsApp templates."""
    paid_online = booking.get("online_amount_paid") or booking.get("advance_paid", 0)
    return json.dumps(
        {
            "1": str(booking.get("customer_name", "")),
            "2": str(booking.get("booking_id", "")),
            "3": str(booking.get("booking_date", "")),
            "4": _slot_times_text(booking),
            "5": str(booking.get("total_amount", 0)),
            "6": str(paid_online),
            "7": str(booking.get("remaining_amount", 0)),
        }
    )


def _extract_twilio_error(resp: httpx.Response) -> str:
    """Extract a clean, non-sensitive error string from a Twilio API response."""
    try:
        payload = resp.json()
        code = payload.get("code")
        msg = payload.get("message") or payload.get("detail") or resp.text[:250]
        if code:
            return f"Twilio API error {code} (HTTP {resp.status_code}): {msg}"
        return f"Twilio HTTP {resp.status_code}: {msg}"
    except Exception:
        return f"Twilio HTTP {resp.status_code}: {resp.text[:250]}"


class NotificationSender:
    """Configurable notification provider supporting Twilio WhatsApp, Meta WhatsApp, Twilio SMS, or Webhook."""

    def __init__(self):
        self.provider = (os.environ.get("NOTIFICATION_PROVIDER") or "disabled").strip().lower()

    async def send(self, booking: Dict[str, Any], message: str) -> Dict[str, Any]:
        """Dispatch message to configured provider. Returns {status, message_id, error, provider}."""
        if self.provider in ("", "disabled", "none"):
            return {
                "status": "NOT_CONFIGURED",
                "provider": "disabled",
                "message_id": "",
                "error": "NOTIFICATION_PROVIDER is not configured",
            }

        try:
            to_phone = normalize_indian_phone(booking.get("customer_phone", ""))
        except ValueError as exc:
            return {
                "status": "FAILED",
                "provider": self.provider,
                "message_id": "",
                "error": str(exc),
            }

        if self.provider == "twilio_whatsapp":
            return await self._send_twilio(to_phone, booking, message, whatsapp=True)
        if self.provider == "twilio_sms":
            return await self._send_twilio(to_phone, booking, message, whatsapp=False)
        if self.provider == "meta_whatsapp":
            return await self._send_meta_whatsapp(to_phone, booking, message)
        if self.provider == "webhook":
            return await self._send_webhook(to_phone, booking, message)

        return {
            "status": "FAILED",
            "provider": self.provider,
            "message_id": "",
            "error": f"Unsupported NOTIFICATION_PROVIDER: {self.provider}",
        }

    async def _send_twilio(
        self, to_phone: str, booking: Dict[str, Any], message: str, whatsapp: bool
    ) -> Dict[str, Any]:
        sid = (os.environ.get("TWILIO_ACCOUNT_SID") or "").strip()
        token = (os.environ.get("TWILIO_AUTH_TOKEN") or "").strip()
        from_num = (
            os.environ.get("TWILIO_WHATSAPP_FROM")
            if whatsapp
            else os.environ.get("TWILIO_SMS_FROM")
        )
        from_num = (from_num or "").strip()

        missing = []
        if not sid:
            missing.append("TWILIO_ACCOUNT_SID")
        if not token:
            missing.append("TWILIO_AUTH_TOKEN")
        if not from_num:
            missing.append("TWILIO_WHATSAPP_FROM" if whatsapp else "TWILIO_SMS_FROM")

        if missing:
            return {
                "status": "FAILED",
                "provider": self.provider,
                "message_id": "",
                "error": f"Missing Twilio configuration: {', '.join(missing)}",
            }

        to_val = f"whatsapp:{to_phone}" if whatsapp and not to_phone.startswith("whatsapp:") else to_phone
        if whatsapp:
            clean_from = from_num[len("whatsapp:"):] if from_num.lower().startswith("whatsapp:") else from_num
            from_val = f"whatsapp:{clean_from}"
        else:
            from_val = from_num

        url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
        content_sid = (os.environ.get("TWILIO_CONTENT_SID") or "").strip()

        # Approved Twilio ContentSid templates MUST omit Body and pass ContentVariables JSON
        if whatsapp and content_sid:
            form_data = {
                "To": to_val,
                "From": from_val,
                "ContentSid": content_sid,
                "ContentVariables": build_twilio_content_variables(booking),
            }
        else:
            form_data = {"To": to_val, "From": from_val, "Body": message}

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(url, data=form_data, auth=(sid, token))
        except httpx.TimeoutException:
            return {
                "status": "FAILED",
                "provider": self.provider,
                "message_id": "",
                "error": "Twilio API request timed out",
            }
        except httpx.RequestError as exc:
            return {
                "status": "FAILED",
                "provider": self.provider,
                "message_id": "",
                "error": f"Twilio network error: {type(exc).__name__}",
            }

        if resp.status_code >= 400:
            return {
                "status": "FAILED",
                "provider": self.provider,
                "message_id": "",
                "error": _extract_twilio_error(resp),
            }

        data = resp.json()
        msg_status = (data.get("status") or "").lower()
        msg_sid = data.get("sid", "")
        if msg_status in ("failed", "undelivered") or data.get("error_code"):
            err_msg = data.get("error_message") or f"Twilio delivery status '{msg_status}'"
            return {
                "status": "FAILED",
                "provider": self.provider,
                "message_id": msg_sid,
                "error": err_msg,
            }

        return {
            "status": "SENT",
            "provider": self.provider,
            "message_id": msg_sid,
            "error": "",
        }

    async def _send_meta_whatsapp(
        self, to_phone: str, booking: Dict[str, Any], message: str
    ) -> Dict[str, Any]:
        phone_id = (os.environ.get("META_WHATSAPP_PHONE_NUMBER_ID") or "").strip()
        token = (os.environ.get("META_WHATSAPP_ACCESS_TOKEN") or "").strip()
        template_name = (os.environ.get("META_WHATSAPP_TEMPLATE_NAME") or "").strip()
        template_lang = (os.environ.get("META_WHATSAPP_TEMPLATE_LANG") or "en").strip()

        if not phone_id or not token:
            return {
                "status": "NOT_CONFIGURED",
                "provider": self.provider,
                "message_id": "",
                "error": "Meta WhatsApp credentials missing",
            }

        recipient = to_phone.lstrip("+")
        url = f"https://graph.facebook.com/v20.0/{phone_id}/messages"
        if template_name:
            slots = _slot_times_text(booking)
            body_payload = {
                "messaging_product": "whatsapp",
                "to": recipient,
                "type": "template",
                "template": {
                    "name": template_name,
                    "language": {"code": template_lang},
                    "components": [
                        {
                            "type": "body",
                            "parameters": [
                                {"type": "text", "text": str(booking.get("customer_name", ""))},
                                {"type": "text", "text": str(booking.get("booking_id", ""))},
                                {"type": "text", "text": str(booking.get("booking_date", ""))},
                                {"type": "text", "text": slots},
                                {"type": "text", "text": str(booking.get("total_amount", 0))},
                                {"type": "text", "text": str(booking.get("advance_paid", 0))},
                                {"type": "text", "text": str(booking.get("remaining_amount", 0))},
                            ],
                        }
                    ],
                },
            }
        else:
            body_payload = {
                "messaging_product": "whatsapp",
                "to": recipient,
                "type": "text",
                "text": {"body": message},
            }

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    url,
                    json=body_payload,
                    headers={"Authorization": f"Bearer {token}"},
                )
        except httpx.RequestError as exc:
            return {
                "status": "FAILED",
                "provider": self.provider,
                "message_id": "",
                "error": f"Meta WhatsApp network error: {type(exc).__name__}",
            }

        if resp.status_code >= 400:
            return {
                "status": "FAILED",
                "provider": self.provider,
                "message_id": "",
                "error": f"Meta WhatsApp HTTP {resp.status_code}: {resp.text[:300]}",
            }
        data = resp.json()
        msgs = data.get("messages") or []
        msg_id = msgs[0].get("id", "") if msgs else ""
        return {
            "status": "SENT",
            "provider": self.provider,
            "message_id": msg_id,
            "error": "",
        }

    async def _send_webhook(
        self, to_phone: str, booking: Dict[str, Any], message: str
    ) -> Dict[str, Any]:
        url = (os.environ.get("NOTIFICATION_WEBHOOK_URL") or "").strip()
        secret = (os.environ.get("NOTIFICATION_WEBHOOK_SECRET") or "").strip()
        if not url:
            return {
                "status": "NOT_CONFIGURED",
                "provider": self.provider,
                "message_id": "",
                "error": "NOTIFICATION_WEBHOOK_URL is not configured",
            }

        headers = {"Content-Type": "application/json"}
        if secret:
            headers["X-Notification-Secret"] = secret
        payload = {
            "event": "booking.confirmed",
            "booking_id": booking.get("booking_id"),
            "customer_name": booking.get("customer_name"),
            "customer_phone": to_phone,
            "booking_date": booking.get("booking_date"),
            "slots": booking.get("slots"),
            "total_amount": booking.get("total_amount"),
            "advance_paid": booking.get("advance_paid"),
            "remaining_amount": booking.get("remaining_amount"),
            "payment_id": booking.get("payment_id"),
            "message": message,
        }
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(url, json=payload, headers=headers)
        except httpx.RequestError as exc:
            return {
                "status": "FAILED",
                "provider": self.provider,
                "message_id": "",
                "error": f"Notification webhook network error: {type(exc).__name__}",
            }

        if resp.status_code >= 400:
            return {
                "status": "FAILED",
                "provider": self.provider,
                "message_id": "",
                "error": f"Notification webhook HTTP {resp.status_code}: {resp.text[:300]}",
            }
        data = {}
        try:
            data = resp.json()
        except Exception:
            pass
        return {
            "status": "SENT",
            "provider": self.provider,
            "message_id": str(data.get("message_id", "")),
            "error": "",
        }


def get_notification_sender() -> NotificationSender:
    """Factory function for dependency injection / monkeypatching in tests."""
    return NotificationSender()


async def send_sandbox_test_message(
    to_phone: str,
    customer_name: str = "Apex Test Player",
    booking_date: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Development-only helper to send a Twilio WhatsApp Sandbox test message
    without creating any MongoDB booking or bypassing Razorpay payment verification.
    """
    sample_booking = {
        "booking_id": "APX-SANDBOX-TEST",
        "customer_name": customer_name,
        "customer_phone": to_phone,
        "booking_date": booking_date or datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "slots": [{"slot_id": 1, "time": "05:00 PM - 06:00 PM", "type": "night", "price": 900}],
        "total_amount": 900,
        "advance_paid": 270,
        "remaining_amount": 630,
    }
    message = format_confirmation_message(sample_booking)
    sender = get_notification_sender()
    result = await sender.send(sample_booking, message)
    return {
        **result,
        "to": format_whatsapp_address(to_phone) if result.get("status") == "SENT" else to_phone,
        "preview": message,
    }


async def send_booking_confirmation_once(
    db, booking_id: str, force_retry: bool = False, max_attempts: int = 2
) -> Dict[str, Any]:
    """
    Send booking confirmation notification idempotently ONLY for confirmed, paid bookings.
    Recovers stale SENDING claims (>60s old) safely and never resends SENT notifications.
    Never raises or rolls back the booking on delivery failure.
    """
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()
    stale_cutoff = (now - timedelta(seconds=STALE_SENDING_SECONDS)).isoformat()

    claim_status_filter = {
        "$or": [
            {"notification_status": {"$nin": ["SENT", "SENDING"]}},
            {
                "notification_status": "SENDING",
                "$or": [
                    {"notification_claimed_at": {"$lte": stale_cutoff}},
                    {"notification_claimed_at": {"$exists": False}},
                ],
            },
        ]
    }

    query: Dict[str, Any] = {
        "booking_id": booking_id,
        "booking_status": "CONFIRMED",
        "payment_status": "PAID",
        "whatsapp_sent": {"$ne": True},
        **claim_status_filter,
    }

    claimed = await db.bookings.find_one_and_update(
        query,
        {
            "$set": {
                "notification_status": "SENDING",
                "notification_claimed_at": now_iso,
                "updated_at": now_iso,
            },
            "$inc": {"notification_attempts": 1},
        },
        return_document=True,
    )
    if not claimed:
        existing = await db.bookings.find_one({"booking_id": booking_id}, {"_id": 0})
        if not existing:
            return {"status": "NOT_FOUND", "sent": False}
        return {
            "status": existing.get("notification_status", "UNKNOWN"),
            "sent": existing.get("notification_status") == "SENT",
            "skipped": True,
        }

    message = format_confirmation_message(claimed)
    sender = get_notification_sender()

    result: Dict[str, Any] = {
        "status": "FAILED",
        "provider": sender.provider,
        "message_id": "",
        "error": "Unknown error",
    }

    for attempt in range(max_attempts):
        try:
            result = await sender.send(claimed, message)
            if result["status"] in ("SENT", "NOT_CONFIGURED"):
                break
        except Exception as exc:
            logger.error("Notification send exception for %s: %s", booking_id, exc)
            result = {
                "status": "FAILED",
                "provider": sender.provider,
                "message_id": "",
                "error": str(exc)[:300],
            }
        if attempt + 1 < max_attempts:
            await asyncio.sleep(0.2)

    done_iso = datetime.now(timezone.utc).isoformat()
    is_sent = result["status"] == "SENT"
    update_fields = {
        "notification_status": result["status"],
        "notification_provider": result.get("provider", sender.provider),
        "notification_message_id": result.get("message_id", ""),
        "notification_error": result.get("error", ""),
        "notification_message_preview": message,
        "whatsapp_sent": is_sent,
        "updated_at": done_iso,
    }
    if is_sent:
        update_fields["notification_sent_at"] = done_iso

    await db.bookings.update_one({"booking_id": booking_id}, {"$set": update_fields})
    return {
        "status": result["status"],
        "sent": is_sent,
        "provider": result.get("provider", ""),
        "message_id": result.get("message_id", ""),
        "error": result.get("error", ""),
    }


async def send_venue_collection_receipt(
    db,
    booking: Dict[str, Any],
    collected_amount_inr: int,
    method: str,
    payment_record_id: str,
) -> Dict[str, Any]:
    """
    Optionally send a WhatsApp payment receipt after venue balance collection.
    Idempotent by payment_record_id; never fails the collection if delivery fails.
    """
    bid = booking.get("booking_id", "")
    existing = await db.notifications.find_one(
        {"payment_record_id": payment_record_id, "event_type": "VENUE_RECEIPT"}, {"_id": 0}
    )
    if existing and existing.get("status") == "SENT":
        return {"status": "SENT", "sent": True, "skipped": True}

    sender = get_notification_sender()
    remaining_amt = int(booking.get("remaining_amount", 0))
    message = (
        "APEX SPORTS ARENA\n"
        "Venue Payment Receipt\n\n"
        f"Hello {booking.get('customer_name', '')},\n\n"
        f"We received ₹{collected_amount_inr} via {method} at the venue.\n"
        f"Booking ID: {bid}\n"
        f"Total Amount: ₹{booking.get('total_amount', 0)}\n"
        f"Remaining Balance: ₹{remaining_amt}\n\n"
        "Thank you for playing at Apex Sports Arena!"
    )

    content_sid = (os.environ.get("TWILIO_CONTENT_SID") or "").strip()
    if sender.provider == "twilio_whatsapp" and content_sid:
        # Venue receipt is distinct from booking template; skip sending wrong template unless free-form allowed
        return {
            "status": "SKIPPED_TEMPLATE_ONLY",
            "sent": False,
            "error": "Receipt skipped because TWILIO_CONTENT_SID is bound to booking template",
        }

    try:
        result = await sender.send(booking, message)
    except Exception as exc:
        result = {"status": "FAILED", "provider": sender.provider, "message_id": "", "error": str(exc)[:250]}

    await db.notifications.update_one(
        {"payment_record_id": payment_record_id, "event_type": "VENUE_RECEIPT"},
        {
            "$set": {
                "booking_id": bid,
                "payment_record_id": payment_record_id,
                "event_type": "VENUE_RECEIPT",
                "status": result.get("status", "FAILED"),
                "provider": result.get("provider", sender.provider),
                "message_id": result.get("message_id", ""),
                "error": result.get("error", ""),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
        },
        upsert=True,
    )
    return {"status": result.get("status"), "sent": result.get("status") == "SENT", **result}
