"""Shared database client, URI sanitization, TLS diagnostics, and index initialization."""
import importlib.metadata
import logging
import os
import platform
import ssl
from typing import Any, Dict, List, Tuple
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING
from pymongo.errors import ConfigurationError, OperationFailure, ServerSelectionTimeoutError

logger = logging.getLogger(__name__)

_client = None
_db = None


def sanitize_mongo_url(raw_url: str) -> Tuple[str, Dict[str, Any]]:
    """
    Trim whitespace/surrounding quotes, detect duplicate query params,
    and return (cleaned_url, safe_diagnostics) with credentials redacted.
    Never disables TLS certificate verification.
    """
    cleaned = (raw_url or "").strip()
    if len(cleaned) >= 2 and (
        (cleaned[0] == '"' and cleaned[-1] == '"')
        or (cleaned[0] == "'" and cleaned[-1] == "'")
    ):
        cleaned = cleaned[1:-1].strip()

    if not cleaned:
        raise RuntimeError("MONGO_URL environment variable is not set")
    if not (cleaned.startswith("mongodb://") or cleaned.startswith("mongodb+srv://")):
        raise RuntimeError("MONGO_URL must start with 'mongodb://' or 'mongodb+srv://'")

    parsed = urlsplit(cleaned)
    raw_pairs = parse_qsl(parsed.query, keep_blank_values=True)

    seen_keys: Dict[str, List[str]] = {}
    deduped_map: Dict[str, str] = {}
    for k, v in raw_pairs:
        seen_keys.setdefault(k, []).append(v)
        deduped_map[k] = v

    duplicate_keys = [k for k, vals in seen_keys.items() if len(vals) > 1]
    conflicting_keys = [k for k, vals in seen_keys.items() if len(set(vals)) > 1]

    # Rebuild query string without duplicates if any were present
    normalized_query = urlencode(list(deduped_map.items())) if duplicate_keys else parsed.query
    final_url = urlunsplit((parsed.scheme, parsed.netloc, parsed.path, normalized_query, parsed.fragment))

    # Redact userinfo in diagnostics
    host_part = parsed.netloc.rsplit("@", 1)[-1] if "@" in parsed.netloc else parsed.netloc
    has_credentials = "@" in parsed.netloc

    tls_param = (deduped_map.get("tls") or deduped_map.get("ssl") or "").lower()
    tls_enabled = parsed.scheme == "mongodb+srv" or tls_param == "true"

    insecure_flags = [
        k
        for k in ("tlsAllowInvalidCertificates", "tlsAllowInvalidHostnames", "tlsInsecure", "ssl_cert_reqs")
        if k in deduped_map
    ]

    diag = {
        "scheme": parsed.scheme,
        "hosts": host_part,
        "has_credentials": has_credentials,
        "tls_enabled": tls_enabled,
        "query_keys": list(deduped_map.keys()),
        "duplicate_query_keys": duplicate_keys,
        "conflicting_query_keys": conflicting_keys,
        "insecure_tls_flags": insecure_flags,
    }
    return final_url, diag


def get_runtime_diagnostics() -> Dict[str, str]:
    """Return safe Python, OpenSSL, PyMongo, Motor, and certifi diagnostics."""
    import pymongo

    try:
        motor_ver = importlib.metadata.version("motor")
    except Exception:
        motor_ver = "unknown"

    cert_path = ""
    cert_exists = False
    try:
        import certifi

        cert_path = certifi.where()
        cert_exists = os.path.isfile(cert_path)
    except Exception:
        pass

    return {
        "python": platform.python_version(),
        "openssl": ssl.OPENSSL_VERSION,
        "pymongo": getattr(pymongo, "__version__", "unknown"),
        "motor": motor_ver,
        "certifi_path": cert_path,
        "certifi_exists": str(cert_exists),
    }


