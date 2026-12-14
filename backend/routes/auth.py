"""Auth routes for Google OAuth, Staff email/password login, RBAC dependencies, and session management."""
from collections import defaultdict
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import os
from pathlib import Path
import secrets
import sys
import time
from typing import Dict, List, Optional
import uuid

from fastapi import APIRouter, HTTPException, Header, Request, Response
import httpx
from pydantic import BaseModel
from pymongo.errors import DuplicateKeyError

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from database import get_db
from services.audit import log_audit_event

router = APIRouter(prefix="/auth", tags=["auth"])

VALID_ROLES = ("OWNER", "ADMIN", "STAFF")


def hash_password(password: str) -> str:
    """Hash a password using stdlib scrypt with a random 16-byte salt."""
    if not password or len(password) < 6:
        raise ValueError("Password must be at least 6 characters")
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1)
    return f"scrypt${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Constant-time verification for scrypt password hashes."""
    if not password or not stored_hash or not stored_hash.startswith("scrypt$"):
        return False
    try:
        _, salt_hex, hash_hex = stored_hash.split("$", 2)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
        candidate = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1)
        return hmac.compare_digest(candidate, expected)
    except Exception:
        return False


def get_admin_emails() -> List[str]:
    """Read ADMIN_EMAILS dynamically from environment."""
    return [e.strip().lower() for e in os.environ.get("ADMIN_EMAILS", "").split(",") if e.strip()]


async def is_admin_email(db, email: str) -> bool:
    """
    Check if email is authorized via Google OAuth.
    - If ADMIN_EMAILS is configured: allow membership in ADMIN_EMAILS OR an active existing admin_users row.
    - If ADMIN_EMAILS is empty (single-admin bootstrap): allow ONLY if no admin exists yet,
      or if this exact email already exists and is active.
    """
    email_lower = (email or "").strip().lower()
    if not email_lower:
        return False

    existing = await db.admin_users.find_one({"email": email_lower}, {"_id": 0})
    if existing:
        if existing.get("is_active") is False:
            return False
        if existing.get("is_admin") or (existing.get("role") in VALID_ROLES):
            return True

    whitelist = get_admin_emails()
    if whitelist:
        return email_lower in whitelist

    existing_admins = await db.admin_users.count_documents({"is_admin": True})
    return existing_admins == 0


def _is_https_request(request: Request) -> bool:
    proto = (request.headers.get("x-forwarded-proto") or "").split(",")[0].strip().lower()
    if proto:
        return proto == "https"
    return request.url.scheme == "https"


def _resolve_role(user_doc: dict) -> str:
    raw_role = (user_doc.get("role") or "").strip().upper()
    if raw_role in VALID_ROLES:
        return raw_role
    return "OWNER" if user_doc.get("is_admin") else ""


async def get_current_user(request: Request) -> dict:
    """Validate session_token (from cookie OR Authorization header) and return active user with role."""
    db = get_db()
    session_token = request.cookies.get("session_token")
    if not session_token:
        auth_header = request.headers.get("authorization", "")
        if auth_header.startswith("Bearer "):
            session_token = auth_header[7:]
    if not session_token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    session = await db.admin_sessions.find_one({"session_token": session_token}, {"_id": 0})
    if not session:
        raise HTTPException(status_code=401, detail="Invalid session")

    expires_at = session["expires_at"]
    if isinstance(expires_at, str):
        expires_at = datetime.fromisoformat(expires_at)
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="Session expired")

    user = await db.admin_users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found or unauthorized")
    if user.get("is_active") is False:
        raise HTTPException(status_code=403, detail="Account has been deactivated")

    role = _resolve_role(user)
    if not role:
        raise HTTPException(status_code=401, detail="User not authorized")

    safe_user = dict(user)
    safe_user.pop("password_hash", None)
    safe_user["role"] = role
    return safe_user


