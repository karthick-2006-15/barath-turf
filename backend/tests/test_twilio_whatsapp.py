"""Dedicated test suite for Twilio WhatsApp notifications, Sandbox mode, templates, validation, and reliability."""
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import os
from pathlib import Path
import sys
import uuid

import httpx
import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:27017")
os.environ.setdefault("DB_NAME", "apex_sports_arena_test")
os.environ["RAZORPAY_KEY_ID"] = "rzp_test_unit_key"
os.environ["RAZORPAY_KEY_SECRET"] = "unit_secret_123456"
os.environ["RAZORPAY_WEBHOOK_SECRET"] = "unit_webhook_secret_123456"

import database
import server as srv
from routes import payments as payments_route
from services import notifications as notif_service


class FakeRazorpayClient:
    def __init__(self):
        self.orders = {}
        self.payments = {}
        self.seq = 1

    async def create_order(self, amount_paise, receipt, notes=None, currency="INR"):
        oid = f"order_tw_{self.seq}_{uuid.uuid4().hex[:6]}"
        self.seq += 1
        order = {
            "id": oid,
            "amount": int(amount_paise),
            "currency": currency,
            "receipt": receipt,
            "status": "created",
            "notes": notes or {},
        }
        self.orders[oid] = order
        return order

    def seed_payment(self, order_id, status="captured"):
        pid = f"pay_tw_{self.seq}_{uuid.uuid4().hex[:6]}"
        self.seq += 1
        pay = {
            "id": pid,
            "order_id": order_id,
            "amount": self.orders[order_id]["amount"],
            "currency": "INR",
            "status": status,
            "error_description": "",
        }
        self.payments[pid] = pay
        return pay

    async def fetch_payment(self, payment_id):
        return self.payments[payment_id]

    async def fetch_order_payments(self, order_id):
        return [p for p in self.payments.values() if p["order_id"] == order_id]


def _sign_checkout(order_id: str, payment_id: str) -> str:
    return hmac.new(
        b"unit_secret_123456", f"{order_id}|{payment_id}".encode("utf-8"), hashlib.sha256
    ).hexdigest()


def _future_weekday(offset_days: int = 35) -> str:
    d = datetime.now(timezone.utc).date() + timedelta(days=offset_days)
    while d.weekday() in (5, 6):
        d += timedelta(days=1)
    return d.isoformat()


@pytest.fixture(autouse=True)
def setup_clean_test(monkeypatch):
    database.close_db()
    fake_rzp = FakeRazorpayClient()
    monkeypatch.setattr(payments_route, "get_razorpay_client", lambda: fake_rzp)
    monkeypatch.setattr(notif_service, "get_notification_sender", notif_service.NotificationSender)

    with TestClient(srv.app) as client:
        async def _clean():
            db = database.get_db()
            await db.bookings.delete_many({})
            await db.slot_locks.delete_many({})
            await db.payment_events.delete_many({})
            await db.admin_users.delete_many({})
            await db.admin_sessions.delete_many({})

        client.portal.call(_clean)
        yield client, fake_rzp

    database.close_db()


def _create_admin_headers(client):
    token = f"adm_tok_{uuid.uuid4().hex}"
    uid = f"adm_{uuid.uuid4().hex[:8]}"

    async def _seed():
        db = database.get_db()
        await db.admin_users.insert_one(
            {"user_id": uid, "email": "admin@apex.test", "name": "Admin", "is_admin": True}
        )
        await db.admin_sessions.insert_one(
            {
                "user_id": uid,
                "session_token": token,
                "expires_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
            }
        )

    client.portal.call(_seed)
    return {"Authorization": f"Bearer {token}"}


def _mock_twilio_http(monkeypatch, handler):
    captured = []

    class _Client:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, data=None, auth=None, **kwargs):
            captured.append({"url": url, "data": data, "auth": auth})
            return handler(url, data, auth)

    monkeypatch.setattr(notif_service.httpx, "AsyncClient", _Client)
    return captured


