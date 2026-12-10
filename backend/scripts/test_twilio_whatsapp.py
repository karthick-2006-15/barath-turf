"""Development-only CLI script to send a single Twilio WhatsApp Sandbox confirmation test."""
import argparse
import asyncio
import os
from pathlib import Path
import sys

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from services.notifications import (
    normalize_indian_phone,
    send_sandbox_test_message,
    validate_notification_config,
)


async def _run(phone: str, name: str):
    app_env = (os.environ.get("APP_ENV") or "development").strip().lower()
    if app_env not in ("development", "local"):
        print(f"Refusing to run sandbox test in APP_ENV='{app_env}'.", file=sys.stderr)
        sys.exit(1)

    cfg = validate_notification_config()
    if not cfg["valid"]:
        print(f"Configuration error: {cfg['message']}", file=sys.stderr)
        sys.exit(1)
    if cfg["provider"] != "twilio_whatsapp":
        print(
            f"NOTIFICATION_PROVIDER is '{cfg['provider']}', expected 'twilio_whatsapp'.",
            file=sys.stderr,
        )
        sys.exit(1)

    try:
        normalized = normalize_indian_phone(phone)
    except ValueError as exc:
        print(f"Phone validation error: {exc}", file=sys.stderr)
        sys.exit(1)

    print(f"Sending Twilio WhatsApp Sandbox test to whatsapp:{normalized} ...")
    res = await send_sandbox_test_message(normalized, customer_name=name)
    print(f"Status     : {res.get('status')}")
    print(f"Provider   : {res.get('provider')}")
    print(f"Message SID: {res.get('message_id') or 'N/A'}")
    if res.get("error"):
        print(f"Error      : {res.get('error')}", file=sys.stderr)
        sys.exit(1)


def main():
    load_dotenv(BACKEND_DIR / ".env")
    parser = argparse.ArgumentParser(
        description="Send a development-only Twilio WhatsApp Sandbox booking confirmation test."
    )
    parser.add_argument("--phone", required=True, help="Recipient WhatsApp number (e.g. 9876543210 or +919876543210)")
    parser.add_argument("--name", default="Apex Test Player", help="Customer name for the sample confirmation")
    args = parser.parse_args()
    asyncio.run(_run(args.phone, args.name))


if __name__ == "__main__":
    main()