async def require_roles(request: Request, *allowed_roles: str) -> dict:
    """Enforce authentication and role-based access control."""
    user = await get_current_user(request)
    if allowed_roles and user["role"] not in allowed_roles:
        raise HTTPException(
            status_code=403,
            detail=f"Role '{user['role']}' does not have permission for this operation",
        )
    return user


class StaffLoginRequest(BaseModel):
    email: str
    password: str


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


class BootstrapOwnerRequest(BaseModel):
    name: str
    email: str
    password: str
    phone: Optional[str] = ""
    bootstrap_secret: Optional[str] = ""


async def create_initial_owner_record(
    db,
    *,
    name: str,
    email: str,
    password: str,
    phone: str = "",
    source: str = "bootstrap",
) -> dict:
    """
    Create the very first OWNER account atomically when zero OWNER accounts exist.
    Acquires a one-time unique lock in bootstrap_locks so the operation cannot repeat.
    """
    clean_name = (name or "").strip()
    clean_email = (email or "").strip().lower()
    if len(clean_name) < 2:
        raise ValueError("Owner name must be at least 2 characters")
    if "@" not in clean_email or "." not in clean_email.split("@")[-1]:
        raise ValueError("Valid email address is required")
    if not password or len(password) < 8:
        raise ValueError("Owner password must be at least 8 characters")

    existing_owner_count = await db.admin_users.count_documents(
        {
            "$or": [
                {"role": "OWNER"},
                {"is_admin": True, "role": {"$exists": False}},
            ]
        }
    )
    if existing_owner_count > 0:
        raise RuntimeError("An OWNER account already exists. Initial bootstrap is disabled.")

    if await db.admin_users.find_one({"email": clean_email}, {"_id": 1}):
        raise RuntimeError("An account with this email already exists.")

    now_iso = datetime.now(timezone.utc).isoformat()
    try:
        await db.bootstrap_locks.insert_one(
            {
                "lock_key": "initial_owner_bootstrap",
                "email": clean_email,
                "source": source,
                "created_at": now_iso,
            }
        )
    except DuplicateKeyError as exc:
        raise RuntimeError(
            "Initial OWNER bootstrap has already been used and is permanently disabled."
        ) from exc

    pw_hash = hash_password(password)
    uid = f"owner_{uuid.uuid4().hex[:10]}"
    doc = {
        "user_id": uid,
        "email": clean_email,
        "name": clean_name,
        "phone": (phone or "").strip(),
        "role": "OWNER",
        "is_admin": True,
        "is_active": True,
        "password_hash": pw_hash,
        "picture": "",
        "created_by": source,
        "created_at": now_iso,
        "updated_at": now_iso,
    }
    try:
        await db.admin_users.insert_one(dict(doc))
    except Exception:
        await db.bootstrap_locks.delete_one({"lock_key": "initial_owner_bootstrap"})
        raise

    doc.pop("password_hash", None)
    await log_audit_event(
        db,
        action="OWNER_BOOTSTRAPPED",
        actor={"user_id": uid, "name": clean_name, "email": clean_email, "role": "OWNER"},
        target_id=uid,
        new_value={"email": clean_email, "name": clean_name, "role": "OWNER", "source": source},
        reason="Initial OWNER account created via one-time bootstrap",
    )
    return doc


