"""Razorpay REST API client & HMAC-SHA256 verification helpers."""
import hashlib
import hmac
import logging
import os
from typing import Any, Dict, List, Optional

import httpx

logger = logging.getLogger(__name__)

RAZORPAY_API_BASE = "https://api.razorpay.com/v1"


def get_razorpay_config() -> Dict[str, str]:
    """Read Razorpay credentials from environment variables."""
    return {
        "key_id": (os.environ.get("RAZORPAY_KEY_ID") or "").strip(),
        "key_secret": (os.environ.get("RAZORPAY_KEY_SECRET") or "").strip(),
        "webhook_secret": (os.environ.get("RAZORPAY_WEBHOOK_SECRET") or "").strip(),
    }


def is_razorpay_configured() -> bool:
    cfg = get_razorpay_config()
    return bool(cfg["key_id"] and cfg["key_secret"])


def verify_checkout_signature(
    order_id: str, payment_id: str, signature: str, key_secret: Optional[str] = None
) -> bool:
    """Verify Razorpay Standard Checkout HMAC-SHA256 signature."""
    secret = (key_secret if key_secret is not None else get_razorpay_config()["key_secret"]).strip()
    if not secret or not order_id or not payment_id or not signature:
        return False
    payload = f"{order_id}|{payment_id}".encode("utf-8")
    expected = hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature.strip())


def verify_webhook_signature(
    raw_body: bytes, signature: str, webhook_secret: Optional[str] = None
) -> bool:
    """Verify Razorpay webhook X-Razorpay-Signature against exact raw request bytes."""
    secret = (
        webhook_secret if webhook_secret is not None else get_razorpay_config()["webhook_secret"]
    ).strip()
    if not secret or not raw_body or not signature:
        return False
    expected = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature.strip())


class RazorpayError(RuntimeError):
    """Raised when Razorpay API fails or is misconfigured."""

    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


class RazorpayClient:
    """Async Razorpay REST client using httpx."""

    def __init__(
        self,
        key_id: Optional[str] = None,
        key_secret: Optional[str] = None,
        base_url: str = RAZORPAY_API_BASE,
    ):
        cfg = get_razorpay_config()
        self.key_id = (key_id if key_id is not None else cfg["key_id"]).strip()
        self.key_secret = (key_secret if key_secret is not None else cfg["key_secret"]).strip()
        self.base_url = base_url.rstrip("/")

    def _require_auth(self):
        if not self.key_id or not self.key_secret:
            raise RazorpayError(
                "Razorpay credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured.",
                status_code=503,
            )

    async def create_order(
        self,
        amount_paise: int,
        receipt: str,
        notes: Optional[Dict[str, str]] = None,
        currency: str = "INR",
    ) -> Dict[str, Any]:
        """Create a Razorpay Order (`POST /v1/orders`)."""
        self._require_auth()
        payload = {
            "amount": int(amount_paise),
            "currency": currency,
            "receipt": receipt[:40],
            "payment_capture": 1,
            "notes": notes or {},
        }
        async with httpx.AsyncClient(timeout=15.0) as client:
            try:
                resp = await client.post(
                    f"{self.base_url}/orders",
                    auth=(self.key_id, self.key_secret),
                    json=payload,
                )
            except httpx.RequestError as exc:
                logger.error("Razorpay create_order network error: %s", exc)
                raise RazorpayError("Unable to reach Razorpay API", status_code=503) from exc

        if resp.status_code >= 400:
            logger.error("Razorpay create_order failed (%s): %s", resp.status_code, resp.text)
            raise RazorpayError("Razorpay order creation failed", status_code=502)
        return resp.json()

    async def fetch_payment(self, payment_id: str) -> Dict[str, Any]:
        """Fetch payment details (`GET /v1/payments/{id}`)."""
        self._require_auth()
        async with httpx.AsyncClient(timeout=15.0) as client:
            try:
                resp = await client.get(
                    f"{self.base_url}/payments/{payment_id}",
                    auth=(self.key_id, self.key_secret),
                )
            except httpx.RequestError as exc:
                logger.error("Razorpay fetch_payment network error: %s", exc)
                raise RazorpayError("Unable to reach Razorpay API", status_code=503) from exc

        if resp.status_code >= 400:
            logger.error("Razorpay fetch_payment failed (%s): %s", resp.status_code, resp.text)
            raise RazorpayError("Failed to fetch payment from Razorpay", status_code=502)
        return resp.json()

    async def fetch_order_payments(self, order_id: str) -> List[Dict[str, Any]]:
        """Fetch all payments for an order (`GET /v1/orders/{id}/payments`)."""
        self._require_auth()
        async with httpx.AsyncClient(timeout=15.0) as client:
            try:
                resp = await client.get(
                    f"{self.base_url}/orders/{order_id}/payments",
                    auth=(self.key_id, self.key_secret),
                )
            except httpx.RequestError as exc:
                logger.error("Razorpay fetch_order_payments network error: %s", exc)
                raise RazorpayError("Unable to reach Razorpay API", status_code=503) from exc

        if resp.status_code >= 400:
            logger.error("Razorpay fetch_order_payments failed (%s): %s", resp.status_code, resp.text)
            raise RazorpayError("Failed to fetch order payments from Razorpay", status_code=502)
        data = resp.json()
        return data.get("items", [])


def get_razorpay_client() -> RazorpayClient:
    """Factory function for dependency injection / monkeypatching in tests."""
    return RazorpayClient()
