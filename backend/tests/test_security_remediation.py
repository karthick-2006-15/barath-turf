"""Security remediation and production hardening regression tests."""
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import sys
import uuid

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:27017")
os.environ.setdefault("DB_NAME", "apex_sports_arena_test")

import database
import server as srv
from routes import auth as auth_route
from routes import contact as contact_route


@pytest.fixture()
def client_env():
    database.close_db()
    auth_route._failed_login_attempts.clear()
    contact_route._contact_attempts_by_ip.clear()

    with TestClient(srv.app) as client:
        async def _clean():
            db = database.get_db()
            for col in ("contacts", "admin_users", "admin_sessions", "audit_logs"):
                await db[col].delete_many({})

        client.portal.call(_clean)
        yield client
        client.portal.call(_clean)

    auth_route._failed_login_attempts.clear()
    contact_route._contact_attempts_by_ip.clear()
    database.close_db()


def _seed_user(client, email: str, role: str, password: str = "ValidPass123!"):
    token = f"sec_tok_{uuid.uuid4().hex}"
    uid = f"sec_usr_{uuid.uuid4().hex[:8]}"

    async def _seed():
        db = database.get_db()
        now = datetime.now(timezone.utc)
        await db.admin_users.insert_one(
            {
                "user_id": uid,
                "email": email,
                "name": role,
                "role": role,
                "is_admin": role in ("OWNER", "ADMIN"),
                "is_active": True,
                "password_hash": auth_route.hash_password(password),
                "created_at": now.isoformat(),
            }
        )
        await db.admin_sessions.insert_one(
            {
                "session_token": token,
                "user_id": uid,
                "expires_at": (now + timedelta(days=1)).isoformat(),
                "created_at": now.isoformat(),
            }
        )

    client.portal.call(_seed)
    return token


def test_sec01_contact_endpoints_enforce_admin_auth_and_status_validation(client_env):
    client = client_env

    # Public submission still works
    post_res = client.post(
        "/api/contact",
        json={
            "name": "Player Inquiry",
            "phone": "9876543210",
            "subject": "Tournament",
            "message": "Looking to book 3 consecutive evening slots.",
        },
        headers={"X-Forwarded-For": "203.0.113.10"},
    )
    assert post_res.status_code == 200, post_res.text
    cid = post_res.json()["id"]

    # Public GET and PATCH MUST fail with 401
    assert client.get("/api/contact").status_code == 401
    assert client.patch(f"/api/contact/{cid}/status?status=read").status_code == 401

    # STAFF role MUST fail with 403 (OWNER/ADMIN only)
    staff_tok = _seed_user(client, "staff.sec@apex.test", "STAFF")
    assert client.get("/api/contact", headers={"Authorization": f"Bearer {staff_tok}"}).status_code == 403
    assert (
        client.patch(
            f"/api/contact/{cid}/status?status=read",
            headers={"Authorization": f"Bearer {staff_tok}"},
        ).status_code
        == 403
    )

    # ADMIN role succeeds and invalid status is rejected with 400
    admin_tok = _seed_user(client, "admin.sec@apex.test", "ADMIN")
    admin_hdrs = {"Authorization": f"Bearer {admin_tok}"}
    list_res = client.get("/api/contact", headers=admin_hdrs)
    assert list_res.status_code == 200
    assert len(list_res.json()) == 1
    assert list_res.json()[0]["id"] == cid

    bad_status = client.patch(f"/api/contact/{cid}/status?status=hacked", headers=admin_hdrs)
    assert bad_status.status_code == 400

    good_status = client.patch(f"/api/contact/{cid}/status?status=resolved", headers=admin_hdrs)
    assert good_status.status_code == 200
    assert good_status.json()["status"] == "resolved"


def test_sec02_legacy_public_upload_disabled_and_contact_rate_limited(client_env):
    client = client_env

    up_res = client.post("/api/upload/payment-proof")
    assert up_res.status_code == 410

    for i in range(6):
        r = client.post(
            "/api/contact",
            json={
                "name": f"Rate Tester {i}",
                "phone": "9876543210",
                "message": "Testing rate limiting guard cleanly.",
            },
            headers={"X-Forwarded-For": "203.0.113.55"},
        )
        assert r.status_code == 200

    blocked = client.post(
        "/api/contact",
        json={
            "name": "Rate Tester 7",
            "phone": "9876543210",
            "message": "This seventh request in 60s should be throttled.",
        },
        headers={"X-Forwarded-For": "203.0.113.55"},
    )
    assert blocked.status_code == 429


def test_sec03_staff_login_brute_force_rate_limit(client_env):
    client = client_env
    _seed_user(client, "owner.brute@apex.test", "OWNER", password="CorrectPassword123!")

    hdrs = {"X-Forwarded-For": "198.51.100.77"}
    for _ in range(8):
        r = client.post(
            "/api/auth/staff-login",
            json={"email": "owner.brute@apex.test", "password": "WrongPassword!"},
            headers=hdrs,
        )
        assert r.status_code == 401

    throttled = client.post(
        "/api/auth/staff-login",
        json={"email": "owner.brute@apex.test", "password": "CorrectPassword123!"},
        headers=hdrs,
    )
    assert throttled.status_code == 429
