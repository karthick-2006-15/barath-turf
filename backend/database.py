"""Shared database client and index initialization."""
import os
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING

_client = None
_db = None


def get_db():
    """Get the shared MongoDB database instance."""
    global _client, _db
    if _client is None:
        mongo_url = (os.environ.get("MONGO_URL") or "").strip()
        if not mongo_url:
            raise RuntimeError("MONGO_URL environment variable is not set")
        db_name = (os.environ.get("DB_NAME") or "apex_sports_arena").strip()
        client_kwargs = {"serverSelectionTimeoutMS": 10000}
        if (
            mongo_url.startswith("mongodb+srv://")
            or "tls=true" in mongo_url.lower()
            or "ssl=true" in mongo_url.lower()
        ):
            import certifi

            client_kwargs["tlsCAFile"] = certifi.where()
        _client = AsyncIOMotorClient(mongo_url, **client_kwargs)
        _db = _client[db_name]
    return _db


async def ensure_indexes(db=None):
    """Create required unique and lookup indexes idempotently."""
    target_db = db if db is not None else get_db()

    # Bookings
    await target_db.bookings.create_index([("booking_id", ASCENDING)], unique=True)
    await target_db.bookings.create_index([("payment_order_id", ASCENDING)], sparse=True)
    await target_db.bookings.create_index([("payment_id", ASCENDING)], sparse=True)
    await target_db.bookings.create_index(
        [("booking_date", ASCENDING), ("booking_status", ASCENDING), ("payment_status", ASCENDING)]
    )
    await target_db.bookings.create_index([("customer_phone", ASCENDING)])
    await target_db.bookings.create_index([("settlement_status", ASCENDING)])
    await target_db.bookings.create_index([("created_at", DESCENDING)])

    # Atomic slot lock index: prevents two bookings from reserving the same (date, slot_id)
    await target_db.slot_locks.create_index(
        [("booking_date", ASCENDING), ("slot_id", ASCENDING)], unique=True
    )
    await target_db.slot_locks.create_index([("booking_id", ASCENDING)])
    await target_db.slot_locks.create_index([("status", ASCENDING), ("expires_at", ASCENDING)])

    # Webhook & capture idempotency log
    await target_db.payment_events.create_index([("event_key", ASCENDING)], unique=True)

    # Immutable financial payment & collection ledger
    await target_db.payments.create_index([("payment_record_id", ASCENDING)], unique=True)
    await target_db.payments.create_index([("idempotency_key", ASCENDING)], unique=True, sparse=True)
    await target_db.payments.create_index([("booking_id", ASCENDING), ("created_at", DESCENDING)])
    await target_db.payments.create_index([("payment_type", ASCENDING), ("created_at", DESCENDING)])
    await target_db.payments.create_index([("collected_by_user_id", ASCENDING)])

    # Customers summary directory
    await target_db.customers.create_index([("phone_e164", ASCENDING)], unique=True)
    await target_db.customers.create_index([("last_booking_date", DESCENDING)])

    # Audit logs
    await target_db.audit_logs.create_index([("timestamp", DESCENDING)])
    await target_db.audit_logs.create_index([("booking_id", ASCENDING), ("timestamp", DESCENDING)])
    await target_db.audit_logs.create_index([("action", ASCENDING), ("timestamp", DESCENDING)])

    # Admin / staff auth & one-time owner bootstrap lock
    await target_db.admin_users.create_index([("user_id", ASCENDING)], unique=True)
    await target_db.admin_users.create_index([("email", ASCENDING)], unique=True)
    await target_db.admin_sessions.create_index([("session_token", ASCENDING)], unique=True)
    await target_db.bootstrap_locks.create_index([("lock_key", ASCENDING)], unique=True)


def close_db():
    """Close the MongoDB client."""
    global _client, _db
    if _client is not None:
        _client.close()
        _client = None
        _db = None
