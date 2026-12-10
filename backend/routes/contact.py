from fastapi import APIRouter, HTTPException
from typing import List
from datetime import datetime
from pathlib import Path
import sys
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))
from models.contact import Contact, ContactCreate
import os

router = APIRouter(prefix="/contact", tags=["contact"])

from database import get_db

def serialize_doc(doc):
    if isinstance(doc.get('created_at'), datetime):
        doc['created_at'] = doc['created_at'].isoformat()
    return doc

def deserialize_doc(doc):
    if '_id' in doc:
        del doc['_id']
    if isinstance(doc.get('created_at'), str):
        doc['created_at'] = datetime.fromisoformat(doc['created_at'])
    return doc

@router.post("", response_model=Contact)
async def create_contact(contact_input: ContactCreate):
    """Submit a contact form"""
    db = get_db()
    
    # Validate input
    if not contact_input.name or len(contact_input.name.strip()) < 2:
        raise HTTPException(status_code=400, detail="Valid name is required")
    if not contact_input.phone or len(contact_input.phone) < 10:
        raise HTTPException(status_code=400, detail="Valid phone number is required")
    if not contact_input.message or len(contact_input.message.strip()) < 5:
        raise HTTPException(status_code=400, detail="Message must be at least 5 characters")
    
    contact = Contact(**contact_input.dict())
    
    # Insert into database
    doc = serialize_doc(contact.dict())
    result = await db.contacts.insert_one(doc)
    
    if not result.inserted_id:
        raise HTTPException(status_code=500, detail="Failed to submit contact form")
    
    return contact

@router.get("", response_model=List[Contact])
async def get_contacts(status: str = None):
    """Get all contact messages (admin only)"""
    db = get_db()
    query = {}
    if status:
        query['status'] = status
    
    contacts = await db.contacts.find(query).sort('created_at', -1).to_list(1000)
    return [Contact(**deserialize_doc(contact)) for contact in contacts]

@router.patch("/{contact_id}/status")
async def update_contact_status(contact_id: str, status: str):
    """Update contact message status"""
    db = get_db()
    result = await db.contacts.update_one(
        {'id': contact_id},
        {'$set': {'status': status}}
    )
    
    if result.modified_count == 0:
        raise HTTPException(status_code=404, detail="Contact not found")
    
    return {'message': 'Status updated successfully'}