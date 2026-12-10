"""Canonical server-side slot catalog and integer-paise pricing calculations."""
from datetime import datetime
from typing import Any, Dict, List, Tuple

VALID_PAYMENT_OPTIONS = ("ADVANCE", "FULL")

CANONICAL_SLOTS: Dict[int, Dict[str, str]] = {
    1: {"time": "05:00 PM - 06:00 PM", "type": "night"},
    2: {"time": "06:00 PM - 07:00 PM", "type": "night"},
    3: {"time": "07:00 PM - 08:00 PM", "type": "night"},
    4: {"time": "08:00 PM - 09:00 PM", "type": "night"},
    5: {"time": "09:00 PM - 10:00 PM", "type": "night"},
    6: {"time": "10:00 PM - 11:00 PM", "type": "night"},
    7: {"time": "11:00 PM - 12:00 AM", "type": "night"},
    8: {"time": "12:00 AM - 01:00 AM", "type": "night"},
    9: {"time": "01:00 AM - 02:00 AM", "type": "night"},
    10: {"time": "02:00 AM - 03:00 AM", "type": "night"},
    11: {"time": "03:00 AM - 04:00 AM", "type": "night"},
    12: {"time": "04:00 AM - 05:00 AM", "type": "night"},
    13: {"time": "05:00 AM - 06:00 AM", "type": "night"},
    14: {"time": "06:00 AM - 07:00 AM", "type": "night"},
    15: {"time": "07:00 AM - 08:00 AM", "type": "morning"},
    16: {"time": "08:00 AM - 09:00 AM", "type": "morning"},
    17: {"time": "09:00 AM - 10:00 AM", "type": "morning"},
    18: {"time": "10:00 AM - 11:00 AM", "type": "morning"},
    19: {"time": "11:00 AM - 12:00 PM", "type": "morning"},
    20: {"time": "12:00 PM - 01:00 PM", "type": "morning"},
    21: {"time": "01:00 PM - 02:00 PM", "type": "morning"},
    22: {"time": "02:00 PM - 03:00 PM", "type": "morning"},
    23: {"time": "03:00 PM - 04:00 PM", "type": "morning"},
    24: {"time": "04:00 PM - 05:00 PM", "type": "morning"},
}


def parse_booking_date(date_str: str) -> datetime:
    """Parse YYYY-MM-DD booking date strictly."""
    try:
        parsed = datetime.strptime(date_str, "%Y-%m-%d")
    except ValueError as exc:
        raise ValueError("Invalid booking_date format. Expected YYYY-MM-DD.") from exc
    return parsed


def is_weekend_date(date_str: str) -> bool:
    """Return True if date_str (YYYY-MM-DD) falls on Saturday or Sunday."""
    return parse_booking_date(date_str).weekday() in (5, 6)


def get_slot_price(slot_type: str, is_weekend: bool) -> int:
    """Return canonical hourly slot price in INR."""
    if slot_type == "morning":
        return 800 if is_weekend else 700
    return 1000 if is_weekend else 900


def normalize_payment_option(payment_option: str) -> str:
    """Validate and normalize payment option ('ADVANCE' or 'FULL')."""
    opt = (payment_option or "ADVANCE").strip().upper()
    if opt not in VALID_PAYMENT_OPTIONS:
        raise ValueError("Invalid payment_option. Expected 'ADVANCE' or 'FULL'.")
    return opt


def calculate_payment_amounts_paise(
    total_amount_inr: int, payment_option: str = "ADVANCE", advance_percent: int = 30
) -> Dict[str, int]:
    """Compute exact integer-paise amounts for ADVANCE (30%) or FULL (100%) payment."""
    opt = normalize_payment_option(payment_option)
    total_paise = int(total_amount_inr) * 100
    if opt == "FULL":
        required_online_paise = total_paise
    else:
        # Round to nearest rupee in integer paise cleanly without float drift
        required_online_inr = (int(total_amount_inr) * advance_percent + 50) // 100
        required_online_paise = required_online_inr * 100
    remaining_paise = total_paise - required_online_paise
    return {
        "total_amount_inr": int(total_amount_inr),
        "total_amount_paise": total_paise,
        "required_online_inr": required_online_paise // 100,
        "required_online_paise": required_online_paise,
        "remaining_inr": remaining_paise // 100,
        "remaining_paise": remaining_paise,
    }


def calculate_booking_pricing_details(
    date_str: str, slot_ids: List[int], payment_option: str = "ADVANCE"
) -> Dict[str, Any]:
    """
    Compute canonical slots, integer-paise total, required online payment (30% or 100%),
    expected remaining venue balance, and weekend flag on the backend.
    """
    if not slot_ids:
        raise ValueError("At least one slot must be selected")

    opt = normalize_payment_option(payment_option)
    unique_slot_ids: List[int] = []
    seen = set()
    for sid in slot_ids:
        if sid not in CANONICAL_SLOTS:
            raise ValueError(f"Invalid slot_id: {sid}")
        if sid not in seen:
            seen.add(sid)
            unique_slot_ids.append(sid)

    weekend = is_weekend_date(date_str)
    slots: List[dict] = []
    total_amount = 0
    for sid in unique_slot_ids:
        meta = CANONICAL_SLOTS[sid]
        price = get_slot_price(meta["type"], weekend)
        slots.append(
            {
                "slot_id": sid,
                "time": meta["time"],
                "type": meta["type"],
                "price": price,
                "price_paise": price * 100,
            }
        )
        total_amount += price

    amounts = calculate_payment_amounts_paise(total_amount, opt)
    return {
        "slots": slots,
        "payment_option": opt,
        "is_weekend": weekend,
        **amounts,
    }


def calculate_booking_pricing(
    date_str: str, slot_ids: List[int], payment_option: str = "ADVANCE"
) -> Tuple[List[dict], int, int, int, bool]:
    """Backward-compatible tuple helper returning (slots, total, online_due, remaining, is_weekend)."""
    details = calculate_booking_pricing_details(date_str, slot_ids, payment_option)
    return (
        details["slots"],
        details["total_amount_inr"],
        details["required_online_inr"],
        details["remaining_inr"],
        details["is_weekend"],
    )
