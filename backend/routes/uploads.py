"""Admin-only legacy file download route (public upload retired)."""
from fastapi import APIRouter, HTTPException, Response, Request
from pathlib import Path
import sys
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))
from storage import get_object
from database import get_db
from routes.auth import get_current_user

router = APIRouter(prefix="/upload", tags=["upload"])


@router.post("/payment-proof")
async def upload_payment_proof():
    """Disabled: screenshot proof uploads were replaced by Razorpay & admin payment ledgers."""
    raise HTTPException(
        status_code=410,
        detail="Public payment screenshot upload is disabled. Payments are verified server-side via Razorpay or recorded by staff.",
    )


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
