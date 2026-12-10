"""Object storage helper with local filesystem fallback when Emergent storage is not configured."""
import mimetypes
import os
from pathlib import Path
from typing import Tuple

import requests

STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"
APP_NAME = "apex-sports-arena"
LOCAL_UPLOADS_DIR = Path(__file__).resolve().parent / "local_uploads"

_storage_key = None


def _use_emergent_storage() -> bool:
    return bool((os.environ.get("EMERGENT_LLM_KEY") or "").strip())


def _safe_local_path(rel_path: str) -> Path:
    clean = (rel_path or "").lstrip("/\\")
    target = (LOCAL_UPLOADS_DIR / clean).resolve()
    root = LOCAL_UPLOADS_DIR.resolve()
    if root not in target.parents and target != root:
        raise ValueError("Invalid storage path")
    return target


def init_storage(force: bool = False):
    """Initialize storage backend (Emergent object storage if configured, else local disk)."""
    global _storage_key
    if not _use_emergent_storage():
        LOCAL_UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
        return "local"

    if _storage_key and not force:
        return _storage_key
    emergent_key = os.environ["EMERGENT_LLM_KEY"].strip()
    resp = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": emergent_key}, timeout=30)
    resp.raise_for_status()
    _storage_key = resp.json()["storage_key"]
    return _storage_key


def put_object(path: str, data: bytes, content_type: str) -> dict:
    """Store bytes in Emergent object storage (if configured) or local disk."""
    if not _use_emergent_storage():
        target = _safe_local_path(path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        return {"path": path, "size": len(data), "etag": "local"}

    key = init_storage()
    url = f"{STORAGE_URL}/objects/{path}"
    resp = requests.put(url, headers={"X-Storage-Key": key, "Content-Type": content_type}, data=data, timeout=120)
    if resp.status_code == 404:
        key = init_storage(force=True)
        resp = requests.put(url, headers={"X-Storage-Key": key, "Content-Type": content_type}, data=data, timeout=120)
    resp.raise_for_status()
    return resp.json()


def get_object(path: str) -> Tuple[bytes, str]:
    """Read bytes + content-type from Emergent object storage or local disk."""
    if not _use_emergent_storage():
        target = _safe_local_path(path)
        if not target.is_file():
            raise FileNotFoundError(f"File not found: {path}")
        guessed_type, _ = mimetypes.guess_type(str(target))
        return target.read_bytes(), guessed_type or "application/octet-stream"

    key = init_storage()
    url = f"{STORAGE_URL}/objects/{path}"
    resp = requests.get(url, headers={"X-Storage-Key": key}, timeout=60)
    if resp.status_code == 404:
        try:
            key = init_storage(force=True)
            resp = requests.get(url, headers={"X-Storage-Key": key}, timeout=60)
        except Exception:
            pass
    resp.raise_for_status()
    return resp.content, resp.headers.get("Content-Type", "application/octet-stream")