def _set_twilio_env(monkeypatch, content_sid=""):
    monkeypatch.setenv("NOTIFICATION_PROVIDER", "twilio_whatsapp")
    monkeypatch.setenv("TWILIO_ACCOUNT_SID", "AC_UNIT_TEST_SID")
    monkeypatch.setenv("TWILIO_AUTH_TOKEN", "unit_test_auth_token_secret")
    monkeypatch.setenv("TWILIO_WHATSAPP_FROM", "whatsapp:+14155238886")
    monkeypatch.setenv("TWILIO_CONTENT_SID", content_sid)


def test_phone_normalization_and_invalid_phone_rejection():
    assert notif_service.normalize_indian_phone("9876543210") == "+919876543210"
    assert notif_service.normalize_indian_phone("09876543210") == "+919876543210"
    assert notif_service.normalize_indian_phone("+91 98765-43210") == "+919876543210"
    assert notif_service.normalize_indian_phone("whatsapp:+919876543210") == "+919876543210"
    assert notif_service.format_whatsapp_address("9876543210") == "whatsapp:+919876543210"

    for bad in ["", "123", "0000000000", "+911234567890", "98765abc10", "1234567890"]:
        with pytest.raises(ValueError):
            notif_service.normalize_indian_phone(bad)


def test_missing_twilio_credentials_validation_and_failure(setup_clean_test, monkeypatch):
    client, fake_rzp = setup_clean_test
    monkeypatch.setenv("NOTIFICATION_PROVIDER", "twilio_whatsapp")
    monkeypatch.setenv("TWILIO_ACCOUNT_SID", "")
    monkeypatch.setenv("TWILIO_AUTH_TOKEN", "")
    monkeypatch.setenv("TWILIO_WHATSAPP_FROM", "whatsapp:+14155238886")

    cfg = notif_service.validate_notification_config()
    assert cfg["valid"] is False
    assert "TWILIO_ACCOUNT_SID" in cfg["missing"]
    assert "TWILIO_AUTH_TOKEN" in cfg["missing"]

    date_str = _future_weekday(36)
    order = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Missing Creds Player",
            "customer_phone": "9876543210",
            "booking_date": date_str,
            "slot_ids": [15],
        },
    ).json()
    pay = fake_rzp.seed_payment(order["razorpay_order_id"], status="captured")
    res = client.post(
        "/api/payments/razorpay/verify",
        json={
            "booking_id": order["booking_id"],
            "razorpay_order_id": order["razorpay_order_id"],
            "razorpay_payment_id": pay["id"],
            "razorpay_signature": _sign_checkout(order["razorpay_order_id"], pay["id"]),
        },
    ).json()

    # Booking stays CONFIRMED + PAID even when Twilio credentials are missing
    assert res["booking_status"] == "CONFIRMED"
    assert res["payment_status"] == "PAID"
    booking = res["bookings"][0]
    assert booking["notification_status"] == "FAILED"
    assert "Missing Twilio configuration" in booking["notification_error"]


def test_invalid_customer_phone_rejected_on_order_and_sender(setup_clean_test, monkeypatch):
    client, _ = setup_clean_test
    _set_twilio_env(monkeypatch)
    date_str = _future_weekday(37)

    r = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Bad Phone",
            "customer_phone": "12345",
            "booking_date": date_str,
            "slot_ids": [15],
        },
    )
    assert r.status_code == 400

    async def _send_bad():
        sender = notif_service.NotificationSender()
        return await sender.send({"customer_phone": "0000000000"}, "hi")

    res = client.portal.call(_send_bad)
    assert res["status"] == "FAILED"
    assert "Invalid" in res["error"]


