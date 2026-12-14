from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime, timezone
import uuid


class SlotDetail(BaseModel):
    slot_id: int
    time: str
    type: str  # morning or night
    price: int
    price_paise: Optional[int] = None


class BookingCreate(BaseModel):
    customer_name: str
    customer_phone: str
    booking_date: str  # ISO date string YYYY-MM-DD
    slots: List[SlotDetail] = []
    total_amount: Optional[int] = 0
    advance_paid: Optional[int] = 0
    special_notes: Optional[str] = ""


class Booking(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    booking_id: str = Field(
        default_factory=lambda: f"APX{datetime.now(timezone.utc).strftime('%Y%m%d')}{str(uuid.uuid4())[:8].upper()}"
    )
    customer_name: str
    customer_phone: str
    booking_date: str
    slots: List[SlotDetail]
    total_amount: int
    advance_paid: int
    remaining_amount: int

    # Integer-paise & flexible payment option tracking
    payment_option: str = "ADVANCE"  # ADVANCE (30%) | FULL (100%)
    total_amount_paise: int = 0
    required_online_amount: int = 0
    required_online_paise: int = 0
    online_amount_paid: int = 0
    online_amount_paid_paise: int = 0
    venue_amount_collected: int = 0
    venue_amount_collected_paise: int = 0
    amount_paid_total: int = 0
    amount_paid_total_paise: int = 0
    remaining_balance_paise: int = 0

    # Authoritative booking & payment state
    booking_status: str = "PENDING_PAYMENT"  # PENDING_PAYMENT, CONFIRMED, FAILED, EXPIRED, CANCELLED, CONFLICT_REFUND_REQUIRED
    status: str = "PENDING_PAYMENT"          # Kept in sync with booking_status for compatibility
    payment_status: str = "PENDING"          # PENDING, PAID, FAILED, EXPIRED, REFUNDED, PAID_CONFLICT
    settlement_status: str = "PENDING"       # PENDING, PARTIALLY_PAID, PAID, FAILED, REFUND_PENDING, REFUNDED
    payment_verification_status: str = "PENDING"  # PENDING, VERIFIED, FAILED
    payment_method: Optional[str] = ""
    payment_provider: str = "RAZORPAY"
    payment_order_id: Optional[str] = ""
    payment_id: Optional[str] = ""
    payment_currency: str = "INR"
    payment_amount_paise: Optional[int] = 0
    payment_expires_at: Optional[str] = ""
    payment_verified_at: Optional[str] = ""
    payment_failure_reason: Optional[str] = ""
    recurring_group_id: Optional[str] = ""

    # Venue operations & staff tracking
    customer_arrived: bool = False
    arrived_at: Optional[str] = ""
    arrived_by: Optional[str] = ""
    handled_by_user_id: Optional[str] = ""
    handled_by_name: Optional[str] = ""
    last_collected_at: Optional[str] = ""
    last_collected_by_name: Optional[str] = ""
    last_collection_method: Optional[str] = ""

    # Manual receipt / notification state (automated Twilio dispatch removed)
    notification_status: str = "DISABLED"
    notification_delivery_status: str = "MANUAL_ONLY"
    notification_provider: Optional[str] = ""
    notification_message_id: Optional[str] = ""
    twilio_message_sid: Optional[str] = ""
    twilio_error_code: Optional[str] = ""
    notification_retryable: bool = False
    notification_error: Optional[str] = ""
    notification_attempts: int = 0
    notification_sent_at: Optional[str] = ""
    notification_delivered_at: Optional[str] = ""
    notification_message_preview: Optional[str] = ""
    whatsapp_sent: bool = False

    # Source & manual booking attribution
    booking_source: str = "ONLINE_RAZORPAY"  # ONLINE_RAZORPAY | ADMIN_MANUAL | WALK_IN | PHONE
    payment_source: str = "ONLINE"           # ONLINE | MANUAL | VENUE
    created_by_user_id: Optional[str] = ""
    created_by_name: Optional[str] = ""
    created_by_role: Optional[str] = ""
    manual_notes: Optional[str] = ""

    # Legacy / admin metadata
    utr_number: Optional[str] = ""
    payment_screenshot_path: Optional[str] = ""
    rejection_reason: Optional[str] = ""
    special_notes: Optional[str] = ""
    is_weekend: bool = False
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    class Config:
        json_encoders = {datetime: lambda v: v.isoformat()}