def get_db():
    """Get the shared MongoDB database instance."""
    global _client, _db
    if _client is None:
        raw_url = os.environ.get("MONGO_URL") or ""
        mongo_url, diag = sanitize_mongo_url(raw_url)
        db_name = (os.environ.get("DB_NAME") or "apex_sports_arena").strip()

        if diag["duplicate_query_keys"]:
            logger.warning(
                "MONGO_URL contained duplicate query parameters %s (deduplicated safely)",
                diag["duplicate_query_keys"],
            )
        if diag["conflicting_query_keys"]:
            logger.warning(
                "MONGO_URL contained conflicting values for parameters %s",
                diag["conflicting_query_keys"],
            )
        if diag["insecure_tls_flags"]:
            logger.warning(
                "MONGO_URL contains non-standard TLS flags %s",
                diag["insecure_tls_flags"],
            )

        client_kwargs: Dict[str, Any] = {
            "serverSelectionTimeoutMS": 10000,
            "connectTimeoutMS": 10000,
            "socketTimeoutMS": 20000,
        }
        if diag["tls_enabled"]:
            import certifi

            ca_path = certifi.where()
            if not os.path.isfile(ca_path):
                raise RuntimeError(f"certifi CA bundle not found at {ca_path}")
            client_kwargs["tls"] = True
            client_kwargs["tlsCAFile"] = ca_path

        rt = get_runtime_diagnostics()
        logger.info(
            "Initializing MongoDB client | scheme=%s hosts=%s db=%s tls=%s python=%s openssl=%s pymongo=%s motor=%s certifi_exists=%s",
            diag["scheme"],
            diag["hosts"],
            db_name,
            diag["tls_enabled"],
            rt["python"],
            rt["openssl"],
            rt["pymongo"],
            rt["motor"],
            rt["certifi_exists"],
        )

        _client = AsyncIOMotorClient(mongo_url, **client_kwargs)
        _db = _client[db_name]
    return _db


async def verify_db_connection(db=None) -> None:
    """Verify live MongoDB connectivity and log clear diagnostics on failure without leaking secrets."""
    target_db = db if db is not None else get_db()
    try:
        await target_db.command("ping")
    except ServerSelectionTimeoutError as exc:
        msg = str(exc)
        if "SSL handshake failed" in msg or "TLSV1_ALERT" in msg or "CERTIFICATE_VERIFY_FAILED" in msg:
            logger.error(
                "MongoDB Atlas TLS/SSL handshake failed. Common causes: "
                "(1) Hosting outbound IP is NOT allowlisted in MongoDB Atlas -> Network Access (add 0.0.0.0/0 or platform egress IPs), "
                "(2) Atlas cluster is paused, or "
                "(3) Container OpenSSL/PyMongo mismatch. Raw error: %s",
                msg,
            )
        else:
            logger.error("MongoDB ServerSelectionTimeoutError (check MONGO_URL host/DNS/firewall): %s", msg)
        raise
    except (ConfigurationError, OperationFailure) as exc:
        logger.error("MongoDB configuration or authentication failed (verify MONGO_URL user/db/SRV): %s", exc)
        raise


async def ensure_indexes(db=None):
    """Create required unique and lookup indexes idempotently after verifying connectivity."""
    target_db = db if db is not None else get_db()
    await verify_db_connection(target_db)

    # Bookings
    await target_db.bookings.create_index([("booking_id", ASCENDING)], unique=True)
    await target_db.bookings.create_index([("payment_order_id", ASCENDING)], sparse=True)
    await target_db.bookings.create_index([("payment_id", ASCENDING)], sparse=True)
    await target_db.bookings.create_index([("manual_idempotency_key", ASCENDING)], unique=True, sparse=True)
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
    await target_db.admin_notifications.create_index([("created_at", DESCENDING)])
    await target_db.admin_push_subscriptions.create_index([("user_id", ASCENDING), ("endpoint", ASCENDING)], unique=True)
    await target_db.blocked_slots.create_index([("date", ASCENDING)], unique=True)
    await target_db.notifications.create_index([("booking_id", ASCENDING), ("event_type", ASCENDING)])
    await target_db.notifications.create_index([("twilio_message_sid", ASCENDING)], sparse=True)


def close_db():
    """Close the MongoDB client."""
    global _client, _db
    if _client is not None:
        _client.close()
        _client = None
        _db = None