@router.post("/bootstrap-owner")
async def bootstrap_initial_owner(
    payload: BootstrapOwnerRequest,
    x_bootstrap_secret: Optional[str] = Header(None),
):
    """
    One-time OWNER account bootstrap endpoint.
    Requires OWNER_BOOTSTRAP_SECRET (>= 16 chars) and fails permanently once an OWNER exists.
    """
    configured_secret = (os.environ.get("OWNER_BOOTSTRAP_SECRET") or "").strip()
    if len(configured_secret) < 16:
        raise HTTPException(
            status_code=403,
            detail="OWNER bootstrap endpoint is disabled (OWNER_BOOTSTRAP_SECRET not configured).",
        )

    provided_secret = (x_bootstrap_secret or payload.bootstrap_secret or "").strip()
    if not provided_secret or not hmac.compare_digest(provided_secret, configured_secret):
        raise HTTPException(status_code=403, detail="Invalid bootstrap secret.")

    db = get_db()
    try:
        owner_doc = await create_initial_owner_record(
            db,
            name=payload.name,
            email=payload.email,
            password=payload.password,
            phone=payload.phone or "",
            source="api_bootstrap",
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    return {
        "bootstrapped": True,
        "message": "Initial OWNER created. Bootstrap is now permanently disabled.",
        "owner": {
            "user_id": owner_doc["user_id"],
            "email": owner_doc["email"],
            "name": owner_doc["name"],
            "role": owner_doc["role"],
        },
    }


_LOGIN_WINDOW_SEC = 600
_LOGIN_MAX_FAILURES = 8
_failed_login_attempts: Dict[str, List[float]] = defaultdict(list)


def _login_client_ip(request: Request) -> str:
    fwd = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    if fwd:
        return fwd
    return request.client.host if request.client else "unknown"


def _prune_attempts(key: str, now: float) -> List[float]:
    cutoff = now - _LOGIN_WINDOW_SEC
    recent = [ts for ts in _failed_login_attempts[key] if ts >= cutoff]
    _failed_login_attempts[key] = recent
    return recent


def _check_login_rate_limit(ip: str, email: str) -> None:
    now = time.monotonic()
    for key in (f"ip:{ip}", f"acct:{ip}:{email}"):
        if len(_prune_attempts(key, now)) >= _LOGIN_MAX_FAILURES:
            raise HTTPException(
                status_code=429,
                detail="Too many failed sign-in attempts. Wait 10 minutes before trying again.",
            )


def _record_login_failure(ip: str, email: str) -> None:
    now = time.monotonic()
    for key in (f"ip:{ip}", f"acct:{ip}:{email}"):
        attempts = _prune_attempts(key, now)
        attempts.append(now)
        _failed_login_attempts[key] = attempts


def _clear_login_failures(ip: str, email: str) -> None:
    _failed_login_attempts.pop(f"acct:{ip}:{email}", None)
    _failed_login_attempts.pop(f"ip:{ip}", None)


@router.post("/staff-login")
async def staff_login(payload: StaffLoginRequest, request: Request, response: Response):
    """Email + password login for OWNER, ADMIN, and STAFF accounts."""
    db = get_db()
    email = (payload.email or "").strip().lower()
    client_ip = _login_client_ip(request)
    _check_login_rate_limit(client_ip, email)

    user = await db.admin_users.find_one({"email": email}, {"_id": 0})
    if not user or not verify_password(payload.password, user.get("password_hash", "")):
        _record_login_failure(client_ip, email)
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if user.get("is_active") is False:
        _record_login_failure(client_ip, email)
        raise HTTPException(status_code=403, detail="Account is deactivated. Contact Owner.")

    _clear_login_failures(client_ip, email)

    role = _resolve_role(user)
    if not role:
        raise HTTPException(status_code=403, detail="No staff role assigned")

    session_token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    now_iso = datetime.now(timezone.utc).isoformat()
    await db.admin_sessions.insert_one(
        {
            "user_id": user["user_id"],
            "session_token": session_token,
            "expires_at": expires_at.isoformat(),
            "created_at": now_iso,
        }
    )

    is_https = _is_https_request(request)
    response.set_cookie(
        key="session_token",
        value=session_token,
        httponly=True,
        secure=is_https,
        samesite="none" if is_https else "lax",
        max_age=7 * 24 * 60 * 60,
        path="/",
    )

    await log_audit_event(
        db,
        action="STAFF_LOGIN",
        actor={"user_id": user["user_id"], "name": user.get("name", ""), "email": email, "role": role},
        target_id=user["user_id"],
        reason="Password login",
    )

    return {
        "user_id": user["user_id"],
        "email": email,
        "name": user.get("name", ""),
        "phone": user.get("phone", ""),
        "role": role,
        "picture": user.get("picture", ""),
    }


@router.post("/change-password")
async def change_own_password(payload: ChangePasswordRequest, request: Request):
    """Allow an authenticated staff/admin user to change their own password."""
    user = await get_current_user(request)
    db = get_db()
    doc = await db.admin_users.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not doc or not doc.get("password_hash"):
        raise HTTPException(status_code=400, detail="Password login is not enabled for this Google-only account")
    if not verify_password(payload.current_password, doc["password_hash"]):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    try:
        new_hash = hash_password(payload.new_password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    await db.admin_users.update_one(
        {"user_id": user["user_id"]},
        {"$set": {"password_hash": new_hash, "updated_at": datetime.now(timezone.utc).isoformat()}},
    )
    await log_audit_event(
        db,
        action="PASSWORD_CHANGED",
        actor=user,
        target_id=user["user_id"],
        reason="Self password update",
    )
    return {"message": "Password updated successfully"}


@router.post("/session")
async def create_session(
    request: Request, response: Response, x_session_id: Optional[str] = Header(None)
):
    """Exchange Emergent session_id for our own session_token cookie."""
    if not x_session_id:
        raise HTTPException(status_code=400, detail="Missing X-Session-ID header")

    async with httpx.AsyncClient(timeout=10.0) as client:
        try:
            r = await client.get(
                "https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
                headers={"X-Session-ID": x_session_id},
            )
            if r.status_code != 200:
                raise HTTPException(status_code=401, detail="Invalid session_id")
            data = r.json()
        except httpx.RequestError:
            raise HTTPException(status_code=503, detail="Auth service unreachable")

    db = get_db()
    email = (data.get("email") or "").strip().lower()
    if not await is_admin_email(db, email):
        raise HTTPException(status_code=403, detail=f"{email} is not authorized as admin")

    existing = await db.admin_users.find_one({"email": email}, {"_id": 0})
    if existing:
        user_id = existing["user_id"]
        role = _resolve_role(existing) or "OWNER"
        await db.admin_users.update_one(
            {"email": email},
            {
                "$set": {
                    "name": data.get("name", existing.get("name", "")),
                    "picture": data.get("picture", existing.get("picture", "")),
                    "role": role,
                }
            },
        )
    else:
        user_id = f"user_{uuid.uuid4().hex[:12]}"
        role = "OWNER"
        await db.admin_users.insert_one(
            {
                "user_id": user_id,
                "email": email,
                "name": data.get("name", ""),
                "picture": data.get("picture", ""),
                "role": role,
                "is_admin": True,
                "is_active": True,
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
        )

    session_token = data.get("session_token") or uuid.uuid4().hex
    expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    await db.admin_sessions.insert_one(
        {
            "user_id": user_id,
            "session_token": session_token,
            "expires_at": expires_at.isoformat(),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
    )

    is_https = _is_https_request(request)
    response.set_cookie(
        key="session_token",
        value=session_token,
        httponly=True,
        secure=is_https,
        samesite="none" if is_https else "lax",
        max_age=7 * 24 * 60 * 60,
        path="/",
    )
    return {
        "user_id": user_id,
        "email": email,
        "name": data.get("name", ""),
        "role": role,
        "picture": data.get("picture", ""),
    }


@router.get("/me")
async def me(request: Request):
    user = await get_current_user(request)
    return {
        "user_id": user["user_id"],
        "email": user["email"],
        "name": user["name"],
        "phone": user.get("phone", ""),
        "role": user["role"],
        "is_active": user.get("is_active", True),
        "picture": user.get("picture", ""),
    }


@router.post("/logout")
async def logout(request: Request, response: Response):
    db = get_db()
    session_token = request.cookies.get("session_token")
    if not session_token:
        auth_header = request.headers.get("authorization", "")
        if auth_header.startswith("Bearer "):
            session_token = auth_header[7:]
    if session_token:
        await db.admin_sessions.delete_one({"session_token": session_token})

    is_https = _is_https_request(request)
    response.delete_cookie(
        "session_token",
        path="/",
        samesite="none" if is_https else "lax",
        secure=is_https,
    )
    return {"message": "Logged out"}
