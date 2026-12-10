"""File upload + serve routes for payment-proof screenshots."""
from fastapi import APIRouter, UploadFile, File, HTTPException, Header, Query, Response, Request
from typing import Optional
from datetime import datetime, timezone
import uuid
from pathlib import Path
import sys
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))
from storage import put_object, get_object, APP_NAME
from database import get_db
from routes.auth import get_current_user

router = APIRouter(prefix="/upload", tags=["upload"])

ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp", "image/jpg"}
MAX_SIZE = 5 * 1024 * 1024  # 5 MB


@router.post("/payment-proof")
async def upload_payment_proof(file: UploadFile = File(...)):
    """Public upload — anyone booking needs this. Returns {path}."""
    content_type = file.content_type or "application/octet-stream"
    if content_type not in ALLOWED_TYPES:
        raise HTTPException(status_code=400, detail="Only JPG, PNG, WEBP images allowed")

    data = await file.read()
    if len(data) > MAX_SIZE:
        raise HTTPException(status_code=400, detail="File too large (max 5MB)")
    if len(data) < 100:
        raise HTTPException(status_code=400, detail="File is empty or too small")

    ext = (file.filename or "img.jpg").rsplit(".", 1)[-1].lower()
    if ext not in {"jpg", "jpeg", "png", "webp"}:
        ext = "jpg"

    path = f"{APP_NAME}/payment-proofs/{uuid.uuid4()}.{ext}"
    try:
        result = put_object(path, data, content_type)
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Upload failed: {e}")

    # Track in DB for admin
    db = get_db()
    await db.uploaded_files.insert_one({
        "id": str(uuid.uuid4()),
        "storage_path": result["path"],
        "original_filename": file.filename or "payment-proof.jpg",
        "content_type": content_type,
        "size": result["size"],
        "purpose": "payment_proof",
        "is_deleted": False,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    return {"path": result["path"], "size": result["size"]}


# Separate router for file serving under /api/files
file_router = APIRouter(prefix="/files", tags=["files"])


@file_router.get("/{file_path:path}")
async def download_file(file_path: str, request: Request):
    """Admin-only serving of payment proofs. Uses session_token cookie."""
    await get_current_user(request)
    db = get_db()
    record = await db.uploaded_files.find_one({"storage_path": file_path, "is_deleted": False}, {"_id": 0})
    if not record:
        raise HTTPException(status_code=404, detail="File not found")
    try:
        data, ct = get_object(file_path)
    except Exception:
        raise HTTPException(status_code=404, detail="File not in storage")
    return Response(content=data, media_type=record.get("content_type") or ct)
