"""Customer inquiry submission and admin-protected contact management endpoints."""
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
import sys
import time
from typing import Dict, List

from fastapi import APIRouter, HTTPException, Request

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from database import get_db
from models.contact import Contact, ContactCreate
from routes.auth import require_roles

router = APIRouter(prefix="/contact", tags=["contact"])

VALID_CONTACT_STATUSES = {"new", "read", "replied", "resolved"}
_CONTACT_RATE_WINDOW_SEC = 60
_CONTACT_RATE_MAX = 6
_contact_attempts_by_ip: Dict[str, List[float]] = defaultdict(list)


def _client_ip(request: Request) -> str:
    fwd = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip()
    if fwd:
        return fwd
    return request.client.host if request.client else "unknown"


def _enforce_contact_rate_limit(ip: str) -> None:
    now = time.monotonic()
    cutoff = now - _CONTACT_RATE_WINDOW_SEC
    recent = [ts for ts in _contact_attempts_by_ip[ip] if ts >= cutoff]
    if len(recent) >= _CONTACT_RATE_MAX:
        _contact_attempts_by_ip[ip] = recent
        raise HTTPException(
            status_code=429,
            detail="Too many inquiries sent recently. Please wait a minute and try again.",
        )
    recent.append(now)
    _contact_attempts_by_ip[ip] = recent


def serialize_doc(doc):
    if isinstance(doc.get("created_at"), datetime):
        doc["created_at"] = doc["created_at"].isoformat()
    return doc


def deserialize_doc(doc):
    doc = dict(doc)
    doc.pop("_id", None)
    if isinstance(doc.get("created_at"), str):
        doc["created_at"] = datetime.fromisoformat(doc["created_at"])
    return doc


@router.post("", response_model=Contact)
async def create_contact(contact_input: ContactCreate, request: Request):
    """Submit a public customer inquiry form (input-validated & rate-limited)."""
    _enforce_contact_rate_limit(_client_ip(request))
    db = get_db()

    name = (contact_input.name or "").strip()
    phone = (contact_input.phone or "").strip()
    subject = (contact_input.subject or "").strip()
    message = (contact_input.message or "").strip()

    if len(name) < 2 or len(name) > 100:
        raise HTTPException(status_code=400, detail="Valid name (2-100 characters) is required")
    if len(phone) < 10 or len(phone) > 20:
        raise HTTPException(status_code=400, detail="Valid phone number is required")
    if len(message) < 5 or len(message) > 2000:
        raise HTTPException(status_code=400, detail="Message must be between 5 and 2000 characters")
    if len(subject) > 150:
        raise HTTPException(status_code=400, detail="Subject must be 150 characters or fewer")

    contact = Contact(
        name=name,
        phone=phone,
        subject=subject or None,
        message=message,
    )

    doc = serialize_doc(contact.dict())
    result = await db.contacts.insert_one(doc)
    if not result.inserted_id:
        raise HTTPException(status_code=500, detail="Failed to submit contact form")

    return contact


@router.get("", response_model=List[Contact])
async def get_contacts(request: Request, status: str = None):
    """Get all contact messages (OWNER / ADMIN only to protect customer PII)."""
    await require_roles(request, "OWNER", "ADMIN")
    db = get_db()
    query = {}
    if status:
        clean_status = status.strip().lower()
        if clean_status not in VALID_CONTACT_STATUSES:
            raise HTTPException(status_code=400, detail="Invalid contact status filter")
        query["status"] = clean_status

    contacts = await db.contacts.find(query).sort("created_at", -1).to_list(1000)
    return [Contact(**deserialize_doc(contact)) for contact in contacts]


@router.patch("/{contact_id}/status")
async def update_contact_status(contact_id: str, status: str, request: Request):
    """Update contact message status (OWNER / ADMIN only)."""
    await require_roles(request, "OWNER", "ADMIN")
    clean_status = (status or "").strip().lower()
    if clean_status not in VALID_CONTACT_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status. Expected one of: {', '.join(sorted(VALID_CONTACT_STATUSES))}",
        )

    db = get_db()
    result = await db.contacts.update_one(
        {"id": contact_id},
        {"$set": {"status": clean_status, "updated_at": datetime.now(timezone.utc).isoformat()}},
    )

    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Contact not found")

    return {"message": "Status updated successfully", "status": clean_status}