def test_freeform_sandbox_whatsapp_message_and_duplicate_prevention(setup_clean_test, monkeypatch):
    client, fake_rzp = setup_clean_test
    _set_twilio_env(monkeypatch, content_sid="")

    class _Resp:
        status_code = 201
        text = "{}"

        def json(self):
            return {"sid": "SM_SANDBOX_123", "status": "queued"}

    captured = _mock_twilio_http(monkeypatch, lambda url, data, auth: _Resp())

    date_str = _future_weekday(38)
    order = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Karthik R",
            "customer_phone": "98765 43210",
            "booking_date": date_str,
            "slot_ids": [15],
        },
    ).json()
    pay = fake_rzp.seed_payment(order["razorpay_order_id"], status="captured")

    v = client.post(
        "/api/payments/razorpay/verify",
        json={
            "booking_id": order["booking_id"],
            "razorpay_order_id": order["razorpay_order_id"],
            "razorpay_payment_id": pay["id"],
            "razorpay_signature": _sign_checkout(order["razorpay_order_id"], pay["id"]),
        },
    ).json()

    assert v["booking_status"] == "CONFIRMED"
    assert len(captured) == 1
    sent = captured[0]["data"]
    assert sent["From"] == "whatsapp:+14155238886"
    assert sent["To"] == "whatsapp:+919876543210"
    assert "ContentSid" not in sent
    assert "Hello Karthik R," in sent["Body"]
    assert f"Booking ID: {order['booking_id']}" in sent["Body"]
    assert "Total Amount: ₹700" in sent["Body"]
    assert "Advance Paid: ₹210" in sent["Body"]
    assert "Balance at Venue: ₹490" in sent["Body"]

    # Check MongoDB record + duplicate prevention
    async def _check_db():
        db = database.get_db()
        doc = await db.bookings.find_one({"booking_id": order["booking_id"]}, {"_id": 0})
        dup = await notif_service.send_booking_confirmation_once(db, order["booking_id"], force_retry=True)
        return doc, dup

    doc, dup = client.portal.call(_check_db)
    assert doc["notification_status"] == "SENT"
    assert doc["notification_message_id"] == "SM_SANDBOX_123"
    assert doc["whatsapp_sent"] is True
    assert doc["notification_sent_at"]
    assert dup["skipped"] is True
    assert len(captured) == 1


def test_template_content_sid_sending_omits_body(setup_clean_test, monkeypatch):
    client, fake_rzp = setup_clean_test
    _set_twilio_env(monkeypatch, content_sid="HX_TEST_TEMPLATE_01")

    class _Resp:
        status_code = 201
        text = "{}"

        def json(self):
            return {"sid": "SM_TPL_999", "status": "queued"}

    captured = _mock_twilio_http(monkeypatch, lambda url, data, auth: _Resp())
    date_str = _future_weekday(39)
    order = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Template Player",
            "customer_phone": "+91 9876543210",
            "booking_date": date_str,
            "slot_ids": [1],
        },
    ).json()
    pay = fake_rzp.seed_payment(order["razorpay_order_id"], status="captured")

    v = client.post(
        "/api/payments/razorpay/verify",
        json={
            "booking_id": order["booking_id"],
            "razorpay_order_id": order["razorpay_order_id"],
            "razorpay_payment_id": pay["id"],
            "razorpay_signature": _sign_checkout(order["razorpay_order_id"], pay["id"]),
        },
    ).json()

    assert v["bookings"][0]["notification_status"] == "SENT"
    sent = captured[0]["data"]
    assert sent["ContentSid"] == "HX_TEST_TEMPLATE_01"
    assert "Body" not in sent
    vars_dict = json.loads(sent["ContentVariables"])
    assert vars_dict["1"] == "Template Player"
    assert vars_dict["2"] == order["booking_id"]
    assert vars_dict["3"] == date_str
    assert vars_dict["4"] == "05:00 PM - 06:00 PM"
    assert vars_dict["5"] == "900"
    assert vars_dict["6"] == "270"
    assert vars_dict["7"] == "630"


