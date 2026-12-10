"""Tests for MongoDB URI sanitization, TLS config, diagnostics, and health endpoint."""
import os
from pathlib import Path
import sys

import certifi
import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:27017")
os.environ.setdefault("DB_NAME", "apex_sports_arena_test")

import database
import server as srv


def test_sanitize_mongo_url_trims_quotes_and_deduplicates_params():
    raw = ' "mongodb+srv://myuser:supersecretpass@cluster0.abcde.mongodb.net/apex?retryWrites=true&w=majority&retryWrites=true&tls=true" '
    cleaned, diag = database.sanitize_mongo_url(raw)

    assert cleaned.startswith("mongodb+srv://myuser:supersecretpass@cluster0.abcde.mongodb.net/apex?")
    assert "supersecretpass" not in str(diag)
    assert "myuser" not in str(diag)
    assert diag["scheme"] == "mongodb+srv"
    assert diag["hosts"] == "cluster0.abcde.mongodb.net"
    assert diag["tls_enabled"] is True
    assert diag["duplicate_query_keys"] == ["retryWrites"]
    assert cleaned.count("retryWrites=") == 1


def test_sanitize_mongo_url_rejects_missing_or_invalid_scheme():
    with pytest.raises(RuntimeError):
        database.sanitize_mongo_url("")
    with pytest.raises(RuntimeError):
        database.sanitize_mongo_url("https://not-mongo.example.com")


def test_get_db_enforces_certifi_tls_for_atlas_srv(monkeypatch):
    captured = {}

    class _DummyClient:
        def __init__(self, url, **kwargs):
            captured["url"] = url
            captured["kwargs"] = kwargs

        def __getitem__(self, name):
            return {"db_name": name}

        def close(self):
            pass

    database.close_db()
    monkeypatch.setattr(database, "AsyncIOMotorClient", _DummyClient)
    monkeypatch.setenv(
        "MONGO_URL",
        "mongodb+srv://user:pass@cluster0.xyz.mongodb.net/?retryWrites=true&w=majority",
    )
    monkeypatch.setenv("DB_NAME", "apex_sports_arena")

    db = database.get_db()
    assert db == {"db_name": "apex_sports_arena"}
    assert captured["kwargs"]["tls"] is True
    assert captured["kwargs"]["tlsCAFile"] == certifi.where()
    assert "tlsAllowInvalidCertificates" not in captured["kwargs"]
    database.close_db()


def test_health_endpoint_ok_and_503_on_failure(monkeypatch):
    database.close_db()
    with TestClient(srv.app) as client:
        r_root = client.get("/")
        assert r_root.status_code == 200
        assert r_root.json()["status"] == "ok"

        r_ok = client.get("/api/health")
        assert r_ok.status_code == 200
        assert r_ok.json() == {"status": "ok", "database": "connected"}

        r_alias = client.get("/health")
        assert r_alias.status_code == 200
        assert r_alias.json() == {"status": "ok", "database": "connected"}

        async def _fail_ping(db=None):
            raise database.ServerSelectionTimeoutError("SSL handshake failed")

        monkeypatch.setattr(srv, "verify_db_connection", _fail_ping)
        r_err = client.get("/api/health")
        assert r_err.status_code == 503
        assert "ServerSelectionTimeoutError" in r_err.json()["detail"]

        r_alias_err = client.get("/health")
        assert r_alias_err.status_code == 503
    database.close_db()
