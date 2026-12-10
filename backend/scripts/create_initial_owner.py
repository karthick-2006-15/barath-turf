"""
One-time CLI script to create the very first OWNER account in MongoDB.

Usage:
  backend\\.venv\\Scripts\\python.exe backend\\scripts\\create_initial_owner.py --name "Owner Name" --email "owner@example.com"

Prompts securely for password (never hardcoded or echoed in command history).
Refuses to run if any OWNER account or bootstrap lock already exists.
"""
import argparse
import asyncio
from getpass import getpass
from pathlib import Path
import sys

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

load_dotenv(BACKEND_DIR / ".env")

import database
from routes.auth import create_initial_owner_record


async def _run(name: str, email: str, password: str, phone: str) -> None:
    db = database.get_db()
    await database.ensure_indexes(db)
    owner = await create_initial_owner_record(
        db,
        name=name,
        email=email,
        password=password,
        phone=phone,
        source="cli_bootstrap",
    )
    print(f"OWNER created successfully: {owner['email']} (user_id={owner['user_id']}, role={owner['role']})")
    print("One-time OWNER bootstrap is now locked and permanently disabled.")
    database.close_db()


def main() -> int:
    parser = argparse.ArgumentParser(description="Create the one-time initial OWNER account in MongoDB.")
    parser.add_argument("--name", required=True, help="Full name of the arena OWNER")
    parser.add_argument("--email", required=True, help="Email address for /admin/login")
    parser.add_argument("--phone", default="", help="Optional contact phone number")
    args = parser.parse_args()

    password = getpass("Enter OWNER password (min 8 chars): ")
    confirm = getpass("Confirm OWNER password: ")
    if password != confirm:
        print("Error: Passwords do not match.", file=sys.stderr)
        return 1

    try:
        asyncio.run(_run(args.name, args.email, password, args.phone))
        return 0
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