def test_twilio_api_error_network_failure_and_admin_retry(setup_clean_test, monkeypatch):
    client, fake_rzp = setup_clean_test
    _set_twilio_env(monkeypatch)

    class _ErrResp:
        status_code = 400
        text = '{"code": 63015, "message": "Channel Sandbox number mismatch"}'

        def json(self):
            return {"code": 63015, "message": "Channel Sandbox number mismatch"}

    _mock_twilio_http(monkeypatch, lambda url, data, auth: _ErrResp())
    date_str = _future_weekday(40)
    order = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Retry Player",
            "customer_phone": "9876543210",
            "booking_date": date_str,
            "slot_ids": [16],
        },
    ).json()
    pay = fake_rzp.seed_payment(order["razorpay_order_id"], status="captured")

    v = client.post(
        "/api/payments/razorpay/verify",
        json={
            "booking_id": order["booking_id"],
            "razorpay_order_id": order["razorpay_order_id"],
            "razorpay_payment_id": pay["id"],
            "razorpay_signature": _sign_checkout(order["razorpay_order_id"], pay["id"]),
        },
    ).json()

    # Booking confirmed despite Twilio API failure; failure recorded without leaking token
    assert v["booking_status"] == "CONFIRMED"
    assert v["payment_status"] == "PAID"
    b = v["bookings"][0]
    assert b["notification_status"] == "FAILED"
    assert "63015" in b["notification_error"]
    assert "unit_test_auth_token_secret" not in b["notification_error"]

    # Network failure simulation also resolves gracefully to FAILED
    def _raise_timeout(url, data, auth):
        raise httpx.TimeoutException("Timed out")

    _mock_twilio_http(monkeypatch, _raise_timeout)
    headers = _create_admin_headers(client)
    retry_fail = client.post(
        f"/api/admin/bookings/{order['booking_id']}/retry-notification",
        headers=headers,
    )
    assert retry_fail.status_code == 200
    assert retry_fail.json()["status"] == "FAILED"
    assert "timed out" in retry_fail.json()["error"].lower()

    # Unauthorized retry blocked
    assert client.post(f"/api/admin/bookings/{order['booking_id']}/retry-notification").status_code == 401

    # Now Twilio recovers -> admin retry succeeds
    class _OkResp:
        status_code = 201
        text = "{}"

        def json(self):
            return {"sid": "SM_RETRY_OK", "status": "queued"}

    _mock_twilio_http(monkeypatch, lambda url, data, auth: _OkResp())
    retry_ok = client.post(
        f"/api/admin/bookings/{order['booking_id']}/retry-notification",
        headers=headers,
    )
    assert retry_ok.status_code == 200
    assert retry_ok.json()["sent"] is True
    assert retry_ok.json()["message_id"] == "SM_RETRY_OK"


def test_no_notification_before_verified_payment(setup_clean_test, monkeypatch):
    client, _ = setup_clean_test
    _set_twilio_env(monkeypatch)
    captured = _mock_twilio_http(monkeypatch, lambda url, data, auth: None)

    date_str = _future_weekday(41)
    order = client.post(
        "/api/payments/razorpay/create-order",
        json={
            "customer_name": "Unpaid User",
            "customer_phone": "9876543210",
            "booking_date": date_str,
            "slot_ids": [18],
        },
    ).json()

    async def _attempt_unverified():
        db = database.get_db()
        return await notif_service.send_booking_confirmation_once(db, order["booking_id"])

    res = client.portal.call(_attempt_unverified)
    assert res["sent"] is False
    assert res["skipped"] is True
    assert len(captured) == 0


def test_sandbox_endpoint_requires_admin_and_dev_mode(setup_clean_test, monkeypatch):
    client, _ = setup_clean_test
    _set_twilio_env(monkeypatch)

    class _OkResp:
        status_code = 201
        text = "{}"

        def json(self):
            return {"sid": "SM_DEV_SANDBOX", "status": "queued"}

    captured = _mock_twilio_http(monkeypatch, lambda url, data, auth: _OkResp())

    # Public unauthenticated access must fail
    assert client.post("/api/admin/notifications/sandbox-test", json={"phone": "9876543210"}).status_code == 401

    headers = _create_admin_headers(client)

    # Disabled in production mode
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("ENABLE_SANDBOX_NOTIFICATION_TEST", "true")
    r_prod = client.post(
        "/api/admin/notifications/sandbox-test",
        json={"phone": "9876543210"},
        headers=headers,
    )
    assert r_prod.status_code == 403

    # Enabled ONLY in development + explicit flag; creates zero DB bookings
    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.setenv("ENABLE_SANDBOX_NOTIFICATION_TEST", "true")
    r_dev = client.post(
        "/api/admin/notifications/sandbox-test",
        json={"phone": "9876543210", "customer_name": "Sandbox Tester"},
        headers=headers,
    )
    assert r_dev.status_code == 200
    assert r_dev.json()["status"] == "SENT"
    assert r_dev.json()["message_id"] == "SM_DEV_SANDBOX"
    assert len(captured) == 1

    async def _count_bookings():
        return await database.get_db().bookings.count_documents({})

    assert client.portal.call(_count_bookings) == 0
